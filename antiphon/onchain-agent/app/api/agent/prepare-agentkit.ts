/**
 * prepare-agentkit.ts — Rachax402 AgentKit Setup
 *
 * Uses CdpSmartWalletProvider as the sole wallet. x402 payments use Permit2 + EIP-1271
 * (smart wallet compatible); servers advertise assetTransferMethod: "permit2".
 *
 * Network: set NETWORK_ID to `base-sepolia` (default) or `base-mainnet`.
 * RPC_URL or BASE_RPC_URL overrides the default public RPC for reads and userOp simulation.
 *
 * ─── WHY THE PERMIT2 BOOTSTRAP EXISTS ──────────────────────────────────────────
 * x402 "exact/evm" with assetTransferMethod:"permit2" works like this:
 *   1. Client signs a PermitWitnessTransferFrom message (no on-chain tx, just a sig).
 *   2. CDP facilitator calls Permit2.permitWitnessTransferFrom() on the same chain as NETWORK_ID.
 *   3. Permit2 checks: does the smart wallet have USDC.allowance(wallet, Permit2) > 0?
 *   4. If allowance == 0 → revert → "Payment was not settled".
 *
 * The x402/evm client has two auto-approval paths that would normally fix this:
 *   - eip2612GasSponsoring   → server must advertise; CDP facilitator does NOT.
 *   - erc20ApprovalGasSponsoring → requires signTransaction; CdpSmartWalletProvider throws.
 *
 * Therefore the ONLY way to unblock payments is a one-time
 *   USDC.approve(Permit2, MaxUint256)
 * sent FROM the smart wallet as an ERC-4337 user operation.
 *
 * ensurePermit2Approval() does this at startup: reads allowance, skips if already set,
 * sends the approval userOp and polls until confirmed (up to 90 s).
 * After the first successful run the allowance stays set permanently —
 * subsequent startups are instant (allowance check only, no tx).
 * 
 *  * Therefore the ONE-TIME prerequisite is USDC.approve(Permit2, MaxUint256) FROM the smart wallet
 * as an ERC-4337 user operation (ensurePermit2Approval).
 * ────────────────────────────────────────────────────────────────────────────────
 *
 *   ✓ walletActionProvider()          — getWalletDetails, getBalance
 *   ✓ erc20ActionProvider()           — ERC-20 transfers (for USDC payments)
 *   ✓ cdpApiActionProvider()          — CDP faucet on testnet
 *   ✓ cdpSmartWalletActionProvider()  — Smart wallet management
 *   ✓ x402ActionProvider()            — fetchWithPayment (core to Rachax402)
 */

import {
  AgentKit,
  cdpApiActionProvider,
  cdpSmartWalletActionProvider,
  erc20ActionProvider,
  CdpSmartWalletProvider,
  walletActionProvider,
  WalletProvider,
  x402ActionProvider,
} from "@coinbase/agentkit";
import * as fs from "fs";
import {
  Address,
  Hex,
  LocalAccount,
  createPublicClient,
  encodeFunctionData,
  http,
  maxUint256,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  blockExplorerOrigin,
  defaultPublicRpc,
  normalizeCdpNetworkId,
  PERMIT2_ADDRESS,
  rpcUrlForViem,
  usdcAddressForCdpNetwork,
  viemChainForCdpNetwork,
} from "./network-config";

const ERC20_ABI = [
  {
    type: "function",
    name: "allowance",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "approve",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
    stateMutability: "nonpayable",
  },
] as const;

const WALLET_DATA_FILE = "wallet_data.txt";

type WalletData = {
  privateKey?: Hex;
  smartWalletAddress: Address;
  ownerAddress?: Address;
};

/** Vercel/Railway: no persistent disk — load wallet from env when file is absent. */
function loadWalletDataFromEnv(): WalletData | null {
  const json = process.env.WALLET_DATA_JSON?.trim();
  if (json) {
    try {
      const parsed = JSON.parse(json) as WalletData;
      if (parsed.smartWalletAddress) return parsed;
    } catch {
      console.warn("[AgentKit] WALLET_DATA_JSON is set but invalid JSON — ignoring");
    }
  }

  const smart = process.env.CDP_SMART_WALLET_ADDRESS?.trim();
  const owner = process.env.CDP_OWNER_ADDRESS?.trim();
  if (smart && owner) {
    return { smartWalletAddress: smart as Address, ownerAddress: owner as Address };
  }

  return null;
}

async function ensurePermit2Approval(
  walletProvider: CdpSmartWalletProvider,
  networkId: string
): Promise<void> {
  const smartWalletAddress = walletProvider.getAddress() as Address;
  const chain = viemChainForCdpNetwork(networkId);
  const rpcUrl = rpcUrlForViem(networkId);
  const usdc = usdcAddressForCdpNetwork(networkId);
  const explorer = blockExplorerOrigin(networkId);

  const publicClient = createPublicClient({
    transport: http(rpcUrl),
    chain,
  });

  let allowance: bigint;
  try {
    allowance = await publicClient.readContract({
      address: usdc,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [smartWalletAddress, PERMIT2_ADDRESS],
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[Permit2] Could not read allowance (${msg}) — skipping bootstrap.`);
    return;
  }

  if (allowance > 0n) {
    console.log(
      `[Permit2] ✅ Allowance already set (${allowance.toString()} wei) — skipping approval.`
    );
    return;
  }

  console.log(
    "[Permit2] Allowance is 0 — sending USDC.approve(Permit2, MaxUint256) as userOp…"
  );
  console.log(`[Permit2]   Network      : ${networkId}`);
  console.log(`[Permit2]   Smart wallet : ${smartWalletAddress}`);
  console.log(`[Permit2]   USDC         : ${usdc}`);
  console.log(`[Permit2]   Permit2      : ${PERMIT2_ADDRESS}`);
 
  // The CDP SDK sendUserOperation requires a paymasterUrl.
  // If PAYMASTER_URL is not in .env, auto-construct the CDP Base Sepolia paymaster URL.
  // Format: https://api.developer.coinbase.com/rpc/v1/{network}/{apiKeyId}
  // This is the free CDP gas-sponsoring endpoint for testnet user operations.
  if (!process.env.PAYMASTER_URL) {
    const constructed = `https://api.developer.coinbase.com/rpc/v1/${networkId}/${process.env.CDP_API_KEY_ID}`;
    process.env.PAYMASTER_URL = constructed;
    console.log(`[Permit2] PAYMASTER_URL not set — using CDP default`);
  }

  const approveData = encodeFunctionData({
    abi: ERC20_ABI,
    functionName: "approve",
    args: [PERMIT2_ADDRESS, maxUint256],
  });

  let userOpHash: string;
  try {
    userOpHash = await walletProvider.sendTransaction({
      to: usdc,
      data: approveData,
      value: 0n,
    });
    console.log(`[Permit2] UserOp submitted — hash: ${userOpHash}`);
    console.log(`[Permit2] Explorer: ${explorer}/address/${smartWalletAddress}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(
      `\n[Permit2] ⚠️  Could not send USDC approval userOp: ${msg}\n` +
        `[Permit2] x402 payments will fail until Permit2 is approved.\n` +
        `[Permit2] Fix: add to your .env:\n` +
        `[Permit2]   PAYMASTER_URL=https://api.developer.coinbase.com/rpc/v1/${networkId}/<CDP_API_KEY_ID>\n` +
        `[Permit2] Then restart — the approval will be sent automatically.\n` +
        `[Permit2] Or approve manually at: ${explorer}/address/${smartWalletAddress}\n`
    );
    return;
  }

  const POLL_MS = 3000;
  const MAX_POLLS = 30;

  for (let i = 1; i <= MAX_POLLS; i++) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    try {
      const updated = await publicClient.readContract({
        address: usdc,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [smartWalletAddress, PERMIT2_ADDRESS],
      });
      if (updated > 0n) {
        console.log(
          `[Permit2] ✅ Approval confirmed on-chain after ${i * (POLL_MS / 1000)}s` +
            ` — allowance: ${updated.toString()} wei`
        );
        return;
      }
    } catch {
      // transient RPC hiccup — keep polling
    }
    console.log(`[Permit2] Waiting for approval to confirm… (${i}/${MAX_POLLS})`);
  }

  console.warn(
    "[Permit2] ⚠️  Approval not confirmed within 90 s — userOp may still be pending.\n" +
      "Restart once it confirms; subsequent restarts will be instant."
  );
}

export async function prepareAgentkitAndWalletProvider(
  requestedNetworkId?: string,
): Promise<{
  agentkit: AgentKit;
  walletProvider: WalletProvider;
}> {
  if (!process.env.CDP_API_KEY_ID || !process.env.CDP_API_KEY_SECRET) {
    throw new Error(
      "CDP_API_KEY_ID and CDP_API_KEY_SECRET required in .env to connect to Coinbase Developer Platform."
    );
  }

  const networkId = normalizeCdpNetworkId(requestedNetworkId);
  if (networkId.startsWith("hedera")) {
    throw new Error(
      "Hedera mode does not use the CDP smart wallet. Discovery and HCS run without it.",
    );
  }

  let walletData: WalletData | null = loadWalletDataFromEnv();
  let owner: Hex | LocalAccount | undefined = undefined;

  if (!walletData && fs.existsSync(WALLET_DATA_FILE)) {
    try {
      walletData = JSON.parse(fs.readFileSync(WALLET_DATA_FILE, "utf8")) as WalletData;
      if (walletData.ownerAddress) {
        owner = walletData.ownerAddress;
      } else if (walletData.privateKey) {
        owner = privateKeyToAccount(walletData.privateKey as Hex);
      } else {
        console.log(
          `[AgentKit] No ownerAddress or privateKey in ${WALLET_DATA_FILE}, creating new CDP account`
        );
      }
    } catch (error) {
      console.error("[AgentKit] Error reading wallet data:", error);
    }
  }

  if (owner === undefined && walletData) {
    if (walletData.ownerAddress) {
      owner = walletData.ownerAddress;
    } else if (walletData.privateKey) {
      owner = privateKeyToAccount(walletData.privateKey as Hex);
    }
  }

  try {
    const paymasterUrl =
      process.env.PAYMASTER_URL ||
      `https://api.developer.coinbase.com/rpc/v1/${networkId}/${process.env.CDP_API_KEY_ID}`;

    const walletProvider = await CdpSmartWalletProvider.configureWithWallet({
      apiKeyId: process.env.CDP_API_KEY_ID,
      apiKeySecret: process.env.CDP_API_KEY_SECRET,
      walletSecret: process.env.CDP_WALLET_SECRET,
      networkId,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      owner: owner as any,
      address: walletData?.smartWalletAddress,
      paymasterUrl,
      rpcUrl: requestedNetworkId ? defaultPublicRpc(networkId) : process.env.RPC_URL,
      idempotencyKey: process.env.IDEMPOTENCY_KEY,
    });

    await ensurePermit2Approval(walletProvider, networkId);

    const agentkit = await AgentKit.from({
      walletProvider,
      actionProviders: [
        walletActionProvider(),
        erc20ActionProvider(),
        cdpApiActionProvider(),
        cdpSmartWalletActionProvider(),
        x402ActionProvider(),
      ],
    });

    if (!walletData) {
      const exportedWallet = await walletProvider.exportWallet();
      fs.writeFileSync(
        WALLET_DATA_FILE,
        JSON.stringify({
          ownerAddress: exportedWallet.ownerAddress,
          smartWalletAddress: exportedWallet.address,
        } as WalletData)
      );
      console.log(`[AgentKit] New CDP Smart Wallet created and saved to ${WALLET_DATA_FILE}`);
    }

    console.log(`[AgentKit] Ready on ${networkId} (chain ${viemChainForCdpNetwork(networkId).id})`);
    return { agentkit, walletProvider };
  } catch (error) {
    console.error("[AgentKit] Initialization error:", error);
    throw new Error("Failed to initialize AgentKit — check CDP credentials in .env");
  }
}
