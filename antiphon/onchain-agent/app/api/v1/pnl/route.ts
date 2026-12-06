import { NextResponse } from "next/server";
import { getLedgerSummaryAndEntries } from "@/lib/hedera/hcs-ledger";
import { getHederaOperatorConfig } from "@/lib/hedera/client";

/**
 * GET /api/v1/pnl — public, free, read-only P&L summary (mirrors /ledger's KPI row).
 * No payment, no auth: this is the data an external agent (or the MCP `get_agent_pnl`
 * tool) reads to decide whether AgentA is worth hiring, before it pays /api/v1/hire.
 */

export async function GET() {
  const { summary } = await getLedgerSummaryAndEntries(50);
  const { accountId } = getHederaOperatorConfig();

  return NextResponse.json({
    agent: "AgentA",
    accountId: accountId || null,
    network: summary.network,
    netPnlUsd: summary.netPnlUsd,
    totalRevenueUsd: summary.totalRevenueUsd,
    totalSpendUsd: summary.totalSpendUsd,
    profitable: summary.profitable,
    entryCount: summary.entryCount,
    decisionCount: summary.decisionCount,
    approvedDecisions: summary.approvedDecisions,
    rejectedDecisions: summary.rejectedDecisions,
    hcsTopicId: summary.topicId || null,
    hcsTopicHashScanUrl: summary.topicHashScanUrl || null,
    generatedAt: new Date().toISOString(),
  });
}
