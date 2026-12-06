import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth/is-admin";
import { getGuardStatus, runGuardedDefiDemo } from "@/lib/hedera/defi-engine";

/**
 * Admin-only, testnet-only trigger for Slice 6's guarded DeFi demo: one real allowed swap
 * through AgentTreasuryGuard, one guard-rejected over-cap action. Both logged to HCS.
 * GET reads the Guard's live on-chain status; POST executes the demo once.
 */

/** viem's `.shortMessage` is the one-line summary; `.message` also carries Docs/Version/Request ID noise. */
function describeError(err: unknown): string {
  if (err && typeof err === "object" && "shortMessage" in err && typeof err.shortMessage === "string") {
    return err.shortMessage;
  }
  return err instanceof Error ? err.message : "Unknown error";
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const status = await getGuardStatus("testnet");
    return NextResponse.json({ ok: true, status });
  } catch (err) {
    return NextResponse.json({ ok: false, error: describeError(err) }, { status: 500 });
  }
}

export async function POST() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  try {
    const result = await runGuardedDefiDemo({ hbarIn: 1, network: "testnet" });
    return NextResponse.json({ ok: true, result });
  } catch (err) {
    return NextResponse.json({ ok: false, error: describeError(err) }, { status: 500 });
  }
}
