#!/usr/bin/env -S npx tsx
/**
 * One real Hedera x402 payment through AgentA's own payer (lib/agent/x402-hedera.ts) —
 * the same code path a chat turn uses, not the standalone antiphon/server CLI script.
 * On success this writes a COST row to the live HCS audit topic (irreversible, public).
 *
 * Usage: npx tsx scripts/agentA-hedera-live-payment.ts
 * Reads .env in this directory. Prints addresses, amounts and tx ids; never a key.
 */

import { fileURLToPath } from "node:url";

// Standalone script, not `next dev`, so load .env ourselves (Node 20.6+ native loader; never overrides the shell).
try {
  process.loadEnvFile(fileURLToPath(new URL("../.env", import.meta.url)));
} catch {
  // No .env file: fine if the shell already exports these.
}

import { getHederaNetwork } from "@/lib/hedera/client";
import { hederaPaidRequest, describePaidFailure, summarizePayment } from "@/lib/agent/x402-hedera";

const ANALYZER_URL = "https://rachax402-analyzer.vercel.app/analyze";
// Already staged (unpaid) on Pinata by the proof run on 2026-12-04; reused so this script needs no PINATA_JWT.
const INPUT_CID = "bafkreidezpem6ubunudh6xitylmgnwpbhqjg5ru4x2qu7cdfyavfofqns4";

async function main() {
  const network = getHederaNetwork();
  console.log(`AgentA → ${ANALYZER_URL} on hedera:${network}`);

  const result = await hederaPaidRequest({
    network,
    url: ANALYZER_URL,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inputCID: INPUT_CID, requirements: "statistical analysis" }),
    },
  });

  if (!result.ok) {
    console.error(describePaidFailure(result));
    process.exitCode = 1;
    return;
  }

  const body = await result.response.text();
  const summary = summarizePayment(result.payment, result.ledger);
  console.log("\nPayment:", JSON.stringify(summary, null, 2));
  console.log("\nService response:", body.slice(0, 1000));
}

main();
