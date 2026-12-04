#!/usr/bin/env node
/**
 * Creates fresh ECDSA accounts on Hedera TESTNET: AgentA (operator), AgentB, Pinata and the Guard admin.
 *
 */
import fs from "node:fs";
import path from "node:path";
import { MirrorNodeAccountBalanceQuery, Client, PrivateKey } from "@hiero-ledger/sdk";
import {
  CliError,
  HASHSCAN,
  RETIRED_ACCOUNTS,
  SERVER_DIR,
  accountIdFromEnv,
  fetchAccount,
  loadEnv,
  parseArgs,
  privateKeyFromEnv,
  requireTestnet,
  runCli,
  sleep,
  toHbar,
} from "./lib/hedera-common.js";
import { ROLES, buildAccountCreateTx, renderEnvFile } from "./lib/hedera-builders.js";

const USAGE = `
Usage (run from antiphon/server):
  npm run hedera:accounts -- [options]

Creates fresh ECDSA accounts on Hedera TESTNET and writes their keys to a gitignored file.
Funding comes from HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY in antiphon/server/.env.

Options:
  --dry-run          Rehearse: build the transactions offline, send nothing, write nothing.
  --roles a,b,c      Accounts to create: agentA,agentB,pinata,guardAdmin (default: all four).
                     Already have the first three? Add only the Guard admin: --roles guardAdmin
  --agent-a-hbar N   Initial HBAR for AgentA (default 60).
  --agent-b-hbar N   Initial HBAR for AgentB (default 20).
  --pinata-hbar N    Initial HBAR for Pinata (default 10).
  --guard-admin-hbar N  Initial HBAR for the Guard admin (default 50: about 21 to deploy, 20 for the Guard treasury, some spare).
  --out PATH         Key file (default antiphon/server/.env.hedera.generated). Never overwrites.
  --help             Show this text.

Note: pass options after "--" so npm does not swallow them, e.g. npm run hedera:accounts -- --dry-run
`;

// Observed on testnet: each account creation costs about 1.04 HBAR in fees. Budget a little more.
const FEE_BUDGET_HBAR_PER_ACCOUNT = 1.5;
const estimatedSpendHbar = (plan) =>
  plan.reduce((sum, { hbar }) => sum + hbar, 0) + FEE_BUDGET_HBAR_PER_ACCOUNT * plan.length;

function parseHbar(value, fallback, flag) {
  if (value === undefined) return fallback;
  const hbar = Number(value);
  if (!Number.isFinite(hbar) || hbar <= 0 || hbar > 1000) {
    throw new CliError(`${flag} must be a number between 0 and 1000 (got "${value}").`);
  }
  return hbar;
}

function makePlan(args) {
  const wanted = args.roles ? args.roles.split(",").map((s) => s.trim()).filter(Boolean) : ROLES.map((r) => r.id);
  const valid = ROLES.map((r) => r.id);
  const unknown = wanted.filter((id) => !valid.includes(id));
  if (unknown.length) throw new CliError(`Unknown role(s) in --roles: ${unknown.join(", ")}. Valid: ${valid.join(", ")}.`);
  if (wanted.length === 0) throw new CliError("--roles is empty.");
  if (new Set(wanted).size !== wanted.length) throw new CliError("--roles lists the same role twice.");

  const flagFor = {
    agentA: "--agent-a-hbar",
    agentB: "--agent-b-hbar",
    pinata: "--pinata-hbar",
    guardAdmin: "--guard-admin-hbar",
  };
  return ROLES.filter((role) => wanted.includes(role.id)).map((role) => ({
    role,
    hbar: parseHbar(args[flagFor[role.id].slice(2)], role.defaultHbar, flagFor[role.id]),
  }));
}

function dryRun(plan) {
  console.log("DRY RUN: nothing is sent to the network and no file is written.\n");

  const idSet = Boolean(process.env.HEDERA_ACCOUNT_ID);
  const keySet = Boolean(process.env.HEDERA_PRIVATE_KEY);
  if (idSet && keySet) {
    const funderId = accountIdFromEnv("HEDERA_ACCOUNT_ID", { allowRetired: true });
    privateKeyFromEnv("HEDERA_PRIVATE_KEY", { allowRetired: true });
    console.log(`Funder ${funderId}: id and key parse correctly.`);
  } else {
    console.log("Funder: HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY not both set. A real run needs them in server env.");
  }

  // Placeholder operator only so the SDK can serialize the transactions. Nothing is signed or sent.
  const client = Client.forTestnet().setOperator("0.0.2", PrivateKey.generateECDSA());
  try {
    for (const { role, hbar } of plan) {
      const tx = buildAccountCreateTx(role, PrivateKey.generateECDSA(), hbar).freezeWith(client);
      console.log(`Would create ${role.label} with ${hbar} HBAR (transaction builds, ${tx.toBytes().length} bytes).`);
    }
  } finally {
    client.close();
  }
  console.log(`\nA real run would spend about ${estimatedSpendHbar(plan)} HBAR from the funder (accounts + fees).`);
}

async function preflight(client, funderId, funderKey, plan) {
  const info = await fetchAccount(funderId).catch(() => null);
  if (!info) {
    console.log(`Could not read ${funderId} from the Mirror Node; skipping the key-match check.`);
  } else if (
    info.key?._type === "ECDSA_SECP256K1" &&
    info.key.key.toLowerCase() !== funderKey.publicKey.toStringRaw().toLowerCase()
  ) {
    throw new CliError(`HEDERA_PRIVATE_KEY does not control ${funderId} (the public keys differ). Fix .env first.`);
  }

  const balance = await new MirrorNodeAccountBalanceQuery().setAccountId(funderId).execute(client);
  const have = balance.hbars.toTinybars().toNumber();
  const need = estimatedSpendHbar(plan) * 1e8;
  if (have < need) {
    throw new CliError(
      `${funderId} holds ${toHbar(have)} but this run needs about ${toHbar(need)} (accounts + fees).\n  Lower the --*-hbar values, or top up at https://portal.hedera.com/faucet.`
    );
  }
  console.log(`Funder ${funderId} holds ${toHbar(have)}; this run spends about ${toHbar(need)}.`);
}

/** true = key and EVM alias match, false = mismatch, null = not visible on the Mirror Node yet. */
async function verifyOnMirror(entry) {
  const publicKey = entry.privateKey.publicKey.toStringRaw().toLowerCase();
  const evm = `0x${entry.privateKey.publicKey.toEvmAddress()}`.toLowerCase();
  for (let attempt = 0; attempt < 8; attempt++) {
    const info = await fetchAccount(entry.accountId).catch(() => null);
    if (info) return info.key?.key?.toLowerCase() === publicKey && info.evm_address?.toLowerCase() === evm;
    await sleep(2_000);
  }
  return null;
}

async function main() {
  loadEnv();
  const args = parseArgs(process.argv.slice(2), {
    flags: ["dry-run", "help"],
    values: ["roles", "agent-a-hbar", "agent-b-hbar", "pinata-hbar", "guard-admin-hbar", "out"],
  });
  if (args.help) return void console.log(USAGE);
  requireTestnet();

  const plan = makePlan(args);
  if (args["dry-run"]) return dryRun(plan);

  const outPath = path.resolve(args.out ?? path.join(SERVER_DIR, ".env.hedera.generated"));
  if (fs.existsSync(outPath)) {
    throw new CliError(
      `${outPath} already exists and may hold the only copy of earlier keys.\n  Move or delete it, or choose another file with --out.`
    );
  }

  const funderId = accountIdFromEnv("HEDERA_ACCOUNT_ID", { allowRetired: true });
  const funderKey = privateKeyFromEnv("HEDERA_PRIVATE_KEY", { allowRetired: true });
  if (RETIRED_ACCOUNTS.has(funderId)) {
    console.log(`Funder ${funderId} is the retired account. Using it once to seed the new accounts is fine:`);
    console.log("they get brand-new keys. After this run, point .env at the NEW AgentA.\n");
  }

  const client = Client.forTestnet().setOperator(funderId, funderKey);
  try {
    await preflight(client, funderId, funderKey, plan);

    const createdAt = new Date().toISOString();
    const entries = plan.map(({ role, hbar }) => ({ role, hbar, privateKey: PrivateKey.generateECDSA(), accountId: null }));

    // Persist the keys BEFORE spending anything: if the process dies after an account exists,
    // its key is already on disk. Mode 0600, create-only.
    fs.writeFileSync(outPath, renderEnvFile(entries, createdAt), { flag: "wx", mode: 0o600 });
    console.log(`Keys saved to ${outPath} (mode 600). They are not printed here on purpose.\n`);

    try {
      for (const entry of entries) {
        const response = await buildAccountCreateTx(entry.role, entry.privateKey, entry.hbar).execute(client);
        const receipt = await response.getReceipt(client);
        entry.accountId = receipt.accountId.toString();
        fs.writeFileSync(outPath, renderEnvFile(entries, createdAt), { mode: 0o600 });
        console.log(`✔ created ${entry.role.label}: ${entry.accountId}`);
      }
    } catch (err) {
      const done = entries.filter((e) => e.accountId).map((e) => `${e.role.id}=${e.accountId}`);
      console.error(`\nStopped part-way. Created so far: ${done.length ? done.join(", ") : "nothing"}. They are recorded in ${outPath}.`);
      throw err;
    }

    console.log("\nChecking the new accounts on the Mirror Node...");
    for (const entry of entries) {
      const ok = await verifyOnMirror(entry);
      const evm = `0x${entry.privateKey.publicKey.toEvmAddress()}`;
      const status = ok === true ? "key + EVM alias verified" : ok === false ? "MISMATCH, do not use" : "not indexed yet (re-check on HashScan)";
      console.log(`  ${entry.role.id.padEnd(10)} ${entry.accountId}  ${evm}  [${status}]`);
      console.log(`             ${HASHSCAN}/account/${entry.accountId}`);
    }

    console.log(`
Next:
  1. Open ${path.relative(process.cwd(), outPath) || outPath} in an editor, copy the lines into the .env files, then delete it.
     The Guard admin lines (GUARD_ADMIN_*) go only into contracts/rachax402/.env, unchanged, for the deploy.
  2. npm run hedera:topic
`);
  } finally {
    client.close();
  }
}

runCli(main);
