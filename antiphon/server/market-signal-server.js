/**
 * Market Signal Server — x402-gated Hedera market data feed.
 *
 * GET /signal ($0.02 / 0.4 HBAR) returns:
 *   - HBAR/USD from the Hedera Mirror Node network exchange rate (the rate fees are charged at)
 *   - HBAR/USD from CoinGecko, as a cross-check
 *   - A live SaucerSwap V1 router quote (1 HBAR -> pool USDC) on the same network
 *   - A derived risk signal: flags feed divergence or thin on-chain liquidity instead of
 *     silently averaging numbers that disagree. Zero mocks: every field is a real call, or null.
 *
 * Test:
 * curl http://localhost:8002/health
 */

import cors from 'cors';
import express from 'express';
import { paymentMiddleware } from '@x402/express';
import { x402ResourceServer, HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { ExactHederaScheme } from '@x402/hedera/exact/server';
import { declareDiscoveryExtension } from '@x402/extensions/bazaar';
import { createPublicClient, http as viemHttp, defineChain, formatUnits } from 'viem';
import {
  BLOCKY402_FACILITATOR_URL,
  HEDERA_TESTNET,
  HEDERA_X402_ENABLED,
  HBAR_ASSET,
  HBAR_LABELS,
  HBAR_PRICES,
  HEDERA_MAX_TIMEOUT_SECONDS,
  HTS_USDC_ENABLED,
  HTS_USDC_TESTNET,
  facilitatorClients,
  hederaAccepts,
  isEvmPayment,
} from './x402-config.js';
import { facilitator as cdpFacilitator } from '@coinbase/x402';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const isVercel = process.env.VERCEL === '1';
const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

const app = express();
const PORT = process.env.MARKET_SIGNAL_PORT || 8002;

app.use(cors({
  exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE'],
}));
app.use(express.json());

// ── Network data sources (Mirror Node, CoinGecko, SaucerSwap V1 router) ────
//
// The x402 payment rail always quotes Hedera TESTNET (same as analyze/upload/retrieve); the
// *data feed itself* reads whichever Hedera network HEDERA_NETWORK names, so this service
// can describe mainnet market conditions even while the demo pays on testnet.
const SIGNAL_NETWORK = (process.env.HEDERA_NETWORK || 'testnet').trim().toLowerCase() === 'mainnet'
  ? 'mainnet'
  : 'testnet';
const MIRROR_BASE = SIGNAL_NETWORK === 'mainnet'
  ? 'https://mainnet.mirrornode.hedera.com'
  : 'https://testnet.mirrornode.hedera.com';
const EVM_RPC_URL = SIGNAL_NETWORK === 'mainnet'
  ? 'https://mainnet.hashio.io/api'
  : 'https://testnet.hashio.io/api';
const EVM_CHAIN_ID = SIGNAL_NETWORK === 'mainnet' ? 295 : 296;

// SaucerSwap V1 router + the WHBAR/USDC pool it quotes. Addresses are EVM aliases of Hedera ids,
// checked against the Mirror Node on 2026-12-03 (see contracts/rachax402/script/DeployHedera.s.sol):
// testnet router 0.0.19264, WHBAR 0.0.15058, pool USDC 0.0.5449 — NOT the x402 payment USDC
// (0.0.429274 / HTS_USDC_TESTNET below), which has no SaucerSwap pool.
const SAUCERSWAP = SIGNAL_NETWORK === 'mainnet'
  ? {
      router: '0x00000000000000000000000000000000002E7A5D',
      whbar: '0x0000000000000000000000000000000000163B5a',
      usdc: '0x000000000000000000000000000000000006f89a',
    }
  : {
      router: '0x0000000000000000000000000000000000004b40',
      whbar: '0x0000000000000000000000000000000000003aD2',
      usdc: '0x0000000000000000000000000000000000001549',
    };

const hederaDataChain = defineChain({
  id: EVM_CHAIN_ID,
  name: `Hedera ${SIGNAL_NETWORK}`,
  nativeCurrency: { decimals: 18, name: 'HBAR', symbol: 'HBAR' },
  rpcUrls: { default: { http: [EVM_RPC_URL] } },
});
const dataClient = createPublicClient({ chain: hederaDataChain, transport: viemHttp(EVM_RPC_URL) });

const ROUTER_ABI = [
  {
    inputs: [
      { internalType: 'uint256', name: 'amountIn', type: 'uint256' },
      { internalType: 'address[]', name: 'path', type: 'address[]' },
    ],
    name: 'getAmountsOut',
    outputs: [{ internalType: 'uint256[]', name: 'amounts', type: 'uint256[]' }],
    stateMutability: 'view',
    type: 'function',
  },
];
const ERC20_DECIMALS_ABI = [
  { inputs: [], name: 'decimals', outputs: [{ internalType: 'uint8', name: '', type: 'uint8' }], stateMutability: 'view', type: 'function' },
];
const ONE_HBAR_IN_TINYBARS = 100_000_000n; // WHBAR has 8 decimals, same as native HBAR.

/** HBAR/USD from the network exchange rate (what fees are actually charged at). Null, never a guess, on failure. */
async function fetchMirrorHbarUsd() {
  try {
    const res = await fetch(`${MIRROR_BASE}/api/v1/network/exchangerate`, {
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await res.json();
    const cents = data?.current_rate?.cent_equivalent;
    const hbars = data?.current_rate?.hbar_equivalent;
    if (!cents || !hbars || hbars <= 0) return null;
    return Number((cents / hbars / 100).toFixed(6));
  } catch {
    return null;
  }
}

/** HBAR/USD cross-check from CoinGecko's public (no-key) endpoint. Null on failure. */
async function fetchCoingeckoHbarUsd() {
  try {
    const res = await fetch(
      'https://api.coingecko.com/api/v3/simple/price?ids=hedera-hashgraph&vs_currencies=usd',
      { signal: AbortSignal.timeout(8000) },
    );
    if (!res.ok) return null;
    const data = await res.json();
    const usd = data?.['hedera-hashgraph']?.usd;
    return typeof usd === 'number' ? usd : null;
  } catch {
    return null;
  }
}

/** Live SaucerSwap V1 quote: 1 HBAR -> pool USDC. Returns { error } instead of throwing. */
async function fetchSaucerSwapQuote() {
  try {
    const [decimals, amounts] = await Promise.all([
      dataClient.readContract({
        address: SAUCERSWAP.usdc,
        abi: ERC20_DECIMALS_ABI,
        functionName: 'decimals',
      }),
      dataClient.readContract({
        address: SAUCERSWAP.router,
        abi: ROUTER_ABI,
        functionName: 'getAmountsOut',
        args: [ONE_HBAR_IN_TINYBARS, [SAUCERSWAP.whbar, SAUCERSWAP.usdc]],
      }),
    ]);
    const amountOut = amounts[1];
    const impliedUsdPerHbar = Number(formatUnits(amountOut, decimals));
    return {
      router: 'saucerswap-v1',
      pair: 'WHBAR/USDC',
      amountInHbar: '1',
      amountOutUsdc: formatUnits(amountOut, decimals),
      impliedUsdPerHbar,
      poolUsdcAddress: SAUCERSWAP.usdc,
    };
  } catch (err) {
    return { error: err.message };
  }
}

async function buildMarketSignal() {
  const [mirrorUsd, coingeckoUsd, swapQuote] = await Promise.all([
    fetchMirrorHbarUsd(),
    fetchCoingeckoHbarUsd(),
    fetchSaucerSwapQuote(),
  ]);

  const riskSignal = [];
  if (mirrorUsd && coingeckoUsd) {
    const deltaPct = Math.abs(mirrorUsd - coingeckoUsd) / coingeckoUsd;
    if (deltaPct > 0.05) {
      riskSignal.push({
        type: 'feed-divergence',
        detail: `Mirror Node exchange rate and CoinGecko differ by ${(deltaPct * 100).toFixed(1)}%`,
      });
    }
  }
  if (mirrorUsd && swapQuote?.impliedUsdPerHbar) {
    const deltaPct = Math.abs(swapQuote.impliedUsdPerHbar - mirrorUsd) / mirrorUsd;
    if (deltaPct > 0.2) {
      riskSignal.push({
        type: 'thin-liquidity',
        detail: `SaucerSwap ${SIGNAL_NETWORK} pool price is ${(deltaPct * 100).toFixed(0)}% off the network exchange rate — likely thin pool liquidity, not a reliable market price`,
      });
    }
  }
  if (!mirrorUsd && !coingeckoUsd) {
    riskSignal.push({ type: 'no-price-data', detail: 'Both the Mirror Node exchange rate and CoinGecko were unreachable' });
  }
  if (riskSignal.length === 0) {
    riskSignal.push({ type: 'normal', detail: 'Feeds agree within tolerance' });
  }

  return {
    network: `hedera:${SIGNAL_NETWORK}`,
    hbarUsd: { mirrorNode: mirrorUsd, coingecko: coingeckoUsd },
    swapQuote,
    riskSignal,
    generatedAt: new Date().toISOString(),
  };
}

// ── x402 payment config ──────────────────────────────────────────────────
const RECIPIENT_ADDRESS = process.env.MARKET_SIGNAL_WALLET_ADDRESS || process.env.PROVIDER_WALLET_ADDRESS;
const HEDERA_PAY_TO = process.env.MARKET_SIGNAL_HEDERA_ACCOUNT_ID || process.env.AGENT_B_HEDERA_ACCOUNT_ID;
const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://facilitator.xpay.sh';

const useCdp = !!(process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET);
const NETWORK = process.env.X402_NETWORK || 'eip155:84532';

console.log('🔧 Initializing Market Signal Server...');
console.log(`   Recipient (Base): ${RECIPIENT_ADDRESS}`);
console.log(`   Recipient (Hedera): ${HEDERA_PAY_TO || '(unset — Hedera rail off)'}`);
console.log(`   Data feed network: hedera:${SIGNAL_NETWORK} (Mirror ${MIRROR_BASE}, EVM ${EVM_RPC_URL})`);

const baseFacilitatorClient = useCdp
  ? new HTTPFacilitatorClient(cdpFacilitator)
  : new HTTPFacilitatorClient({ url: FACILITATOR_URL });

const resourceServer = new x402ResourceServer(facilitatorClients({ baseClient: baseFacilitatorClient }))
  .register(NETWORK, new ExactEvmScheme());

if (HEDERA_X402_ENABLED) {
  resourceServer.register(HEDERA_TESTNET, new ExactHederaScheme());
}

const hederaOptions = hederaAccepts('signal', HEDERA_PAY_TO);

const x402Status = {
  base: {
    network: NETWORK,
    asset: 'USDC (Permit2)',
    facilitator: useCdp ? 'CDP (production)' : FACILITATOR_URL,
  },
  hedera: {
    configured: HEDERA_X402_ENABLED,
    enabled: false,
    network: HEDERA_TESTNET,
    asset: HBAR_ASSET,
    ...(HTS_USDC_ENABLED && { htsUsdcAsset: HTS_USDC_TESTNET }),
    payTo: HEDERA_PAY_TO || null,
    facilitator: BLOCKY402_FACILITATOR_URL,
    feePayer: null,
    priceHbar: HBAR_LABELS.signal,
    priceUsd: '$0.02',
    error: null,
  },
};

const routes = {
  'GET /signal': {
    accepts: [
      {
        scheme: 'exact',
        price: '$0.02',
        network: NETWORK,
        payTo: RECIPIENT_ADDRESS,
        extra: { assetTransferMethod: 'permit2', name: 'USD Coin', version: '2' },
      },
      ...hederaOptions,
    ],
    description: 'Live Hedera market signal: HBAR/USD (Mirror Node + CoinGecko cross-check), a SaucerSwap router swap quote, and a derived risk flag.',
    mimeType: 'application/json',
    extensions: {
      ...declareDiscoveryExtension({
        input: { queryParams: {} },
        output: {
          example: {
            status: 'success',
            network: 'hedera:testnet',
            hbarUsd: { mirrorNode: 0.05, coingecko: 0.051 },
            swapQuote: { router: 'saucerswap-v1', pair: 'WHBAR/USDC', amountInHbar: '1', amountOutUsdc: '0.048', impliedUsdPerHbar: 0.048 },
            riskSignal: [{ type: 'normal', detail: 'Feeds agree within tolerance' }],
          },
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['success'] },
              network: { type: 'string' },
              hbarUsd: { type: 'object', properties: { mirrorNode: { type: ['number', 'null'] }, coingecko: { type: ['number', 'null'] } } },
              swapQuote: { type: 'object' },
              riskSignal: { type: 'array', items: { type: 'object' } },
            },
            required: ['status', 'network', 'hbarUsd', 'riskSignal'],
          },
        },
      }),
    },
  },
};

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Market Signal Server',
    recipient: RECIPIENT_ADDRESS,
    network: NETWORK,
    dataFeedNetwork: `hedera:${SIGNAL_NETWORK}`,
    facilitator: useCdp ? 'CDP (production)' : FACILITATOR_URL,
    networks: x402Status,
    bazaarEnabled: true,
    endpoints: {
      signal: {
        method: 'GET',
        path: '/signal',
        price: '$0.02',
        priceHbar: HBAR_LABELS.signal,
        discoverable: true,
      },
    },
  });
});

// Same lazy-init / propagation-delay pattern as agentB-server.js and pinata-server.js.
async function initX402(maxAttempts = 5) {
  if (!useCdp) {
    for (let i = 1; i <= maxAttempts; i++) {
      try {
        const res = await fetch(`${FACILITATOR_URL}/health`, { signal: AbortSignal.timeout(8000) });
        console.log(`✅ Base facilitator reachable (${res.status})`);
        break;
      } catch (err) {
        console.warn(`⏳ Base facilitator ping ${i}/${maxAttempts}: ${err.message}`);
        if (i === maxAttempts) break;
        await new Promise(r => setTimeout(r, 3000 * i));
      }
    }
  }

  let ready = false;
  for (let i = 1; i <= maxAttempts; i++) {
    try {
      await resourceServer.initialize();
      console.log('✅ Resource server initialized (payment kinds loaded)');
      ready = true;
      break;
    } catch (err) {
      console.warn(`⏳ initialize() attempt ${i}/${maxAttempts}: ${err.message}`);
      if (i < maxAttempts) await new Promise(r => setTimeout(r, 3000 * i));
    }
  }

  if (!ready) {
    console.warn('⚠️ initialize() failed after retries — paid routes may fail until a facilitator answers');
    x402Status.hedera.error = 'facilitator initialize() failed';
  } else if (HEDERA_X402_ENABLED && !hederaOptions.length) {
    x402Status.hedera.error = 'MARKET_SIGNAL_HEDERA_ACCOUNT_ID / AGENT_B_HEDERA_ACCOUNT_ID missing (payTo must be a 0.0.x account id)';
    console.warn(`⚠️ Hedera rail off: ${x402Status.hedera.error}`);
  } else if (HEDERA_X402_ENABLED) {
    try {
      const [requirement] = await resourceServer.buildPaymentRequirements({
        scheme: 'exact',
        network: HEDERA_TESTNET,
        payTo: HEDERA_PAY_TO,
        price: { amount: HBAR_PRICES.signal, asset: HBAR_ASSET },
        maxTimeoutSeconds: HEDERA_MAX_TIMEOUT_SECONDS,
      });
      x402Status.hedera.enabled = true;
      x402Status.hedera.feePayer = requirement?.extra?.feePayer ?? null;
      console.log(
        `✅ Hedera rail ready (${HEDERA_TESTNET}, feePayer ${x402Status.hedera.feePayer ?? 'unknown'}, ${HBAR_LABELS.signal} HBAR)`,
      );
    } catch (err) {
      x402Status.hedera.error = err.message;
      console.warn(`⚠️ Hedera rail disabled for this process: ${err.message}`);
    }
  }

  if (!x402Status.hedera.enabled) {
    routes['GET /signal'].accepts = routes['GET /signal'].accepts.filter(
      option => option.network !== HEDERA_TESTNET,
    );
  }
}

await initX402();

const _rawPaymentMiddleware = paymentMiddleware(routes, resourceServer, undefined, undefined, false);
app.use((req, res, next) => {
  if (isEvmPayment(req)) {
    setTimeout(() => _rawPaymentMiddleware(req, res, next), 1200);
  } else {
    _rawPaymentMiddleware(req, res, next);
  }
});

console.log(
  `✅ Payment middleware configured (Base ${NETWORK}${x402Status.hedera.enabled ? ` + Hedera ${HEDERA_TESTNET} ${HBAR_LABELS.signal} HBAR` : ''}, Bazaar discovery, lazy init, 1200ms EVM settle delay)`,
);

/**
 * /signal endpoint
 *
 * Reached only after x402 payment middleware has verified payment.
 */
app.get('/signal', async (req, res) => {
  try {
    console.log('\n✅ Payment verified. Building market signal...');
    const signal = await buildMarketSignal();
    res.json({ status: 'success', ...signal });
    console.log('✅ Market signal returned to client\n');
  } catch (error) {
    console.error('Market signal error:', error.message);
    res.status(500).json({
      error: 'Market signal failed',
      message: error.message,
    });
  }
});

async function start() {
  const server = app.listen(PORT, () => {
    console.log(`\n🤖 Market Signal Server running on http://localhost:${PORT}`);
    console.log(`💰 Recipient (Base): ${RECIPIENT_ADDRESS}`);
    console.log(`💰 Recipient (Hedera): ${HEDERA_PAY_TO || '(unset)'}`);
    console.log(`🌐 Base network: ${NETWORK}`);
    console.log(`🌐 Hedera network: ${x402Status.hedera.enabled ? HEDERA_TESTNET : 'disabled'}`);
    console.log(`📊 Data feed network: hedera:${SIGNAL_NETWORK}`);
    console.log(`\n📋 Protected endpoints:`);
    console.log(`   GET /signal - $0.02 (Base USDC) | ${HBAR_LABELS.signal} HBAR (Hedera)`);
    console.log(`\n💡 Ready to serve market signal requests!\n`);
  });
  server.on('error', (err) => {
    console.error(`❌ Market Signal Server failed to bind port ${PORT}:`, err.message);
    process.exit(1);
  });
}

export default app;

if (!isVercel && isDirectRun) {
  start().catch((error) => {
    console.error('❌ Failed to start server:', error.message);
    process.exit(1);
  });
}
