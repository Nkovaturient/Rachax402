/**
 * Tests for the Hedera config helpers and HCS chunk reassembly. No network.
 *
 * Run: npm test
 */

import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  contractFromEnv,
  describeMissingOperator,
  describeMissingTopic,
  getHederaOperatorConfig,
  reassembleHcsMessages,
  type RawHcsMessage,
} from "./client";

const ENV_KEYS = [
  "HEDERA_ACCOUNT_ID",
  "HEDERA_PRIVATE_KEY",
  "HEDERA_HCS_TOPIC_ID",
  "HEDERA_LEDGER_TOPIC_ID",
  "TEST_REGISTRY_A",
  "TEST_REGISTRY_B",
] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function clearEnv() {
  for (const key of ENV_KEYS) delete process.env[key];
}

describe("getHederaOperatorConfig", () => {
  it("has no fallback: unset means empty", () => {
    clearEnv();
    const cfg = getHederaOperatorConfig();
    assert.equal(cfg.accountId, "");
    assert.equal(cfg.topicId, "");
    assert.equal(cfg.retiredAccount, null);
    assert.match(describeMissingOperator(cfg) ?? "", /HEDERA_ACCOUNT_ID is not set/);
    assert.match(describeMissingTopic(cfg) ?? "", /HEDERA_HCS_TOPIC_ID is not set/);
  });

  it("treats the retired accounts and topic as unset and names them", () => {
    clearEnv();
    process.env.HEDERA_ACCOUNT_ID = "0.0.4528625";
    process.env.HEDERA_HCS_TOPIC_ID = "0.0.11703950";
    const cfg = getHederaOperatorConfig();
    assert.equal(cfg.accountId, "");
    assert.equal(cfg.topicId, "");
    assert.equal(cfg.retiredAccount, "0.0.4528625");
    assert.equal(cfg.retiredTopic, "0.0.11703950");
    assert.match(describeMissingOperator(cfg) ?? "", /0\.0\.4528625 is retired/);
    assert.match(describeMissingTopic(cfg) ?? "", /0\.0\.11703950 is retired/);

    process.env.HEDERA_ACCOUNT_ID = "0.0.11703949";
    assert.equal(getHederaOperatorConfig().retiredAccount, "0.0.11703949");
  });

  it("reads a current account and topic, with the ledger topic as an alias", () => {
    clearEnv();
    process.env.HEDERA_ACCOUNT_ID = " 0.0.11713092 ";
    process.env.HEDERA_LEDGER_TOPIC_ID = "0.0.11713126";
    const cfg = getHederaOperatorConfig();
    assert.equal(cfg.accountId, "0.0.11713092");
    assert.equal(cfg.topicId, "0.0.11713126");
    assert.equal(describeMissingOperator(cfg), null);
    assert.equal(describeMissingTopic(cfg), null);
  });
});

describe("contractFromEnv", () => {
  const good = "0x1111111111111111111111111111111111111111";
  const retired = "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d";

  it("returns empty when unset", () => {
    clearEnv();
    assert.equal(contractFromEnv("TEST_REGISTRY_A"), "");
  });

  it("returns a valid address", () => {
    clearEnv();
    process.env.TEST_REGISTRY_A = good;
    assert.equal(contractFromEnv("TEST_REGISTRY_A"), good);
  });

  it("skips a retired address in any letter case and falls through to the next name", () => {
    clearEnv();
    process.env.TEST_REGISTRY_A = retired.toLowerCase();
    assert.equal(contractFromEnv("TEST_REGISTRY_A"), "");
    process.env.TEST_REGISTRY_B = good;
    assert.equal(contractFromEnv("TEST_REGISTRY_A", "TEST_REGISTRY_B"), good);
    process.env.TEST_REGISTRY_A = retired;
    assert.equal(contractFromEnv("TEST_REGISTRY_A", "TEST_REGISTRY_B"), good);
  });

  it("skips a malformed address", () => {
    clearEnv();
    process.env.TEST_REGISTRY_A = "0x1234";
    assert.equal(contractFromEnv("TEST_REGISTRY_A"), "");
  });
});

const b64 = (bytes: Buffer | string) => Buffer.from(bytes).toString("base64");

function raw(seq: number, message: Buffer | string, chunk?: { number: number; total: number; start?: string }): RawHcsMessage {
  return {
    consensus_timestamp: `1700000000.${String(seq).padStart(9, "0")}`,
    topic_id: "0.0.1",
    sequence_number: seq,
    running_hash: `hash${seq}`,
    payer_account_id: "0.0.1001",
    message: b64(message),
    chunk_info: chunk
      ? {
          number: chunk.number,
          total: chunk.total,
          initial_transaction_id: { account_id: "0.0.1001", transaction_valid_start: chunk.start ?? "1700000000.000000001" },
        }
      : null,
  };
}

describe("reassembleHcsMessages", () => {
  it("passes single messages through and parses their JSON", () => {
    const [msg] = reassembleHcsMessages([raw(1, JSON.stringify({ type: "COST", amountHbar: 0.2 }))]);
    assert.equal(msg.sequence_number, 1);
    assert.deepEqual(msg.parsedJson, { type: "COST", amountHbar: 0.2 });
  });

  it("joins the chunks of one message, newest first, into a single entry at the first chunk's sequence", () => {
    const whole = JSON.stringify({ type: "DEFI_DECISION", reasoning: "x".repeat(40) });
    const cut = Math.floor(whole.length / 3);
    const parts = [whole.slice(0, cut), whole.slice(cut, 2 * cut), whole.slice(2 * cut)];
    // desc order: last chunk first
    const out = reassembleHcsMessages([
      raw(12, parts[2], { number: 3, total: 3 }),
      raw(11, parts[1], { number: 2, total: 3 }),
      raw(10, parts[0], { number: 1, total: 3 }),
    ]);
    assert.equal(out.length, 1);
    assert.equal(out[0].sequence_number, 10);
    assert.equal(out[0].consensus_timestamp, "1700000000.000000010");
    assert.equal(out[0].running_hash, "hash12");
    assert.equal(out[0].decodedMessage, whole);
    assert.equal((out[0].parsedJson as { type: string }).type, "DEFI_DECISION");
  });

  it("decodes bytes, not chunks: a multibyte character split across chunks survives", () => {
    const bytes = Buffer.from(JSON.stringify({ note: "café" }), "utf8");
    const e = bytes.indexOf(0xc3); // first byte of "é"
    const out = reassembleHcsMessages([
      raw(1, bytes.subarray(0, e + 1), { number: 1, total: 2 }),
      raw(2, bytes.subarray(e + 1), { number: 2, total: 2 }),
    ]);
    assert.deepEqual(out[0].parsedJson, { note: "café" });
  });

  it("keeps unrelated messages, and keeps two split messages apart", () => {
    const a = JSON.stringify({ id: "a", pad: "1".repeat(20) });
    const b = JSON.stringify({ id: "b", pad: "2".repeat(20) });
    const half = (s: string) => [s.slice(0, s.length / 2), s.slice(s.length / 2)];
    const out = reassembleHcsMessages([
      raw(1, half(a)[0], { number: 1, total: 2, start: "1700000000.000000001" }),
      raw(2, JSON.stringify({ id: "solo" })),
      raw(3, half(b)[0], { number: 1, total: 2, start: "1700000000.000000009" }),
      raw(4, half(a)[1], { number: 2, total: 2, start: "1700000000.000000001" }),
      raw(5, half(b)[1], { number: 2, total: 2, start: "1700000000.000000009" }),
    ]);
    assert.deepEqual(
      out.map((m) => (m.parsedJson as { id: string }).id),
      ["a", "solo", "b"],
    );
  });

  it("emits an incomplete group as unparsed text rather than dropping it", () => {
    const out = reassembleHcsMessages([raw(7, '{"half":', { number: 1, total: 2 })]);
    assert.equal(out.length, 1);
    assert.equal(out[0].parsedJson, null);
    assert.equal(out[0].decodedMessage, '{"half":');
  });

  it("returns null JSON for plain text and for non-object JSON", () => {
    const out = reassembleHcsMessages([raw(1, "hello"), raw(2, "[1,2]"), raw(3, "42")]);
    assert.deepEqual(out.map((m) => m.parsedJson), [null, null, null]);
  });
});
