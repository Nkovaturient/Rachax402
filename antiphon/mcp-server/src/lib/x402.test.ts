/**
 * Hermetic tests for the MCP server's x402 v2 payer. A local mock service plays the paid service (402 with
 * a PAYMENT-REQUIRED header, then 200 with a PAYMENT-RESPONSE receipt) and the real @x402/evm and
 * @x402/hedera schemes sign with throwaway keys. Every non-loopback socket is blocked, so nothing is spent.
 *
 * Run: npm test
 */

import "../test-support/hermetic.js";
import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import net, { type AddressInfo } from "node:net";
import { ExactHederaScheme, PrivateKey, inspectHederaTransaction } from "@x402/hedera";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { blockedConnections } from "../test-support/hermetic.js";
import {
  BASE_PAYEE,
  BASE_TX,
  BASE_USDC,
  HEDERA_TX,
  baseUsdc,
  hbar,
  htsUsdc,
  startMockService,
  type MockService,
} from "../test-support/mock-402.js";
import { loadBaseConfig } from "./x402-base.js";
import { hashScanTxUrl, loadHederaConfig } from "./x402-hedera.js";
import { createPayer, describeFailure, paymentSummary, type Env, type FailedOutcome, type SuccessOutcome } from "./x402.js";

const AGENT_B = "0.0.2002";
const PINATA = "0.0.2003";
const ROGUE = "0.0.9999";
const HEDERA_KEY = PrivateKey.generateECDSA().toStringRaw();
const BASE_KEY = generatePrivateKey();
const BASE_ADDRESS = privateKeyToAccount(BASE_KEY).address;

const hederaEnv = (extra: Env = {}): Env => ({
  HEDERA_ACCOUNT_ID: "0.0.1001",
  HEDERA_PRIVATE_KEY: HEDERA_KEY,
  AGENT_B_HEDERA_ACCOUNT_ID: AGENT_B,
  PINATA_HEDERA_ACCOUNT_ID: PINATA,
  ...extra,
});
const baseEnv = (extra: Env = {}): Env => ({ RACHAX402_PRIVATE_KEY: BASE_KEY, ...extra });
const bothEnv = (extra: Env = {}): Env => ({ ...hederaEnv(), ...baseEnv(), ...extra });

let svc: MockService;
const url = (path: string) => `${svc.origin}${path}`;
const refusedWith = (out: Awaited<ReturnType<ReturnType<typeof createPayer>["paidFetch"]>>, pattern: RegExp) => {
  assert.ok(!out.ok, "expected a refusal");
  assert.ok(out.refused, "expected refused: true");
  assert.equal(out.payment, null, "nothing may be signed");
  assert.match(describeFailure(out), pattern);
  assert.match(describeFailure(out), /nothing was spent/);
};

before(async () => {
  svc = await startMockService();
});
after(() => svc.close());
afterEach(() => svc.reset());

// ── configuration ────────────────────────────────────────────────────────────

describe("loadHederaConfig", () => {
  it("is opt-in: off unless both HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY are set", () => {
    for (const [env, reason] of [
      [{}, /HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY not set/],
      [{ HEDERA_ACCOUNT_ID: "0.0.1001" }, /HEDERA_PRIVATE_KEY not set/],
      [{ HEDERA_PRIVATE_KEY: HEDERA_KEY }, /HEDERA_ACCOUNT_ID not set/],
    ] as const) {
      const setup = loadHederaConfig(env);
      assert.equal(setup.state, "off");
      assert.ok(setup.state === "off");
      assert.match(setup.reason, reason);
    }
  });

  it("defaults to AgentB and Pinata as payees with a 5 HBAR cap and budget", () => {
    const setup = loadHederaConfig(hederaEnv());
    assert.ok(setup.state === "ready");
    assert.deepEqual([...setup.config.allowedPayees].sort(), [AGENT_B, PINATA]);
    assert.equal(setup.config.maxPerPayment, 500_000_000n);
    assert.equal(setup.config.runBudget, 500_000_000n);
  });

  it("honours HEDERA_X402_ALLOWED_PAYEES (checksum suffixes allowed) and the HBAR limits", () => {
    const setup = loadHederaConfig(
      hederaEnv({ HEDERA_X402_ALLOWED_PAYEES: "0.0.555-abcde, 0.0.666", HEDERA_X402_MAX_HBAR: "1.5", HEDERA_X402_TURN_BUDGET_HBAR: "3" }),
    );
    assert.ok(setup.state === "ready");
    assert.deepEqual([...setup.config.allowedPayees].sort(), ["0.0.555", "0.0.666"]);
    assert.equal(setup.config.maxPerPayment, 150_000_000n);
    assert.equal(setup.config.runBudget, 300_000_000n);
  });

  it("fails closed, with a reason, when an opted-in rail is misconfigured", () => {
    for (const [patch, pattern] of [
      [{ HEDERA_ACCOUNT_ID: "not-an-id" }, /not a Hedera account id/],
      [{ HEDERA_PRIVATE_KEY: "zz" }, /could not be parsed/],
      [{ HEDERA_NETWORK: "mainnet" }, /Hedera Testnet only/],
      [{ AGENT_B_HEDERA_ACCOUNT_ID: "", PINATA_HEDERA_ACCOUNT_ID: "" }, /no payee is allowed/],
      [{ HEDERA_X402_ALLOWED_PAYEES: "0xabc" }, /not a Hedera account id/],
      [{ HEDERA_X402_MAX_HBAR: "-1" }, /HEDERA_X402_MAX_HBAR must be a positive/],
      [{ HEDERA_X402_MAX_HBAR: "0.000000001" }, /HEDERA_X402_MAX_HBAR must be a positive/],
      [{ HEDERA_X402_TURN_BUDGET_HBAR: "abc" }, /HEDERA_X402_TURN_BUDGET_HBAR must be a positive/],
    ] as const) {
      const setup = loadHederaConfig(hederaEnv(patch));
      assert.ok(setup.state === "invalid", JSON.stringify(patch));
      assert.match(setup.reason, pattern);
      assert.ok(!setup.reason.includes(HEDERA_KEY), "the reason must never echo the key");
    }
  });
});

describe("loadBaseConfig", () => {
  it("is off without a key and never echoes a bad one", () => {
    const off = loadBaseConfig({});
    assert.ok(off.state === "off");
    assert.match(off.reason, /RACHAX402_PRIVATE_KEY is not set/);

    const bad = loadBaseConfig({ RACHAX402_PRIVATE_KEY: "0x1234" });
    assert.ok(bad.state === "invalid");
    assert.ok(!bad.reason.includes("1234"));
  });

  it("derives the payer address, with or without the 0x prefix", () => {
    for (const key of [BASE_KEY, BASE_KEY.slice(2)]) {
      const setup = loadBaseConfig({ RACHAX402_PRIVATE_KEY: key });
      assert.ok(setup.state === "ready");
      assert.equal(setup.config.address, BASE_ADDRESS);
    }
  });

  it("is pinned to Base Sepolia: any other X402_NETWORK disables the rail", () => {
    assert.ok(loadBaseConfig(baseEnv({ X402_NETWORK: "eip155:84532" })).state === "ready");
    for (const network of ["eip155:8453", "eip155:1", "base-sepolia"]) {
      const setup = loadBaseConfig(baseEnv({ X402_NETWORK: network }));
      assert.ok(setup.state === "invalid", network);
      assert.match(setup.reason, /Base Sepolia/);
    }
  });
});

describe("createPayer().policy()", () => {
  it("shows each rail's limits but never a key", () => {
    const policy = createPayer({ env: bothEnv({ HEDERA_X402_MAX_HBAR: "1.5" }) }).policy();
    const [hedera, base] = policy.rails;
    assert.ok(hedera.state === "ready" && hedera.rail === "hedera");
    assert.equal(hedera.maxPerPaymentHbar, 1.5);
    assert.equal(hedera.runBudgetHbar, 5);
    assert.ok(base.state === "ready" && base.rail === "base");
    assert.equal(base.payer, BASE_ADDRESS);
    assert.equal(base.maxPerPaymentUsd, "$1");
    const text = JSON.stringify(policy);
    assert.ok(!text.includes(HEDERA_KEY) && !text.includes(BASE_KEY));
  });

  it("goes Hedera first by default, and X402_PREFERRED_RAIL=base flips it", () => {
    assert.equal(createPayer({ env: bothEnv() }).policy().preferredRail, "hedera");
    assert.equal(createPayer({ env: bothEnv({ X402_PREFERRED_RAIL: "BASE" }) }).policy().preferredRail, "base");
  });

  it("says why a rail is off", () => {
    const rails = createPayer({ env: {} }).policy().rails;
    assert.ok(rails.every((r) => r.state === "off"));
  });
});

// ── Hedera ───────────────────────────────────────────────────────────────────

describe("paying on Hedera", () => {
  it("pays an allowlisted payee in HBAR and returns the settlement transaction and a HashScan link", async () => {
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"), { method: "POST", body: "{}" });

    assert.ok(out.ok);
    assert.deepEqual(await out.response.json(), { result: "ok" });
    assert.equal(out.payment?.rail, "hedera");
    assert.equal(out.payment?.paid, "0.2 HBAR");
    assert.equal(out.payment?.payTo, AGENT_B);
    assert.equal(out.payment?.payer, "0.0.1001");
    assert.equal(out.payment?.settlementTx, HEDERA_TX);
    assert.equal(out.payment?.explorer, "https://hashscan.io/testnet/transaction/0.0.3003-1700000000-000000001");

    assert.equal(svc.unpaidRequests, 1);
    assert.equal(svc.paid.length, 1);
    assert.equal(svc.paid[0].network, "hedera:testnet");
    assert.ok(svc.paid[0].headers["payment-signature"], "v2 sends PAYMENT-SIGNATURE");
    assert.equal(svc.paid[0].headers["x-payment"], undefined, "and never the v1 X-PAYMENT header");
  });

  it("signs a transaction that moves exactly the quoted HBAR from the payer to the allowlisted payee", async () => {
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));

    const signed = svc.paid[0].payload.payload as { transaction: string };
    const tx = inspectHederaTransaction(signed.transaction);
    assert.equal(tx.hasNonTransferOperations, false);
    assert.deepEqual(Object.keys(tx.tokenTransfers), []);
    const net = new Map(tx.hbarTransfers.map((t) => [t.accountId, BigInt(t.amount)]));
    assert.equal(net.get(AGENT_B), 20_000_000n);
    assert.equal(net.get("0.0.1001"), -20_000_000n);
  });

  it("prefers native HBAR over HTS USDC and Base USDC when only Hedera is configured", async () => {
    svc.route("/analyze", [baseUsdc("10000"), htsUsdc("10000", AGENT_B), hbar("20000000", AGENT_B)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.asset, "0.0.0");
  });

  it("guard: never pays in HTS USDC, even when it is the only Hedera quote", async () => {
    svc.route("/analyze", [htsUsdc("10000", AGENT_B)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));
    refusedWith(out, /no native HBAR option/);
    assert.equal(svc.paid.length, 0);
  });

  it("guard: refuses a payee that is not on the allowlist and signs nothing", async () => {
    svc.route("/rogue", [hbar("20000000", ROGUE)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/rogue"));
    refusedWith(out, new RegExp(`payee ${ROGUE} is not on the allowlist \\(${AGENT_B}, ${PINATA}\\)`));
    assert.equal(svc.paid.length, 0);
  });

  it("guard: accepts a payee quoted in checksum form", async () => {
    svc.route("/analyze", [hbar("20000000", `${AGENT_B}-abcde`)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.payTo, AGENT_B);
  });

  it("guard: refuses an amount over the per-payment cap", async () => {
    svc.route("/pricey", [hbar("600000000", AGENT_B)]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/pricey"));
    refusedWith(out, /6 HBAR is over the per-payment cap of 5 HBAR/);
    assert.equal(svc.paid.length, 0);
  });

  it("guard: refuses an unreadable amount", async () => {
    svc.route("/odd", [hbar("two hundred", AGENT_B)]);
    refusedWith(await createPayer({ env: hederaEnv() }).paidFetch(url("/odd")), /unreadable amount/);
  });

  it("guard: pays the cap exactly, not a unit more", async () => {
    // A roomy budget, so only the per-payment cap can refuse.
    svc.route("/edge", [hbar("200000000", AGENT_B)]);
    svc.route("/over", [hbar("200000001", AGENT_B)]);
    const env = hederaEnv({ HEDERA_X402_MAX_HBAR: "2", HEDERA_X402_TURN_BUDGET_HBAR: "10" });

    assert.ok((await createPayer({ env }).paidFetch(url("/edge"))).ok);
    refusedWith(await createPayer({ env }).paidFetch(url("/over")), /is over the per-payment cap of 2 HBAR/);
  });

  it("guard: never signs for Hedera mainnet", async () => {
    svc.route("/analyze", [{ ...hbar("20000000", AGENT_B), network: "hedera:mainnet" }]);
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));
    refusedWith(out, /quoted hedera:mainnet; this server pays native HBAR on Hedera Testnet only/);
    assert.equal(svc.paid.length, 0);
  });

  it("guard: stops paying once the run budget is spent", async () => {
    svc.route("/upload", [hbar("200000000", PINATA)]);
    const payer = createPayer({ env: hederaEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "3" }) });

    assert.ok((await payer.paidFetch(url("/upload"))).ok);
    const second = await payer.paidFetch(url("/upload"));
    refusedWith(second, /would exceed this run's budget \(1 HBAR left of 3 HBAR\)/);
    assert.equal(svc.paid.length, 1);
  });

  it("guard: parallel calls cannot overshoot the run budget", async () => {
    svc.route("/upload", [hbar("200000000", PINATA)]);
    const payer = createPayer({ env: hederaEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "5" }) });

    const results = await Promise.all([1, 2, 3, 4].map(() => payer.paidFetch(url("/upload"))));
    assert.equal(results.filter((r) => r.ok).length, 2, "5 HBAR buys two 2 HBAR payments, not four");
    assert.equal(svc.paid.length, 2);
    for (const refused of results.filter((r): r is FailedOutcome => !r.ok)) {
      assert.ok(refused.refused);
      assert.match(describeFailure(refused), /would exceed this run's budget/);
    }
  });

  it("guard: parallel calls cannot overshoot the run budget even when signing is slow", async () => {
    const realCreate = ExactHederaScheme.prototype.createPaymentPayload;
    // A slow signer (an HSM, a prompt) lets every call reach the budget check before any call has signed.
    ExactHederaScheme.prototype.createPaymentPayload = async function (this: ExactHederaScheme, ...args: Parameters<typeof realCreate>) {
      await new Promise((resolve) => setTimeout(resolve, 25));
      return realCreate.apply(this, args);
    };
    try {
      svc.route("/upload", [hbar("200000000", PINATA)]);
      const payer = createPayer({ env: hederaEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "5" }) });

      const results = await Promise.all([1, 2, 3, 4].map(() => payer.paidFetch(url("/upload"))));
      assert.equal(results.filter((r) => r.ok).length, 2);
      assert.equal(svc.paid.length, 2);
    } finally {
      ExactHederaScheme.prototype.createPaymentPayload = realCreate;
    }
  });

  it("a refused quote does not eat the budget", async () => {
    svc.route("/rogue", [hbar("200000000", ROGUE)]);
    svc.route("/upload", [hbar("200000000", PINATA)]);
    const payer = createPayer({ env: hederaEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "2" }) });

    assert.ok(!(await payer.paidFetch(url("/rogue"))).ok);
    assert.ok((await payer.paidFetch(url("/upload"))).ok, "the full 2 HBAR is still there");
  });

  it("a signer that fails gives the reserved budget back", async () => {
    // No feePayer in `extra`: the Hedera scheme cannot build the transaction and throws before signing.
    svc.route("/broken", [{ ...hbar("200000000", PINATA), extra: {} }]);
    svc.route("/upload", [hbar("200000000", PINATA)]);
    const payer = createPayer({ env: hederaEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "2" }) });

    const broken = await payer.paidFetch(url("/broken"));
    assert.ok(!broken.ok);
    assert.equal(broken.payment, null);
    assert.ok((await payer.paidFetch(url("/upload"))).ok, "the reservation was released");
  });
});

// ── Base ─────────────────────────────────────────────────────────────────────

describe("paying on Base Sepolia", () => {
  it("pays USDC through Permit2 and returns the settlement transaction and a BaseScan link", async () => {
    svc.route("/analyze", [baseUsdc("10000")]);
    const out = await createPayer({ env: baseEnv() }).paidFetch(url("/analyze"), { method: "POST", body: "{}" });

    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "base");
    assert.equal(out.payment?.paid, "0.01 USDC");
    assert.equal(out.payment?.payer, BASE_ADDRESS);
    assert.equal(out.payment?.payTo, BASE_PAYEE);
    assert.equal(out.payment?.settlementTx, BASE_TX);
    assert.equal(out.payment?.explorer, `https://sepolia.basescan.org/tx/${BASE_TX}`);

    assert.equal(svc.paid[0].network, "eip155:84532");
    assert.ok(svc.paid[0].headers["payment-signature"]);
    const inner = svc.paid[0].payload.payload as {
      signature: string;
      permit2Authorization: { from: string; permitted: { token: string; amount: string }; witness: { to: string } };
    };
    assert.match(inner.signature, /^0x[0-9a-f]{130}$/i);
    assert.equal(inner.permit2Authorization.from, BASE_ADDRESS);
    assert.equal(inner.permit2Authorization.permitted.token, BASE_USDC);
    assert.equal(inner.permit2Authorization.permitted.amount, "10000");
    assert.equal(inner.permit2Authorization.witness.to, BASE_PAYEE);
  });

  it("guard: never signs on another network, even for USDC under the cap", async () => {
    // Each quote names that network's real USDC, so only the network pin stands between the quote and a signature.
    const usdcOn: Record<string, string> = {
      "eip155:8453": "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // Base mainnet
      "eip155:1": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", // Ethereum mainnet
      "eip155:137": "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", // Polygon
    };
    for (const [network, asset] of Object.entries(usdcOn)) {
      svc.route("/analyze", [baseUsdc("10000", network, asset)]);
      const out = await createPayer({ env: baseEnv() }).paidFetch(url("/analyze"));
      refusedWith(out, new RegExp(`quoted ${network}; this server pays USDC on Base Sepolia only`));
    }
    assert.equal(svc.paid.length, 0);
  });

  it("guard: refuses a quote over the $1 per-payment cap", async () => {
    svc.route("/pricey", [baseUsdc("5000000")]);
    refusedWith(await createPayer({ env: baseEnv() }).paidFetch(url("/pricey")), /over the \$1 per-payment cap/);
    assert.equal(svc.paid.length, 0);
  });

  it("guard: pays the cap exactly, not a unit more", async () => {
    svc.route("/edge", [baseUsdc("1000000")]);
    svc.route("/over", [baseUsdc("1000001")]);
    assert.ok((await createPayer({ env: baseEnv() }).paidFetch(url("/edge"))).ok);
    assert.ok(!(await createPayer({ env: baseEnv() }).paidFetch(url("/over"))).ok);
  });

  it("guard: refuses a token that is not recognised USDC", async () => {
    svc.route("/scam", [baseUsdc("10000", "eip155:84532", "0x00000000000000000000000000000000deadbeef")]);
    refusedWith(await createPayer({ env: baseEnv() }).paidFetch(url("/scam")), /asset this server does not pay with/);
    assert.equal(svc.paid.length, 0);
  });

  it("guard: x402 v1 is not supported, and a v1 service gets nothing signed", async () => {
    svc.route("/legacy", [], { v1: true });
    refusedWith(await createPayer({ env: bothEnv() }).paidFetch(url("/legacy")), /speaks x402 v1; this server pays x402 v2 only/);
    assert.equal(svc.paid.length, 0);
  });
});

// ── both rails ───────────────────────────────────────────────────────────────

describe("with both rails configured", () => {
  const quotes = () => [baseUsdc("10000"), hbar("20000000", AGENT_B)];

  it("goes Hedera first when the service quotes both", async () => {
    svc.route("/analyze", quotes());
    const out = await createPayer({ env: bothEnv() }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "hedera");
  });

  it("X402_PREFERRED_RAIL=base puts Base first", async () => {
    svc.route("/analyze", quotes());
    const out = await createPayer({ env: bothEnv({ X402_PREFERRED_RAIL: "base" }) }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "base");
  });

  it("a bad X402_PREFERRED_RAIL refuses to pay rather than guess", async () => {
    svc.route("/analyze", quotes());
    refusedWith(await createPayer({ env: bothEnv({ X402_PREFERRED_RAIL: "solana" }) }).paidFetch(url("/analyze")), /X402_PREFERRED_RAIL must be/);
    assert.equal(svc.paid.length, 0);
  });

  it("uses the only rail the service quotes, whichever is preferred", async () => {
    svc.route("/base-only", [baseUsdc("10000")]);
    svc.route("/hedera-only", [hbar("20000000", AGENT_B)]);
    assert.equal((await createPayer({ env: bothEnv() }).paidFetch(url("/base-only")) as SuccessOutcome).payment?.rail, "base");
    assert.equal((await createPayer({ env: bothEnv({ X402_PREFERRED_RAIL: "base" }) }).paidFetch(url("/hedera-only")) as SuccessOutcome).payment?.rail, "hedera");
  });

  it("pays on the one configured rail when the service quotes both", async () => {
    svc.route("/analyze", quotes());
    assert.equal((await createPayer({ env: baseEnv() }).paidFetch(url("/analyze")) as SuccessOutcome).payment?.rail, "base");
    assert.equal((await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze")) as SuccessOutcome).payment?.rail, "hedera");
  });

  it("a Hedera guard refusal never blocks Base, and the receipt says what was refused", async () => {
    svc.route("/analyze", [baseUsdc("10000"), hbar("20000000", ROGUE)]);
    const out = await createPayer({ env: bothEnv() }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "base");
    assert.match(out.notes.join(" "), new RegExp(`payee ${ROGUE} is not on the allowlist`));
    assert.deepEqual(paymentSummary(out)?.guardNotes, out.notes);
  });

  it("an exhausted Hedera budget does not block Base", async () => {
    svc.route("/analyze", [hbar("200000000", AGENT_B), baseUsdc("10000")]);
    const out = await createPayer({ env: bothEnv({ HEDERA_X402_TURN_BUDGET_HBAR: "1" }) }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "base");
    assert.match(out.notes.join(" "), /would exceed this run's budget \(1 HBAR left of 1 HBAR\)/);
  });

  it("a Base refusal never blocks Hedera", async () => {
    svc.route("/analyze", [baseUsdc("5000000"), hbar("20000000", AGENT_B)]);
    const out = await createPayer({ env: bothEnv({ X402_PREFERRED_RAIL: "base" }) }).paidFetch(url("/analyze"));
    assert.ok(out.ok);
    assert.equal(out.payment?.rail, "hedera");
  });

  it("says plainly that nothing can pay when no rail is configured", async () => {
    svc.route("/analyze", quotes());
    const out = await createPayer({ env: {} }).paidFetch(url("/analyze"));
    refusedWith(out, /No payment rail is configured/);
    refusedWith(out, /RACHAX402_PRIVATE_KEY/);
    refusedWith(out, /HEDERA_ACCOUNT_ID/);
  });

  it("names the networks it saw when none of them is payable", async () => {
    svc.route("/hedera-only", [hbar("20000000", AGENT_B)]);
    refusedWith(await createPayer({ env: baseEnv() }).paidFetch(url("/hedera-only")), /quoted hedera:testnet; this server pays USDC on Base Sepolia only/);
  });
});

// ── requests ─────────────────────────────────────────────────────────────────

describe("request handling", () => {
  it("passes a free endpoint straight through, with no payment", async () => {
    const out = await createPayer({ env: bothEnv() }).paidFetch(url("/free"));
    assert.ok(out.ok);
    assert.equal(out.payment, null);
    assert.equal(paymentSummary(out), null);
    assert.equal(svc.paid.length, 0);
  });

  it("reports a failed settlement, warns that a payment was signed, and does not retry it", async () => {
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    svc.settlement("failed");
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"));

    assert.ok(!out.ok);
    assert.equal(out.refused, false);
    assert.equal(out.status, 402);
    assert.equal(out.payment?.paid, "0.2 HBAR");
    assert.match(describeFailure(out), /insufficient_funds/);
    assert.match(describeFailure(out), /A payment of 0\.2 HBAR to 0\.0\.2002 was signed.*check it before paying again/);
    assert.equal(svc.paid.length, 1, "a failed settlement is never retried");
  });

  it("a connection dropped after signing reports that failure and the signed payment, not a guard's note", async () => {
    svc.route("/analyze", [hbar("20000000", ROGUE), baseUsdc("10000")]); // the payee guard refuses Hedera; Base is signed
    svc.settlement("drop");
    const out = await createPayer({ env: bothEnv() }).paidFetch(url("/analyze"), { method: "POST", body: "{}" });

    assert.ok(!out.ok);
    assert.equal(out.refused, false);
    assert.equal(out.payment?.rail, "base");
    assert.match(out.error, /fetch failed/);
    assert.ok(!/allowlist/.test(out.error), "a guard's note about the other quote must not stand in for the real error");
    assert.match(describeFailure(out), /A payment of 0\.01 USDC .* was signed.*check it before paying again/);
  });

  it("keeps each call's notes and payment to itself", async () => {
    svc.route("/rogue", [hbar("20000000", ROGUE)]);
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    const payer = createPayer({ env: hederaEnv() });

    assert.ok(!(await payer.paidFetch(url("/rogue"))).ok);
    const paid = await payer.paidFetch(url("/analyze"));
    assert.ok(paid.ok);
    assert.deepEqual(paid.notes, [], "the earlier refusal's note does not follow into this call");

    const free = await payer.paidFetch(url("/free"));
    assert.ok(free.ok);
    assert.equal(free.payment, null, "the earlier payment does not follow into this call");
    assert.deepEqual(free.notes, []);
  });

  it("reports an upstream error after payment, with the payment named", async () => {
    svc.route("/analyze", [baseUsdc("10000")]);
    svc.settlement("server-error");
    const out = await createPayer({ env: baseEnv() }).paidFetch(url("/analyze"));
    assert.ok(!out.ok);
    assert.equal(out.status, 500);
    assert.match(describeFailure(out), /upstream exploded/);
    assert.match(describeFailure(out), /A payment of 0\.01 USDC .* was signed/);
  });

  for (const [rail, env, offer] of [
    ["Hedera", hederaEnv(), hbar("200000000", PINATA)],
    ["Base", baseEnv(), baseUsdc("100000")],
  ] as const) {
    it(`delivers a multipart upload intact on the paid retry (${rail})`, async () => {
      svc.route("/upload", [offer]);
      const csv = `a,b\n${"1,2\n".repeat(60_000)}`; // ~240 KB: big enough to stream, small enough to assert on
      const form = new FormData();
      form.append("file", new File([csv], "data.csv", { type: "text/csv" }));

      const out = await createPayer({ env }).paidFetch(url("/upload"), { method: "POST", body: form });

      assert.ok(out.ok);
      assert.equal(svc.paid.length, 1);
      const retry = svc.paid[0];
      assert.match(String(retry.headers["content-type"]), /^multipart\/form-data; boundary=/);
      assert.match(retry.body, /filename="data\.csv"/);
      assert.ok(retry.body.includes(csv), "the whole file arrived on the paid retry");
    });
  }

  it("delivers a JSON body intact on the paid retry", async () => {
    svc.route("/analyze", [hbar("20000000", AGENT_B)]);
    const body = JSON.stringify({ inputCID: "bafyinput", requirements: "stats" });
    const out = await createPayer({ env: hederaEnv() }).paidFetch(url("/analyze"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    });
    assert.ok(out.ok);
    assert.equal(svc.paid[0].body, body);
    assert.equal(svc.paid[0].headers["content-type"], "application/json");
  });

  it("rejects non-http URLs and malformed ones before requesting anything", async () => {
    for (const bad of ["file:///etc/passwd", "ftp://example.com/x", "not a url"]) {
      refusedWith(await createPayer({ env: bothEnv() }).paidFetch(bad), /not an http\(s\) URL/);
    }
    assert.equal(svc.unpaidRequests, 0);
  });

  it("reports an unreachable service as a failure, not a refusal", async () => {
    const probe = net.createServer();
    await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise((resolve) => probe.close(resolve)); // nothing listens on that port now

    const out = await createPayer({ env: bothEnv() }).paidFetch(`http://127.0.0.1:${port}/analyze`);
    assert.ok(!out.ok);
    assert.equal(out.refused, false);
    assert.equal(out.payment, null);
    assert.match(out.error, /ECONNREFUSED/, "says why, not just `fetch failed`");
  });

  it("never puts a key in a failure or a receipt", async () => {
    svc.route("/rogue", [hbar("20000000", ROGUE)]);
    svc.route("/analyze", [baseUsdc("10000")]);
    const refused = await createPayer({ env: bothEnv() }).paidFetch(url("/rogue"));
    const paid = await createPayer({ env: bothEnv() }).paidFetch(url("/analyze"));
    const text = JSON.stringify([!refused.ok && describeFailure(refused), paid.ok && paymentSummary(paid)]);
    assert.ok(!text.includes(HEDERA_KEY) && !text.includes(BASE_KEY) && !text.includes(BASE_KEY.slice(2)));
  });
});

describe("hashScanTxUrl", () => {
  it("uses HashScan's hyphen form for transaction ids and encodes anything else", () => {
    assert.equal(hashScanTxUrl("0.0.3003@1700000000.000000001"), "https://hashscan.io/testnet/transaction/0.0.3003-1700000000-000000001");
    assert.equal(hashScanTxUrl("0xabc def"), "https://hashscan.io/testnet/transaction/0xabc%20def");
  });
});

describe("hermetic guard", () => {
  it("opened no connection beyond loopback and cleared every credential", () => {
    assert.deepEqual(blockedConnections, []);
    assert.equal(process.env.RACHAX402_PRIVATE_KEY, undefined);
    assert.equal(process.env.HEDERA_PRIVATE_KEY, undefined);
  });

  it("really blocks a remote host", async () => {
    await assert.rejects(fetch("http://203.0.113.9/"), /fetch failed/);
    assert.deepEqual(blockedConnections.splice(0), ["203.0.113.9"]);
  });
});
