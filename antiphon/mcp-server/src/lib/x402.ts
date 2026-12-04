/**
 * x402 v2 payer for the MCP server, built on `@x402/fetch`.
 *
 * A service answers 402 with its quotes in the `PAYMENT-REQUIRED` header; this client signs one of them,
 * retries with `PAYMENT-SIGNATURE`, and reads the receipt from `PAYMENT-RESPONSE`. The live services quote
 * Base (USDC, Permit2) and Hedera (native HBAR via Blocky402) side by side, so:
 *   - each rail turns on by itself when its wallet is configured (see x402-base.ts, x402-hedera.ts),
 *   - when both can pay, Hedera goes first (X402_PREFERRED_RAIL=base flips it),
 *   - a guard that refuses one rail's quote never blocks the other rail's quote,
 *   - x402 v1 is not supported (v2 only).
 * Every tool result says which rail paid and carries the settlement transaction and its explorer link; a
 * refusal says which guard stopped it and that nothing was spent.
 */

import {
  wrapFetchWithPayment,
  x402Client,
  x402HTTPClient,
  type PaymentRequirements,
  type SelectPaymentRequirements,
} from "@x402/fetch";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import {
  BASE_MAX_PER_PAYMENT_USD,
  BASE_NETWORK,
  baseScanTxUrl,
  buildBaseScheme,
  formatBaseAmount,
  loadBaseConfig,
  type BaseSetup,
} from "./x402-base.js";
import {
  HBAR_ASSET,
  HEDERA_NETWORK,
  RunBudget,
  amountPolicy,
  buildHederaScheme,
  formatHbar,
  hashScanTxUrl,
  hbarOnlyPolicy,
  isHederaRequirement,
  loadHederaConfig,
  normalizeAccountId,
  payeePolicy,
  tinybarsToHbar,
  type Env,
  type HederaSetup,
} from "./x402-hedera.js";

export type { Env } from "./x402-hedera.js";

const REQUEST_TIMEOUT_MS = 60_000;

export type Rail = "hedera" | "base";

export const railOf = (network: string): Rail => (network.startsWith("hedera:") ? "hedera" : "base");

// ── results ──────────────────────────────────────────────────────────────────

export type PaymentRecord = {
  rail: Rail;
  network: string;
  payer: string;
  payTo: string;
  asset: string;
  /** Atomic units: tinybars on Hedera, USDC base units on Base. */
  amountAtomic: string;
  /** Human label, for example "0.2 HBAR" or "0.01 USDC". */
  paid: string;
  /** Settlement transaction from the facilitator, once the paid response arrives. */
  settlementTx: string | null;
  explorer: string | null;
};

export type PaidOutcome =
  | { ok: true; response: Response; payment: PaymentRecord | null; notes: string[] }
  | {
      ok: false;
      /** True when no payment was signed because a guard (or a missing capability) said no. */
      refused: boolean;
      status?: number;
      error: string;
      payment: PaymentRecord | null;
      notes: string[];
    };

export type SuccessOutcome = Extract<PaidOutcome, { ok: true }>;
export type FailedOutcome = Extract<PaidOutcome, { ok: false }>;

export type RailStatus =
  | {
      rail: "hedera";
      state: "ready";
      network: string;
      payer: string;
      maxPerPaymentHbar: number;
      runBudgetHbar: number;
      allowedPayees: string[];
    }
  | { rail: "base"; state: "ready"; network: string; payer: string; maxPerPaymentUsd: string }
  | { rail: Rail; state: "off" | "invalid"; reason: string };

export type PolicyDescription = { preferredRail: Rail; problem?: string; rails: RailStatus[] };

export type X402Payer = {
  paidFetch(url: string, init?: RequestInit): Promise<PaidOutcome>;
  /** What the server may spend, for the startup log and the live check. No secrets. */
  policy(): PolicyDescription;
};

export type PayerOptions = {
  env?: Env;
  /** Test seam: the fetch every request goes through. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
};

type Quote = { version: number; accepts: Array<{ network: string; asset: string; amount: string }> };

/** Per-call scratch space. A shared client would mix up two tool calls running in parallel. */
type CallState = { notes: string[]; payments: PaymentRecord[]; quote?: Quote };

// ── small helpers ────────────────────────────────────────────────────────────

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** `fetch failed` says nothing; its cause (`connect ECONNREFUSED 127.0.0.1:1`, `other side closed`) does. */
function describeError(err: unknown): string {
  const message = errorMessage(err);
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : "";
  return cause && !message.includes(cause) ? `${message} (${cause})` : message;
}

const unique = (items: string[]): string[] => [...new Set(items)];

function parsePreferredRail(env: Env): { ok: true; rail: Rail } | { ok: false; error: string } {
  const raw = (env.X402_PREFERRED_RAIL ?? "").trim().toLowerCase();
  if (!raw) return { ok: true, rail: "hedera" };
  if (raw === "hedera" || raw === "base") return { ok: true, rail: raw };
  return { ok: false, error: `X402_PREFERRED_RAIL must be "hedera" or "base" (got "${raw}").` };
}

/** Among the quotes that survived every guard, take the preferred rail's first one, else the first. */
const preferRail =
  (rail: Rail): SelectPaymentRequirements =>
  (_version, accepts) =>
    accepts.find((r) => railOf(r.network) === rail) ?? accepts[0];

function readQuote(response: Response): Quote | undefined {
  const header = response.headers.get("PAYMENT-REQUIRED");
  if (!header) return undefined;
  try {
    const decoded = decodePaymentRequiredHeader(header);
    return {
      version: decoded.x402Version,
      accepts: decoded.accepts.map((a) => ({ network: a.network, asset: a.asset, amount: a.amount })),
    };
  } catch {
    return undefined;
  }
}

function parseHttpUrl(url: string): URL | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed : null;
  } catch {
    return null;
  }
}

// ── the payer ────────────────────────────────────────────────────────────────

export function createPayer(opts: PayerOptions = {}): X402Payer {
  const env = opts.env ?? process.env;
  const fetchImpl: typeof fetch = opts.fetchImpl ?? ((input, init) => globalThis.fetch(input, init));

  const preference = parsePreferredRail(env);
  const preferred: Rail = preference.ok ? preference.rail : "hedera";

  let hedera: HederaSetup = loadHederaConfig(env);
  let base: BaseSetup = loadBaseConfig(env);
  const hederaScheme = (() => {
    if (hedera.state !== "ready") return null;
    try {
      return buildHederaScheme(hedera.config);
    } catch (err) {
      hedera = { state: "invalid", reason: `Hedera is disabled: could not set up the signer (${errorMessage(err)}).` };
      return null;
    }
  })();
  const baseScheme = (() => {
    if (base.state !== "ready") return null;
    try {
      return buildBaseScheme(base.config);
    } catch (err) {
      base = { state: "invalid", reason: `Base is disabled: could not set up the signer (${errorMessage(err)}).` };
      return null;
    }
  })();
  const budget = new RunBudget(hedera.state === "ready" ? hedera.config.runBudget : 0n);

  const railProblems = (): string[] => [
    ...(hedera.state === "ready" ? [] : [hedera.reason]),
    ...(base.state === "ready" ? [] : [base.reason]),
  ];

  const enabledRails = (): string => {
    const names = [
      hedera.state === "ready" && "native HBAR on Hedera Testnet",
      base.state === "ready" && "USDC on Base Sepolia",
    ].filter(Boolean);
    return names.join(" and ");
  };

  function recordFor(r: PaymentRequirements): PaymentRecord {
    const rail = railOf(r.network);
    return {
      rail,
      network: r.network,
      payer: rail === "hedera" ? (hedera.state === "ready" ? hedera.config.accountId : "") : base.state === "ready" ? base.config.address : "",
      payTo: rail === "hedera" ? normalizeAccountId(r.payTo) : r.payTo,
      asset: r.asset,
      amountAtomic: r.amount,
      paid: rail === "hedera" ? formatHbar(r.amount) : formatBaseAmount(r.amount, r.asset, r.network),
      settlementTx: null,
      explorer: null,
    };
  }

  function buildClient(call: CallState): x402Client {
    const client = new x402Client(preferRail(preferred));
    const optedInAssets: Array<{ network: typeof HEDERA_NETWORK; asset: string }> = [];

    if (hedera.state === "ready" && hederaScheme) {
      client.register(HEDERA_NETWORK, hederaScheme);
      // HBAR is not a default asset, so it has to be opted in. Its cap lives in amountPolicy rather than here:
      // the library's own cap would reject first, with a message that tells the model to "raise the cap".
      optedInAssets.push({ network: HEDERA_NETWORK, asset: HBAR_ASSET });
      client.registerPolicy(hbarOnlyPolicy(call.notes));
      client.registerPolicy(payeePolicy(hedera.config.allowedPayees, call.notes));
      client.registerPolicy(amountPolicy(hedera.config.maxPerPayment, budget, call.notes));
    }
    // One network, v2 only. registerExactEvmScheme would add the eip155:* wildcard and every v1 network.
    if (base.state === "ready" && baseScheme) client.register(BASE_NETWORK, baseScheme);

    client.setSpendControls({
      maxAmountPerPayment: BASE_MAX_PER_PAYMENT_USD,
      ...(optedInAssets.length > 0 ? { allowedAssets: optedInAssets } : {}),
    });

    // The policies above filter with plain notes; this is the atomic charge. Between the check and the charge
    // there is no await, so parallel tool calls cannot each pass and together overshoot the budget.
    client.onBeforePaymentCreation(async ({ selectedRequirements: r }) => {
      if (!isHederaRequirement(r)) return;
      const amount = BigInt(r.amount);
      if (budget.reserve(amount)) return;
      call.notes.push(
        `Hedera guard: ${formatHbar(amount)} would exceed this run's budget (${formatHbar(budget.remaining())} left of ${formatHbar(budget.total)}).`,
      );
      return { abort: true as const, reason: "run budget exhausted" };
    });
    // A signer that fails before producing a payment spent nothing, so give the reservation back.
    client.onPaymentCreationFailure(async ({ selectedRequirements: r }) => {
      if (isHederaRequirement(r)) budget.release(BigInt(r.amount));
    });
    client.onAfterPaymentCreation(async ({ selectedRequirements: r }) => {
      call.payments.push(recordFor(r));
    });
    return client;
  }

  /** Turns an error thrown while choosing or signing a payment into a plain sentence. */
  function explain(err: unknown, call: CallState): { refused: boolean; error: string } {
    const message = errorMessage(err);
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")) {
      return { refused: false, error: `The request timed out after ${REQUEST_TIMEOUT_MS / 1000}s.` };
    }
    // A payment was signed and the request then failed (a dropped connection): report that failure, not a guard's note about another quote.
    if (call.payments.length > 0) return { refused: false, error: describeError(err) };

    const notes = unique(call.notes);
    if (notes.length > 0) return { refused: true, error: notes.join(" ") };

    const version = /x402 version: (\d+)/.exec(message)?.[1];
    if (/No client registered for x402 version/.test(message)) {
      if (version && version !== "2") {
        return { refused: true, error: `The service speaks x402 v${version}; this server pays x402 v2 only.` };
      }
      const problems = railProblems();
      return {
        refused: true,
        error: `No payment rail is configured. ${problems.join(" ")} Set RACHAX402_PRIVATE_KEY (Base Sepolia) or HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY (Hedera Testnet).`,
      };
    }
    if (/No network\/scheme registered/.test(message)) {
      const quoted = call.quote ? unique(call.quote.accepts.map((a) => a.network)).join(", ") : "networks this server does not pay on";
      return { refused: true, error: `The service quoted ${quoted}; this server pays ${enabledRails() || "nothing yet"} only.` };
    }
    if (/rejected by spendControls\.(allowedAssets )?maxAmountPerPayment/.test(message)) {
      return { refused: true, error: `Spend guard: a quote was over the ${BASE_MAX_PER_PAYMENT_USD} per-payment cap for USDC.` };
    }
    if (/rejected by spendControls/.test(message)) {
      return {
        refused: true,
        error: "Spend guard: a quote used an asset this server does not pay with (it pays USDC on Base Sepolia and native HBAR on Hedera Testnet).",
      };
    }
    if (/All payment requirements were filtered out by policies/.test(message)) {
      return { refused: true, error: "Every quote was refused by a spend guard." };
    }
    if (/^Failed to create payment payload/.test(message)) {
      return { refused: call.payments.length === 0, error: message.replace(/^Failed to create payment payload:\s*/, "Could not sign a payment: ") };
    }
    if (/^Failed to parse payment requirements/.test(message)) {
      return { refused: false, error: `The service answered 402 but its payment requirements could not be read (${message.replace(/^Failed to parse payment requirements:\s*/, "")}).` };
    }
    return { refused: false, error: describeError(err) };
  }

  async function paidFetch(url: string, init?: RequestInit): Promise<PaidOutcome> {
    const refuse = (error: string): PaidOutcome => ({ ok: false, refused: true, error, payment: null, notes: [] });

    if (!preference.ok) return refuse(preference.error);
    const target = parseHttpUrl(url);
    if (!target) return refuse(`"${url}" is not an http(s) URL, so nothing was requested.`);

    const call: CallState = { notes: [], payments: [] };
    const client = buildClient(call);
    const httpClient = new x402HTTPClient(client);
    const observingFetch: typeof fetch = async (input, requestInit) => {
      const response = await fetchImpl(input, requestInit);
      if (response.status === 402 && !call.quote) call.quote = readQuote(response);
      return response;
    };
    const fetchWithPayment = wrapFetchWithPayment(observingFetch, httpClient);

    let response: Response;
    try {
      response = await fetchWithPayment(target.toString(), {
        ...init,
        signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      const { refused, error } = explain(err, call);
      return { ok: false, refused, error, payment: call.payments.at(-1) ?? null, notes: unique(call.notes) };
    }

    const payment = call.payments.at(-1) ?? null;
    const settlement = (() => {
      try {
        return httpClient.getPaymentSettleResponse((name) => response.headers.get(name));
      } catch {
        return null;
      }
    })();
    if (payment && settlement?.transaction) {
      payment.settlementTx = settlement.transaction;
      payment.explorer = payment.rail === "hedera" ? hashScanTxUrl(settlement.transaction) : baseScanTxUrl(settlement.transaction);
    }
    const notes = unique(call.notes);

    if (!response.ok) {
      const body = (await response.text().catch(() => "")).trim().slice(0, 500);
      const serverSaid = (() => {
        try {
          const header = response.headers.get("PAYMENT-REQUIRED");
          return header ? (decodePaymentRequiredHeader(header).error ?? "") : "";
        } catch {
          return "";
        }
      })();
      const settleDetail = settlement && settlement.success === false ? (settlement.errorReason ?? settlement.errorMessage ?? "") : "";
      const detail = unique([body, serverSaid && `The service said: ${serverSaid}.`, settleDetail && `The facilitator said: ${settleDetail}.`].filter(Boolean) as string[]).join(" ");
      return { ok: false, refused: false, status: response.status, error: detail || `HTTP ${response.status}`, payment, notes };
    }

    if (payment && settlement && settlement.success === false) {
      return {
        ok: false,
        refused: false,
        error: `The facilitator reported the payment as failed: ${settlement.errorReason ?? settlement.errorMessage ?? "unknown reason"}.`,
        payment,
        notes,
      };
    }
    return { ok: true, response, payment, notes };
  }

  function policy(): PolicyDescription {
    const rails: RailStatus[] = [
      hedera.state === "ready"
        ? {
            rail: "hedera",
            state: "ready",
            network: HEDERA_NETWORK,
            payer: hedera.config.accountId,
            maxPerPaymentHbar: tinybarsToHbar(hedera.config.maxPerPayment),
            runBudgetHbar: tinybarsToHbar(hedera.config.runBudget),
            allowedPayees: [...hedera.config.allowedPayees],
          }
        : { rail: "hedera", state: hedera.state, reason: hedera.reason },
      base.state === "ready"
        ? { rail: "base", state: "ready", network: BASE_NETWORK, payer: base.config.address, maxPerPaymentUsd: BASE_MAX_PER_PAYMENT_USD }
        : { rail: "base", state: base.state, reason: base.reason },
    ];
    return { preferredRail: preferred, ...(preference.ok ? {} : { problem: preference.error }), rails };
  }

  return { paidFetch, policy };
}

// ── what tools show ──────────────────────────────────────────────────────────

/** Compact, secret-free receipt for a paid tool result. `null` means the endpoint was free. */
export function paymentSummary(outcome: SuccessOutcome) {
  const p = outcome.payment;
  if (!p) return null;
  return {
    paid: p.paid,
    rail: p.rail,
    network: p.network,
    payTo: p.payTo,
    settlementTx: p.settlementTx,
    explorer: p.explorer,
    ...(outcome.notes.length > 0 ? { guardNotes: outcome.notes } : {}),
  };
}

/** Failure text for the model. A refusal says nothing was spent; a signed payment is named so nobody pays twice by retrying blind. */
export function describeFailure(outcome: FailedOutcome): string {
  const parts = [outcome.refused ? `Payment refused, nothing was spent. ${outcome.error}` : outcome.error];
  if (outcome.payment) {
    const where = outcome.payment.settlementTx ? ` (settlement ${outcome.payment.settlementTx})` : "";
    parts.push(`A payment of ${outcome.payment.paid} to ${outcome.payment.payTo} was signed${where}; check it before paying again.`);
  }
  return parts.join(" ");
}

/** One-line-per-rail summary for the startup log. */
export function formatPolicy(description: PolicyDescription): string[] {
  const lines = [`x402 v2, ${description.preferredRail} first${description.problem ? ` (${description.problem})` : ""}`];
  for (const rail of description.rails) {
    if (rail.state !== "ready") {
      lines.push(`  ${rail.rail}: ${rail.reason}`);
    } else if (rail.rail === "hedera") {
      lines.push(
        `  hedera ${rail.network}: payer ${rail.payer}, cap ${rail.maxPerPaymentHbar} HBAR, run budget ${rail.runBudgetHbar} HBAR, payees ${rail.allowedPayees.join(", ")}`,
      );
    } else {
      lines.push(`  base ${rail.network}: payer ${rail.payer}, cap ${rail.maxPerPaymentUsd} per payment`);
    }
  }
  return lines;
}

// ── shared payer ─────────────────────────────────────────────────────────────

let shared: X402Payer | undefined;

/** One payer per server process, so the Hedera run budget spans every tool call. */
export function getPayer(): X402Payer {
  return (shared ??= createPayer());
}

/** Test seam: forget the shared payer so the next call re-reads the environment and starts a fresh budget. */
export function resetPayer(): void {
  shared = undefined;
}

export function paidFetch(url: string, init?: RequestInit): Promise<PaidOutcome> {
  return getPayer().paidFetch(url, init);
}
