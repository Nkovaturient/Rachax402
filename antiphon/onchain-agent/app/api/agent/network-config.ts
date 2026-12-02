/**
 * CDP AgentKit + Rachax402 + Hedera network alignment.
 *
 * Set NETWORK_ID to `base-sepolia`, `base-mainnet`, `hedera-testnet`, or `hedera-mainnet`.
 * Optional: RPC_URL (AgentKit / viem reads) or BASE_RPC_URL (ERC-8004 reads); defaults below.
 *
 * Match AgentB servers: same chain as X402_NETWORK (eip155:84532, eip155:8453, hedera:testnet, hedera:mainnet).
 */

import type { Address, Chain } from "viem";
import { base, baseSepolia } from "viem/chains";
import {
  HEDERA_MAINNET_CONTRACTS,
  HEDERA_MAINNET_RPC,
  HEDERA_TESTNET_CONTRACTS,
  HEDERA_TESTNET_RPC,
  hederaMainnetChain,
  hederaTestnetChain,
} from "@/lib/hedera/client";

export const CDP_NETWORK_BASE_SEPOLIA = "base-sepolia";
export const CDP_NETWORK_BASE_MAINNET = "base-mainnet";
export const NETWORK_HEDERA_TESTNET = "hedera-testnet";
export const NETWORK_HEDERA_MAINNET = "hedera-mainnet";

/** USDC on Base (Circle) — same token AgentKit x402 + Permit2 use */
export const USDC_BASE_SEPOLIA: Address =
  "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const USDC_BASE_MAINNET: Address =
  "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

/** HTS USDC EVM addresses on Hedera (Testnet 0.0.429274 / Mainnet 0.0.456858) */
export const USDC_HEDERA_TESTNET: Address = HEDERA_TESTNET_CONTRACTS.usdcToken;
export const USDC_HEDERA_MAINNET: Address = HEDERA_MAINNET_CONTRACTS.usdcToken;

export const PERMIT2_ADDRESS: Address =
  "0x000000000022D473030F116dDEE9F6B43aC78BA3";

export function normalizeCdpNetworkId(fromEnv = process.env.NETWORK_ID): string {
  return (fromEnv || CDP_NETWORK_BASE_SEPOLIA).toLowerCase();
}

export function isHederaNetwork(networkId: string): boolean {
  const n = networkId.toLowerCase();
  return (
    n === NETWORK_HEDERA_TESTNET ||
    n === NETWORK_HEDERA_MAINNET ||
    n === "hedera:testnet" ||
    n === "hedera:mainnet" ||
    n === "eip155:296" ||
    n === "eip155:295" ||
    n === "296" ||
    n === "295"
  );
}

export function isHederaMainnet(networkId: string): boolean {
  const n = networkId.toLowerCase();
  return (
    n === NETWORK_HEDERA_MAINNET ||
    n === "hedera:mainnet" ||
    n === "eip155:295" ||
    n === "295"
  );
}

export function isCdpBaseMainnet(networkId: string): boolean {
  const n = networkId.toLowerCase();
  return n === CDP_NETWORK_BASE_MAINNET || n === "base";
}

export function isCdpBaseSepolia(networkId: string): boolean {
  return !isCdpBaseMainnet(networkId) && !isHederaNetwork(networkId);
}

export function viemChainForCdpNetwork(networkId: string): Chain {
  if (isHederaNetwork(networkId)) {
    return isHederaMainnet(networkId) ? hederaMainnetChain : hederaTestnetChain;
  }
  return isCdpBaseMainnet(networkId) ? base : baseSepolia;
}

export function defaultPublicRpc(networkId: string): string {
  if (isHederaNetwork(networkId)) {
    return isHederaMainnet(networkId)
      ? process.env.HEDERA_MAINNET_RPC_URL || HEDERA_MAINNET_RPC
      : process.env.HEDERA_TESTNET_RPC_URL || HEDERA_TESTNET_RPC;
  }
  return isCdpBaseMainnet(networkId)
    ? "https://mainnet.base.org"
    : "https://sepolia.base.org";
}

/** Prefer AgentKit RPC, then ERC-8004 var, then chain default */
export function rpcUrlForViem(networkId: string): string {
  if (isHederaNetwork(networkId)) {
    return defaultPublicRpc(networkId);
  }
  return (
    process.env.RPC_URL ||
    process.env.BASE_RPC_URL ||
    defaultPublicRpc(networkId)
  );
}

export function usdcAddressForCdpNetwork(networkId: string): Address {
  if (isHederaNetwork(networkId)) {
    return isHederaMainnet(networkId)
      ? USDC_HEDERA_MAINNET
      : USDC_HEDERA_TESTNET;
  }
  return isCdpBaseMainnet(networkId)
    ? USDC_BASE_MAINNET
    : USDC_BASE_SEPOLIA;
}

export function blockExplorerOrigin(networkId: string): string {
  if (isHederaNetwork(networkId)) {
    return isHederaMainnet(networkId)
      ? "https://hashscan.io/mainnet"
      : "https://hashscan.io/testnet";
  }
  return isCdpBaseMainnet(networkId)
    ? "https://basescan.org"
    : "https://sepolia.basescan.org";
}

export function caip2ForCdpNetwork(networkId: string): string {
  if (isHederaNetwork(networkId)) {
    return isHederaMainnet(networkId) ? "hedera:mainnet" : "hedera:testnet";
  }
  return isCdpBaseMainnet(networkId) ? "eip155:8453" : "eip155:84532";
}
