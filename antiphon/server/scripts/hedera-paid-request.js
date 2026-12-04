#!/usr/bin/env node
/**
 * Proves one paid Hedera x402 request against AgentB or Pinata.
 *
 * Pays with native HBAR (asset 0.0.0) through the Blocky402 facilitator, then
 * prints the settlement transaction id and its HashScan link.
 *
 * Usage:
 *   node scripts/hedera-paid-request.js                  # POST /upload (2 HBAR)
 *   node scripts/hedera-paid-request.js retrieve <cid>   # GET /retrieve (0.1 HBAR)
 *   node scripts/hedera-paid-request.js analyze          # free Pinata pin, then POST /analyze (0.2 HBAR)
 *   node scripts/hedera-paid-request.js analyze <cid>    # POST /analyze with that CID (0.2 HBAR)
 *
 * Env: HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY (payer, testnet)
 *      SERVER_URL (default http://localhost:8000)
 *      PAYER_MAX_HBAR (default 5)
 */

import { wrapFetchWithPayment } from '@x402/fetch';
import { x402Client, x402HTTPClient } from '@x402/core/client';
import { ExactHederaScheme } from '@x402/hedera/exact/client';
import { createClientHederaSigner } from '@x402/hedera';
import { PrivateKey } from '@hiero-ledger/sdk';
import dotenv from 'dotenv';
import { uploadFileToPinata } from '../initPinata.js';

dotenv.config();

const HEDERA_TESTNET = 'hedera:testnet';
const HBAR_ASSET = '0.0.0';
const HBAR_PRICES = { analyze: '20000000', upload: '200000000', retrieve: '10000000' };
const PROOF_CSV = 'id,name,value\n1,alpha,10\n2,beta,20\n3,gamma,30\n';

const [target = 'upload', arg] = process.argv.slice(2);
const SERVER_URL = (process.env.SERVER_URL || 'http://localhost:8000').replace(/\/+$/, '');
const ACCOUNT_ID = process.env.HEDERA_ACCOUNT_ID;
const PRIVATE_KEY = process.env.HEDERA_PRIVATE_KEY;
const MAX_HBAR = Number(process.env.PAYER_MAX_HBAR || 5);

if (!ACCOUNT_ID || !PRIVATE_KEY) {
  console.error('❌ Set HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY for the paying account');
  process.exit(1);
}
if (!HBAR_PRICES[target]) {
  console.error(`❌ Unknown target "${target}" (use analyze | upload | retrieve)`);
  process.exit(1);
}

const signer = createClientHederaSigner(ACCOUNT_ID, parseKey(PRIVATE_KEY), {
  network: HEDERA_TESTNET,
});

const client = new x402Client().register('hedera:*', new ExactHederaScheme(signer));
// HBAR is not a default asset, so the client must opt in explicitly.
client.setSpendControls({
  allowedAssets: [
    {
      network: HEDERA_TESTNET,
      asset: HBAR_ASSET,
      maxAmountPerPayment: String(Math.round(MAX_HBAR * 1e8)),
    },
  ],
});

const httpClient = new x402HTTPClient(client);
const fetchWithPayment = wrapFetchWithPayment(fetch, client);

console.log(`🤖 Payer: ${ACCOUNT_ID} (${HEDERA_TESTNET})`);

let inputCID = arg;
if (target === 'analyze' && !inputCID) {
  inputCID = await stageProofCsv();
}

console.log(`🌐 Target: ${SERVER_URL}/${target} — ${HBAR_PRICES[target] / 1e8} HBAR\n`);

const response = await fetchWithPayment(...buildRequest(target, inputCID));
const body = await readBody(response);

if (!response.ok) {
  console.error(`❌ ${response.status} ${response.statusText}`);
  console.error(typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  process.exit(1);
}

const settlement = httpClient.getPaymentSettleResponse(name => response.headers.get(name));
console.log('✅ Paid + served');
if (settlement?.transaction) {
  console.log(`   settlement tx: ${settlement.transaction}`);
  console.log(`   HashScan:      https://hashscan.io/testnet/transaction/${settlement.transaction}`);
}
console.log('   response:');
console.log(typeof body === 'string' ? body.slice(0, 800) : JSON.stringify(body, null, 2).slice(0, 800));

/**
 * Parse an ED25519 or ECDSA private key.
 *
 * @param {string} value - Raw key string
 * @returns {PrivateKey} Hiero private key
 */
function parseKey(value) {
  try {
    return PrivateKey.fromStringECDSA(value);
  } catch {
    return PrivateKey.fromString(value);
  }
}

/**
 * Build fetch args for the chosen endpoint.
 *
 * @param {string} endpoint - analyze | upload | retrieve
 * @param {string|undefined} cid - CID for /retrieve
 * @returns {[string, RequestInit]} Fetch arguments
 */
function buildRequest(endpoint, cid) {
  if (endpoint === 'retrieve') {
    if (!cid) throw new Error('retrieve needs a CID: node scripts/hedera-paid-request.js retrieve <cid>');
    return [`${SERVER_URL}/retrieve?cid=${encodeURIComponent(cid)}`, { method: 'GET' }];
  }

  if (endpoint === 'upload') {
    const form = new FormData();
    form.append('file', new Blob([PROOF_CSV], { type: 'text/csv' }), 'hedera-x402-proof.csv');
    return [`${SERVER_URL}/upload`, { method: 'POST', body: form }];
  }

  if (!cid) throw new Error('analyze needs a CID. Run without one to pin a CSV first, or pass a CID.');
  return [
    `${SERVER_URL}/analyze`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ inputCID: cid }),
    },
  ];
}

/**
 * Pin the proof CSV with the platform Pinata key. No x402 payment.
 *
 * @returns {Promise<string>} Pinned CID
 */
async function stageProofCsv() {
  const file = new Blob([PROOF_CSV], { type: 'text/csv' });
  const buffer = Buffer.from(await file.arrayBuffer());
  const { cid, url } = await uploadFileToPinata({
    name: 'hedera-x402-proof.csv',
    type: 'text/csv',
    size: buffer.length,
    buffer,
  });
  console.log(`📎 Staged CSV (unpaid): ${cid}`);
  console.log(`   ${url}`);
  return cid;
}

/**
 * Read a JSON or text response body without throwing.
 *
 * @param {Response} response - Fetch response
 * @returns {Promise<unknown>} Parsed body
 */
async function readBody(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}
