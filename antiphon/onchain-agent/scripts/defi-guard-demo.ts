#!/usr/bin/env -S npx tsx
/**
 * Slice 6: one real guard-enforced swap through AgentTreasuryGuard (1 HBAR -> USDC via
 * SaucerSwap V1), then one guard-rejected over-cap action recorded without moving funds.
 * Both logged to HCS via lib/hedera/defi-engine.ts (the same code an admin-triggered run uses).
 * Hedera Testnet only — the engine refuses mainnet outright.
 *
 * Usage: npx tsx scripts/defi-guard-demo.ts
 * Reads .env in this directory. Prints addresses, amounts and tx ids; never a key.
 */

import { fileURLToPath } from "node:url";

try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // No .env file: fine if the shell already exports these.
}

// Dynamic import, deliberately: a static `import` is hoisted above this file's own top-level
// code, so lib/hedera/client.ts's eager contractFromEnv() calls would run before loadEnvFile().
async function main() {
  const { getGuardStatus, runGuardedDefiDemo } = await import("@/lib/hedera/defi-engine");
  console.log("Reading AgentTreasuryGuard status on hedera:testnet...");
  const status = await getGuardStatus("testnet");
  console.log(JSON.stringify(status, null, 2));

  if (!status.operatorMatches) {
    console.error(
      `Refusing to proceed: on-chain agentOperator() is ${status.agentOperator}, ` +
        "which does not match AgentA's configured key.",
    );
    process.exitCode = 1;
    return;
  }
  if (status.paused) {
    console.error("Refusing to proceed: the Guard is paused.");
    process.exitCode = 1;
    return;
  }

  console.log("\nAttempting a 1 HBAR guarded swap (oracle-checked first), then one over-cap blocked action...\n");
  const result = await runGuardedDefiDemo({ hbarIn: 1, network: "testnet" });

  console.log(`Oracle check: ${result.allowed.oracleCheck.summary}`);
  if (result.allowed.executed) {
    console.log("Swap executed:");
    console.log(`  tx: ${result.allowed.txHash}`);
    console.log(`  HashScan: ${result.allowed.hashScanUrl}`);
  } else {
    console.log("Swap SKIPPED (oracle check failed) — no funds moved.");
  }
  console.log(`  decision id: ${result.allowed.decision.id} (HCS seq ${result.allowed.decision.hcsSequenceNumber})`);

  console.log("\nBlocked action:");
  console.log(`  tx: ${result.blocked.txHash}`);
  console.log(`  reason: ${result.blocked.reason}`);
  console.log(`  HashScan: ${result.blocked.hashScanUrl}`);
  console.log(`  decision id: ${result.blocked.decision.id} (HCS seq ${result.blocked.decision.hcsSequenceNumber})`);
}

main();
