// Shared helpers for the Hedera setup scripts (create-hedera-accounts.js, setup-hedera.js).
// Public identifiers only: nothing secret lives in this file.
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { PrivateKey } from "@hiero-ledger/sdk";

export const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MIRROR = "https://testnet.mirrornode.hedera.com/api/v1";
export const HASHSCAN = "https://hashscan.io/testnet";

/** A failure the user can fix. Printed without a stack trace. */
export class CliError extends Error {}

// ── Retired by the 2026-12 key rotation ─────────────────────────────────────
// The old AgentA key was committed to this repo's git history, so it is public.
// The scripts refuse these ids, keys and addresses so a stale .env cannot bring them back.
export const RETIRED_ACCOUNTS = new Map([
  ["0.0.4528625", "the old AgentA operator. Its private key was committed to git history and is public"],
  ["0.0.11703949", "the old AgentB account, replaced during the key rotation"],
]);

export const RETIRED_TOPICS = new Map([
  ["0.0.11703950", "the old audit topic. It has no admin key, so it can never be rotated, and its submit key is the leaked AgentA key"],
]);

// Compressed secp256k1 public keys, as the Mirror Node reports them.
export const RETIRED_PUBLIC_KEYS = new Map([
  ["034181dbad95fc3af57fa7c27fd55cdef20b49b3c7f0962d177ab40640bf7b838b", "leaked AgentA key"],
  ["02ca5fe7a319d6631491bf5e99f5f84d7689c9e45e33a690176f83c2e752fe24fc", "retired AgentB key"],
]);

export const RETIRED_CONTRACTS = new Map(
  [
    ["0x469e747e4bEe661989DC7b1C988E0fBC87d5826d", "old AgentIdentityRegistry"],
    ["0xdaB66B53c1041Ac60cD238beAe885f8741415025", "old AgentReputationRegistry"],
    ["0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6", "old AgentTreasuryGuard"],
  ].map(([address, name]) => [address.toLowerCase(), name])
);

// ── CLI plumbing ────────────────────────────────────────────────────────────

/** Load antiphon/server/.env regardless of the shell's working directory. Shell variables win. */
export function loadEnv() {
  dotenv.config({ path: path.join(SERVER_DIR, ".env"), quiet: true });
}

/**
 * Strict parser: an unknown option aborts instead of being ignored, so a typo such as
 * `--dryrun` can never turn a rehearsal into a real run that spends HBAR.
 */
export function parseArgs(argv, { flags = [], values = [] } = {}) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) throw new CliError(`Unexpected argument "${arg}". Try --help.`);
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    if (flags.includes(name)) {
      if (inline !== undefined) throw new CliError(`--${name} does not take a value.`);
      out[name] = true;
    } else if (values.includes(name)) {
      const value = inline ?? argv[++i];
      if (value === undefined || value.startsWith("--")) throw new CliError(`--${name} needs a value.`);
      out[name] = value;
    } else {
      throw new CliError(`Unknown option --${name}. Try --help.`);
    }
  }
  return out;
}

export function runCli(main) {
  main().catch((err) => {
    if (err instanceof CliError) {
      console.error(`\n✖ ${err.message}\n`);
    } else {
      console.error(err);
    }
    process.exit(1);
  });
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function requireTestnet() {
  const network = (process.env.HEDERA_NETWORK || "testnet").trim().toLowerCase();
  if (network !== "testnet") {
    throw new CliError(
      `HEDERA_NETWORK=${network}. These scripts are testnet-only; create mainnet accounts in a wallet and deploy mainnet separately.`
    );
  }
}

// ── Reading and validating env values (never echoes a secret) ───────────────

export function accountIdFromEnv(name, { allowRetired = false } = {}) {
  const value = (process.env[name] ?? "").trim();
  if (!value) throw new CliError(`${name} is not set. Add it to antiphon/server/.env (see .env.example).`);
  if (!/^0\.0\.\d+$/.test(value)) {
    throw new CliError(`${name}="${value}" is not a Hedera account id (expected 0.0.<number>).`);
  }
  const retired = RETIRED_ACCOUNTS.get(value);
  if (retired && !allowRetired) {
    throw new CliError(`${name}=${value} is ${retired}.\n  Run \`npm run hedera:accounts\`, then put the new ids and keys in .env.`);
  }
  return value;
}

/** Returns null when unset. Throws when malformed or retired. */
export function topicIdFromEnv(name) {
  const value = (process.env[name] ?? "").trim();
  if (!value) return null;
  if (!/^0\.0\.\d+$/.test(value)) throw new CliError(`${name}="${value}" is not a Hedera topic id (expected 0.0.<number>).`);
  const retired = RETIRED_TOPICS.get(value);
  if (retired) {
    throw new CliError(`${name}=${value} is ${retired}.\n  Unset it (or leave it empty) so \`npm run hedera:topic\` creates a new topic.`);
  }
  return value;
}

export function privateKeyFromEnv(name, { allowRetired = false } = {}) {
  const raw = (process.env[name] ?? "").trim();
  if (!raw) throw new CliError(`${name} is not set. Add it to antiphon/server/.env (see .env.example).`);
  let key;
  try {
    key = PrivateKey.fromStringECDSA(raw.replace(/^0x/i, ""));
  } catch {
    throw new CliError(`${name} is not a valid ECDSA (secp256k1) private key. Expected 64 hex characters, with or without 0x.`);
  }
  const retired = RETIRED_PUBLIC_KEYS.get(key.publicKey.toStringRaw());
  if (retired && !allowRetired) {
    throw new CliError(`${name} is the ${retired}. Refusing to use it.\n  Run \`npm run hedera:accounts\` and use the new AgentA key instead.`);
  }
  return key;
}

export function contractFromEnv(name) {
  const value = (process.env[name] ?? "").trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(value)) {
    throw new CliError(`${name} is not set to a contract address. Deploy first, then add it to .env.`);
  }
  const retired = RETIRED_CONTRACTS.get(value.toLowerCase());
  if (retired) throw new CliError(`${name}=${value} is the ${retired} (retired). Use the address from the new deployment.`);
  return value;
}

// ── Mirror Node (public, read-only) ─────────────────────────────────────────

async function mirrorGet(route) {
  let res;
  try {
    res = await fetch(`${MIRROR}${route}`, {
      signal: AbortSignal.timeout(15_000),
      headers: { accept: "application/json" },
    });
  } catch (err) {
    throw new CliError(`Could not reach the Hedera testnet Mirror Node (${err?.cause?.code ?? err?.name ?? "network error"}). Check your connection and retry.`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new CliError(`Mirror Node ${route} answered HTTP ${res.status}.`);
  return res.json();
}

export const fetchAccount = (accountId) => mirrorGet(`/accounts/${accountId}?transactions=false`);
export const fetchTopic = (topicId) => mirrorGet(`/topics/${topicId}`);

export const toHbar = (tinybars) => `${(Number(tinybars) / 1e8).toFixed(4)} HBAR`;
