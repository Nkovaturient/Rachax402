/**
 * AgentA's Hedera payer: x402 `exact` over native HBAR, settled by the Blocky402 facilitator.
 *
 * Ported from antiphon/server/scripts/hedera-paid-request.js (the proven reference). A chat
 * agent takes its URL and its instructions from untrusted text, so on top of the reference it
 * enforces, before anything is signed:
 *   - native HBAR only (HTS USDC settlement is unproven, so it is never selected),
 *   - a payee allowlist (AgentB and Pinata, or HEDERA_X402_ALLOWED_PAYEES),
 *   - a per-payment cap (HEDERA_X402_MAX_HBAR) and a per-turn budget (HEDERA_X402_TURN_BUDGET_HBAR).
 * Each settled payment is written to the HCS audit topic as a COST row.
 */

import {
  wrapFetchWithPayment,
  x402Client,
  x402HTTPClient,
  type PaymentPolicy,
  type PaymentRequirements,
} from "@x402/fetch";
import { ExactHederaScheme, PrivateKey, createClientHederaSigner } from "@x402/hedera";
import {
  RETIRED_HEDERA_ACCOUNTS,
  describeMissingOperator,
  fetchHbarUsdRate,
  getHashScanTxUrl,
  type HederaNetwork,
} from "@/lib/hedera/client";
import type { TurnWorkflowState } from "@/app/api/agent/workflow-state";

export const HBAR_ASSET = "0.0.0";
const TINYBARS_PER_HBAR = 100_000_000n;
const DEFAULT_MAX_PER_PAYMENT_HBAR = 5;
const DEFAULT_TURN_BUDGET_HBAR = 5;
const REQUEST_TIMEOUT_MS = 60_000;
const LEDGER_TIMEOUT_MS = 20_000;
const ACCOUNT_ID = /^\d+\.\d+\.\d+$/;

export type HederaLedgerCategory = "subcontract" | "data";

/** Env as a plain string map, so tests and callers need not supply NODE_ENV. */
export type PayerEnv = Record<string, string | undefined>;

export type HederaPayerConfig = {
  network: HederaNetwork;
  accountId: string;
  privateKey: string;
  /** Tinybars. */
  maxPerPayment: bigint;
  /** Tinybars. */
  turnBudget: bigint;
  allowedPayees: ReadonlySet<string>;
};

export type HederaPayment = {
  payer: string;
  payTo: string;
  asset: string;
  amountTinybars: string;
  amountHbar: number;
  network: string;
  /** Settlement transaction id from the facilitator, once the paid response arrives. */
  txId: string | null;
  hashScanUrl: string | null;
};

export type HederaLedgerNote = {
  recorded: boolean;
  hcsSequence?: number | null;
  hashScanUrl?: string | null;
  error?: string;
};

export type CostLedgerInput = {
  payment: HederaPayment;
  endpoint: string;
  category: HederaLedgerCategory;
  network: HederaNetwork;
};

export type HederaPaidResult =
  | { ok: true; response: Response; payment: HederaPayment | null; ledger?: HederaLedgerNote }
  | { ok: false; error: string; status?: number; payment: HederaPayment | null };

export type HederaPaidRequestOptions = {
  network: HederaNetwork;
  url: string;
  init?: RequestInit;
  workflow?: TurnWorkflowState;
  /** Defaults to a category inferred from the URL path. */
  category?: HederaLedgerCategory;
  env?: PayerEnv;
  /** Test seams. */
  fetchImpl?: typeof fetch;
  recordCost?: (input: CostLedgerInput) => Promise<HederaLedgerNote>;
};

// ── units ────────────────────────────────────────────────────────────────────

export function tinybarsToHbar(tinybars: bigint | string): number {
  return Number(BigInt(tinybars)) / Number(TINYBARS_PER_HBAR);
}

export function formatHbar(tinybars: bigint | string): string {
  return `${tinybarsToHbar(tinybars)} HBAR`;
}

function hbarToTinybars(hbar: number): bigint {
  return BigInt(Math.round(hbar * Number(TINYBARS_PER_HBAR)));
}

function parseTinybars(value: string): bigint | null {
  return /^\d+$/.test(value) ? BigInt(value) : null;
}

/** `0.0.123-abcde` (checksum form) and `0.0.123` name the same account. */
function normalizeAccountId(value: string): string {
  return value.trim().split("-")[0];
}

// ── configuration ────────────────────────────────────────────────────────────

function readHbarEnv(env: PayerEnv, name: string, fallback: number): bigint {
  const raw = env[name]?.trim();
  if (!raw) return hbarToTinybars(fallback);
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be a positive number of HBAR (got "${raw}").`);
  }
  return hbarToTinybars(value);
}

function allowedPayeesFromEnv(env: PayerEnv): string[] {
  const explicit = env.HEDERA_X402_ALLOWED_PAYEES?.trim();
  const raw = explicit
    ? explicit.split(",")
    : [env.AGENT_B_HEDERA_ACCOUNT_ID ?? "", env.PINATA_HEDERA_ACCOUNT_ID ?? ""];
  return raw.map(normalizeAccountId).filter(Boolean);
}

function parseKey(value: string): PrivateKey {
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  try {
    return PrivateKey.fromStringECDSA(hex);
  } catch {
    return PrivateKey.fromString(value);
  }
}

/** Reads and validates the payer settings from env. Never echoes the key. */
export function loadHederaPayerConfig(
  network: HederaNetwork,
  env: PayerEnv = process.env,
): { ok: true; config: HederaPayerConfig } | { ok: false; error: string } {
  const rawAccount = (env.HEDERA_ACCOUNT_ID ?? "").trim();
  const retiredAccount = RETIRED_HEDERA_ACCOUNTS.has(rawAccount) ? rawAccount : null;
  const missing = describeMissingOperator({
    accountId: retiredAccount ? "" : rawAccount,
    retiredAccount,
  });
  if (missing) return { ok: false, error: missing };
  if (!ACCOUNT_ID.test(rawAccount)) {
    return { ok: false, error: `HEDERA_ACCOUNT_ID "${rawAccount}" is not a Hedera account id (expected 0.0.N).` };
  }

  const privateKey = (env.HEDERA_PRIVATE_KEY ?? "").trim();
  if (!privateKey) {
    return { ok: false, error: "HEDERA_PRIVATE_KEY is not set, so AgentA cannot sign Hedera payments." };
  }
  try {
    parseKey(privateKey);
  } catch {
    return { ok: false, error: "HEDERA_PRIVATE_KEY could not be parsed as a Hedera private key." };
  }

  const payees = allowedPayeesFromEnv(env);
  const bad = payees.find((p) => !ACCOUNT_ID.test(p));
  if (bad) return { ok: false, error: `Payee "${bad}" is not a Hedera account id (expected 0.0.N).` };
  if (payees.length === 0) {
    return {
      ok: false,
      error:
        "No payee is allowed. Set AGENT_B_HEDERA_ACCOUNT_ID and PINATA_HEDERA_ACCOUNT_ID (or HEDERA_X402_ALLOWED_PAYEES) so AgentA knows whom it may pay.",
    };
  }

  try {
    return {
      ok: true,
      config: {
        network,
        accountId: rawAccount,
        privateKey,
        maxPerPayment: readHbarEnv(env, "HEDERA_X402_MAX_HBAR", DEFAULT_MAX_PER_PAYMENT_HBAR),
        turnBudget: readHbarEnv(env, "HEDERA_X402_TURN_BUDGET_HBAR", DEFAULT_TURN_BUDGET_HBAR),
        allowedPayees: new Set(payees),
      },
    };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}

/** What AgentA may spend, for the status tool and the prompt. No secrets. */
export function describePayerPolicy(
  network: HederaNetwork,
  env: PayerEnv = process.env,
):
  | { configured: true; payer: string; network: HederaNetwork; maxPerPaymentHbar: number; turnBudgetHbar: number; allowedPayees: string[] }
  | { configured: false; problem: string } {
  const loaded = loadHederaPayerConfig(network, env);
  if (!loaded.ok) return { configured: false, problem: loaded.error };
  const { config } = loaded;
  return {
    configured: true,
    payer: config.accountId,
    network,
    maxPerPaymentHbar: tinybarsToHbar(config.maxPerPayment),
    turnBudgetHbar: tinybarsToHbar(config.turnBudget),
    allowedPayees: [...config.allowedPayees],
  };
}

// ── spend budget and policies ────────────────────────────────────────────────

export type SpendBudget = {
  total: bigint;
  remaining(): bigint;
  charge(amount: bigint): void;
};

/** The turn's budget, kept on the workflow state so every payment tool shares one counter. */
export function turnBudget(workflow: TurnWorkflowState | undefined, total: bigint): SpendBudget {
  let local = 0n;
  const spent = () => (workflow ? BigInt(workflow.agenta.hederaSpentTinybars) : local);
  return {
    total,
    remaining: () => total - spent(),
    charge(amount) {
      if (workflow) workflow.agenta.hederaSpentTinybars = Number(spent() + amount);
      else local += amount;
    },
  };
}

/** Only native HBAR on Hedera. Anything else the service offers is dropped. */
export function nativeHbarPolicy(notes: string[]): PaymentPolicy {
  return (_version, reqs) => {
    const kept = reqs.filter((r) => r.network.startsWith("hedera:") && r.asset === HBAR_ASSET);
    if (kept.length === 0 && reqs.length > 0) {
      const offered = [...new Set(reqs.map((r) => `${r.network}/${r.asset}`))].join(", ");
      notes.push(`The service offered no native HBAR option on Hedera (it offered ${offered}). AgentA pays in HBAR only.`);
    }
    return kept;
  };
}

export function payeePolicy(allowed: ReadonlySet<string>, notes: string[]): PaymentPolicy {
  return (_version, reqs) =>
    reqs.filter((r) => {
      const payee = normalizeAccountId(r.payTo);
      if (allowed.has(payee)) return true;
      notes.push(`Payee ${payee} is not on AgentA's allowlist (${[...allowed].join(", ")}), so no payment was made.`);
      return false;
    });
}

export function amountPolicy(maxPerPayment: bigint, budget: SpendBudget, notes: string[]): PaymentPolicy {
  return (_version, reqs) =>
    reqs.filter((r) => {
      const amount = parseTinybars(r.amount);
      if (amount === null) {
        notes.push(`The service asked for an unreadable amount ("${r.amount}"), so no payment was made.`);
        return false;
      }
      if (amount > maxPerPayment) {
        notes.push(`${formatHbar(amount)} is over the per-payment cap of ${formatHbar(maxPerPayment)}, so no payment was made.`);
        return false;
      }
      if (amount > budget.remaining()) {
        notes.push(
          `${formatHbar(amount)} would exceed this turn's budget (${formatHbar(budget.remaining())} left of ${formatHbar(budget.total)}), so no payment was made.`,
        );
        return false;
      }
      return true;
    });
}

// ── the payer ────────────────────────────────────────────────────────────────

export function buildHederaPayer(config: HederaPayerConfig, budget: SpendBudget) {
  const caip2 = `hedera:${config.network}` as const;
  const notes: string[] = [];
  const payments: HederaPayment[] = [];

  const signer = createClientHederaSigner(config.accountId, parseKey(config.privateKey), { network: caip2 });
  const client = new x402Client().register("hedera:*", new ExactHederaScheme(signer));
  // HBAR is not a default asset, so it has to be opted in. The cap lives in amountPolicy rather than here:
  // the library's own cap rejects first, with a message that tells the model to "raise the cap".
  client.setSpendControls({ allowedAssets: [{ network: caip2, asset: HBAR_ASSET }] });
  client.registerPolicy(nativeHbarPolicy(notes));
  client.registerPolicy(payeePolicy(config.allowedPayees, notes));
  client.registerPolicy(amountPolicy(config.maxPerPayment, budget, notes));

  // Charged when the payment is signed, not when it settles: a retry loop cannot stack past the budget.
  client.onAfterPaymentCreation(async ({ selectedRequirements }: { selectedRequirements: PaymentRequirements }) => {
    const amount = BigInt(selectedRequirements.amount);
    budget.charge(amount);
    payments.push({
      payer: config.accountId,
      payTo: normalizeAccountId(selectedRequirements.payTo),
      asset: selectedRequirements.asset,
      amountTinybars: amount.toString(),
      amountHbar: tinybarsToHbar(amount),
      network: selectedRequirements.network,
      txId: null,
      hashScanUrl: null,
    });
  });

  return { client, httpClient: new x402HTTPClient(client), notes, payments };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function ledgerCategoryForUrl(url: string): HederaLedgerCategory {
  try {
    const path = new URL(url).pathname;
    return /\/(upload|retrieve)\b/.test(path) ? "data" : "subcontract";
  } catch {
    return "subcontract";
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Writes the COST row to the HCS audit topic (and the database when it is reachable). Never throws. */
export async function recordHederaCost(input: CostLedgerInput): Promise<HederaLedgerNote> {
  try {
    const { recordLedgerEntry } = await import("@/lib/hedera/hcs-ledger");
    const rate = await fetchHbarUsdRate(input.network);
    const { payment } = input;
    const { hcs } = await withTimeout(
      recordLedgerEntry({
        type: "COST",
        category: input.category,
        counterparty: payment.payTo,
        endpoint: input.endpoint,
        amountUsd: rate ? Number((payment.amountHbar * rate).toFixed(6)) : 0,
        amountHbar: payment.amountHbar,
        tokenSymbol: "HBAR",
        txId: payment.txId ?? undefined,
        metadata: { scheme: "exact", asset: payment.asset, payer: payment.payer, usdRate: rate },
        network: input.network,
      }),
      LEDGER_TIMEOUT_MS,
      "HCS ledger write",
    );
    return {
      recorded: hcs.submitted,
      hcsSequence: hcs.sequenceNumber,
      hashScanUrl: hcs.txHashScanUrl ?? hcs.topicHashScanUrl,
      error: hcs.error,
    };
  } catch (err) {
    return { recorded: false, error: errorMessage(err) };
  }
}

/**
 * One paid HTTP request. A 402 is answered with an HBAR payment (when the guards allow it) and
 * the request is retried once. It never retries a payment: a repeated 402 is returned as a failure.
 */
export async function hederaPaidRequest(opts: HederaPaidRequestOptions): Promise<HederaPaidResult> {
  const loaded = loadHederaPayerConfig(opts.network, opts.env);
  if (!loaded.ok) return { ok: false, error: loaded.error, payment: null };
  const { config } = loaded;

  let target: URL;
  try {
    target = new URL(opts.url);
  } catch {
    return { ok: false, error: `"${opts.url}" is not a valid URL.`, payment: null };
  }
  if (target.protocol !== "https:" && target.protocol !== "http:") {
    return { ok: false, error: "Only http(s) endpoints can be paid.", payment: null };
  }

  let payer: ReturnType<typeof buildHederaPayer>;
  try {
    payer = buildHederaPayer(config, turnBudget(opts.workflow, config.turnBudget));
  } catch (err) {
    return { ok: false, error: `Could not set up the Hedera payer: ${errorMessage(err)}`, payment: null };
  }

  const fetchWithPayment = wrapFetchWithPayment(opts.fetchImpl ?? fetch, payer.client);
  let response: Response;
  try {
    response = await fetchWithPayment(target.toString(), {
      ...opts.init,
      signal: opts.init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (err) {
    const reason = payer.notes.length > 0 ? payer.notes.join(" ") : errorMessage(err);
    return { ok: false, error: reason, payment: payer.payments.at(-1) ?? null };
  }

  const payment = payer.payments.at(-1) ?? null;
  const settlement = (() => {
    try {
      return payer.httpClient.getPaymentSettleResponse((name) => response.headers.get(name));
    } catch {
      return null;
    }
  })();
  if (payment && settlement?.transaction) {
    payment.txId = settlement.transaction;
    payment.hashScanUrl = getHashScanTxUrl(settlement.transaction, opts.network);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    const detail = settlement && settlement.success === false ? (settlement.errorReason ?? settlement.errorMessage ?? "") : "";
    return {
      ok: false,
      status: response.status,
      error: [body.slice(0, 500), detail].filter(Boolean).join(" ") || `HTTP ${response.status}`,
      payment,
    };
  }

  if (!payment) return { ok: true, response, payment: null };
  if (settlement && settlement.success === false) {
    return {
      ok: false,
      error: `The facilitator reported the payment as failed: ${settlement.errorReason ?? settlement.errorMessage ?? "unknown reason"}.`,
      payment,
    };
  }

  const record = opts.recordCost ?? recordHederaCost;
  const ledger = await record({
    payment,
    endpoint: target.toString(),
    category: opts.category ?? ledgerCategoryForUrl(target.toString()),
    network: opts.network,
  });
  return { ok: true, response, payment, ledger };
}

// ── tool-facing helpers ──────────────────────────────────────────────────────

/** Compact, secret-free description of a payment for the model and the UI. */
export function summarizePayment(payment: HederaPayment | null, ledger?: HederaLedgerNote) {
  if (!payment) return undefined;
  return {
    paid: `${payment.amountHbar} HBAR`,
    payTo: payment.payTo,
    network: payment.network,
    settlementTx: payment.txId,
    hashScan: payment.hashScanUrl,
    ledger: ledger
      ? ledger.recorded
        ? { hcsSequence: ledger.hcsSequence, hashScan: ledger.hashScanUrl }
        : { recorded: false, reason: ledger.error }
      : undefined,
  };
}

/** Failure text for the model. If a payment was signed, say so: retrying blindly could pay twice. */
export function describePaidFailure(result: Extract<HederaPaidResult, { ok: false }>): string {
  const where = result.status ? ` (${result.status})` : "";
  const signed = result.payment
    ? ` A payment of ${result.payment.amountHbar} HBAR to ${result.payment.payTo} was signed${result.payment.txId ? ` (settlement ${result.payment.txId})` : ""}; check it before paying again.`
    : "";
  return `x402 request failed${where}: ${result.error}${signed}`;
}

export function markPaid(workflow: TurnWorkflowState | undefined, payment: HederaPayment | null): void {
  if (workflow && payment) workflow.agenta.paidTaskSucceeded = true;
}

/** Paid JSON route for invokeX402Route on Hedera. Returns the tool's string result. */
export async function hederaInvokeJsonRoute(opts: {
  network: HederaNetwork;
  endpoint: string;
  method: "GET" | "POST";
  body?: Record<string, unknown>;
  workflow?: TurnWorkflowState;
  env?: PayerEnv;
  fetchImpl?: typeof fetch;
  recordCost?: HederaPaidRequestOptions["recordCost"];
}): Promise<string> {
  const result = await hederaPaidRequest({
    network: opts.network,
    url: opts.endpoint,
    init: {
      method: opts.method,
      headers: opts.method === "POST" ? { "Content-Type": "application/json" } : undefined,
      body: opts.method === "POST" && opts.body ? JSON.stringify(opts.body) : undefined,
    },
    workflow: opts.workflow,
    env: opts.env,
    fetchImpl: opts.fetchImpl,
    recordCost: opts.recordCost,
  });
  if (!result.ok) return describePaidFailure(result);

  const text = await result.response.text();
  markPaid(opts.workflow, result.payment);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    data = text.slice(0, 2000);
  }
  return JSON.stringify({ success: true, data, payment: summarizePayment(result.payment, result.ledger) });
}
