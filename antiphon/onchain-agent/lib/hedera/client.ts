import { Client, PrivateKey } from "@hiero-ledger/sdk";
import { defineChain, isAddress, type Address, type Chain } from "viem";

export type HederaNetwork = "testnet" | "mainnet";

export const HEDERA_TESTNET_CHAIN_ID = 296;
export const HEDERA_MAINNET_CHAIN_ID = 295;

export const HEDERA_TESTNET_RPC = "https://testnet.hashio.io/api";
export const HEDERA_MAINNET_RPC = "https://mainnet.hashio.io/api";

export const HEDERA_TESTNET_MIRROR = "https://testnet.mirrornode.hedera.com";
export const HEDERA_MAINNET_MIRROR = "https://mainnet.mirrornode.hedera.com";

/**
 * Identities retired after the first AgentA key reached git history, and the first registry
 * deployment (configured in weibars, so registration and rating could never succeed).
 * A stale env that still names one is treated as unset. Mirrors
 * antiphon/server/scripts/lib/hedera-common.js, which refuses the same ids.
 */
export const RETIRED_HEDERA_ACCOUNTS: ReadonlySet<string> = new Set([
  "0.0.4528625", // first AgentA, its private key was committed
  "0.0.11703949", // first AgentB
]);
export const RETIRED_HEDERA_TOPICS: ReadonlySet<string> = new Set(["0.0.11703950"]);
export const RETIRED_HEDERA_CONTRACTS: ReadonlySet<string> = new Set(
  [
    "0x469e747e4bEe661989DC7b1C988E0fBC87d5826d", // identity registry
    "0xdaB66B53c1041Ac60cD238beAe885f8741415025", // reputation registry
    "0xd5392b8E9713a48eF8029AD44b1ffFc6B903D0c6", // treasury guard
  ].map((a) => a.toLowerCase()),
);

const UNSET_ADDRESS = "" as Address;

/** First env var holding a usable contract address. Retired or malformed values are skipped, never defaulted. */
export function contractFromEnv(...names: string[]): Address {
  for (const name of names) {
    const raw = process.env[name]?.trim();
    if (!raw || !isAddress(raw) || RETIRED_HEDERA_CONTRACTS.has(raw.toLowerCase())) continue;
    return raw as Address;
  }
  return UNSET_ADDRESS;
}

/** Contract addresses are "" until the registries are redeployed (see contracts/rachax402/README.md). */
export const HEDERA_TESTNET_CONTRACTS = {
  identityRegistry: contractFromEnv("HEDERA_TESTNET_IDENTITY_REGISTRY"),
  reputationRegistry: contractFromEnv("HEDERA_TESTNET_REPUTATION_REGISTRY"),
  treasuryGuard: contractFromEnv("HEDERA_TESTNET_TREASURY_GUARD", "AGENT_TREASURY_GUARD"),
  saucerSwapV1Router: "0x0000000000000000000000000000000000004b40" as Address,
  saucerSwapV2Router: "0x0000000000000000000000000000000000159398" as Address,
  whbarToken: "0x0000000000000000000000000000000000003aD2" as Address,
  // Token 0.0.5449 (the testnet USDC the Guard's deploy script actually allowlisted; see
  // contracts/rachax402/README.md). 0x1549 is 5449 in hex.
  usdcToken: "0x0000000000000000000000000000000000001549" as Address,
};

/** Mainnet never borrows testnet addresses: a testnet contract has no code on chain 295. */
export const HEDERA_MAINNET_CONTRACTS = {
  identityRegistry: contractFromEnv("HEDERA_MAINNET_IDENTITY_REGISTRY"),
  reputationRegistry: contractFromEnv("HEDERA_MAINNET_REPUTATION_REGISTRY"),
  treasuryGuard: contractFromEnv("HEDERA_MAINNET_TREASURY_GUARD"),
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

/**
 * AgentA's Hedera identity, from env only. An unset or retired id comes back as "" so callers
 * fail closed; `retiredAccount` / `retiredTopic` name the rejected id for the error message.
 */
export function getHederaOperatorConfig() {
  const rawAccount = (process.env.HEDERA_ACCOUNT_ID || "").trim();
  const rawTopic = (
    process.env.HEDERA_HCS_TOPIC_ID ||
    process.env.HEDERA_LEDGER_TOPIC_ID ||
    ""
  ).trim();
  const retiredAccount = RETIRED_HEDERA_ACCOUNTS.has(rawAccount) ? rawAccount : null;
  const retiredTopic = RETIRED_HEDERA_TOPICS.has(rawTopic) ? rawTopic : null;

  return {
    accountId: retiredAccount ? "" : rawAccount,
    privateKeyRaw: (process.env.HEDERA_PRIVATE_KEY || "").trim(),
    topicId: retiredTopic ? "" : rawTopic,
    network: getHederaNetwork(),
    retiredAccount,
    retiredTopic,
  };
}

/** Why AgentA's Hedera account is unusable, or null when it is set. */
export function describeMissingOperator(
  cfg: Pick<ReturnType<typeof getHederaOperatorConfig>, "accountId" | "retiredAccount"> = getHederaOperatorConfig(),
): string | null {
  if (cfg.retiredAccount) {
    return `HEDERA_ACCOUNT_ID ${cfg.retiredAccount} is retired (its key was exposed). Create a fresh account with \`npm run hedera:accounts\` in antiphon/server and set HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY.`;
  }
  if (!cfg.accountId) {
    return "HEDERA_ACCOUNT_ID is not set. Create AgentA's account with `npm run hedera:accounts` in antiphon/server, then set HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY.";
  }
  return null;
}

/** Why the HCS audit topic is unusable, or null when it is set. */
export function describeMissingTopic(
  cfg: Pick<ReturnType<typeof getHederaOperatorConfig>, "topicId" | "retiredTopic"> = getHederaOperatorConfig(),
): string | null {
  if (cfg.retiredTopic) {
    return `HEDERA_HCS_TOPIC_ID ${cfg.retiredTopic} is retired (it has no admin key). Create a new topic with \`npm run hedera:topic\` in antiphon/server.`;
  }
  if (!cfg.topicId) {
    return "HEDERA_HCS_TOPIC_ID is not set. Create the audit topic with `npm run hedera:topic` in antiphon/server.";
  }
  return null;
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

  if (!privateKeyRaw || !accountId) {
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

/** One entry of `GET /topics/{id}/messages`. `chunk_info` is set when a message was split. */
export interface RawHcsMessage {
  consensus_timestamp: string;
  topic_id: string;
  sequence_number: number;
  running_hash: string;
  payer_account_id: string;
  message: string;
  chunk_info?: {
    initial_transaction_id?: {
      account_id?: string;
      nanos?: number;
      transaction_valid_start?: string;
    };
    number: number;
    total: number;
  } | null;
}

function parseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function chunkGroupKey(msg: RawHcsMessage): string | null {
  const info = msg.chunk_info;
  if (!info || !info.total || info.total <= 1) return null;
  const tx = info.initial_transaction_id;
  const start = tx?.transaction_valid_start ?? String(tx?.nanos ?? "");
  return `${tx?.account_id ?? msg.payer_account_id}@${start}`;
}

/**
 * The Mirror Node returns every chunk of a split HCS message as its own entry, so a payload
 * over 1024 bytes (a DEFI_DECISION with a market snapshot, say) reads back as broken JSON.
 * This joins the chunks of one message, in chunk order, into a single entry. It keeps the
 * first chunk's sequence number and consensus time (what the writer's receipt reports), and
 * the position of the first chunk seen. A group missing chunks (cut by the page limit) is
 * emitted from what is present, with `parsedJson: null`.
 */
export function reassembleHcsMessages(raw: RawHcsMessage[]): MirrorNodeHcsMessage[] {
  const groups = new Map<string, RawHcsMessage[]>();
  const order: Array<RawHcsMessage | string> = [];

  for (const msg of raw) {
    const key = chunkGroupKey(msg);
    if (!key) {
      order.push(msg);
      continue;
    }
    const existing = groups.get(key);
    if (existing) {
      existing.push(msg);
    } else {
      groups.set(key, [msg]);
      order.push(key);
    }
  }

  return order.map((item) => {
    if (typeof item !== "string") {
      const decodedMessage = Buffer.from(item.message, "base64").toString("utf8");
      return {
        consensus_timestamp: item.consensus_timestamp,
        topic_id: item.topic_id,
        sequence_number: item.sequence_number,
        running_hash: item.running_hash,
        payer_account_id: item.payer_account_id,
        decodedMessage,
        parsedJson: parseJsonObject(decodedMessage),
      };
    }

    const chunks = [...(groups.get(item) ?? [])].sort(
      (a, b) => (a.chunk_info?.number ?? 0) - (b.chunk_info?.number ?? 0),
    );
    const first = chunks[0];
    const last = chunks[chunks.length - 1];
    const decodedMessage = Buffer.concat(
      chunks.map((c) => Buffer.from(c.message, "base64")),
    ).toString("utf8");
    return {
      consensus_timestamp: first.consensus_timestamp,
      topic_id: first.topic_id,
      sequence_number: first.sequence_number,
      running_hash: last.running_hash,
      payer_account_id: first.payer_account_id,
      decodedMessage,
      parsedJson: parseJsonObject(decodedMessage),
    };
  });
}

export async function fetchHcsTopicMessages(
  topicId = getHederaOperatorConfig().topicId,
  limit = 50,
  order: "asc" | "desc" = "desc",
  network: HederaNetwork = getHederaNetwork(),
): Promise<MirrorNodeHcsMessage[]> {
  if (!topicId) return [];
  const baseUrl = getMirrorNodeBaseUrl(network);
  try {
    const url = `${baseUrl}/api/v1/topics/${encodeURIComponent(topicId)}/messages?limit=${limit}&order=${order}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { messages?: RawHcsMessage[] };
    return reassembleHcsMessages(body.messages ?? []);
  } catch {
    return [];
  }
}

/**
 * HBAR price in USD from the network exchange rate (the rate fees are charged at), or null
 * when the Mirror Node does not answer. No made-up fallback: callers record "unknown".
 *
 * The SaucerSwap testnet pool prices HBAR about 50x higher than this rate, so pool prices
 * must not be mixed with it. Real pool data arrives with the Phase 3 market-signal slice.
 */
export async function fetchHbarUsdRate(
  network: HederaNetwork = getHederaNetwork(),
): Promise<number | null> {
  try {
    const res = await fetch(`${getMirrorNodeBaseUrl(network)}/api/v1/network/exchangerate`, {
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      current_rate?: { cent_equivalent?: number; hbar_equivalent?: number };
    };
    const cents = data.current_rate?.cent_equivalent;
    const hbars = data.current_rate?.hbar_equivalent;
    if (!cents || !hbars || hbars <= 0) return null;
    return Number((cents / hbars / 100).toFixed(6));
  } catch {
    return null;
  }
}
