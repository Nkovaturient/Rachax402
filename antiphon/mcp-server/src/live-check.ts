#!/usr/bin/env node
/**
 * One-command live check for the MCP server's x402 payer.
 *
 *   npm run live-check                   dry run: real 402s from the live services, real guards, real signing.
 *                                        The signed retry is stopped inside this process: nothing is sent, nothing is spent.
 *   npm run live-check -- --pay          then pay for ONE analysis through the real MCP server (asks first).
 *   npm run live-check -- --rail base    use one rail only (hedera | base).
 *
 * Reads the same .env as the server. Prints addresses and amounts, never keys.
 */

import { realpathSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport, getDefaultEnvironment } from "@modelcontextprotocol/sdk/client/stdio.js";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import type { Network } from "@x402/fetch";
import { createPayer, describeFailure, formatPolicy, type Env, type PaymentRecord, type Rail } from "./lib/x402.js";
import { PACKAGE_ENV_FILE, loadDotEnv } from "./lib/env.js";
import { ANALYZER_SERVICE_URL, STORAGE_SERVICE_URL } from "./lib/services.js";
import { formatBaseAmount } from "./lib/x402-base.js";
import { HBAR_ASSET, formatHbar } from "./lib/x402-hedera.js";

const __dirname = dirname(fileURLToPath(import.meta.url));

/** A well-formed placeholder: an unpaid request is answered with a 402 before the service reads it. */
const SAMPLE_CID = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi";
const SAMPLE_CSV = "name,score\nada,9\nlin,7\nmoe,8\n";

const HELP = `Usage: npm run live-check -- [options]

  (no options)         dry run: real 402s, real guards and signing; the paid retry never leaves this machine
  --pay                then pay for ONE analysis through the MCP server (asks first)
  --yes                skip the prompt (needed when there is no terminal)
  --rail <name>        hedera | base: use that rail only
  --input-cid <cid>    analyze this CID instead of staging a sample CSV (no Pinata needed)
  --analyzer-url <u>   default ${ANALYZER_SERVICE_URL}
  --storage-url <u>    default ${STORAGE_SERVICE_URL}`;

// ── options ──────────────────────────────────────────────────────────────────

export type Options = {
  pay: boolean;
  yes: boolean;
  help: boolean;
  rail?: Rail;
  inputCid?: string;
  analyzerUrl: string;
  storageUrl: string;
};

const trimSlash = (url: string) => url.replace(/\/+$/, "");

export function parseOptions(argv: string[]): Options | { error: string } {
  try {
    const { values } = parseArgs({
      args: argv,
      strict: true,
      options: {
        pay: { type: "boolean" },
        yes: { type: "boolean" },
        help: { type: "boolean", short: "h" },
        rail: { type: "string" },
        "input-cid": { type: "string" },
        "analyzer-url": { type: "string" },
        "storage-url": { type: "string" },
      },
    });
    if (values.rail !== undefined && values.rail !== "hedera" && values.rail !== "base") {
      return { error: `--rail must be "hedera" or "base" (got "${values.rail}").` };
    }
    for (const [flag, url] of [["--analyzer-url", values["analyzer-url"]], ["--storage-url", values["storage-url"]]] as const) {
      if (url !== undefined && !/^https?:\/\/\S+$/.test(url)) return { error: `${flag} must be an http(s) URL (got "${url}").` };
    }
    return {
      pay: values.pay ?? false,
      yes: values.yes ?? false,
      help: values.help ?? false,
      rail: values.rail,
      inputCid: values["input-cid"],
      analyzerUrl: trimSlash(values["analyzer-url"] ?? ANALYZER_SERVICE_URL),
      storageUrl: trimSlash(values["storage-url"] ?? STORAGE_SERVICE_URL),
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/**
 * Keeps one rail by blanking the other's credentials. Blank, not deleted: the MCP server reads .env again,
 * and dotenv only fills variables that are absent.
 */
export function applyRail(env: Env, rail?: Rail): void {
  if (!rail) return;
  env.X402_PREFERRED_RAIL = rail;
  if (rail === "hedera") {
    env.RACHAX402_PRIVATE_KEY = "";
  } else {
    env.HEDERA_ACCOUNT_ID = "";
    env.HEDERA_PRIVATE_KEY = "";
  }
}

// ── the dry run ──────────────────────────────────────────────────────────────

export type Route = { label: string; method: "GET" | "POST"; url: string; init: () => RequestInit };

export function routesFor(options: Pick<Options, "analyzerUrl" | "storageUrl">): Route[] {
  return [
    {
      label: "analyze",
      method: "POST",
      url: `${options.analyzerUrl}/analyze`,
      init: () => ({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inputCID: SAMPLE_CID, requirements: "statistical analysis" }),
      }),
    },
    {
      label: "upload",
      method: "POST",
      url: `${options.storageUrl}/upload`,
      init: () => {
        const form = new FormData();
        form.append("file", new File([SAMPLE_CSV], "live-check.csv", { type: "text/csv" }));
        return { method: "POST", body: form };
      },
    },
    { label: "retrieve", method: "GET", url: `${options.storageUrl}/retrieve?cid=${SAMPLE_CID}`, init: () => ({ method: "GET" }) },
  ];
}

type Quote = { network: Network; asset: string; amount: string; payTo: string };

function readQuotes(response: Response): Quote[] {
  const header = response.headers.get("PAYMENT-REQUIRED");
  if (!header) return [];
  try {
    return decodePaymentRequiredHeader(header).accepts.map(({ network, asset, amount, payTo }) => ({ network, asset, amount, payTo }));
  } catch {
    return [];
  }
}

export function describeQuote(quote: Quote): string {
  const numeric = /^\d+$/.test(quote.amount);
  const amount = !numeric
    ? `${quote.amount} (unreadable)`
    : quote.network.startsWith("hedera:")
      ? quote.asset === HBAR_ASSET
        ? formatHbar(quote.amount)
        : `${quote.amount} units of ${quote.asset}`
      : formatBaseAmount(quote.amount, quote.asset, quote.network);
  return `${quote.network.padEnd(15)} ${amount} → ${quote.payTo}`;
}

export type DryResult =
  | { route: Route; kind: "would-pay"; quotes: Quote[]; payment: PaymentRecord; notes: string[] }
  | { route: Route; kind: "refused" | "failed"; quotes: Quote[]; message: string }
  | { route: Route; kind: "not-402"; status: number }
  | { route: Route; kind: "free" }
  | { route: Route; kind: "unreachable"; message: string };

/**
 * Runs the production payer against a live route. The first request goes out for real (unpaid, so it only earns
 * a 402). The signed retry is answered locally and never sent.
 */
export async function dryRun(
  route: Route,
  env: Env,
  realFetch: typeof fetch = (input, init) => globalThis.fetch(input, init),
): Promise<DryResult> {
  let quotes: Quote[] = [];
  let firstStatus: number | undefined;
  let stopped = false;

  const dryFetch: typeof fetch = async (input, init) => {
    const headers = input instanceof Request ? input.headers : new Headers(init?.headers);
    if (headers.has("PAYMENT-SIGNATURE")) {
      stopped = true;
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    }
    const response = await realFetch(input, init);
    firstStatus ??= response.status;
    if (response.status === 402) quotes = readQuotes(response);
    return response;
  };

  const outcome = await createPayer({ env, fetchImpl: dryFetch }).paidFetch(route.url, route.init());

  if (outcome.ok) {
    return stopped && outcome.payment ? { route, kind: "would-pay", quotes, payment: outcome.payment, notes: outcome.notes } : { route, kind: "free" };
  }
  if (outcome.refused) return { route, kind: "refused", quotes, message: describeFailure(outcome) };
  if (firstStatus === undefined) return { route, kind: "unreachable", message: outcome.error };
  if (firstStatus !== 402) return { route, kind: "not-402", status: firstStatus };
  return { route, kind: "failed", quotes, message: describeFailure(outcome) };
}

// ── output ───────────────────────────────────────────────────────────────────

export type Ui = Record<"bold" | "dim" | "red" | "green" | "yellow", (text: string) => string>;

export function makeUi(color: boolean): Ui {
  const paint = (code: number) => (text: string) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
  return { bold: paint(1), dim: paint(2), red: paint(31), green: paint(32), yellow: paint(33) };
}

export function renderDry(result: DryResult, ui: Ui = makeUi(false)): string[] {
  const good = result.kind === "would-pay" || result.kind === "free";
  const { label, method, url } = result.route;
  const lines = [`${good ? ui.green("✔") : ui.red("✖")} ${ui.bold(label.padEnd(9))}${method.padEnd(5)}${url}`];
  if ("quotes" in result) {
    result.quotes.forEach((quote, i) => lines.push(`    ${i === 0 ? "quoted    " : "          "}${describeQuote(quote)}`));
  }
  switch (result.kind) {
    case "would-pay":
      lines.push(`    ${ui.green("would pay")} ${result.payment.paid} → ${result.payment.payTo} on ${result.payment.network}`);
      for (const note of result.notes) lines.push(`    ${ui.yellow("note")}      ${note}`);
      break;
    case "refused":
    case "failed":
      lines.push(`    ${ui.red(result.message)}`);
      break;
    case "not-402":
      lines.push(`    ${ui.red(`expected 402 Payment Required, got ${result.status}`)}`);
      break;
    case "free":
      lines.push(`    ${ui.yellow("answered without asking for payment")}`);
      break;
    case "unreachable":
      lines.push(`    ${ui.red(`could not reach the service: ${result.message}`)}`);
      break;
  }
  return lines;
}

// ── the paid step, through the real MCP server ───────────────────────────────

const textOf = (result: unknown): string =>
  ((result as { content?: Array<{ type: string; text?: string }> }).content ?? [])
    .filter((part) => part.type === "text")
    .map((part) => part.text ?? "")
    .join("\n");

function parseJson(text: string): Record<string, any> | undefined {
  try {
    const value = JSON.parse(text);
    return typeof value === "object" && value !== null ? value : undefined;
  } catch {
    return undefined;
  }
}

const definedEntries = (env: Env): Record<string, string> =>
  Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => entry[1] !== undefined));

/** Asks before any money moves: `--yes`, or a typed "pay" at a terminal. No terminal and no `--yes` means no payment. */
export async function confirm(payment: PaymentRecord, options: Pick<Options, "yes">, ui: Ui = makeUi(false)): Promise<boolean> {
  const what = `${payment.paid} to ${payment.payTo} on ${payment.network}`;
  if (options.yes) {
    console.log(`\n${ui.bold("Paying")} ${what} ${ui.dim("(--yes)")}`);
    return true;
  }
  if (!process.stdin.isTTY) {
    console.log(`\n${ui.red("✖ Not paying:")} no terminal to confirm ${what}. Re-run with --yes to confirm up front.`);
    return false;
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`\n${ui.bold("Pay")} ${what} for one analysis? Type "pay" to continue: `);
    return answer.trim().toLowerCase() === "pay";
  } finally {
    rl.close();
  }
}

/** Starts dist/index.js over stdio, as Claude Desktop or Cursor would, and pays for one analysis through it. */
async function payThroughMcp(options: Options, ui: Ui): Promise<{ ok: boolean; lines: string[] }> {
  const lines: string[] = [];
  const serverLog: string[] = [];
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [resolve(__dirname, "index.js")],
    env: { ...getDefaultEnvironment(), ...definedEntries(process.env) },
    stderr: "pipe",
  });
  transport.stderr?.on("data", (chunk: Buffer) => serverLog.push(String(chunk)));
  const client = new Client({ name: "antiphon-live-check", version: "0.2.0" });

  const fail = (message: string): { ok: false; lines: string[] } => {
    lines.push(`${ui.red("✖")} ${message}`);
    if (/allowance|permit2/i.test(message)) {
      lines.push(ui.dim("  The Base payer needs testnet USDC and a one-time Permit2 allowance for USDC."));
    }
    const log = serverLog.join("").trim();
    if (log) lines.push(ui.dim(`  MCP server log:\n${log.replace(/^/gm, "    ")}`));
    return { ok: false, lines };
  };

  try {
    await client.connect(transport);

    let inputCID = options.inputCid;
    if (!inputCID) {
      const staged = await client.callTool({
        name: "stage_csv",
        arguments: { base64CsvData: Buffer.from(SAMPLE_CSV).toString("base64"), filename: "live-check.csv" },
      });
      const stagedBody = parseJson(textOf(staged));
      if (staged.isError || typeof stagedBody?.inputCID !== "string") return fail(`Staging the sample CSV failed: ${textOf(staged)}`);
      inputCID = stagedBody.inputCID;
      lines.push(`${ui.green("✔")} Staged a sample CSV on Pinata → ${inputCID}`);
    }

    const analysis = await client.callTool(
      { name: "analyze_csv", arguments: { endpoint: `${options.analyzerUrl}/analyze`, inputCID, requirements: "statistical analysis" } },
      undefined,
      { timeout: 120_000 },
    );
    const text = textOf(analysis);
    const body = parseJson(text);
    const receipt = body?.payment;
    if (analysis.isError || !receipt) return fail(`analyze_csv failed: ${text}`);
    if (!receipt.settlementTx) return fail(`Paid ${receipt.paid}, but the receipt has no settlement transaction: ${text}`);

    lines.push(`${ui.green("✔")} Paid ${ui.bold(receipt.paid)} on ${receipt.network} to ${receipt.payTo}`);
    lines.push(`    settlement  ${receipt.settlementTx}`);
    lines.push(`    explorer    ${receipt.explorer}`);
    const { payment: _payment, ...service } = body;
    const summary = typeof service.resultCID === "string" ? `resultCID ${service.resultCID}` : `replied with ${Object.keys(service).join(", ") || "an empty body"}`;
    lines.push(`    service     ${summary}`);
    return { ok: true, lines };
  } catch (err) {
    return fail(`Could not drive the MCP server: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    await client.close().catch(() => undefined);
  }
}

// ── main ─────────────────────────────────────────────────────────────────────

export async function main(argv: string[]): Promise<number> {
  const options = parseOptions(argv);
  if ("error" in options) {
    console.error(`${options.error}\n\n${HELP}`);
    return 2;
  }
  if (options.help) {
    console.log(HELP);
    return 0;
  }

  loadDotEnv(PACKAGE_ENV_FILE);
  applyRail(process.env, options.rail);
  const ui = makeUi(Boolean(process.stdout.isTTY) && !process.env.NO_COLOR);

  console.log(`\n${ui.bold("Antiphon MCP · x402 live check")} ${ui.dim(options.pay ? "(dry run, then one real payment)" : "(dry run)")}`);

  const policy = createPayer({ env: process.env }).policy();
  console.log(`\n${ui.bold("Payer")}`);
  for (const line of formatPolicy(policy)) console.log(`  ${line}`);
  if (policy.problem) {
    console.log(`\n${ui.red("✖")} ${policy.problem}`);
    return 1;
  }
  if (!policy.rails.some((rail) => rail.state === "ready")) {
    console.log(`\n${ui.red("✖ No payment rail is ready.")} Set RACHAX402_PRIVATE_KEY (Base Sepolia) or HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY (Hedera Testnet) in .env.`);
    return 1;
  }

  console.log(`\n${ui.bold("Routes")} ${ui.dim("(unpaid requests only; the signed retry is stopped before it leaves this machine)")}`);
  const results: DryResult[] = [];
  for (const route of routesFor(options)) {
    const result = await dryRun(route, process.env);
    results.push(result);
    for (const line of renderDry(result, ui)) console.log(`  ${line}`);
  }

  const payable = results.filter((r) => r.kind === "would-pay").length;
  const healthy = results.every((r) => r.kind === "would-pay" || r.kind === "free");
  console.log(`\n${healthy ? ui.green("✔") : ui.red("✖")} Dry run: ${payable}/${results.length} routes payable. Nothing was sent or spent.`);
  if (!healthy) console.log(ui.dim("  A refusal above is a guard doing its job. Fix the setting it names, then run again."));

  if (!options.pay) {
    if (healthy) console.log(`  Next: ${ui.bold("npm run live-check -- --pay")} ${ui.dim("(pays for one analysis, asks first)")}`);
    return healthy ? 0 : 1;
  }

  const analyze = results[0];
  if (analyze.kind !== "would-pay") {
    console.log(`\n${ui.red("✖ Not paying:")} the analyze route is not payable (see above).`);
    return 1;
  }
  if (!options.inputCid && !process.env.PINATA_JWT) {
    console.log(`\n${ui.red("✖ Not paying:")} set PINATA_JWT (free staging of a sample CSV) or pass --input-cid <cid>.`);
    return 1;
  }
  if (!(await confirm(analyze.payment, options, ui))) {
    console.log("Cancelled. Nothing was spent.");
    return 1;
  }

  const report = await payThroughMcp(options, ui);
  console.log("");
  for (const line of report.lines) console.log(line);
  return report.ok ? 0 : 1;
}

/** True when this file is the one node was started with. Real paths, so a symlinked checkout or bin link still counts. */
function runAsScript(): boolean {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (runAsScript()) process.exitCode = await main(process.argv.slice(2));
