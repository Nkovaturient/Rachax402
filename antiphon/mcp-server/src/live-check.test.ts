/**
 * Hermetic tests for the live check: its dry run must exercise the real payer against a 402 and then stop,
 * so that running it can never move money. The "live service" here is the local mock.
 *
 * Run: npm test
 */

import "./test-support/hermetic.js";
import { after, afterEach, before, describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { PrivateKey } from "@x402/hedera";
import { generatePrivateKey } from "viem/accounts";
import { BASE_PAYEE, baseUsdc, hbar, startMockService, type MockService } from "./test-support/mock-402.js";
import { applyRail, confirm, dryRun, main, makeUi, parseOptions, renderDry, routesFor, type Options } from "./live-check.js";
import type { Env, PaymentRecord } from "./lib/x402.js";

const AGENT_B = "0.0.2002";
const PINATA = "0.0.2003";
const ROGUE = "0.0.9999";

const bothEnv = (): Env => ({
  HEDERA_ACCOUNT_ID: "0.0.1001",
  HEDERA_PRIVATE_KEY: PrivateKey.generateECDSA().toStringRaw(),
  AGENT_B_HEDERA_ACCOUNT_ID: AGENT_B,
  PINATA_HEDERA_ACCOUNT_ID: PINATA,
  RACHAX402_PRIVATE_KEY: generatePrivateKey(),
});

let svc: MockService;
before(async () => {
  svc = await startMockService();
});
after(() => svc.close());
afterEach(() => svc.reset());

const routes = () => routesFor({ analyzerUrl: svc.origin, storageUrl: svc.origin });

function liveLikeService() {
  svc.route("/analyze", [baseUsdc("10000"), hbar("20000000", AGENT_B)]);
  svc.route("/upload", [baseUsdc("100000"), hbar("200000000", PINATA)]);
  svc.route("/retrieve", [baseUsdc("5000"), hbar("10000000", AGENT_B)]);
}

describe("parseOptions", () => {
  it("defaults to a dry run against the live services", () => {
    const options = parseOptions([]) as Options;
    assert.equal(options.pay, false);
    assert.equal(options.yes, false);
    assert.equal(options.rail, undefined);
    assert.match(options.analyzerUrl, /^https:\/\/rachax402-analyzer-service\.up\.railway\.app$/);
    assert.match(options.storageUrl, /^https:\/\//);
  });

  it("reads every flag and trims trailing slashes", () => {
    const options = parseOptions([
      "--pay", "--yes", "--rail", "base", "--input-cid", "bafyx", "--analyzer-url", "http://a.test/", "--storage-url", "http://b.test//",
    ]) as Options;
    assert.deepEqual(
      { pay: options.pay, yes: options.yes, rail: options.rail, inputCid: options.inputCid, a: options.analyzerUrl, s: options.storageUrl },
      { pay: true, yes: true, rail: "base", inputCid: "bafyx", a: "http://a.test", s: "http://b.test" },
    );
  });

  it("rejects what it does not understand instead of guessing", () => {
    for (const argv of [["--bogus"], ["--rail", "solana"], ["--analyzer-url", "ftp://x"], ["--storage-url", "not a url"]]) {
      assert.ok("error" in (parseOptions(argv) as object), argv.join(" "));
    }
  });
});

describe("applyRail", () => {
  it("keeps Hedera by blanking the Base key, and the reverse", () => {
    const hedera = bothEnv();
    applyRail(hedera, "hedera");
    assert.equal(hedera.RACHAX402_PRIVATE_KEY, "");
    assert.equal(hedera.X402_PREFERRED_RAIL, "hedera");
    assert.ok(hedera.HEDERA_PRIVATE_KEY);

    const base = bothEnv();
    applyRail(base, "base");
    assert.deepEqual([base.HEDERA_ACCOUNT_ID, base.HEDERA_PRIVATE_KEY], ["", ""]);
    assert.equal(base.X402_PREFERRED_RAIL, "base");
    assert.ok(base.RACHAX402_PRIVATE_KEY);
  });

  it("blanks rather than deletes, so the server's dotenv cannot switch the rail back on", () => {
    const env = bothEnv();
    applyRail(env, "hedera");
    assert.ok("RACHAX402_PRIVATE_KEY" in env);
  });

  it("changes nothing without a rail", () => {
    const env = bothEnv();
    const before = { ...env };
    applyRail(env, undefined);
    assert.deepEqual(env, before);
  });
});

describe("dryRun", () => {
  it("runs the real payer on every route and never sends a payment", async () => {
    liveLikeService();
    const results = [];
    for (const route of routes()) results.push(await dryRun(route, bothEnv()));

    assert.deepEqual(results.map((r) => r.kind), ["would-pay", "would-pay", "would-pay"]);
    const paid = results.map((r) => (r.kind === "would-pay" ? r.payment.paid : ""));
    assert.deepEqual(paid, ["0.2 HBAR", "2 HBAR", "0.1 HBAR"], "Hedera first, at the live HBAR prices");

    assert.equal(svc.unpaidRequests, 3, "each route was asked once, unpaid");
    assert.equal(svc.paid.length, 0, "and no signed payment ever reached the service");
  });

  it("shows what the service quoted", async () => {
    liveLikeService();
    const result = await dryRun(routes()[0], bothEnv());
    assert.ok(result.kind === "would-pay");
    assert.deepEqual(result.quotes.map((q) => q.network), ["eip155:84532", "hedera:testnet"]);
  });

  it("follows --rail: Base only pays on Base", async () => {
    liveLikeService();
    const env = bothEnv();
    applyRail(env, "base");
    const result = await dryRun(routes()[0], env);
    assert.ok(result.kind === "would-pay");
    assert.equal(result.payment.rail, "base");
    assert.equal(result.payment.paid, "0.01 USDC");
    assert.equal(svc.paid.length, 0);
  });

  it("reports a guard refusal with the reason, and still sends nothing", async () => {
    svc.route("/analyze", [hbar("20000000", ROGUE)]);
    const result = await dryRun(routes()[0], bothEnv());
    assert.ok(result.kind === "refused");
    assert.match(result.message, /Payment refused, nothing was spent\./);
    assert.match(result.message, new RegExp(`payee ${ROGUE} is not on the allowlist`));
    assert.equal(svc.paid.length, 0);
  });

  it("notices a route that is not a paid route", async () => {
    const [analyze] = routes();
    assert.deepEqual(await dryRun(analyze, bothEnv(), async () => new Response("nope", { status: 404 })), { route: analyze, kind: "not-402", status: 404 });
    assert.equal((await dryRun(analyze, bothEnv())).kind, "free", "the mock answers an unknown path for free");
  });

  it("notices an unreachable service", async () => {
    const [analyze] = routes();
    const result = await dryRun(analyze, bothEnv(), async () => {
      throw new TypeError("fetch failed", { cause: new Error("connect ECONNREFUSED") });
    });
    assert.ok(result.kind === "unreachable");
    assert.match(result.message, /ECONNREFUSED/);
  });
});

describe("renderDry", () => {
  it("prints quotes, the decision and any guard note, in plain text", async () => {
    svc.route("/analyze", [baseUsdc("10000"), hbar("20000000", ROGUE)]);
    const out = renderDry(await dryRun(routes()[0], bothEnv()), makeUi(false)).join("\n");

    assert.match(out, /^✔ analyze\s+POST /);
    assert.match(out, /quoted\s+eip155:84532\s+0\.01 USDC → 0x/);
    assert.match(out, new RegExp(`hedera:testnet\\s+0\\.2 HBAR → ${ROGUE}`));
    assert.match(out, new RegExp(`would pay 0\\.01 USDC → ${BASE_PAYEE} on eip155:84532`));
    assert.match(out, new RegExp(`note\\s+Hedera guard: payee ${ROGUE} is not on the allowlist`));
    assert.ok(!out.includes("\u001b["), "no colour codes without a terminal");
  });

  it("marks a refusal with a cross", async () => {
    svc.route("/analyze", [hbar("20000000", ROGUE)]);
    const out = renderDry(await dryRun(routes()[0], bothEnv())).join("\n");
    assert.match(out, /^✖ analyze/);
    assert.match(out, /Payment refused, nothing was spent/);
  });
});

describe("confirm", () => {
  const payment = { paid: "0.2 HBAR", payTo: AGENT_B, network: "hedera:testnet" } as PaymentRecord;

  /** Runs `body` with console.log captured and stdin pretending to be (or not be) a terminal. */
  async function withTerminal<T>(isTTY: boolean, body: (printed: string[]) => Promise<T>): Promise<T> {
    const printed: string[] = [];
    const log = mock.method(console, "log", (...args: unknown[]) => void printed.push(args.join(" ")));
    const original = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
    Object.defineProperty(process.stdin, "isTTY", { value: isTTY, configurable: true });
    try {
      return await body(printed);
    } finally {
      if (original) Object.defineProperty(process.stdin, "isTTY", original);
      else delete (process.stdin as { isTTY?: boolean }).isTTY;
      log.mock.restore();
    }
  }

  it("pays without asking when --yes is given, and says what it is paying", async () => {
    await withTerminal(false, async (printed) => {
      assert.equal(await confirm(payment, { yes: true }), true);
      assert.match(printed.join("\n"), /Paying 0\.2 HBAR to 0\.0\.2002 on hedera:testnet/);
    });
  });

  it("will not pay with no terminal and no --yes, and says how to proceed", async () => {
    await withTerminal(false, async (printed) => {
      assert.equal(await confirm(payment, { yes: false }), false);
      assert.match(printed.join("\n"), /no terminal to confirm 0\.2 HBAR to 0\.0\.2002.*Re-run with --yes/);
    });
  });
});

describe("main", () => {
  it("prints usage for --help and exits 0", async () => {
    const log = mock.method(console, "log", () => undefined);
    try {
      assert.equal(await main(["--help"]), 0);
      assert.match(String(log.mock.calls[0].arguments[0]), /Usage: npm run live-check/);
    } finally {
      log.mock.restore();
    }
  });

  it("exits 2 with usage on a bad flag, before touching any environment", async () => {
    const error = mock.method(console, "error", () => undefined);
    try {
      assert.equal(await main(["--rail", "solana"]), 2);
      assert.match(String(error.mock.calls[0].arguments[0]), /--rail must be "hedera" or "base"/);
    } finally {
      error.mock.restore();
    }
  });
});
