/**
 * Pinata x402 Agent Server with Bazaar Discovery
 * Self-hosted x402 storage; Pinata JWT as IPFS backend (free tier).
 *
 * Test:
 * curl -X POST -F "file=@test.txt" http://localhost:8000/upload
 * curl "http://localhost:8000/retrieve?cid=bafybei..."
 */

import cors from 'cors';
import express from 'express';
import multer from 'multer';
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
import { uploadFileToPinata, retrieveFileFromPinata, ipfsGatewayUrl } from './initPinata.js';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

dotenv.config();

const isVercel = process.env.VERCEL === '1';
const isDirectRun = process.argv[1] === fileURLToPath(import.meta.url);

const app = express();
const PORT = process.env.PORT || 8000;

const upload = multer({ storage: multer.memoryStorage() });

app.use(cors({
  exposedHeaders: ['PAYMENT-REQUIRED', 'PAYMENT-RESPONSE', 'X-PAYMENT-RESPONSE']
}));
app.use(express.json());

const RECIPIENT_ADDRESS = process.env.RECIPIENT_ADDRESS;
// Hedera has no smart-account layer here: the storage agent's own account receives.
const HEDERA_PAY_TO = process.env.PINATA_HEDERA_ACCOUNT_ID || process.env.AGENT_B_HEDERA_ACCOUNT_ID;
const FACILITATOR_URL = process.env.FACILITATOR_URL || 'https://facilitator.xpay.sh';

const useCdp = !!(process.env.CDP_API_KEY_ID && process.env.CDP_API_KEY_SECRET);
const NETWORK = process.env.X402_NETWORK || 'eip155:84532';

const baseFacilitatorClient = useCdp
  ? new HTTPFacilitatorClient(cdpFacilitator)
  : new HTTPFacilitatorClient({ url: FACILITATOR_URL });

const resourceServer = new x402ResourceServer(facilitatorClients({ baseClient: baseFacilitatorClient }))
  .register(NETWORK, new ExactEvmScheme());

if (HEDERA_X402_ENABLED) {
  resourceServer.register(HEDERA_TESTNET, new ExactHederaScheme());
}

console.log('✅ x402 resource server initialized (Pinata storage)');
console.log(
  `   Hedera: ${HEDERA_X402_ENABLED ? `${HEDERA_TESTNET} via ${BLOCKY402_FACILITATOR_URL}` : 'disabled'}`,
);

// Fixed HBAR quotes (no live rate): 2 HBAR upload, 0.1 HBAR retrieve.
const uploadHederaOptions = hederaAccepts('upload', HEDERA_PAY_TO);
const retrieveHederaOptions = hederaAccepts('retrieve', HEDERA_PAY_TO);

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
    pricesHbar: { upload: HBAR_LABELS.upload, retrieve: HBAR_LABELS.retrieve },
    error: null,
  },
};

const gatewayExample = ipfsGatewayUrl('bafybeig6xv5nwphfmvcnektpnojts33jqcuam7bmye2pb54adnrtccjlsu');

const routes = {
  'POST /upload': {
    accepts: [
      {
        scheme: 'exact',
        price: '$0.1',
        network: NETWORK,
        payTo: RECIPIENT_ADDRESS,
        extra: { assetTransferMethod: 'permit2', name: 'USD Coin', version: '2' },
      },
      ...uploadHederaOptions,
    ],
    description: 'Upload files to decentralized IPFS storage via Pinata. Returns CID and gateway URL.',
    mimeType: 'application/json',
    extensions: {
      ...declareDiscoveryExtension({
        input: {
          contentType: 'multipart/form-data',
          bodyParams: {
            file: {
              type: 'file',
              description: 'File to upload to IPFS storage',
              required: true,
            },
          },
        },
        output: {
          example: {
            status: 'success',
            data: {
              cid: 'bafybeig6xv5nwphfmvcnektpnojts33jqcuam7bmye2pb54adnrtccjlsu',
              filename: 'document.pdf',
              size: 524288,
              type: 'application/pdf',
              url: gatewayExample,
              uploadedAt: '2025-01-31T12:00:00.000Z',
            },
          },
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['success'] },
              data: {
                type: 'object',
                properties: {
                  cid: { type: 'string', description: 'IPFS Content Identifier' },
                  filename: { type: 'string', description: 'Original filename' },
                  size: { type: 'number', description: 'File size in bytes' },
                  type: { type: 'string', description: 'MIME type' },
                  url: { type: 'string', description: 'IPFS gateway URL' },
                  uploadedAt: { type: 'string', format: 'date-time' },
                },
                required: ['cid', 'filename', 'size', 'url'],
              },
            },
            required: ['status', 'data'],
          },
        },
      }),
    },
  },

  'GET /retrieve': {
    accepts: [
      {
        scheme: 'exact',
        price: '$0.005',
        network: NETWORK,
        payTo: RECIPIENT_ADDRESS,
        extra: { assetTransferMethod: 'permit2', name: 'USD Coin', version: '2' },
      },
      ...retrieveHederaOptions,
    ],
    description: 'Retrieve files from IPFS storage using CID. Returns file data and metadata.',
    mimeType: 'application/json',
    extensions: {
      ...declareDiscoveryExtension({
        input: {
          queryParams: {
            cid: {
              type: 'string',
              description: 'IPFS Content Identifier (CID) of the file to retrieve',
              required: true,
              example: 'bafybeig6xv5nwphfmvcnektpnojts33jqcuam7bmye2pb54adnrtccjlsu',
            },
          },
        },
        output: {
          example: {
            status: 'success',
            data: {
              name: 'document.pdf',
              size: 524288,
              type: 'application/pdf',
            },
          },
          schema: {
            type: 'object',
            properties: {
              status: { type: 'string', enum: ['success'] },
              data: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  size: { type: 'number' },
                  type: { type: 'string' },
                },
              },
            },
            required: ['status', 'data'],
          },
        },
      }),
    },
  },
};

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    service: 'Pinata x402 Agent',
    recipient: RECIPIENT_ADDRESS,
    network: NETWORK,
    facilitator: useCdp ? 'CDP (production)' : FACILITATOR_URL,
    networks: x402Status,
    bazaarEnabled: true,
    ipfsBackend: 'pinata',
    endpoints: {
      upload: {
        method: 'POST',
        path: '/upload',
        price: '$0.1',
        priceHbar: HBAR_LABELS.upload,
        discoverable: true,
      },
      retrieve: {
        method: 'GET',
        path: '/retrieve',
        price: '$0.005',
        priceHbar: HBAR_LABELS.retrieve,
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
// request, so filtering them after the probe keeps the Base rail working. The
// default (true) rejects unhandled on transient DNS errors.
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
  } else if (HEDERA_X402_ENABLED && !uploadHederaOptions.length) {
    x402Status.hedera.error =
      'PINATA_HEDERA_ACCOUNT_ID / AGENT_B_HEDERA_ACCOUNT_ID missing (payTo must be a 0.0.x account id)';
    console.warn(`⚠️ Hedera rail off: ${x402Status.hedera.error}`);
  } else if (HEDERA_X402_ENABLED) {
    try {
      const [requirement] = await resourceServer.buildPaymentRequirements({
        scheme: 'exact',
        network: HEDERA_TESTNET,
        payTo: HEDERA_PAY_TO,
        price: { amount: HBAR_PRICES.upload, asset: HBAR_ASSET },
        maxTimeoutSeconds: HEDERA_MAX_TIMEOUT_SECONDS,
      });
      x402Status.hedera.enabled = true;
      x402Status.hedera.feePayer = requirement?.extra?.feePayer ?? null;
      console.log(
        `✅ Hedera rail ready (${HEDERA_TESTNET}, feePayer ${x402Status.hedera.feePayer ?? 'unknown'}, ${HBAR_LABELS.upload} HBAR upload / ${HBAR_LABELS.retrieve} HBAR retrieve)`,
      );
    } catch (err) {
      x402Status.hedera.error = err.message;
      console.warn(`⚠️ Hedera rail disabled for this process: ${err.message}`);
    }
  }

  if (!x402Status.hedera.enabled) {
    for (const route of ['POST /upload', 'GET /retrieve']) {
      routes[route].accepts = routes[route].accepts.filter(
        option => option.network !== HEDERA_TESTNET,
      );
    }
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
  `✅ Payment middleware configured (Base ${NETWORK}${x402Status.hedera.enabled ? ` + Hedera ${HEDERA_TESTNET} ${HBAR_LABELS.upload}/${HBAR_LABELS.retrieve} HBAR` : ''}, Bazaar discovery, lazy init, 1200ms EVM settle delay)`,
);

app.post('/upload', (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({
        error: 'Invalid multipart body',
        message: err.message || 'Unexpected end of form or malformed multipart',
      });
    }
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        error: 'Missing required parameter: file',
        message: 'Please upload a file using multipart/form-data',
      });
    }

    const file = {
      name: req.file.originalname,
      type: req.file.mimetype,
      size: req.file.size,
      buffer: req.file.buffer,
    };

    console.log(`📤 Uploading file: ${file.name} (${file.size} bytes)`);
    const storeData = await uploadFileToPinata(file);

    res.json({
      status: 'success',
      data: storeData,
      link: ipfsGatewayUrl(storeData.cid),
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({
      error: 'Failed to upload file to Pinata',
      message: error.message,
    });
  }
});

app.get('/retrieve', async (req, res) => {
  try {
    const { cid } = req.query;

    if (!cid) {
      return res.status(400).json({
        error: 'Missing required parameter: cid',
        message: 'Please provide a CID in the query string: ?cid=bafybei...',
      });
    }

    console.log(`📥 Retrieving file with CID: ${cid}`);
    const file = await retrieveFileFromPinata(cid);

    res.setHeader('Content-Type', file.type);
    res.setHeader('Content-Length', file.size);
    res.setHeader('X-CID', file.cid);
    res.send(file.data);
  } catch (error) {
    console.error('Retrieve error:', error);
    res.status(500).json({
      error: 'Failed to retrieve file',
      message: error.message,
    });
  }
});

async function start() {
  const server = app.listen(PORT, () => {
    console.log(`🚀 Pinata x402 Agent server running on http://localhost:${PORT}`);
    console.log(`💰 Recipient (Base): ${RECIPIENT_ADDRESS}`);
    console.log(`💰 Recipient (Hedera): ${HEDERA_PAY_TO || '(unset)'}`);
    console.log(`🌐 Base network: ${NETWORK}`);
    console.log(`🌐 Hedera network: ${x402Status.hedera.enabled ? HEDERA_TESTNET : 'disabled'}`);
    console.log(`📡 Facilitator: ${useCdp ? 'CDP (production)' : FACILITATOR_URL}`);
    console.log(`📡 Hedera facilitator: ${BLOCKY402_FACILITATOR_URL}`);
    console.log(`🔍 Bazaar Discovery: ENABLED`);
    console.log(`\n📋 Available endpoints:`);
    console.log(`   POST /upload  - $0.1 (Base USDC) | ${HBAR_LABELS.upload} HBAR (Hedera)`);
    console.log(`   GET /retrieve - $0.005 (Base USDC) | ${HBAR_LABELS.retrieve} HBAR (Hedera)`);
  });
  server.on('error', (err) => {
    console.error(`❌ Pinata storage server failed to bind port ${PORT}:`, err.message);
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
