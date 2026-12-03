/**
 * Agent B Server
 * 
 * This server acts as a PAYMENT GATEWAY + PROCESSOR
 * 
 * Flow:
 * 1. Receives HTTP POST from Agent A
 * 2. x402 middleware returns 402 Payment Required
 * 3. Agent A retries with payment header
 * 4. x402 middleware validates payment
 * 5. This handler processes the CSV analysis
 * 6. Returns resultCID to Agent A
 * 
 */

import express from 'express';
import cors from 'cors';
import { paymentMiddleware } from '@x402/express';
import { x402ResourceServer, HTTPFacilitatorClient } from '@x402/core/server';
import { ExactEvmScheme } from '@x402/evm/exact/server';
import { ExactHederaScheme } from '@x402/hedera/exact/server';
import { declareDiscoveryExtension } from '@x402/extensions/bazaar';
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
import Papa from 'papaparse';
import { uploadFileToPinata, ipfsGatewayUrl } from './initPinata.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const isVercel = process.env.VERCEL === '1';
const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

const app = express();
const PORT = process.env.PROVIDER_PORT || process.env.AGENTB_PORT || 8001;

app.use(cors({
  exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE']
}));
app.use(express.json());

// Configuration
const RECIPIENT_ADDRESS = process.env.PROVIDER_WALLET_ADDRESS;
const HEDERA_PAY_TO = process.env.AGENT_B_HEDERA_ACCOUNT_ID;
const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://facilitator.xpay.sh';

// CDP facilitator supports Base mainnet + Base Sepolia, and Permit2 (smart wallet compatible). xpay is EIP-3009 only.
// Align onchain-agent: NETWORK_ID=base-mainnet + X402 eip155:8453, or base-sepolia + eip155:84532 (or set X402_NETWORK explicitly).
const useCdp = !!(process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET);
const NETWORK = process.env.X402_NETWORK || 'eip155:84532';

console.log('🔧 Initializing Agent B Server...');
console.log(`   Recipient (Base): ${RECIPIENT_ADDRESS}`);
console.log(`   Recipient (Hedera): ${HEDERA_PAY_TO || '(unset — Hedera rail off)'}`);
console.log(`   Base facilitator: ${useCdp ? 'CDP (production)' : FACILITATOR_URL}`);
console.log(`   Base network: ${NETWORK}`);
console.log(
  `   Hedera: ${HEDERA_X402_ENABLED ? `${HEDERA_TESTNET} via ${BLOCKY402_FACILITATOR_URL} (0.2 HBAR / $0.01)` : 'disabled'}`,
);

const baseFacilitatorClient = useCdp
  ? new HTTPFacilitatorClient(cdpFacilitator)
  : new HTTPFacilitatorClient({ url: FACILITATOR_URL });

const resourceServer = new x402ResourceServer(facilitatorClients({ baseClient: baseFacilitatorClient }))
  .register(NETWORK, new ExactEvmScheme());

if (HEDERA_X402_ENABLED) {
  resourceServer.register(HEDERA_TESTNET, new ExactHederaScheme());
}

// Fixed HBAR quotes (no live rate): 0.2 HBAR here. HTS USDC is appended only
// when HEDERA_HTS_USDC_ENABLED=1, so HBAR stays the default asset.
const hederaOptions = hederaAccepts('analyze', HEDERA_PAY_TO);

// Filled in by initX402() once the facilitators answer; served by /health.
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
    priceHbar: HBAR_LABELS.analyze,
    priceUsd: '$0.01',
    error: null,
  },
};

const routes = {
  'POST /analyze': {
    accepts: [
      {
        scheme: 'exact',
        price: '$0.01',
        network: NETWORK,
        payTo: RECIPIENT_ADDRESS,
        extra: { assetTransferMethod: 'permit2', name: 'USD Coin', version: '2' },
      },
      ...hederaOptions,
    ],
    description: 'Analyze CSV dataset with statistical computation. Accepts an IPFS CID pointing to CSV data, returns resultCID with analysis.',
    mimeType: 'application/json',
    extensions: {
      ...declareDiscoveryExtension({
        input: {
          contentType: 'application/json',
          bodyParams: {
            inputCID: {
              type: 'string',
              description: 'IPFS Content Identifier (CID) of the CSV dataset to analyze',
              required: true,
              example: 'bafkreig6xv5nwphfmvcnektpnojts33jqcuam7bmye2pb54adnrtccjlsu',
            },
            requirements: {
              type: 'string',
              description: 'Analysis requirements or focus area',
              required: false,
              example: 'statistical analysis',
            },
          },
        },
        output: {
          example: {
            status: 'success',
            message: 'Analysis complete',
            resultCID: 'bafkreidvue5jvvuns5a3l3ygziw5z6arymfl3fjotv4o6wlqgsmxycpjze',
            summary: 'Analyzed 100 rows across 5 columns. Found 3 numerical columns.',
            statistics: {
              rowCount: 100,
              columnCount: 5,
              columns: ['id', 'name', 'value', 'score', 'category'],
              numericalStats: {
                value: { mean: 50.5, median: 50, stdDev: 28.87, min: 1, max: 100 },
              },
            },
            insights: ['High variance detected in value (σ=28.87)'],
          },
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['success'] },
              resultCID: { type: 'string', description: 'IPFS CID of the analysis results file' },
              summary: { type: 'string', description: 'Human-readable analysis summary' },
              statistics: {
                type: 'object',
                properties: {
                  rowCount: { type: 'number' },
                  columnCount: { type: 'number' },
                  columns: { type: 'array', items: { type: 'string' } },
                  numericalStats: { type: 'object' },
                },
              },
              insights: { type: 'array', items: { type: 'string' } },
            },
            required: ['status', 'resultCID', 'summary', 'statistics'],
          },
        },
      }),
    },
  },
};

// Health check — registered before payment middleware so it's always accessible.
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Agent B Provider (DataAnalyzer)',
    recipient: RECIPIENT_ADDRESS,
    network: NETWORK,
    facilitator: useCdp ? 'CDP (production)' : FACILITATOR_URL,
    networks: x402Status,
    bazaarEnabled: true,
    pinataReady: true,
    endpoints: {
      analyze: {
        method: 'POST',
        path: '/analyze',
        price: '$0.01',
        priceHbar: HBAR_LABELS.analyze,
        discoverable: true,
      },
    },
  });
});

// Warm the facilitators, then build the payment middleware.
//
// syncFacilitatorOnStart = false stops core from firing initialize() eagerly on
// a cold start; we call it here instead so an unreachable Hedera/Blocky402 can
// drop only the Hedera rail for this process. Routes' accepts are rebuilt per
// request, so filtering them after the probe is enough to keep the Base rail
// working. The default (true) rejects unhandled on transient DNS errors.
// PROPAGATION DELAY WRAPPER (x402 Issue #1065): the CDP facilitator needs ~1-2s
// after the client signs the Permit2 message before it can verify it, so EVM
// payments wait 1200ms. Hedera payments are judged from the consensus record
// and skip the delay.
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
    x402Status.hedera.error = 'AGENT_B_HEDERA_ACCOUNT_ID missing (payTo must be a 0.0.x account id)';
    console.warn(`⚠️ Hedera rail off: ${x402Status.hedera.error}`);
  } else if (HEDERA_X402_ENABLED) {
    try {
      const [requirement] = await resourceServer.buildPaymentRequirements({
        scheme: 'exact',
        network: HEDERA_TESTNET,
        payTo: HEDERA_PAY_TO,
        price: { amount: HBAR_PRICES.analyze, asset: HBAR_ASSET },
        maxTimeoutSeconds: HEDERA_MAX_TIMEOUT_SECONDS,
      });
      x402Status.hedera.enabled = true;
      x402Status.hedera.feePayer = requirement?.extra?.feePayer ?? null;
      console.log(
        `✅ Hedera rail ready (${HEDERA_TESTNET}, feePayer ${x402Status.hedera.feePayer ?? 'unknown'}, ${HBAR_LABELS.analyze} HBAR)`,
      );
    } catch (err) {
      x402Status.hedera.error = err.message;
      console.warn(`⚠️ Hedera rail disabled for this process: ${err.message}`);
    }
  }

  if (!x402Status.hedera.enabled) {
    routes['POST /analyze'].accepts = routes['POST /analyze'].accepts.filter(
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
  `✅ Payment middleware configured (Base ${NETWORK}${x402Status.hedera.enabled ? ` + Hedera ${HEDERA_TESTNET} ${HBAR_LABELS.analyze} HBAR` : ''}, Bazaar discovery, lazy init, 1200ms EVM settle delay)`,
);

async function analyzeCSV(csvContent) {
  return new Promise((resolve, reject) => {
    Papa.parse(csvContent, {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
      complete: (results) => {
        try {
          const data = results.data;
          const columns = results.meta.fields || [];

          // Calculate statistics for numerical columns
          const numericalStats= {};
          const insights = [];

          columns.forEach((column) => {
            const values = data
              .map(row => row[column])
              .filter(val => typeof val === 'number' && !isNaN(val));

            if (values.length > 0) {
              const sorted = values.sort((a, b) => a - b);
              const sum = values.reduce((a, b) => a + b, 0);
              const mean = sum / values.length;
              const median = sorted[Math.floor(sorted.length / 2)];
              
              // Calculate standard deviation
              const squaredDiffs = values.map(val => Math.pow(val - mean, 2));
              const variance = squaredDiffs.reduce((a, b) => a + b, 0) / values.length;
              const stdDev = Math.sqrt(variance);

              numericalStats[column] = {
                mean: Number(mean.toFixed(2)),
                median: Number(median.toFixed(2)),
                stdDev: Number(stdDev.toFixed(2)),
                min: sorted[0],
                max: sorted[sorted.length - 1],
              };

              // Generate insights
              if (stdDev > mean * 0.5) {
                insights.push(`High variance detected in ${column} (σ=${stdDev.toFixed(2)})`);
              }
              if (sorted[sorted.length - 1] > mean + 2 * stdDev) {
                insights.push(`Potential outliers detected in ${column}`);
              }
            }
          });

          const summary = `Analyzed ${data.length} rows across ${columns.length} columns. ` +
            `Found ${Object.keys(numericalStats).length} numerical columns.`;

          resolve({
            summary,
            statistics: {
              rowCount: data.length,
              columnCount: columns.length,
              columns,
              numericalStats,
            },
            insights,
          });
        } catch (error) {
          reject(new Error(`Analysis failed: ${error.message}`));
        }
      },
      error: (error) => {
        reject(new Error(`CSV parsing failed: ${error.message}`));
      },
    });
  });
}

function formatAnalysisResults(result) {
  let output = `${result.summary}\n\n`;

  output += '📊 Statistical Summary:\n';
  Object.entries(result.statistics.numericalStats).forEach(([column, stats]) => {
    output += `\n${column}:\n`;
    output += `  Mean: ${stats.mean}\n`;
    output += `  Median: ${stats.median}\n`;
    output += `  Std Dev: ${stats.stdDev}\n`;
    output += `  Range: ${stats.min} - ${stats.max}\n`;
  });

  if (result.insights.length > 0) {
    output += `\n💡 Insights:\n`;
    result.insights.forEach((insight, i) => {
      output += `${i + 1}. ${insight}\n`;
    });
  }

  return output;
}

/**
 * Main processing function
 * Called after payment is verified
 */
async function processAnalysisTask(inputCID, requirements) {
  console.log(`\n📊 Starting analysis for CID: ${inputCID}`);
  console.log(`   Requirements: ${requirements}`);

  try {
    // Step 1: Download CSV data from Pinata gateway
    console.log('   📥 Downloading data from IPFS...');
    const response = await fetch(ipfsGatewayUrl(inputCID));
    
    if (!response.ok) {
      throw new Error(`Failed to fetch data from IPFS: ${response.statusText}`);
    }
    
    const csvContent = await response.text();
    console.log(`   ✅ Downloaded ${csvContent.length} bytes`);

    // Step 2: Analyze CSV
    console.log('   🔬 Analyzing data...');
    const analysisResult = await analyzeCSV(csvContent);
    const formattedResults = formatAnalysisResults(analysisResult);
    console.log(`   ✅ Analysis complete: ${analysisResult.statistics.rowCount} rows processed`);

    // Step 3: Upload results to Pinata
    console.log('   📤 Uploading results to Pinata...');
    const resultsBuffer = Buffer.from(formattedResults, 'utf-8');
    const uploadResult = await uploadFileToPinata({
      name: 'analysis-results.txt',
      type: 'text/plain',
      size: resultsBuffer.length,
      buffer: resultsBuffer,
    });
    const resultCID = uploadResult.cid;
    console.log(`   ✅ Results uploaded: ${resultCID}`);

    return {
      resultCID: resultCID.toString(),
      summary: analysisResult.summary,
      statistics: analysisResult.statistics,
      insights: analysisResult.insights,
    };
  } catch (error) {
    console.error('   ❌ Processing error:', error.message);
    throw error;
  }
}

/**
 * /analyze endpoint
 * 
 * IMPORTANT: This is only reached AFTER payment is verified by x402 middleware
 * The middleware has already:
 * 1. Checked for payment header
 * 2. Validated the signature
 * 3. Verified the payment amount matches
 * 
 * If you're in this function, payment was successful!
 */
app.post('/analyze', async (req, res) => {
  try {
    const { inputCID, requirements } = req.body;

    if (!inputCID) {
      return res.status(400).json({ 
        error: 'Missing inputCID',
        message: 'Please provide the CID of the data to analyze'
      });
    }

    console.log(`\n✅ Payment verified. Processing analysis...`);

    // Process the task
    const result = await processAnalysisTask(
      inputCID, 
      requirements || 'statistical analysis'
    );

    res.json({
      status: 'success',
      message: 'Analysis complete',
      resultCID: result.resultCID,
      summary: result.summary,
      statistics: result.statistics,
      insights: result.insights,
    });

    console.log(`✅ Analysis completed and returned to client\n`);
  } catch (error) {
    console.error('Analysis error:', error.message);
    res.status(500).json({
      error: 'Analysis failed',
      message: error.message,
    });
  }
});

async function start() {
  const server = app.listen(PORT, () => {
    console.log(`\n🤖 Agent B Provider running on http://localhost:${PORT}`);
    console.log(`💰 Recipient (Base): ${RECIPIENT_ADDRESS}`);
    console.log(`💰 Recipient (Hedera): ${HEDERA_PAY_TO || '(unset)'}`);
    console.log(`🌐 Base network: ${NETWORK}`);
    console.log(`🌐 Hedera network: ${x402Status.hedera.enabled ? HEDERA_TESTNET : 'disabled'}`);
    console.log(`📡 Facilitator: ${useCdp ? 'CDP (production)' : FACILITATOR_URL}`);
    console.log(`📡 Hedera facilitator: ${BLOCKY402_FACILITATOR_URL}`);
    console.log(`🔍 Bazaar Discovery: ENABLED`);
    console.log(`\n📋 Protected endpoints:`);
    console.log(`   POST /analyze - $0.01 (Base USDC) | ${HBAR_LABELS.analyze} HBAR (Hedera)`);
    console.log(`\n💡 Ready to process data analysis requests!\n`);
  });
  server.on('error', (err) => {
    console.error(`❌ Agent B failed to bind port ${PORT}:`, err.message);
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