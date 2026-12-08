import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  type Address,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  fetchHbarUsdRate,
  getHederaContracts,
  getHederaOperatorConfig,
  getHederaRpcUrl,
  getHederaViemChain,
  getHashScanTxUrl,
  type HederaNetwork,
} from "./client";
import { recordDefiDecision, type RecordedDefiDecision } from "./hcs-ledger";

/**
 * Guarded DeFi engine for Slice 6: wires AgentA (the Guard's on-chain operator) to the
 * deployed AgentTreasuryGuard, and logs every decision (allowed or rejected) to HCS via
 * recordDefiDecision. Hedera Testnet only — see assertTestnet().
 */

const GUARD_ABI = parseAbi([
  "function previewSwap(address router, address[] path, uint256 hbarIn, uint256 amountOutMin) view returns (bool allowed, string reason, uint256 quoteOut, uint256 impliedSlippageBps, bytes32 actionHash)",
  "function swapExactHbarForTokens(address router, address[] path, uint256 hbarIn, uint256 amountOutMin, string strategyTag) returns (uint256 amountOut)",
  "function evaluateAndRecordAction(address target, uint256 amountWei, uint256 slippageBps, string strategyTag) returns (bool allowed, string reason)",
  "function checkActionPolicy(address target, uint256 amountWei, uint256 slippageBps) view returns (bool allowed, string reason)",
  "function maxTxAmountWei() view returns (uint256)",
  "function dailySpendLimitWei() view returns (uint256)",
  "function approvalThresholdWei() view returns (uint256)",
  "function maxSlippageBps() view returns (uint256)",
  "function getRemainingDailyLimitWei() view returns (uint256)",
  "function isAllowedRouter(address router) view returns (bool)",
  "function isAllowedToken(address token) view returns (bool)",
  "function agentOperator() view returns (address)",
  "function paused() view returns (bool)",
]);

const ROUTER_ABI = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[] amounts)",
]);

/**
 * Hedera's public Hashio JSON-RPC relay intermittently returns a transient "FAIL_INVALID" on
 * eth_call for reasons unrelated to the contract itself (relay-side flakiness, not a revert) —
 * confirmed by retrying the exact same view call immediately after a failure and seeing it
 * succeed. Every view read in this module goes through this wrapper instead of failing the
 * whole status check or demo run on a single blip.
 */
async function withRetry<T>(fn: () => Promise<T>, retries = 2, delayMs = 350): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs * (attempt + 1)));
      }
    }
  }
  throw lastErr;
}

const TINYBARS_PER_HBAR = 100_000_000n;
export function hbarToTinybars(hbar: number): bigint {
  return BigInt(Math.round(hbar * 1e8));
}
export function tinybarsToHbar(tinybars: bigint): number {
  return Number(tinybars) / 1e8;
}

/** Hard refusal of anything but Hedera Testnet. This engine moves real (test) HBAR; never mainnet. */
function assertTestnet(network: HederaNetwork): void {
  if (network !== "testnet") {
    throw new Error(
      `Guarded DeFi engine refuses network "${network}": Hedera Testnet only, by design, never mainnet.`,
    );
  }
}

function getGuardClients(network: HederaNetwork) {
  assertTestnet(network);

  const { accountId, privateKeyRaw } = getHederaOperatorConfig();
  if (!accountId || !privateKeyRaw) {
    throw new Error("HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY are not set — AgentA has no operator key.");
  }

  const contracts = getHederaContracts(network);
  if (!contracts.treasuryGuard) {
    throw new Error(
      "HEDERA_TESTNET_TREASURY_GUARD (or AGENT_TREASURY_GUARD) is not set — the Guard address is unknown.",
    );
  }

  const cleanHex = privateKeyRaw.startsWith("0x") ? privateKeyRaw.slice(2) : privateKeyRaw;
  const account = privateKeyToAccount(`0x${cleanHex}`);
  const chain = getHederaViemChain(network);
  const transport = http(getHederaRpcUrl(network));

  const publicClient = createPublicClient({ chain, transport });
  const walletClient = createWalletClient({ account, chain, transport });

  return {
    publicClient,
    walletClient,
    account,
    guardAddress: contracts.treasuryGuard,
    routerAddress: contracts.saucerSwapV1Router,
    whbarToken: contracts.whbarToken,
    usdcToken: contracts.usdcToken,
  };
}

export interface GuardStatus {
  guardAddress: Address;
  agentOperator: Address;
  operatorMatches: boolean;
  paused: boolean;
  maxTxAmountHbar: number;
  dailySpendLimitHbar: number;
  approvalThresholdHbar: number;
  maxSlippageBps: number;
  remainingDailyLimitHbar: number;
  routerAllowed: boolean;
  whbarAllowed: boolean;
  usdcAllowed: boolean;
}

export async function getGuardStatus(
  network: HederaNetwork = "testnet",
): Promise<GuardStatus> {
  const { publicClient, account, guardAddress, routerAddress, whbarToken, usdcToken } =
    getGuardClients(network);

  const [
    agentOperator,
    paused,
    maxTxAmountWei,
    dailySpendLimitWei,
    approvalThresholdWei,
    maxSlippageBps,
    remainingDailyLimitWei,
    routerAllowed,
    whbarAllowed,
    usdcAllowed,
  ] = await Promise.all([
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "agentOperator" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "paused" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "maxTxAmountWei" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "dailySpendLimitWei" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "approvalThresholdWei" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "maxSlippageBps" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "getRemainingDailyLimitWei" })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "isAllowedRouter", args: [routerAddress] })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "isAllowedToken", args: [whbarToken] })),
    withRetry(() => publicClient.readContract({ address: guardAddress, abi: GUARD_ABI, functionName: "isAllowedToken", args: [usdcToken] })),
  ]);

  return {
    guardAddress,
    agentOperator,
    operatorMatches: agentOperator.toLowerCase() === account.address.toLowerCase(),
    paused,
    maxTxAmountHbar: tinybarsToHbar(maxTxAmountWei),
    dailySpendLimitHbar: tinybarsToHbar(dailySpendLimitWei),
    approvalThresholdHbar: tinybarsToHbar(approvalThresholdWei),
    maxSlippageBps: Number(maxSlippageBps),
    remainingDailyLimitHbar: tinybarsToHbar(remainingDailyLimitWei),
    routerAllowed,
    whbarAllowed,
    usdcAllowed,
  };
}

// ── oracle vs. pool check ────────────────────────────────────────────────────
//
// The Guard's own slippage floor only checks that the price doesn't move DURING the swap —
// it never asks whether the pool's starting price was reasonable. A thin or manipulated pool
// can quote a price that is internally consistent (so the slippage math passes) but still a
// bad trade. This check compares the pool's quote against an independent source (the Hedera
// Mirror Node's real exchange rate, cross-checked with CoinGecko) before the swap runs, so a
// bad price is caught even when the pool itself "agrees" with it.

// SaucerSwap's swap-USDC token (0.0.5449 testnet / 0.0.456858 mainnet) uses 6 decimals —
// same constant as antiphon/server/market-signal-server.js.
const SWAP_USDC_DECIMALS = 6;
const MAINNET_MAX_DEVIATION_PCT = 10;
// Hedera Testnet's SaucerSwap V1 WHBAR/USDC pool is thin and, as of 2026-12, quotes roughly
// 40-60x the real HBAR/USD rate — a known, static artifact of low testnet liquidity, not a
// live risk (see ANTIPHON_HEDERA_STATUS.md, risk #2). This band is wide enough to absorb
// that known skew while still catching something genuinely wrong (the pool quoting the wrong
// direction, a drained pool, or any multi-hundred-x anomaly beyond the known baseline).
const TESTNET_POOL_ORACLE_RATIO = { min: 10, max: 200 };

export interface OracleCheck {
  mode: "mainnet" | "testnet";
  oracleUsdPerHbar: number | null;
  oracleSource: "mirror+coingecko" | "mirror-only" | "coingecko-only" | "unavailable";
  poolUsdPerHbar: number;
  ratio: number | null;
  aligned: boolean;
  /** One sentence, plain English, with the real numbers in it — meant for a reader and a debugger at once. */
  summary: string;
}

async function fetchCoingeckoHbarUsd(): Promise<number | null> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=hedera-hashgraph&vs_currencies=usd",
      { signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { "hedera-hashgraph"?: { usd?: number } };
    const usd = data["hedera-hashgraph"]?.usd;
    return typeof usd === "number" ? usd : null;
  } catch {
    return null;
  }
}

/** Compares the pool's live quote against an independent oracle rate before any swap executes. */
async function assessOraclePoolAlignment(
  network: HederaNetwork,
  hbarIn: number,
  quoteOutRaw: bigint,
): Promise<OracleCheck> {
  const poolUsdPerHbar = Number(quoteOutRaw) / 10 ** SWAP_USDC_DECIMALS / hbarIn;
  const mode = network === "mainnet" ? "mainnet" : "testnet";

  const [mirror, coingecko] = await Promise.all([
    fetchHbarUsdRate(network).catch(() => null),
    fetchCoingeckoHbarUsd().catch(() => null),
  ]);
  const oracleUsdPerHbar = mirror ?? coingecko ?? null;
  const oracleSource: OracleCheck["oracleSource"] =
    mirror && coingecko ? "mirror+coingecko" : mirror ? "mirror-only" : coingecko ? "coingecko-only" : "unavailable";

  if (oracleUsdPerHbar === null) {
    return {
      mode,
      oracleUsdPerHbar: null,
      oracleSource,
      poolUsdPerHbar,
      ratio: null,
      aligned: true, // fail open: a network hiccup shouldn't block the whole demo
      summary:
        "Oracle check skipped: the Mirror Node rate and CoinGecko were both unreachable, so the pool's own quote was used as-is.",
    };
  }

  const ratio = poolUsdPerHbar / oracleUsdPerHbar;

  if (mode === "mainnet") {
    const deviationPct = Math.abs(ratio - 1) * 100;
    const aligned = deviationPct <= MAINNET_MAX_DEVIATION_PCT;
    return {
      mode,
      oracleUsdPerHbar,
      oracleSource,
      poolUsdPerHbar,
      ratio,
      aligned,
      summary: aligned
        ? `Oracle check passed: pool price $${poolUsdPerHbar.toFixed(4)}/HBAR is within ${deviationPct.toFixed(1)}% of the real-world rate ($${oracleUsdPerHbar.toFixed(4)}/HBAR via ${oracleSource}).`
        : `Oracle check failed: pool price $${poolUsdPerHbar.toFixed(4)}/HBAR is ${deviationPct.toFixed(1)}% off the real-world rate ($${oracleUsdPerHbar.toFixed(4)}/HBAR via ${oracleSource}) — likely a thin or manipulated pool. Skipping the trade.`,
    };
  }

  const aligned = ratio >= TESTNET_POOL_ORACLE_RATIO.min && ratio <= TESTNET_POOL_ORACLE_RATIO.max;
  return {
    mode,
    oracleUsdPerHbar,
    oracleSource,
    poolUsdPerHbar,
    ratio,
    aligned,
    summary: aligned
      ? `Oracle check passed (testnet mode): pool price $${poolUsdPerHbar.toFixed(4)}/HBAR is ${ratio.toFixed(1)}x the real-world rate ($${oracleUsdPerHbar.toFixed(4)}/HBAR via ${oracleSource}) — inside the known testnet-pool range (${TESTNET_POOL_ORACLE_RATIO.min}x-${TESTNET_POOL_ORACLE_RATIO.max}x), so this isn't a new problem.`
      : `Oracle check failed (testnet mode): pool price $${poolUsdPerHbar.toFixed(4)}/HBAR is ${ratio.toFixed(1)}x the real-world rate ($${oracleUsdPerHbar.toFixed(4)}/HBAR via ${oracleSource}) — outside the known testnet-pool range (${TESTNET_POOL_ORACLE_RATIO.min}x-${TESTNET_POOL_ORACLE_RATIO.max}x), so something changed. Skipping the trade.`,
  };
}

export interface AllowedSwapResult {
  executed: true;
  decision: RecordedDefiDecision;
  txHash: string;
  hashScanUrl: string;
  amountOutRaw: string;
  quoteOutRaw: string;
  oracleCheck: OracleCheck;
}

export interface SkippedSwapResult {
  executed: false;
  decision: RecordedDefiDecision;
  reason: string;
  oracleCheck: OracleCheck;
}

/** Either the swap ran (`executed: true`) or the oracle check skipped it first (`executed: false`) — check `executed` before reading `txHash`. */
export type SwapAttemptResult = AllowedSwapResult | SkippedSwapResult;

/**
 * Attempts ONE real, guard-enforced HBAR → USDC swap (default 1 HBAR), well under every cap —
 * but only after an independent oracle check confirms the pool's quote is reasonable. If the
 * quote is out of line with the real-world rate, the swap is skipped (not attempted) and that
 * decision is logged to HCS + the ledger just like an executed one.
 */
export async function attemptGuardedSwap(
  options: { hbarIn?: number; network?: HederaNetwork } = {},
): Promise<SwapAttemptResult> {
  const network = options.network ?? "testnet";
  const hbarIn = options.hbarIn ?? 1;
  const { publicClient, walletClient, account, guardAddress, routerAddress, whbarToken, usdcToken } =
    getGuardClients(network);

  const hbarInTinybars = hbarToTinybars(hbarIn);
  const path = [whbarToken, usdcToken];

  const quoteAmounts = await withRetry(() =>
    publicClient.readContract({
      address: routerAddress,
      abi: ROUTER_ABI,
      functionName: "getAmountsOut",
      args: [hbarInTinybars, path],
    }),
  );
  const quoteOut = quoteAmounts[quoteAmounts.length - 1];
  if (quoteOut <= 0n) {
    throw new Error("Router returned a zero quote; refusing to swap.");
  }

  const oracleCheck = await assessOraclePoolAlignment(network, hbarIn, quoteOut);

  const maxSlippageBps = await withRetry(() =>
    publicClient.readContract({
      address: guardAddress,
      abi: GUARD_ABI,
      functionName: "maxSlippageBps",
    }),
  );
  const MAX_BPS = 10_000n;
  // Match the contract's own ceil-division floor so our amountOutMin never trips SLIPPAGE_TOO_HIGH.
  const numerator = quoteOut * (MAX_BPS - maxSlippageBps);
  const amountOutMin = numerator === 0n ? 0n : (numerator - 1n) / MAX_BPS + 1n;

  const strategyTag = "SAUCERSWAP_GUARDED_DEMO_HBAR_USDC";
  const marketSnapshot = {
    router: routerAddress,
    path,
    hbarIn: hbarInTinybars.toString(),
    quoteOutRaw: quoteOut.toString(),
    amountOutMinRaw: amountOutMin.toString(),
    maxSlippageBps: Number(maxSlippageBps),
    oracleCheck,
  };

  if (!oracleCheck.aligned) {
    const { decision } = await recordDefiDecision({
      strategyTag,
      actionType: "HOLD",
      targetRouter: routerAddress,
      amountWei: hbarInTinybars.toString(),
      amountHbar: hbarIn,
      slippageBps: Number(maxSlippageBps),
      guardAllowed: false,
      guardReason: "ORACLE_DEVIATION",
      signalSummary: oracleCheck.summary,
      reasoning: oracleCheck.summary,
      marketSnapshot,
      network,
    });
    return { executed: false, decision, reason: oracleCheck.summary, oracleCheck };
  }

  const [previewAllowed, previewReason] = await withRetry(() =>
    publicClient.readContract({
      address: guardAddress,
      abi: GUARD_ABI,
      functionName: "previewSwap",
      args: [routerAddress, path, hbarInTinybars, amountOutMin],
    }),
  );
  if (!previewAllowed) {
    throw new Error(`Guard would reject this swap before sending it: ${previewReason}`);
  }

  const txHash = await walletClient.writeContract({
    address: guardAddress,
    abi: GUARD_ABI,
    functionName: "swapExactHbarForTokens",
    args: [routerAddress, path, hbarInTinybars, amountOutMin, strategyTag],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`Swap transaction reverted on-chain: ${txHash}`);
  }

  const { decision } = await recordDefiDecision({
    strategyTag,
    actionType: "SWAP",
    targetRouter: routerAddress,
    amountWei: hbarInTinybars.toString(),
    amountHbar: hbarIn,
    slippageBps: Number(maxSlippageBps),
    guardAllowed: true,
    guardReason: "APPROVED",
    signalSummary: oracleCheck.summary,
    reasoning:
      `${oracleCheck.summary} Guard check: well under the per-tx (10 HBAR), approval (5 HBAR) and daily ` +
      "(50 HBAR) caps, amountOutMin set at the contract's own 2% slippage floor off the router's live quote.",
    marketSnapshot,
    txHash,
    network,
  });

  return {
    executed: true,
    decision,
    txHash,
    hashScanUrl: getHashScanTxUrl(txHash, network),
    amountOutRaw: quoteOut.toString(),
    quoteOutRaw: quoteOut.toString(),
    oracleCheck,
  };
}

export interface BlockedActionResult {
  decision: RecordedDefiDecision;
  txHash: string;
  hashScanUrl: string;
  reason: string;
}

/**
 * Demonstrates ONE guard-rejected action: evaluateAndRecordAction with an amount above the
 * per-tx cap. Never moves funds — the contract's own dry-run/ledger path, designed for exactly
 * this. Records ActionRejected on-chain and logs it to HCS + the ledger.
 */
export async function recordBlockedAction(
  options: { network?: HederaNetwork } = {},
): Promise<BlockedActionResult> {
  const network = options.network ?? "testnet";
  const { publicClient, walletClient, guardAddress, routerAddress } = getGuardClients(network);

  const maxTxAmountWei = await withRetry(() =>
    publicClient.readContract({
      address: guardAddress,
      abi: GUARD_ABI,
      functionName: "maxTxAmountWei",
    }),
  );
  const overCapAmount = maxTxAmountWei + hbarToTinybars(1); // 1 HBAR over the per-tx cap
  const slippageBps = 200n;
  const strategyTag = "SAUCERSWAP_GUARDED_DEMO_BLOCKED_OVER_CAP";

  const [expectedAllowed, expectedReason] = await withRetry(() =>
    publicClient.readContract({
      address: guardAddress,
      abi: GUARD_ABI,
      functionName: "checkActionPolicy",
      args: [routerAddress, overCapAmount, slippageBps],
    }),
  );
  if (expectedAllowed) {
    throw new Error("Expected this over-cap amount to be rejected, but the Guard would allow it.");
  }

  const txHash = await walletClient.writeContract({
    address: guardAddress,
    abi: GUARD_ABI,
    functionName: "evaluateAndRecordAction",
    args: [routerAddress, overCapAmount, slippageBps, strategyTag],
  });

  const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
  if (receipt.status !== "success") {
    throw new Error(`Expected evaluateAndRecordAction to succeed and merely record a rejection: ${txHash}`);
  }

  const { decision } = await recordDefiDecision({
    strategyTag,
    actionType: "GUARD_TEST",
    targetRouter: routerAddress,
    amountWei: overCapAmount.toString(),
    amountHbar: tinybarsToHbar(overCapAmount),
    slippageBps: Number(slippageBps),
    guardAllowed: false,
    guardReason: expectedReason,
    signalSummary: `Deliberately proposed ${tinybarsToHbar(overCapAmount)} HBAR, 1 HBAR above the ${tinybarsToHbar(maxTxAmountWei)} HBAR per-tx cap.`,
    reasoning:
      "Guarded demo rejection: evaluateAndRecordAction records the on-chain verdict without moving funds, " +
      "proving the Guard's per-tx cap is enforced, not merely advisory.",
    marketSnapshot: {
      router: routerAddress,
      amountWei: overCapAmount.toString(),
      maxTxAmountWei: maxTxAmountWei.toString(),
      slippageBps: Number(slippageBps),
    },
    txHash,
    network,
  });

  return {
    decision,
    txHash,
    hashScanUrl: getHashScanTxUrl(txHash, network),
    reason: expectedReason,
  };
}

export interface GuardedDefiDemoResult {
  allowed: SwapAttemptResult;
  blocked: BlockedActionResult;
}

/** Runs both legs in order: the oracle-checked swap attempt, then the guard-rejected demo. */
export async function runGuardedDefiDemo(
  options: { hbarIn?: number; network?: HederaNetwork } = {},
): Promise<GuardedDefiDemoResult> {
  const network = options.network ?? "testnet";
  assertTestnet(network);
  const allowed = await attemptGuardedSwap(options);
  const blocked = await recordBlockedAction({ network });
  return { allowed, blocked };
}

export { TINYBARS_PER_HBAR };
