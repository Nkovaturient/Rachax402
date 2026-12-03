/**
 * Demo network switch. Cookie overrides NETWORK_ID for AgentA.
 * Hedera mainnet stays disabled until NEXT_PUBLIC_HEDERA_MAINNET_READY=true.
 */

export const NETWORK_COOKIE = "antiphon-network";
export const NETWORK_CHANGE_EVENT = "antiphon-network";

export const NETWORK_BASE_SEPOLIA = "base-sepolia";
export const NETWORK_BASE_MAINNET = "base-mainnet";
export const NETWORK_HEDERA_TESTNET = "hedera-testnet";
export const NETWORK_HEDERA_MAINNET = "hedera-mainnet";

export const DEMO_NETWORK_IDS = [
  NETWORK_BASE_SEPOLIA,
  NETWORK_BASE_MAINNET,
  NETWORK_HEDERA_TESTNET,
  NETWORK_HEDERA_MAINNET,
] as const;

export type DemoNetworkId = (typeof DEMO_NETWORK_IDS)[number];

/** Hedera payments work (native HBAR via x402); reputation waits for the registries to be redeployed in tinybars. */
export const HEDERA_REPUTATION_NOT_READY =
  "Hedera reputation posting opens once the ERC-8004 registries are redeployed with tinybar units. The paid task itself is unaffected; skip reputation on Hedera for now.";

export function isHederaMainnetReady(): boolean {
  return process.env.NEXT_PUBLIC_HEDERA_MAINNET_READY === "true";
}

export function parseDemoNetworkId(raw: string | null | undefined): DemoNetworkId | null {
  const value = (raw || "").trim().toLowerCase();
  if (value === "base" || value === NETWORK_BASE_MAINNET) return NETWORK_BASE_MAINNET;
  if (value === "base-sepolia" || value === "eip155:84532") return NETWORK_BASE_SEPOLIA;
  if (
    value === NETWORK_HEDERA_TESTNET ||
    value === "hedera:testnet" ||
    value === "eip155:296" ||
    value === "296"
  ) {
    return NETWORK_HEDERA_TESTNET;
  }
  if (
    value === NETWORK_HEDERA_MAINNET ||
    value === "hedera:mainnet" ||
    value === "eip155:295" ||
    value === "295"
  ) {
    return NETWORK_HEDERA_MAINNET;
  }
  return null;
}

export function isDemoNetworkSelectable(id: DemoNetworkId): boolean {
  if (id === NETWORK_HEDERA_MAINNET) return isHederaMainnetReady();
  return true;
}

export function networkLabel(id: DemoNetworkId): string {
  switch (id) {
    case NETWORK_BASE_SEPOLIA:
      return "Base Sepolia";
    case NETWORK_BASE_MAINNET:
      return "Base";
    case NETWORK_HEDERA_TESTNET:
      return "Hedera Testnet";
    case NETWORK_HEDERA_MAINNET:
      return "Hedera Mainnet";
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

export function arenaHeaderLabel(id: DemoNetworkId): string {
  switch (id) {
    case NETWORK_BASE_SEPOLIA:
      return "AgentA · ERC-8004 · x402 · Pinata · Base Sepolia";
    case NETWORK_BASE_MAINNET:
      return "AgentA · ERC-8004 · x402 · Pinata · Base";
    case NETWORK_HEDERA_TESTNET:
      return "AgentA · ERC-8004 · x402 · HCS · Hedera Testnet";
    case NETWORK_HEDERA_MAINNET:
      return "AgentA · ERC-8004 · x402 · HCS · Hedera Mainnet";
    default: {
      const _exhaustive: never = id;
      return _exhaustive;
    }
  }
}

export function readNetworkCookieFromDocument(): DemoNetworkId | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(
    new RegExp(`(?:^|; )${NETWORK_COOKIE}=([^;]*)`),
  );
  return parseDemoNetworkId(match ? decodeURIComponent(match[1]) : null);
}

export function writeNetworkCookie(id: DemoNetworkId): void {
  document.cookie = `${NETWORK_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax`;
  window.dispatchEvent(new CustomEvent(NETWORK_CHANGE_EVENT, { detail: id }));
}
