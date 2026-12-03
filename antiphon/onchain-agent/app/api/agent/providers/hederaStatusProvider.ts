import { tool } from "ai";
import { z } from "zod";
import {
  describeMissingOperator,
  describeMissingTopic,
  fetchAccountInfo,
  fetchHcsTopicMessages,
  getHashScanAccountUrl,
  getHashScanTopicUrl,
  getHederaContracts,
  getHederaNetwork,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";
import { describePayerPolicy } from "@/lib/agent/x402-hedera";

/** Read-only views of AgentA's Hedera account, audit topic and spending limits. No key material. */
export function getHederaStatusTools(networkId: string) {
  const network = getHederaNetwork(networkId);
  const operator = getHederaOperatorConfig();
  const contracts = getHederaContracts(network);

  return {
    readHederaAccount: tool({
      description:
        "Read the AgentA Hedera account balance from Mirror Node. Use this on Hedera instead of the CDP wallet.",
      inputSchema: z.object({}),
      execute: async (): Promise<string> => {
        const problem = describeMissingOperator(operator);
        if (problem) return JSON.stringify({ configured: false, problem });
        const info = await fetchAccountInfo(operator.accountId, network);
        return JSON.stringify({
          network,
          accountId: operator.accountId,
          hbarBalance: info?.hbarBalance ?? null,
          evmAddress: info?.evm_address ?? null,
          hashScan: getHashScanAccountUrl(operator.accountId, network),
          registriesDeployed: Boolean(contracts.identityRegistry && contracts.reputationRegistry),
          identityRegistry: contracts.identityRegistry || null,
          reputationRegistry: contracts.reputationRegistry || null,
          treasuryGuard: contracts.treasuryGuard || null,
        });
      },
    }),
    readHcsAuditTopic: tool({
      description:
        "Read the latest HCS audit messages (REVENUE, COST, DEFI_DECISION) from the configured topic via Mirror Node.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(20).optional(),
      }),
      execute: async ({ limit }): Promise<string> => {
        const problem = describeMissingTopic(operator);
        if (problem) return JSON.stringify({ configured: false, problem });
        const messages = await fetchHcsTopicMessages(
          operator.topicId,
          limit ?? 5,
          "desc",
          network,
        );
        return JSON.stringify({
          topicId: operator.topicId,
          hashScan: getHashScanTopicUrl(operator.topicId, network),
          messages: messages.map((msg) => ({
            sequence: msg.sequence_number,
            consensusTimestamp: msg.consensus_timestamp,
            payer: msg.payer_account_id,
            json: msg.parsedJson,
            text: msg.parsedJson ? undefined : msg.decodedMessage.slice(0, 280),
          })),
        });
      },
    }),
    readHederaPayerPolicy: tool({
      description:
        "Show what AgentA may spend on Hedera: per-payment cap, per-turn budget and the accounts it is allowed to pay. Use it when the user asks about limits or a payment was refused.",
      inputSchema: z.object({}),
      execute: async (): Promise<string> => JSON.stringify(describePayerPolicy(network)),
    }),
  };
}
