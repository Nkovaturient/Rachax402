/**
 * Base rail for the MCP server's x402 client: `exact` over USDC (Permit2), signed by an EOA.
 *
 * Guards on this rail:
 *   - the scheme is registered for one network only (Base Sepolia), never the `eip155:*` wildcard, and
 *     never for x402 v1: a service cannot talk the server into signing on another chain;
 *   - the library's spend controls allow recognised USDC only, capped per payment (BASE_MAX_PER_PAYMENT_USD).
 * Base has no run budget: it is a testnet rail, and its cap is per payment.
 */

import { ExactEvmScheme, findDefaultAsset, toClientEvmSigner } from "@x402/evm";
import type { Network } from "@x402/fetch";
import { privateKeyToAccount } from "viem/accounts";

export const BASE_NETWORK = "eip155:84532" as const;
/** The library's own per-payment cap on default assets, pinned here so a library change cannot loosen it. */
export const BASE_MAX_PER_PAYMENT_USD = "$1";

const DEFAULT_RPC_URL = "https://sepolia.base.org";

export type BaseConfig = {
  network: typeof BASE_NETWORK;
  privateKey: `0x${string}`;
  /** The payer's address, derived from the key. */
  address: `0x${string}`;
  rpcUrl: string;
};

export type BaseSetup =
  | { state: "off"; reason: string }
  | { state: "invalid"; reason: string }
  | { state: "ready"; config: BaseConfig };

/** Reads and validates the Base settings. Never echoes the key. */
export function loadBaseConfig(env: Record<string, string | undefined>): BaseSetup {
  const raw = (env.RACHAX402_PRIVATE_KEY ?? "").trim();
  if (!raw) return { state: "off", reason: "Base is off: RACHAX402_PRIVATE_KEY is not set." };

  const invalid = (reason: string): BaseSetup => ({ state: "invalid", reason: `Base is disabled: ${reason}` });
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? `0x${raw}` : raw;
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) return invalid("RACHAX402_PRIVATE_KEY is not a 32-byte hex private key.");

  const network = (env.X402_NETWORK ?? "").trim() || BASE_NETWORK;
  if (network !== BASE_NETWORK) {
    return invalid(`X402_NETWORK "${network}" is not enabled; the MCP server pays on Base Sepolia (${BASE_NETWORK}) only.`);
  }

  try {
    const address = privateKeyToAccount(key as `0x${string}`).address;
    return {
      state: "ready",
      config: {
        network: BASE_NETWORK,
        privateKey: key as `0x${string}`,
        address,
        rpcUrl: (env.BASE_RPC_URL ?? "").trim() || DEFAULT_RPC_URL,
      },
    };
  } catch {
    return invalid("RACHAX402_PRIVATE_KEY is not a valid private key.");
  }
}

export function buildBaseScheme(config: BaseConfig): ExactEvmScheme {
  const signer = toClientEvmSigner(privateKeyToAccount(config.privateKey));
  // rpcUrl only backfills the optional gas-sponsoring extensions; plain Permit2 signing is offline.
  return new ExactEvmScheme(signer, { rpcUrl: config.rpcUrl });
}

export function baseScanTxUrl(transaction: string): string {
  return `https://sepolia.basescan.org/tx/${encodeURIComponent(transaction.trim())}`;
}

/** `10000` of Base Sepolia USDC becomes `0.01 USDC`. Anything the library does not recognise is shown raw. */
export function formatBaseAmount(amount: string, asset: string, network: Network): string {
  const known = findDefaultAsset(asset, network);
  if (!known || !/^\d+$/.test(amount)) return `${amount} (units of ${asset})`;
  const scaled = Number(BigInt(amount)) / 10 ** known.decimals;
  return `${scaled} ${known.symbol}`;
}
