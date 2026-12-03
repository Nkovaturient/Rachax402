import { tool } from "ai";
import { z } from "zod";
import {
  fetchAccountInfo,
  fetchHcsTopicMessages,
  getHashScanAccountUrl,
  getHashScanTopicUrl,
  getHederaContracts,
  getHederaNetwork,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";

/** Read-only Mirror Node views. No key material. */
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
        const info = await fetchAccountInfo(operator.accountId, network);
        return JSON.stringify({
          network,
          accountId: operator.accountId,
          hbarBalance: info?.hbarBalance ?? null,
          evmAddress: info?.evm_address ?? null,
          hashScan: getHashScanAccountUrl(operator.accountId, network),
          identityRegistry: contracts.identityRegistry,
          reputationRegistry: contracts.reputationRegistry,
          treasuryGuard: contracts.treasuryGuard,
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
  };
}
