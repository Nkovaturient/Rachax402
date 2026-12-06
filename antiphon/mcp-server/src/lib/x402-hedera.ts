/**
 * Hedera rail for the MCP server's x402 client: `exact` over native HBAR, settled by Blocky402.
 *
 * Ported from AgentA (antiphon/onchain-agent/lib/agent/x402-hedera.ts). An MCP tool takes its URL
 * from an LLM, so before anything is signed the rail enforces:
 *   - native HBAR only (HTS USDC settlement is unproven, so it is never selected),
 *   - a payee allowlist (AGENT_A_HEDERA_ACCOUNT_ID + AGENT_B_HEDERA_ACCOUNT_ID + PINATA_HEDERA_ACCOUNT_ID,
 *     or HEDERA_X402_ALLOWED_PAYEES),
 *   - a per-payment cap (HEDERA_X402_MAX_HBAR),
 *   - a per-run budget (HEDERA_X402_TURN_BUDGET_HBAR): the whole server process is one run.
 *
 * Unlike AgentA's, every policy here leaves non-Hedera quotes alone, because one service quotes
 * Base and Hedera side by side and each rail answers for its own offers.
 */

import { ExactHederaScheme, PrivateKey, createClientHederaSigner } from "@x402/hedera";
import type { PaymentPolicy, PaymentRequirements } from "@x402/fetch";

export type Env = Record<string, string | undefined>;

export const HEDERA_NETWORK = "hedera:testnet" as const;
export const HBAR_ASSET = "0.0.0";

const TINYBARS_PER_HBAR = 100_000_000n;
const DEFAULT_MAX_PER_PAYMENT_HBAR = 5;
const DEFAULT_RUN_BUDGET_HBAR = 5;
const ACCOUNT_ID = /^\d+\.\d+\.\d+$/;

export type HederaConfig = {
  network: typeof HEDERA_NETWORK;
  accountId: string;
  privateKey: string;
  /** Tinybars. */
  maxPerPayment: bigint;
  /** Tinybars. */
  runBudget: bigint;
  allowedPayees: ReadonlySet<string>;
};

/** `off`: not opted in. `invalid`: opted in (account and key set) but misconfigured, so the rail stays closed. */
export type HederaSetup =
  | { state: "off"; reason: string }
  | { state: "invalid"; reason: string }
  | { state: "ready"; config: HederaConfig };

// ── units ────────────────────────────────────────────────────────────────────

export function tinybarsToHbar(tinybars: bigint | string): number {
  return Number(BigInt(tinybars)) / Number(TINYBARS_PER_HBAR);
}

export function formatHbar(tinybars: bigint | string): string {
  return `${tinybarsToHbar(tinybars)} HBAR`;
}

function parseTinybars(value: string): bigint | null {
  return /^\d+$/.test(value) ? BigInt(value) : null;
}

/** `0.0.123-abcde` (checksum form) and `0.0.123` name the same account. */
export function normalizeAccountId(value: string): string {
  return value.trim().split("-")[0];
}

export function isHederaRequirement(requirement: Pick<PaymentRequirements, "network">): boolean {
  return requirement.network.startsWith("hedera:");
}

/** `0.0.9@1700000000.000000001` becomes HashScan's `0.0.9-1700000000-000000001`; any other id is passed through encoded. */
export function hashScanTxUrl(transaction: string): string {
  const match = /^(\d+\.\d+\.\d+)@(\d+)\.(\d+)$/.exec(transaction.trim());
  const id = match ? `${match[1]}-${match[2]}-${match[3]}` : encodeURIComponent(transaction.trim());
  return `https://hashscan.io/testnet/transaction/${id}`;
}

// ── configuration ────────────────────────────────────────────────────────────

function parseKey(value: string): PrivateKey {
  const hex = value.startsWith("0x") ? value.slice(2) : value;
  try {
    return PrivateKey.fromStringECDSA(hex);
  } catch {
    return PrivateKey.fromString(value);
  }
}

function hbarFromEnv(env: Env, name: string, fallback: number): bigint {
  const raw = env[name]?.trim();
  const value = raw ? Number(raw) : fallback;
  const tinybars = Number.isFinite(value) && value > 0 ? BigInt(Math.round(value * Number(TINYBARS_PER_HBAR))) : 0n;
  if (tinybars <= 0n) throw new Error(`${name} must be a positive number of HBAR (got "${raw}").`);
  return tinybars;
}

function payeesFromEnv(env: Env): string[] {
  const explicit = env.HEDERA_X402_ALLOWED_PAYEES?.trim();
  const raw = explicit
    ? explicit.split(",")
    : [env.AGENT_A_HEDERA_ACCOUNT_ID ?? "", env.AGENT_B_HEDERA_ACCOUNT_ID ?? "", env.PINATA_HEDERA_ACCOUNT_ID ?? ""];
  return raw.map(normalizeAccountId).filter(Boolean);
}

/** Reads and validates the Hedera settings. Opt-in: both HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY must be set. Never echoes the key. */
export function loadHederaConfig(env: Env): HederaSetup {
  const accountId = (env.HEDERA_ACCOUNT_ID ?? "").trim();
  const privateKey = (env.HEDERA_PRIVATE_KEY ?? "").trim();
  if (!accountId || !privateKey) {
    const missing = [!accountId && "HEDERA_ACCOUNT_ID", !privateKey && "HEDERA_PRIVATE_KEY"].filter(Boolean).join(" and ");
    return { state: "off", reason: `Hedera is off: ${missing} not set.` };
  }

  const invalid = (reason: string): HederaSetup => ({ state: "invalid", reason: `Hedera is disabled: ${reason}` });
  if (!ACCOUNT_ID.test(accountId)) {
    return invalid(`HEDERA_ACCOUNT_ID "${accountId}" is not a Hedera account id (expected 0.0.N).`);
  }
  const network = (env.HEDERA_NETWORK ?? "testnet").trim().toLowerCase();
  if (network !== "testnet") {
    return invalid(`HEDERA_NETWORK "${network}" is not enabled; the MCP server pays on Hedera Testnet only.`);
  }
  try {
    parseKey(privateKey);
  } catch {
    return invalid("HEDERA_PRIVATE_KEY could not be parsed as a Hedera private key.");
  }

  const payees = payeesFromEnv(env);
  const badPayee = payees.find((p) => !ACCOUNT_ID.test(p));
  if (badPayee) return invalid(`payee "${badPayee}" is not a Hedera account id (expected 0.0.N).`);
  if (payees.length === 0) {
    return invalid(
      "no payee is allowed. Set AGENT_A_HEDERA_ACCOUNT_ID, AGENT_B_HEDERA_ACCOUNT_ID and PINATA_HEDERA_ACCOUNT_ID (or HEDERA_X402_ALLOWED_PAYEES) so the server knows whom it may pay.",
    );
  }

  try {
    return {
      state: "ready",
      config: {
        network: HEDERA_NETWORK,
        accountId,
        privateKey,
        maxPerPayment: hbarFromEnv(env, "HEDERA_X402_MAX_HBAR", DEFAULT_MAX_PER_PAYMENT_HBAR),
        runBudget: hbarFromEnv(env, "HEDERA_X402_TURN_BUDGET_HBAR", DEFAULT_RUN_BUDGET_HBAR),
        allowedPayees: new Set(payees),
      },
    };
  } catch (err) {
    return invalid(err instanceof Error ? err.message : String(err));
  }
}

export function buildHederaScheme(config: HederaConfig): ExactHederaScheme {
  const signer = createClientHederaSigner(config.accountId, parseKey(config.privateKey), { network: config.network });
  return new ExactHederaScheme(signer);
}

// ── run budget ───────────────────────────────────────────────────────────────

/**
 * What the whole server run may spend. `reserve` is checked and charged in one synchronous step, so
 * parallel tool calls cannot each pass the check and together overshoot. It is charged when the payment
 * is signed, not when it settles: a retry loop cannot stack past the budget either.
 */
export class RunBudget {
  private spent = 0n;

  constructor(readonly total: bigint) {}

  remaining(): bigint {
    return this.total - this.spent;
  }

  reserve(amount: bigint): boolean {
    if (amount > this.remaining()) return false;
    this.spent += amount;
    return true;
  }

  release(amount: bigint): void {
    this.spent = this.spent > amount ? this.spent - amount : 0n;
  }
}

// ── policies ─────────────────────────────────────────────────────────────────

/** Only native HBAR on Hedera. Any other Hedera asset the service offers is dropped; other rails are untouched. */
export function hbarOnlyPolicy(notes: string[]): PaymentPolicy {
  return (_version, reqs) => {
    const hedera = reqs.filter(isHederaRequirement);
    if (hedera.length > 0 && !hedera.some((r) => r.asset === HBAR_ASSET)) {
      const offered = [...new Set(hedera.map((r) => `${r.network}/${r.asset}`))].join(", ");
      notes.push(`Hedera guard: the service offered no native HBAR option (it offered ${offered}); this server pays HBAR only.`);
    }
    return reqs.filter((r) => !isHederaRequirement(r) || r.asset === HBAR_ASSET);
  };
}

export function payeePolicy(allowed: ReadonlySet<string>, notes: string[]): PaymentPolicy {
  return (_version, reqs) =>
    reqs.filter((r) => {
      if (!isHederaRequirement(r)) return true;
      const payee = normalizeAccountId(r.payTo);
      if (allowed.has(payee)) return true;
      notes.push(`Hedera guard: payee ${payee} is not on the allowlist (${[...allowed].join(", ")}).`);
      return false;
    });
}

export function amountPolicy(maxPerPayment: bigint, budget: RunBudget, notes: string[]): PaymentPolicy {
  return (_version, reqs) =>
    reqs.filter((r) => {
      if (!isHederaRequirement(r)) return true;
      const amount = parseTinybars(r.amount);
      if (amount === null) {
        notes.push(`Hedera guard: the service asked for an unreadable amount ("${r.amount}").`);
        return false;
      }
      if (amount > maxPerPayment) {
        notes.push(`Hedera guard: ${formatHbar(amount)} is over the per-payment cap of ${formatHbar(maxPerPayment)}.`);
        return false;
      }
      if (amount > budget.remaining()) {
        notes.push(
          `Hedera guard: ${formatHbar(amount)} would exceed this run's budget (${formatHbar(budget.remaining())} left of ${formatHbar(budget.total)}).`,
        );
        return false;
      }
      return true;
    });
}
