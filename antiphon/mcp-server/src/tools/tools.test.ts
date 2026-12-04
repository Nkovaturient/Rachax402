/**
 * Hermetic tool tests: the real paid MCP tools, called through an in-memory MCP transport, paying a local
 * mock x402 service with throwaway keys. This is what a model sees: the receipt on success, one plain
 * sentence on refusal. Nothing leaves loopback and nothing is spent.
 *
 * Run: npm test
 */

import "../test-support/hermetic.js";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { PrivateKey } from "@x402/hedera";
import { generatePrivateKey } from "viem/accounts";
import { blockedConnections } from "../test-support/hermetic.js";
import { BASE_TX, HEDERA_TX, baseUsdc, hbar, startMockService, type MockService } from "../test-support/mock-402.js";
import { resetPayer } from "../lib/x402.js";
import { registerAnalyzeTools } from "./analyze.js";
import { registerInvokeTools } from "./invoke.js";
import { registerStorageTools } from "./storage.js";

const AGENT_B = "0.0.2002";
const PINATA = "0.0.2003";
const ROGUE = "0.0.9999";
const HEDERA_KEY = PrivateKey.generateECDSA().toStringRaw();
const BASE_KEY = generatePrivateKey();

const HEDERA_ENV = {
  HEDERA_ACCOUNT_ID: "0.0.1001",
  HEDERA_PRIVATE_KEY: HEDERA_KEY,
  AGENT_B_HEDERA_ACCOUNT_ID: AGENT_B,
  PINATA_HEDERA_ACCOUNT_ID: PINATA,
};
const BASE_ENV = { RACHAX402_PRIVATE_KEY: BASE_KEY };

const ENV_NAMES = [
  "RACHAX402_PRIVATE_KEY",
  "X402_PREFERRED_RAIL",
  "HEDERA_ACCOUNT_ID",
  "HEDERA_PRIVATE_KEY",
  "AGENT_B_HEDERA_ACCOUNT_ID",
  "PINATA_HEDERA_ACCOUNT_ID",
  "HEDERA_X402_TURN_BUDGET_HBAR",
];

/** The tools read the environment through a shared payer, so a test sets the environment and resets the payer. */
function configure(env: Record<string, string>) {
  for (const name of ENV_NAMES) delete process.env[name];
  Object.assign(process.env, env);
  resetPayer();
}

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ type: string; text?: string }> }).content ?? [])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");

let svc: MockService;
let client: Client;
let server: McpServer;
const seen: string[] = [];

const url = (path: string) => `${svc.origin}${path}`;

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const text = textOf(result);
  seen.push(text);
  return { isError: result.isError === true, text, json: () => JSON.parse(text) as Record<string, any> };
}

before(async () => {
  svc = await startMockService();
});
after(() => svc.close());

beforeEach(async () => {
  server = new McpServer({ name: "antiphon-test", version: "0.0.0" });
  registerAnalyzeTools(server);
  registerStorageTools(server);
  registerInvokeTools(server);
  client = new Client({ name: "test-client", version: "0.0.0" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
});

afterEach(async () => {
  await client.close();
  await server.close();
  svc.reset();
  configure({});
});

describe("paid tools", () => {
  it("analyze_csv pays on Hedera and returns the analysis with a receipt", async () => {
    configure(HEDERA_ENV);
    svc.route("/analyze", [hbar("20000000", AGENT_B)], {
      reply: { body: JSON.stringify({ success: true, resultCID: "bafyresult", stats: { rows: 3 } }) },
    });

    const out = await call("analyze_csv", { endpoint: url("/analyze"), inputCID: "bafyinput" });

    assert.equal(out.isError, false);
    const body = out.json();
    assert.equal(body.resultCID, "bafyresult");
    assert.deepEqual(body.stats, { rows: 3 });
    assert.deepEqual(body.payment, {
      paid: "0.2 HBAR",
      rail: "hedera",
      network: "hedera:testnet",
      payTo: AGENT_B,
      settlementTx: HEDERA_TX,
      explorer: "https://hashscan.io/testnet/transaction/0.0.3003-1700000000-000000001",
    });
    assert.deepEqual(JSON.parse(svc.paid[0].body), { inputCID: "bafyinput", requirements: "statistical analysis" });
  });

  it("analyze_csv pays on Base Sepolia and links BaseScan", async () => {
    configure(BASE_ENV);
    svc.route("/analyze", [baseUsdc("10000")]);

    const body = (await call("analyze_csv", { endpoint: url("/analyze"), inputCID: "bafyinput", requirements: "outliers" })).json();

    assert.equal(body.payment.rail, "base");
    assert.equal(body.payment.paid, "0.01 USDC");
    assert.equal(body.payment.settlementTx, BASE_TX);
    assert.equal(body.payment.explorer, `https://sepolia.basescan.org/tx/${BASE_TX}`);
    assert.equal(JSON.parse(svc.paid[0].body).requirements, "outliers");
  });

  it("store_file uploads a binary file intact on the paid retry and returns the CID with a receipt", async () => {
    configure(HEDERA_ENV);
    svc.route("/upload", [hbar("200000000", PINATA)], {
      reply: { body: JSON.stringify({ success: true, data: { cid: "bafystored" } }) },
    });
    const file = Buffer.from(Array.from({ length: 1024 }, (_, i) => i % 256)); // every byte value, not valid UTF-8

    const out = await call("store_file", {
      base64Data: file.toString("base64"),
      filename: "blob.bin",
      mimeType: "application/octet-stream",
      endpoint: url("/upload"),
    });

    assert.equal(out.isError, false);
    const body = out.json();
    assert.equal(body.cid, "bafystored");
    assert.equal(body.sizeBytes, 1024);
    assert.equal(body.payment.paid, "2 HBAR");
    assert.equal(body.payment.payTo, PINATA);
    assert.equal(body.payment.settlementTx, HEDERA_TX);
    assert.match(body.payment.explorer, /^https:\/\/hashscan\.io\/testnet\/transaction\//);

    const retry = svc.paid[0];
    assert.match(String(retry.headers["content-type"]), /^multipart\/form-data; boundary=/);
    assert.match(retry.body, /filename="blob\.bin"/);
    assert.ok(retry.raw.includes(file), "the file bytes arrived untouched");
  });

  it("retrieve_file forwards the CID and returns file facts with a receipt", async () => {
    configure(BASE_ENV);
    svc.route("/retrieve", [baseUsdc("5000")], {
      reply: { headers: { "content-type": "text/csv", "x-cid": "bafyretrieved" }, body: "a,b\n1,2\n" },
    });

    const body = (await call("retrieve_file", { cid: "bafy/needs encoding", endpoint: url("/retrieve") })).json();

    assert.equal(svc.paid[0].method, "GET");
    assert.equal(svc.paid[0].url, "/retrieve?cid=bafy%2Fneeds%20encoding");
    assert.equal(body.cid, "bafyretrieved");
    assert.equal(body.contentType, "text/csv");
    assert.equal(body.sizeBytes, 8);
    assert.equal(body.payment.paid, "0.005 USDC");
    assert.equal(body.payment.settlementTx, BASE_TX);
  });

  it("invoke_x402_route returns the service's data and a receipt, for POST and GET", async () => {
    configure(HEDERA_ENV);
    svc.route("/echo", [hbar("10000000", AGENT_B)], { reply: { body: JSON.stringify({ hello: "world" }) } });

    const post = (await call("invoke_x402_route", { endpoint: url("/echo"), method: "POST", body: { q: 1 } })).json();
    assert.equal(post.success, true);
    assert.deepEqual(post.data, { hello: "world" });
    assert.equal(post.payment.paid, "0.1 HBAR");
    assert.equal(svc.paid[0].body, JSON.stringify({ q: 1 }));

    const get = (await call("invoke_x402_route", { endpoint: url("/echo"), method: "GET" })).json();
    assert.equal(get.payment.settlementTx, HEDERA_TX);
    assert.equal(svc.paid[1].method, "GET");
  });

  it("invoke_x402_route returns a free endpoint's data with no payment", async () => {
    configure(HEDERA_ENV);
    const body = (await call("invoke_x402_route", { endpoint: url("/free"), method: "GET" })).json();
    assert.deepEqual(body, { success: true, data: { free: true }, payment: null });
    assert.equal(svc.paid.length, 0);
  });

  it("a Hedera guard refusal that Base survives is reported next to the receipt", async () => {
    configure({ ...HEDERA_ENV, ...BASE_ENV });
    svc.route("/analyze", [hbar("20000000", ROGUE), baseUsdc("10000")]);

    const body = (await call("analyze_csv", { endpoint: url("/analyze"), inputCID: "bafyinput" })).json();

    assert.equal(body.payment.rail, "base");
    assert.match(body.payment.guardNotes.join(" "), new RegExp(`payee ${ROGUE} is not on the allowlist`));
  });
});

describe("refusals and failures", () => {
  it("a refused payment is an error that names the guard and says nothing was spent", async () => {
    configure(HEDERA_ENV);
    svc.route("/analyze", [hbar("20000000", ROGUE)]);

    const out = await call("analyze_csv", { endpoint: url("/analyze"), inputCID: "bafyinput" });

    assert.equal(out.isError, true);
    assert.match(out.text, /^Analysis request failed: Payment refused, nothing was spent\./);
    assert.match(out.text, new RegExp(`Hedera guard: payee ${ROGUE} is not on the allowlist \\(${AGENT_B}, ${PINATA}\\)`));
    assert.equal(svc.paid.length, 0);
  });

  it("an over-cap Base quote is refused through every paid tool", async () => {
    configure(BASE_ENV);
    svc.route("/pricey", [baseUsdc("5000000")]);

    for (const [tool, args] of [
      ["analyze_csv", { endpoint: url("/pricey"), inputCID: "x" }],
      ["store_file", { base64Data: "aGk=", filename: "hi.txt", endpoint: url("/pricey") }],
      ["retrieve_file", { cid: "bafy", endpoint: url("/pricey") }],
      ["invoke_x402_route", { endpoint: url("/pricey") }],
    ] as const) {
      const out = await call(tool, args);
      assert.equal(out.isError, true, tool);
      assert.match(out.text, /Payment refused, nothing was spent\. Spend guard: a quote was over the \$1 per-payment cap/, tool);
    }
    assert.equal(svc.paid.length, 0);
  });

  it("a payment that was signed and then failed says so, so nobody pays twice blind", async () => {
    configure(HEDERA_ENV);
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    svc.settlement("failed");

    const out = await call("analyze_csv", { endpoint: url("/analyze"), inputCID: "bafyinput" });

    assert.equal(out.isError, true);
    assert.match(out.text, /^Analysis request failed \(402\): /);
    assert.match(out.text, /insufficient_funds/);
    assert.match(out.text, /A payment of 0\.2 HBAR to 0\.0\.2002 was signed.*check it before paying again/);
    assert.ok(!/nothing was spent/.test(out.text), "must not claim nothing was spent after signing");
  });

  it("tells a model with no wallet which variables to set", async () => {
    configure({});
    svc.route("/analyze", [hbar("20000000", AGENT_B), baseUsdc("10000")]);

    const out = await call("invoke_x402_route", { endpoint: url("/analyze") });

    assert.equal(out.isError, true);
    assert.match(out.text, /No payment rail is configured/);
    assert.match(out.text, /RACHAX402_PRIVATE_KEY/);
    assert.match(out.text, /HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY/);
  });

  it("refuses a non-http endpoint before requesting anything", async () => {
    configure({ ...HEDERA_ENV, ...BASE_ENV });
    const out = await call("invoke_x402_route", { endpoint: "file:///etc/passwd", method: "GET" });
    assert.equal(out.isError, true);
    assert.match(out.text, /not an http\(s\) URL/);
    assert.equal(svc.unpaidRequests, 0);
  });

  it("stops at the run budget across tool calls", async () => {
    configure({ ...HEDERA_ENV, HEDERA_X402_TURN_BUDGET_HBAR: "3" });
    svc.route("/upload", [hbar("200000000", PINATA)]);
    const args = { base64Data: "aGk=", filename: "hi.txt", endpoint: url("/upload") };

    assert.equal((await call("store_file", args)).isError, false);
    const second = await call("store_file", args);
    assert.equal(second.isError, true);
    assert.match(second.text, /would exceed this run's budget \(1 HBAR left of 3 HBAR\)/);
    assert.equal(svc.paid.length, 1);
  });
});

describe("tool surface", () => {
  it("keeps the same tool names and says in each description which rails it pays on", async () => {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    assert.deepEqual(names, ["analyze_csv", "invoke_x402_route", "retrieve_file", "stage_csv", "store_file"]);
    for (const tool of tools.filter((t) => t.name !== "stage_csv")) {
      assert.match(tool.description ?? "", /HBAR/, tool.name);
      assert.match(tool.description ?? "", /USDC/, tool.name);
      assert.match(tool.description ?? "", /receipt|refused/, tool.name);
    }
  });

  it("never prints a private key, and never leaves loopback", async () => {
    assert.ok(seen.length > 0, "the earlier tests produced output to scan");
    const everything = seen.join("\n");
    assert.ok(!everything.includes(HEDERA_KEY));
    assert.ok(!everything.includes(BASE_KEY) && !everything.includes(BASE_KEY.slice(2)));
    assert.deepEqual(blockedConnections, []);
  });
});
