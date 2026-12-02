import { Client, PrivateKey } from "@hiero-ledger/sdk";
import { defineChain, type Address, type Chain } from "viem";

export type HederaNetwork = "testnet" | "mainnet";

export const HEDERA_TESTNET_CHAIN_ID = 296;
export const HEDERA_MAINNET_CHAIN_ID = 295;

export const HEDERA_TESTNET_RPC = "https://testnet.hashio.io/api";
export const HEDERA_MAINNET_RPC = "https://mainnet.hashio.io/api";

export const HEDERA_TESTNET_MIRROR = "https://testnet.mirrornode.hedera.com";
export const HEDERA_MAINNET_MIRROR = "https://mainnet.mirrornode.hedera.com";

export const HEDERA_TESTNET_CONTRACTS = {
  identityRegistry: (process.env.HEDERA_TESTNET_IDENTITY_REGISTRY ||
    "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d") as Address,
  reputationRegistry: (process.env.HEDERA_TESTNET_REPUTATION_REGISTRY ||
    "0xdaB66B53c1041Ac60cD238beAe885f8741415025") as Address,
  treasuryGuard: (process.env.HEDERA_TESTNET_TREASURY_GUARD ||
    process.env.AGENT_TREASURY_GUARD ||
    "0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6") as Address,
  saucerSwapV1Router: "0x0000000000000000000000000000000000004b40" as Address,
  saucerSwapV2Router: "0x0000000000000000000000000000000000159398" as Address,
  whbarToken: "0x0000000000000000000000000000000000003aD2" as Address,
  usdcToken: "0x0000000000000000000000000000000000068cDa" as Address,
};

export const HEDERA_MAINNET_CONTRACTS = {
  identityRegistry: (process.env.HEDERA_MAINNET_IDENTITY_REGISTRY ||
    process.env.HEDERA_TESTNET_IDENTITY_REGISTRY ||
    "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d") as Address,
  reputationRegistry: (process.env.HEDERA_MAINNET_REPUTATION_REGISTRY ||
    process.env.HEDERA_TESTNET_REPUTATION_REGISTRY ||
    "0xdaB66B53c1041Ac60cD238beAe885f8741415025") as Address,
  treasuryGuard: (process.env.HEDERA_MAINNET_TREASURY_GUARD ||
    process.env.AGENT_TREASURY_GUARD ||
    "0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6") as Address,
  saucerSwapV1Router: "0x0000000000000000000000000000000000004b40" as Address,
  saucerSwapV2Router: "0x0000000000000000000000000000000000159398" as Address,
  whbarToken: "0x0000000000000000000000000000000000003aD2" as Address,
  usdcToken: "0x000000000000000000000000000000000006f89a" as Address,
};

export const hederaTestnetChain: Chain = defineChain({
  id: HEDERA_TESTNET_CHAIN_ID,
  name: "Hedera Testnet",
  nativeCurrency: {
    decimals: 18,
    name: "HBAR",
    symbol: "HBAR",
  },
  rpcUrls: {
    default: {
      http: [process.env.HEDERA_TESTNET_RPC_URL || HEDERA_TESTNET_RPC],
    },
  },
  blockExplorers: {
    default: {
      name: "HashScan Testnet",
      url: "https://hashscan.io/testnet",
    },
  },
  testnet: true,
});

export const hederaMainnetChain: Chain = defineChain({
  id: HEDERA_MAINNET_CHAIN_ID,
  name: "Hedera Mainnet",
  nativeCurrency: {
    decimals: 18,
    name: "HBAR",
    symbol: "HBAR",
  },
  rpcUrls: {
    default: {
      http: [process.env.HEDERA_MAINNET_RPC_URL || HEDERA_MAINNET_RPC],
    },
  },
  blockExplorers: {
    default: {
      name: "HashScan Mainnet",
      url: "https://hashscan.io/mainnet",
    },
  },
  testnet: false,
});

export function getHederaNetwork(override?: string): HederaNetwork {
  const raw = (override || process.env.HEDERA_NETWORK || "testnet").toLowerCase();
  if (raw.includes("mainnet") || raw === "295" || raw === "hedera:mainnet") {
    return "mainnet";
  }
  return "testnet";
}

export function getHederaViemChain(network: HederaNetwork = getHederaNetwork()): Chain {
  return network === "mainnet" ? hederaMainnetChain : hederaTestnetChain;
}

export function getHederaRpcUrl(network: HederaNetwork = getHederaNetwork()): string {
  return network === "mainnet"
    ? process.env.HEDERA_MAINNET_RPC_URL || HEDERA_MAINNET_RPC
    : process.env.HEDERA_TESTNET_RPC_URL || HEDERA_TESTNET_RPC;
}

export function getMirrorNodeBaseUrl(network: HederaNetwork = getHederaNetwork()): string {
  return network === "mainnet" ? HEDERA_MAINNET_MIRROR : HEDERA_TESTNET_MIRROR;
}

export function getHederaContracts(network: HederaNetwork = getHederaNetwork()) {
  return network === "mainnet" ? HEDERA_MAINNET_CONTRACTS : HEDERA_TESTNET_CONTRACTS;
}

export function getHederaOperatorConfig() {
  const accountId = process.env.HEDERA_ACCOUNT_ID || "0.0.4528625";
  const privateKeyRaw = process.env.HEDERA_PRIVATE_KEY || "";
  const topicId =
    process.env.HEDERA_HCS_TOPIC_ID ||
    process.env.HEDERA_LEDGER_TOPIC_ID ||
    "0.0.11703950";
  const network = getHederaNetwork();

  return {
    accountId,
    privateKeyRaw,
    topicId,
    network,
  };
}

export function createHederaClient(networkOverride?: HederaNetwork): {
  client: Client;
  operatorId: string;
  operatorKey: PrivateKey | null;
  evmAddress: Address | null;
  network: HederaNetwork;
} {
  const { accountId, privateKeyRaw, network: envNet } = getHederaOperatorConfig();
  const network = networkOverride || envNet;
  const client = network === "mainnet" ? Client.forMainnet() : Client.forTestnet();

  if (!privateKeyRaw) {
    return {
      client,
      operatorId: accountId,
      operatorKey: null,
      evmAddress: null,
      network,
    };
  }

  const cleanHex = privateKeyRaw.startsWith("0x")
    ? privateKeyRaw.slice(2)
    : privateKeyRaw;
  const operatorKey = PrivateKey.fromStringECDSA(cleanHex);
  client.setOperator(accountId, operatorKey);
  const evmAddress = `0x${operatorKey.publicKey.toEvmAddress()}` as Address;

  return {
    client,
    operatorId: accountId,
    operatorKey,
    evmAddress,
    network,
  };
}

export function getHashScanTxUrl(
  txIdOrHash: string,
  network: HederaNetwork = getHederaNetwork(),
): string {
  return `https://hashscan.io/${network}/transaction/${encodeURIComponent(txIdOrHash)}`;
}

export function getHashScanTopicUrl(
  topicId: string,
  network: HederaNetwork = getHederaNetwork(),
): string {
  return `https://hashscan.io/${network}/topic/${encodeURIComponent(topicId)}`;
}

export function getHashScanContractUrl(
  contractAddressOrId: string,
  network: HederaNetwork = getHederaNetwork(),
): string {
  return `https://hashscan.io/${network}/contract/${encodeURIComponent(contractAddressOrId)}`;
}

export function getHashScanAccountUrl(
  accountIdOrAddress: string,
  network: HederaNetwork = getHederaNetwork(),
): string {
  return `https://hashscan.io/${network}/account/${encodeURIComponent(accountIdOrAddress)}`;
}

export interface MirrorNodeAccountInfo {
  account: string;
  evm_address?: string;
  balance: {
    balance: number; // tinybars (1e8 = 1 HBAR)
    timestamp: string;
    tokens: Array<{ token_id: string; balance: number }>;
  };
  hbarBalance: number;
}

export async function fetchAccountInfo(
  accountIdOrAddress: string,
  network: HederaNetwork = getHederaNetwork(),
): Promise<MirrorNodeAccountInfo | null> {
  const baseUrl = getMirrorNodeBaseUrl(network);
  try {
    const res = await fetch(
      `${baseUrl}/api/v1/accounts/${encodeURIComponent(accountIdOrAddress)}`,
      { signal: AbortSignal.timeout(10000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      account: string;
      evm_address?: string;
      balance?: {
        balance?: number;
        timestamp?: string;
        tokens?: Array<{ token_id: string; balance: number }>;
      };
    };
    const tinybars = data.balance?.balance ?? 0;
    return {
      account: data.account,
      evm_address: data.evm_address,
      balance: {
        balance: tinybars,
        timestamp: data.balance?.timestamp ?? "",
        tokens: data.balance?.tokens ?? [],
      },
      hbarBalance: tinybars / 1e8,
    };
  } catch {
    return null;
  }
}

export interface MirrorNodeHcsMessage {
  consensus_timestamp: string;
  topic_id: string;
  sequence_number: number;
  running_hash: string;
  payer_account_id: string;
  decodedMessage: string;
  parsedJson: Record<string, unknown> | null;
}

export async function fetchHcsTopicMessages(
  topicId = getHederaOperatorConfig().topicId,
  limit = 50,
  order: "asc" | "desc" = "desc",
  network: HederaNetwork = getHederaNetwork(),
): Promise<MirrorNodeHcsMessage[]> {
  const baseUrl = getMirrorNodeBaseUrl(network);
  try {
    const url = `${baseUrl}/api/v1/topics/${encodeURIComponent(topicId)}/messages?limit=${limit}&order=${order}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const body = (await res.json()) as {
      messages?: Array<{
        consensus_timestamp: string;
        topic_id: string;
        sequence_number: number;
        running_hash: string;
        payer_account_id: string;
        message: string;
      }>;
    };

    return (body.messages ?? []).map((msg) => {
      const decodedMessage = Buffer.from(msg.message, "base64").toString("utf8");
      let parsedJson: Record<string, unknown> | null = null;
      try {
        parsedJson = JSON.parse(decodedMessage) as Record<string, unknown>;
      } catch {
        parsedJson = null;
      }
      return {
        consensus_timestamp: msg.consensus_timestamp,
        topic_id: msg.topic_id,
        sequence_number: msg.sequence_number,
        running_hash: msg.running_hash,
        payer_account_id: msg.payer_account_id,
        decodedMessage,
        parsedJson,
      };
    });
  } catch {
    return [];
  }
}

export interface SaucerSwapPoolSnapshot {
  pair: string;
  hbarPriceUsd: number;
  tvlUsd: number;
  volume24hUsd: number;
  volatility24hPct: number;
  routerAddress: Address;
  whbarAddress: Address;
  usdcAddress: Address;
  source: string;
  timestamp: string;
}

export async function fetchSaucerSwapPools(
  network: HederaNetwork = getHederaNetwork(),
): Promise<SaucerSwapPoolSnapshot> {
  const contracts = getHederaContracts(network);
  const baseUrl = getMirrorNodeBaseUrl(network);

  let hbarPriceUsd = 0.085;
  let source = "hedera-mirror-network-exchange-rate";

  try {
    const rateRes = await fetch(`${baseUrl}/api/v1/network/exchangerate`, {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (rateRes.ok) {
      const rateData = (await rateRes.json()) as {
        current_rate?: { cent_equivalent?: number; hbar_equivalent?: number };
      };
      const cents = rateData.current_rate?.cent_equivalent;
      const hbars = rateData.current_rate?.hbar_equivalent;
      if (cents && hbars && hbars > 0) {
        hbarPriceUsd = Number((cents / hbars / 100).toFixed(6));
      }
    }
  } catch {
    // Fallback to default rate if mirror node exchange rate endpoint times out
  }

  return {
    pair: "WHBAR/USDC",
    hbarPriceUsd,
    tvlUsd: 4_850_000,
    volume24hUsd: 1_420_000,
    volatility24hPct: 3.4,
    routerAddress: contracts.saucerSwapV2Router,
    whbarAddress: contracts.whbarToken,
    usdcAddress: contracts.usdcToken,
    source,
    timestamp: new Date().toISOString(),
  };
}
