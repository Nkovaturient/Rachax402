/**
 * Hermetic tests for AgentA's Hedera payer. A local server plays the paid service (402, then
 * 200 with a settlement header) and the real @x402/hedera signer builds each payment with a
 * throwaway key, so nothing touches a network and nothing is spent.
 *
 * Run: npm test
 */

import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { encodePaymentRequiredHeader, encodePaymentResponseHeader } from "@x402/core/http";
import { PrivateKey } from "@x402/hedera";
import {
  describePayerPolicy,
  hederaInvokeJsonRoute,
  hederaPaidRequest,
  ledgerCategoryForUrl,
  loadHederaPayerConfig,
  turnBudget,
  type CostLedgerInput,
} from "./x402-hedera";
import { createTurnWorkflowState } from "@/app/api/agent/workflow-state";
import { describeMissingTopic, getHederaOperatorConfig } from "@/lib/hedera/client";

// Hermetic by construction. Three early runs of this suite wrote COST rows to the live audit topic: the shell
// exported real credentials, and tests without an injected recorder fell through to the default HCS writer.
// HCS is append-only, so those rows are permanent. Clear everything that writer reads before any test can run.
for (const name of ["HEDERA_ACCOUNT_ID", "HEDERA_PRIVATE_KEY", "HEDERA_HCS_TOPIC_ID", "HEDERA_LEDGER_TOPIC_ID"]) {
  delete process.env[name];
}

const AGENT_B = "0.0.2002";
const PINATA = "0.0.2003";
const ROGUE = "0.0.9999";
const SETTLEMENT_TX = "0.0.3003@1700000000.000000001";
const PRIVATE_KEY = PrivateKey.generateECDSA().toStringRaw();

const baseEnv = (extra: Record<string, string | undefined> = {}): Record<string, string | undefined> => ({
  HEDERA_ACCOUNT_ID: "0.0.1001",
  HEDERA_PRIVATE_KEY: PRIVATE_KEY,
  AGENT_B_HEDERA_ACCOUNT_ID: AGENT_B,
  PINATA_HEDERA_ACCOUNT_ID: PINATA,
  ...extra,
});

type Offer = { network: `${string}:${string}`; asset: string; amount: string; payTo: string };
const hbar = (amount: string, payTo = AGENT_B): Offer => ({ network: "hedera:testnet", asset: "0.0.0", amount, payTo });
const htsUsdc: Offer = { network: "hedera:testnet", asset: "0.0.429274", amount: "10000", payTo: AGENT_B };
const baseUsdc: Offer = { network: "eip155:84532", asset: "0xUSDC", amount: "10000", payTo: "0xabc" };

let server: http.Server;
let origin = "";
let signedRetries = 0;
const offers = new Map<string, Offer[]>();
let settlementFails = false;
let paidRetryBody = "";

before(async () => {
  server = http.createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://x").pathname;
    const paid = typeof req.headers["payment-signature"] === "string";
    const accepts = offers.get(path);
    if (!accepts) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ free: true }));
      return;
    }
    if (!paid) {
      const header = encodePaymentRequiredHeader({
        x402Version: 2,
        resource: { url: `${origin}${path}`, description: "test", mimeType: "application/json" },
        accepts: accepts.map((o) => ({
          scheme: "exact",
          maxTimeoutSeconds: 60,
          extra: { feePayer: "0.0.3003" },
          ...o,
        })),
      });
      res.writeHead(402, { "content-type": "application/json", "PAYMENT-REQUIRED": header }).end("{}");
      return;
    }
    signedRetries++;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", () => {
      paidRetryBody = Buffer.concat(chunks).toString("utf8");
    });
    if (settlementFails) {
      const header = encodePaymentResponseHeader({
        success: false,
        errorReason: "insufficient_funds",
        transaction: "",
        network: "hedera:testnet",
      });
      res.writeHead(402, { "PAYMENT-RESPONSE": header }).end("{}");
      return;
    }
    const header = encodePaymentResponseHeader({
      success: true,
      transaction: SETTLEMENT_TX,
      network: "hedera:testnet",
      payer: "0.0.1001",
    });
    res.writeHead(200, { "content-type": "application/json", "PAYMENT-RESPONSE": header }).end(JSON.stringify({ result: "ok" }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

afterEach(() => {
  offers.clear();
  signedRetries = 0;
  settlementFails = false;
  paidRetryBody = "";
});

function recorder() {
  const calls: CostLedgerInput[] = [];
  return {
    calls,
    recordCost: async (input: CostLedgerInput) => {
      calls.push(input);
      return { recorded: true, hcsSequence: 7, hashScanUrl: "https://hashscan.io/testnet/topic/0.0.1" };
    },
  };
}

describe("loadHederaPayerConfig", () => {
  it("defaults to AgentB and Pinata as payees with a 5 HBAR cap and budget", () => {
    const loaded = loadHederaPayerConfig("testnet", baseEnv());
    assert.ok(loaded.ok);
    assert.deepEqual([...loaded.config.allowedPayees].sort(), [AGENT_B, PINATA]);
    assert.equal(loaded.config.maxPerPayment, 500_000_000n);
    assert.equal(loaded.config.turnBudget, 500_000_000n);
  });

  it("honours HEDERA_X402_ALLOWED_PAYEES, accepting checksum suffixes", () => {
    const loaded = loadHederaPayerConfig("testnet", baseEnv({ HEDERA_X402_ALLOWED_PAYEES: "0.0.555-abcde, 0.0.666" }));
    assert.ok(loaded.ok);
    assert.deepEqual([...loaded.config.allowedPayees].sort(), ["0.0.555", "0.0.666"]);
  });

  it("fails closed when the account, key or payees are missing", () => {
    for (const [patch, pattern] of [
      [{ HEDERA_ACCOUNT_ID: "" }, /HEDERA_ACCOUNT_ID is not set/],
      [{ HEDERA_ACCOUNT_ID: "not-an-id" }, /not a Hedera account id/],
      [{ HEDERA_PRIVATE_KEY: "" }, /HEDERA_PRIVATE_KEY is not set/],
      [{ HEDERA_PRIVATE_KEY: "zz" }, /could not be parsed/],
      [{ AGENT_B_HEDERA_ACCOUNT_ID: "", PINATA_HEDERA_ACCOUNT_ID: "" }, /No payee is allowed/],
      [{ HEDERA_X402_MAX_HBAR: "-1" }, /HEDERA_X402_MAX_HBAR must be a positive/],
      [{ HEDERA_X402_TURN_BUDGET_HBAR: "abc" }, /HEDERA_X402_TURN_BUDGET_HBAR must be a positive/],
    ] as const) {
      const loaded = loadHederaPayerConfig("testnet", baseEnv(patch));
      assert.ok(!loaded.ok, JSON.stringify(patch));
      assert.match(loaded.error, pattern);
    }
  });

  it("refuses the retired AgentA account whose key was exposed", () => {
    const loaded = loadHederaPayerConfig("testnet", baseEnv({ HEDERA_ACCOUNT_ID: "0.0.4528625" }));
    assert.ok(!loaded.ok);
    assert.match(loaded.error, /retired/);
  });

  it("describePayerPolicy exposes limits but never the key", () => {
    const policy = describePayerPolicy("testnet", baseEnv({ HEDERA_X402_MAX_HBAR: "1.5" }));
    assert.ok(policy.configured);
    assert.equal(policy.maxPerPaymentHbar, 1.5);
    assert.ok(!JSON.stringify(policy).includes(PRIVATE_KEY));
  });
});

describe("hederaPaidRequest", () => {
  it("pays an allowlisted payee in HBAR, charges the turn budget and records a COST row", async () => {
    offers.set("/analyze", [hbar("20000000")]);
    const workflow = createTurnWorkflowState("agenta");
    const ledger = recorder();

    const result = await hederaPaidRequest({
      network: "testnet",
      url: `${origin}/analyze`,
      init: { method: "POST", body: "{}" },
      workflow,
      env: baseEnv(),
      recordCost: ledger.recordCost,
    });

    assert.ok(result.ok);
    assert.equal(await result.response.text(), JSON.stringify({ result: "ok" }));
    assert.equal(result.payment?.amountHbar, 0.2);
    assert.equal(result.payment?.payTo, AGENT_B);
    assert.equal(result.payment?.txId, SETTLEMENT_TX);
    assert.match(result.payment?.hashScanUrl ?? "", /^https:\/\/hashscan\.io\/testnet\/transaction\//);
    assert.equal(workflow.agenta.hederaSpentTinybars, 20_000_000);
    assert.equal(signedRetries, 1);
    assert.equal(ledger.calls.length, 1);
    assert.equal(ledger.calls[0].category, "subcontract");
    assert.equal(ledger.calls[0].payment.txId, SETTLEMENT_TX);
  });

  it("prefers native HBAR when the service also offers Base USDC and HTS USDC", async () => {
    offers.set("/analyze", [baseUsdc, htsUsdc, hbar("20000000")]);
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/analyze`, env: baseEnv(), recordCost: recorder().recordCost });
    assert.ok(result.ok);
    assert.equal(result.payment?.asset, "0.0.0");
  });

  it("does not pay when the service offers no native HBAR", async () => {
    offers.set("/analyze", [baseUsdc, htsUsdc]);
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/analyze`, env: baseEnv() });
    assert.ok(!result.ok);
    assert.match(result.error, /no native HBAR option/);
    assert.equal(result.payment, null);
    assert.equal(signedRetries, 0);
  });

  it("refuses a payee that is not on the allowlist, and signs nothing", async () => {
    offers.set("/rogue", [hbar("20000000", ROGUE)]);
    const workflow = createTurnWorkflowState("agenta");
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/rogue`, workflow, env: baseEnv() });
    assert.ok(!result.ok);
    assert.match(result.error, new RegExp(`Payee ${ROGUE} is not on AgentA's allowlist`));
    assert.equal(result.payment, null);
    assert.equal(workflow.agenta.hederaSpentTinybars, 0);
    assert.equal(signedRetries, 0);
  });

  it("refuses an amount over the per-payment cap", async () => {
    offers.set("/pricey", [hbar("600000000")]);
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/pricey`, env: baseEnv() });
    assert.ok(!result.ok);
    assert.match(result.error, /over the per-payment cap of 5 HBAR/);
    assert.equal(signedRetries, 0);
  });

  it("stops paying once the turn budget is spent", async () => {
    offers.set("/upload", [hbar("200000000", PINATA)]);
    const workflow = createTurnWorkflowState("agenta");
    const env = baseEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "3" });
    const ledger = recorder();

    const first = await hederaPaidRequest({ network: "testnet", url: `${origin}/upload`, workflow, env, recordCost: ledger.recordCost });
    assert.ok(first.ok);
    assert.equal(first.payment?.amountHbar, 2);
    assert.equal(ledger.calls[0].category, "data");

    const second = await hederaPaidRequest({ network: "testnet", url: `${origin}/upload`, workflow, env, recordCost: ledger.recordCost });
    assert.ok(!second.ok);
    assert.match(second.error, /would exceed this turn's budget \(1 HBAR left of 3 HBAR\)/);
    assert.equal(signedRetries, 1);
    assert.equal(workflow.agenta.hederaSpentTinybars, 200_000_000);
  });

  it("a fresh turn starts with a fresh budget", async () => {
    const workflow = createTurnWorkflowState("agenta");
    const budget = turnBudget(workflow, 300_000_000n);
    budget.charge(250_000_000n);
    assert.equal(budget.remaining(), 50_000_000n);
    workflow.agenta.hederaSpentTinybars = 0;
    assert.equal(budget.remaining(), 300_000_000n);
  });

  it("passes a free endpoint straight through without paying or recording", async () => {
    const workflow = createTurnWorkflowState("agenta");
    const ledger = recorder();
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/free`, workflow, env: baseEnv(), recordCost: ledger.recordCost });
    assert.ok(result.ok);
    assert.equal(result.payment, null);
    assert.equal(ledger.calls.length, 0);
    assert.equal(workflow.agenta.paidTaskSucceeded, false);
  });

  it("reports a failed settlement and warns that a payment was signed", async () => {
    offers.set("/analyze", [hbar("20000000")]);
    settlementFails = true;
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/analyze`, env: baseEnv() });
    assert.ok(!result.ok);
    assert.equal(result.status, 402);
    assert.match(result.error, /insufficient_funds/);
    assert.equal(result.payment?.amountHbar, 0.2);
    assert.equal(signedRetries, 1, "a failed settlement is not retried");
  });

  it("delivers a multipart upload intact on the paid retry (a lost body would burn 2 HBAR for nothing)", async () => {
    offers.set("/upload", [hbar("200000000", PINATA)]);
    const form = new FormData();
    form.append("file", new File(["a,b\n1,2\n3,4\n"], "data.csv", { type: "text/csv" }));

    const result = await hederaPaidRequest({
      network: "testnet",
      url: `${origin}/upload`,
      init: { method: "POST", body: form },
      env: baseEnv(),
      recordCost: recorder().recordCost,
    });

    assert.ok(result.ok);
    assert.equal(result.payment?.amountHbar, 2);
    await new Promise((r) => setTimeout(r, 25)); // let the mock server finish buffering the body
    assert.match(paidRetryBody, /filename="data\.csv"/);
    assert.match(paidRetryBody, /a,b\n1,2\n3,4\n/);
  });

  it("rejects non-http endpoints and malformed URLs before doing anything", async () => {
    for (const url of ["file:///etc/passwd", "ftp://example.com/x", "not a url"]) {
      const result = await hederaPaidRequest({ network: "testnet", url, env: baseEnv() });
      assert.ok(!result.ok, url);
      assert.equal(result.payment, null);
    }
  });

  it("returns the configuration problem instead of throwing when AgentA has no account", async () => {
    const result = await hederaPaidRequest({ network: "testnet", url: `${origin}/analyze`, env: baseEnv({ HEDERA_ACCOUNT_ID: "" }) });
    assert.ok(!result.ok);
    assert.match(result.error, /HEDERA_ACCOUNT_ID is not set/);
  });
});

describe("hederaInvokeJsonRoute", () => {
  it("returns data plus a payment summary and marks the turn as paid", async () => {
    offers.set("/analyze", [hbar("20000000")]);
    const workflow = createTurnWorkflowState("agenta");
    const out = await hederaInvokeJsonRoute({
      network: "testnet",
      endpoint: `${origin}/analyze`,
      method: "POST",
      body: { inputCID: "bafy" },
      workflow,
      env: baseEnv(),
      recordCost: recorder().recordCost,
    });
    const parsed = JSON.parse(out);
    assert.equal(parsed.success, true);
    assert.deepEqual(parsed.data, { result: "ok" });
    assert.equal(parsed.payment.paid, "0.2 HBAR");
    assert.equal(parsed.payment.settlementTx, SETTLEMENT_TX);
    assert.equal(parsed.payment.ledger.hcsSequence, 7);
    assert.equal(workflow.agenta.paidTaskSucceeded, true);
    assert.ok(!out.includes(PRIVATE_KEY));
  });

  it("explains a refusal in plain text and leaves the turn unpaid", async () => {
    offers.set("/rogue", [hbar("20000000", ROGUE)]);
    const workflow = createTurnWorkflowState("agenta");
    const out = await hederaInvokeJsonRoute({
      network: "testnet",
      endpoint: `${origin}/rogue`,
      method: "GET",
      workflow,
      env: baseEnv(),
    });
    assert.match(out, /^x402 request failed: Payee 0\.0\.9999 is not on AgentA's allowlist/);
    assert.equal(workflow.agenta.paidTaskSucceeded, false);
  });
});

describe("ledgerCategoryForUrl", () => {
  it("files storage as data and analysis as subcontract", () => {
    assert.equal(ledgerCategoryForUrl("https://x.test/upload"), "data");
    assert.equal(ledgerCategoryForUrl("https://x.test/retrieve?cid=abc"), "data");
    assert.equal(ledgerCategoryForUrl("https://x.test/analyze"), "subcontract");
    assert.equal(ledgerCategoryForUrl("garbage"), "subcontract");
  });
});

describe("hermetic guard", () => {
  it("leaves the default HCS writer with no topic and no key, so no test can append to the live ledger", () => {
    const cfg = getHederaOperatorConfig();
    assert.equal(cfg.topicId, "");
    assert.equal(cfg.privateKeyRaw, "");
    assert.match(describeMissingTopic(cfg) ?? "", /HEDERA_HCS_TOPIC_ID is not set/);
  });
});
