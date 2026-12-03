import { TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma.client";
import {
  createHederaClient,
  describeMissingOperator,
  describeMissingTopic,
  fetchHcsTopicMessages,
  getHashScanTopicUrl,
  getHashScanTxUrl,
  getHederaNetwork,
  getHederaOperatorConfig,
  type HederaNetwork,
} from "./client";

export type LedgerEntryType = "REVENUE" | "COST";
export type LedgerCategory =
  | "x402_inbound"
  | "inference"
  | "subcontract"
  | "gas"
  | "data";

export interface LedgerEntryInput {
  type: LedgerEntryType;
  category: LedgerCategory;
  counterparty?: string;
  endpoint?: string;
  amountUsd: number;
  amountHbar?: number;
  tokenSymbol?: string;
  txId?: string;
  metadata?: Record<string, unknown>;
  network?: HederaNetwork;
}

export interface DefiDecisionInput {
  strategyTag: string;
  actionType: "SWAP" | "HOLD" | "REBALANCE" | "GUARD_TEST";
  targetRouter: string;
  amountWei: string;
  amountHbar: number;
  slippageBps: number;
  guardAllowed: boolean;
  guardReason: string;
  signalSummary: string;
  reasoning: string;
  marketSnapshot: Record<string, unknown>;
  txHash?: string;
  network?: HederaNetwork;
}

export interface HcsSubmissionResult {
  submitted: boolean;
  topicId: string;
  sequenceNumber: number | null;
  hcsTxId: string | null;
  topicHashScanUrl: string;
  txHashScanUrl: string | null;
  error?: string;
}

export interface RecordedLedgerEntry {
  id: string;
  type: LedgerEntryType;
  category: LedgerCategory;
  counterparty?: string | null;
  endpoint?: string | null;
  amountUsd: number;
  amountHbar?: number | null;
  tokenSymbol: string;
  network: string;
  txId?: string | null;
  hashScanUrl?: string | null;
  hcsTopicId?: string | null;
  hcsSequenceNumber?: number | null;
  hcsConsensusTime?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
}

export interface RecordedDefiDecision {
  id: string;
  strategyTag: string;
  actionType: string;
  targetRouter: string;
  amountWei: string;
  amountHbar: number;
  slippageBps: number;
  guardAllowed: boolean;
  guardReason: string;
  signalSummary: string;
  reasoning: string;
  marketSnapshot: Record<string, unknown>;
  txHash?: string | null;
  hashScanUrl?: string | null;
  hcsTopicId?: string | null;
  hcsSequenceNumber?: number | null;
  hcsConsensusTime?: string | null;
  network: string;
  createdAt: string;
}

const inMemoryLedgerCache: RecordedLedgerEntry[] = [];
const inMemoryDecisionCache: RecordedDefiDecision[] = [];

export async function submitHcsAuditMessage(
  payload: Record<string, unknown>,
  network: HederaNetwork = getHederaNetwork(),
): Promise<HcsSubmissionResult> {
  const operator = getHederaOperatorConfig();
  const { topicId } = operator;
  const topicHashScanUrl = topicId ? getHashScanTopicUrl(topicId, network) : "";

  const topicProblem = describeMissingTopic(operator);
  if (topicProblem) {
    return {
      submitted: false,
      topicId,
      sequenceNumber: null,
      hcsTxId: null,
      topicHashScanUrl,
      txHashScanUrl: null,
      error: topicProblem,
    };
  }

  const { client, operatorKey } = createHederaClient(network);
  if (!operatorKey) {
    client.close();
    return {
      submitted: false,
      topicId,
      sequenceNumber: null,
      hcsTxId: null,
      topicHashScanUrl,
      txHashScanUrl: null,
      error: describeMissingOperator(operator) ?? "HEDERA_PRIVATE_KEY not configured",
    };
  }

  try {
    const messageJson = JSON.stringify({
      version: "1.0",
      timestamp: new Date().toISOString(),
      network: `hedera:${network}`,
      ...payload,
    });

    const tx = await new TopicMessageSubmitTransaction()
      .setTopicId(topicId)
      .setMessage(messageJson)
      .execute(client);

    const receipt = await tx.getReceipt(client);
    const sequenceNumber = receipt.topicSequenceNumber
      ? Number(receipt.topicSequenceNumber.toString())
      : null;
    const hcsTxId = tx.transactionId ? tx.transactionId.toString() : null;

    return {
      submitted: true,
      topicId,
      sequenceNumber,
      hcsTxId,
      topicHashScanUrl,
      txHashScanUrl: hcsTxId ? getHashScanTxUrl(hcsTxId, network) : null,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      submitted: false,
      topicId,
      sequenceNumber: null,
      hcsTxId: null,
      topicHashScanUrl,
      txHashScanUrl: null,
      error: message,
    };
  } finally {
    client.close();
  }
}

export async function recordLedgerEntry(
  input: LedgerEntryInput,
): Promise<{ entry: RecordedLedgerEntry; hcs: HcsSubmissionResult }> {
  const network = input.network ?? getHederaNetwork();
  const networkLabel = `hedera:${network}`;
  const tokenSymbol = input.tokenSymbol ?? "HBAR";

  const hcs = await submitHcsAuditMessage(
    {
      type: input.type,
      category: input.category,
      counterparty: input.counterparty ?? null,
      endpoint: input.endpoint ?? null,
      amountUsd: input.amountUsd,
      amountHbar: input.amountHbar ?? null,
      tokenSymbol,
      txId: input.txId ?? null,
      metadata: input.metadata ?? {},
    },
    network,
  );

  const resolvedTxId = input.txId || hcs.hcsTxId || null;
  const hashScanUrl = resolvedTxId
    ? getHashScanTxUrl(resolvedTxId, network)
    : hcs.topicHashScanUrl;

  const fallbackEntry: RecordedLedgerEntry = {
    id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type: input.type,
    category: input.category,
    counterparty: input.counterparty ?? null,
    endpoint: input.endpoint ?? null,
    amountUsd: input.amountUsd,
    amountHbar: input.amountHbar ?? null,
    tokenSymbol,
    network: networkLabel,
    txId: resolvedTxId,
    hashScanUrl,
    hcsTopicId: hcs.topicId,
    hcsSequenceNumber: hcs.sequenceNumber,
    hcsConsensusTime: new Date().toISOString(),
    metadata: input.metadata ?? null,
    createdAt: new Date().toISOString(),
  };

  try {
    const created = await prisma.ledgerEntry.create({
      data: {
        type: input.type,
        category: input.category,
        counterparty: input.counterparty,
        endpoint: input.endpoint,
        amountUsd: input.amountUsd,
        amountHbar: input.amountHbar,
        tokenSymbol,
        network: networkLabel,
        txId: resolvedTxId,
        hashScanUrl,
        hcsTopicId: hcs.topicId,
        hcsSequenceNumber: hcs.sequenceNumber,
        hcsConsensusTime: fallbackEntry.hcsConsensusTime,
        metadata: (input.metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue,
      },
    });

    const recorded: RecordedLedgerEntry = {
      id: created.id,
      type: created.type as LedgerEntryType,
      category: created.category as LedgerCategory,
      counterparty: created.counterparty,
      endpoint: created.endpoint,
      amountUsd: created.amountUsd,
      amountHbar: created.amountHbar,
      tokenSymbol: created.tokenSymbol,
      network: created.network,
      txId: created.txId,
      hashScanUrl: created.hashScanUrl,
      hcsTopicId: created.hcsTopicId,
      hcsSequenceNumber: created.hcsSequenceNumber,
      hcsConsensusTime: created.hcsConsensusTime,
      metadata: (created.metadata as Record<string, unknown> | null) ?? null,
      createdAt: created.createdAt.toISOString(),
    };
    inMemoryLedgerCache.unshift(recorded);
    return { entry: recorded, hcs };
  } catch {
    inMemoryLedgerCache.unshift(fallbackEntry);
    return { entry: fallbackEntry, hcs };
  }
}

export async function recordDefiDecision(
  input: DefiDecisionInput,
): Promise<{ decision: RecordedDefiDecision; hcs: HcsSubmissionResult }> {
  const network = input.network ?? getHederaNetwork();
  const networkLabel = `hedera:${network}`;

  const hcs = await submitHcsAuditMessage(
    {
      type: "DEFI_DECISION",
      strategyTag: input.strategyTag,
      actionType: input.actionType,
      targetRouter: input.targetRouter,
      amountWei: input.amountWei,
      amountHbar: input.amountHbar,
      slippageBps: input.slippageBps,
      guardAllowed: input.guardAllowed,
      guardReason: input.guardReason,
      signalSummary: input.signalSummary,
      reasoning: input.reasoning,
      marketSnapshot: input.marketSnapshot,
      txHash: input.txHash ?? null,
    },
    network,
  );

  const resolvedTxHash = input.txHash || hcs.hcsTxId || null;
  const hashScanUrl = resolvedTxHash
    ? getHashScanTxUrl(resolvedTxHash, network)
    : hcs.topicHashScanUrl;

  const fallbackDecision: RecordedDefiDecision = {
    id: `dec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    strategyTag: input.strategyTag,
    actionType: input.actionType,
    targetRouter: input.targetRouter,
    amountWei: input.amountWei,
    amountHbar: input.amountHbar,
    slippageBps: input.slippageBps,
    guardAllowed: input.guardAllowed,
    guardReason: input.guardReason,
    signalSummary: input.signalSummary,
    reasoning: input.reasoning,
    marketSnapshot: input.marketSnapshot,
    txHash: resolvedTxHash,
    hashScanUrl,
    hcsTopicId: hcs.topicId,
    hcsSequenceNumber: hcs.sequenceNumber,
    hcsConsensusTime: new Date().toISOString(),
    network: networkLabel,
    createdAt: new Date().toISOString(),
  };

  try {
    const created = await prisma.defiDecision.create({
      data: {
        strategyTag: input.strategyTag,
        actionType: input.actionType,
        targetRouter: input.targetRouter,
        amountWei: input.amountWei,
        amountHbar: input.amountHbar,
        slippageBps: input.slippageBps,
        guardAllowed: input.guardAllowed,
        guardReason: input.guardReason,
        signalSummary: input.signalSummary,
        reasoning: input.reasoning,
        marketSnapshot: input.marketSnapshot as Prisma.InputJsonValue,
        txHash: resolvedTxHash,
        hashScanUrl,
        hcsTopicId: hcs.topicId,
        hcsSequenceNumber: hcs.sequenceNumber,
        hcsConsensusTime: fallbackDecision.hcsConsensusTime,
        network: networkLabel,
      },
    });

    const recorded: RecordedDefiDecision = {
      id: created.id,
      strategyTag: created.strategyTag,
      actionType: created.actionType,
      targetRouter: created.targetRouter,
      amountWei: created.amountWei,
      amountHbar: created.amountHbar,
      slippageBps: created.slippageBps,
      guardAllowed: created.guardAllowed,
      guardReason: created.guardReason,
      signalSummary: created.signalSummary,
      reasoning: created.reasoning,
      marketSnapshot:
        (created.marketSnapshot as Record<string, unknown> | null) ?? {},
      txHash: created.txHash,
      hashScanUrl: created.hashScanUrl,
      hcsTopicId: created.hcsTopicId,
      hcsSequenceNumber: created.hcsSequenceNumber,
      hcsConsensusTime: created.hcsConsensusTime,
      network: created.network,
      createdAt: created.createdAt.toISOString(),
    };
    inMemoryDecisionCache.unshift(recorded);
    return { decision: recorded, hcs };
  } catch {
    inMemoryDecisionCache.unshift(fallbackDecision);
    return { decision: fallbackDecision, hcs };
  }
}

export async function getLedgerSummaryAndEntries(limit = 50): Promise<{
  entries: RecordedLedgerEntry[];
  decisions: RecordedDefiDecision[];
  summary: {
    totalRevenueUsd: number;
    totalSpendUsd: number;
    netPnlUsd: number;
    profitable: boolean;
    entryCount: number;
    decisionCount: number;
    approvedDecisions: number;
    rejectedDecisions: number;
    topicId: string;
    topicHashScanUrl: string;
    network: string;
  };
}> {
  const network = getHederaNetwork();
  const { topicId } = getHederaOperatorConfig();
  const topicHashScanUrl = topicId ? getHashScanTopicUrl(topicId, network) : "";

  let entries: RecordedLedgerEntry[] = [];
  let decisions: RecordedDefiDecision[] = [];

  try {
    const [dbEntries, dbDecisions] = await Promise.all([
      prisma.ledgerEntry.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
      prisma.defiDecision.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      }),
    ]);

    entries = dbEntries.map((e) => ({
      id: e.id,
      type: e.type as LedgerEntryType,
      category: e.category as LedgerCategory,
      counterparty: e.counterparty,
      endpoint: e.endpoint,
      amountUsd: e.amountUsd,
      amountHbar: e.amountHbar,
      tokenSymbol: e.tokenSymbol,
      network: e.network,
      txId: e.txId,
      hashScanUrl: e.hashScanUrl,
      hcsTopicId: e.hcsTopicId,
      hcsSequenceNumber: e.hcsSequenceNumber,
      hcsConsensusTime: e.hcsConsensusTime,
      metadata: (e.metadata as Record<string, unknown> | null) ?? null,
      createdAt: e.createdAt.toISOString(),
    }));

    decisions = dbDecisions.map((d) => ({
      id: d.id,
      strategyTag: d.strategyTag,
      actionType: d.actionType,
      targetRouter: d.targetRouter,
      amountWei: d.amountWei,
      amountHbar: d.amountHbar,
      slippageBps: d.slippageBps,
      guardAllowed: d.guardAllowed,
      guardReason: d.guardReason,
      signalSummary: d.signalSummary,
      reasoning: d.reasoning,
      marketSnapshot:
        (d.marketSnapshot as Record<string, unknown> | null) ?? {},
      txHash: d.txHash,
      hashScanUrl: d.hashScanUrl,
      hcsTopicId: d.hcsTopicId,
      hcsSequenceNumber: d.hcsSequenceNumber,
      hcsConsensusTime: d.hcsConsensusTime,
      network: d.network,
      createdAt: d.createdAt.toISOString(),
    }));
  } catch {
    entries = [...inMemoryLedgerCache];
    decisions = [...inMemoryDecisionCache];
  }

  // Merge live HCS messages from Mirror Node if not yet in DB/cache
  const hcsMessages = await fetchHcsTopicMessages(topicId, limit, "desc", network);
  for (const msg of hcsMessages) {
    const parsed = msg.parsedJson;
    if (!parsed) continue;
    const msgType = String(parsed.type || "");
    if (
      (msgType === "REVENUE" || msgType === "COST") &&
      !entries.some((e) => e.hcsSequenceNumber === msg.sequence_number)
    ) {
      const txId = parsed.txId ? String(parsed.txId) : null;
      entries.push({
        id: `hcs_${msg.topic_id}_${msg.sequence_number}`,
        type: msgType as LedgerEntryType,
        category: (parsed.category as LedgerCategory) || "x402_inbound",
        counterparty: parsed.counterparty ? String(parsed.counterparty) : null,
        endpoint: parsed.endpoint ? String(parsed.endpoint) : null,
        amountUsd: Number(parsed.amountUsd ?? 0),
        amountHbar:
          parsed.amountHbar != null ? Number(parsed.amountHbar) : null,
        tokenSymbol: String(parsed.tokenSymbol || "HBAR"),
        network: String(parsed.network || `hedera:${network}`),
        txId,
        hashScanUrl: txId ? getHashScanTxUrl(txId, network) : topicHashScanUrl,
        hcsTopicId: msg.topic_id,
        hcsSequenceNumber: msg.sequence_number,
        hcsConsensusTime: msg.consensus_timestamp,
        metadata: (parsed.metadata as Record<string, unknown>) ?? null,
        createdAt: String(parsed.timestamp || new Date().toISOString()),
      });
    } else if (
      msgType === "DEFI_DECISION" &&
      !decisions.some((d) => d.hcsSequenceNumber === msg.sequence_number)
    ) {
      const txHash = parsed.txHash ? String(parsed.txHash) : null;
      decisions.push({
        id: `hcs_dec_${msg.topic_id}_${msg.sequence_number}`,
        strategyTag: String(parsed.strategyTag || "HEDERA_DEFI"),
        actionType: String(parsed.actionType || "SWAP"),
        targetRouter: String(parsed.targetRouter || ""),
        amountWei: String(parsed.amountWei || "0"),
        amountHbar: Number(parsed.amountHbar ?? 0),
        slippageBps: Number(parsed.slippageBps ?? 50),
        guardAllowed: Boolean(parsed.guardAllowed),
        guardReason: String(parsed.guardReason || "APPROVED"),
        signalSummary: String(parsed.signalSummary || ""),
        reasoning: String(parsed.reasoning || ""),
        marketSnapshot:
          (parsed.marketSnapshot as Record<string, unknown>) ?? {},
        txHash,
        hashScanUrl: txHash
          ? getHashScanTxUrl(txHash, network)
          : topicHashScanUrl,
        hcsTopicId: msg.topic_id,
        hcsSequenceNumber: msg.sequence_number,
        hcsConsensusTime: msg.consensus_timestamp,
        network: String(parsed.network || `hedera:${network}`),
        createdAt: String(parsed.timestamp || new Date().toISOString()),
      });
    }
  }

  const totalRevenueUsd = Number(
    entries
      .filter((e) => e.type === "REVENUE")
      .reduce((acc, e) => acc + e.amountUsd, 0)
      .toFixed(6),
  );
  const totalSpendUsd = Number(
    entries
      .filter((e) => e.type === "COST")
      .reduce((acc, e) => acc + e.amountUsd, 0)
      .toFixed(6),
  );
  const netPnlUsd = Number((totalRevenueUsd - totalSpendUsd).toFixed(6));

  return {
    entries,
    decisions,
    summary: {
      totalRevenueUsd,
      totalSpendUsd,
      netPnlUsd,
      profitable: netPnlUsd >= 0,
      entryCount: entries.length,
      decisionCount: decisions.length,
      approvedDecisions: decisions.filter((d) => d.guardAllowed).length,
      rejectedDecisions: decisions.filter((d) => !d.guardAllowed).length,
      topicId,
      topicHashScanUrl,
      network: `hedera:${network}`,
    },
  };
}
