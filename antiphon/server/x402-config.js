/**
 * Shared x402 network/asset config for AgentB (DataAnalyzer) and Pinata (storage).
 *
 * Base USDC is unchanged (CDP / x402.org facilitator, Permit2).
 * Hedera Testnet is added via Blocky402:
 *   - native HBAR by default (asset 0.0.0, amount in tinybars)
 *   - HTS USDC optional (HEDERA_HTS_USDC_ENABLED=1, asset 0.0.429274 on testnet)
 *
 * Prices are FIXED HBAR amounts, not a live USD rate. The middleware rebuilds
 * requirements on every request, so a live rate could flip the amount between
 * the 402 quote and the retry and break exact settlement. Fixed amounts keep
 * quote and settlement identical; the USD label ($0.01 / $0.10 / $0.005) is
 * merely a display hint that drifts if the HBAR price moves.
 */

import { HTTPFacilitatorClient } from '@x402/core/server';

/** CAIP-2 network for the existing Base rail. */
export const BASE_NETWORK = process.env.X402_NETWORK || 'eip155:84532';

/** CAIP-2 network for the Hedera rail. Testnet only until the mainnet cutover. */
export const HEDERA_TESTNET = 'hedera:testnet';

/** Native HBAR as an x402 asset id; amounts are tinybars (1 HBAR = 10^8). */
export const HBAR_ASSET = '0.0.0';

/** HTS USDC on Hedera Testnet (EVM alias 0x…68cDa), 6 decimals. */
export const HTS_USDC_TESTNET = process.env.HEDERA_HTS_USDC_TOKEN_ID || '0.0.429274';

/** Blocky402 hosted testnet facilitator (open access, advertises hedera:testnet). */
export const BLOCKY402_FACILITATOR_URL =
  process.env.BLOCKY402_FACILITATOR_URL || 'https://api.testnet.blocky402.com';

/** Hedera rail is on unless explicitly disabled. */
export const HEDERA_X402_ENABLED = process.env.HEDERA_X402_ENABLED !== '0';

/** HTS USDC quote is opt-in; HBAR stays the default asset. */
export const HTS_USDC_ENABLED = process.env.HEDERA_HTS_USDC_ENABLED === '1';

/** Payment validity window for Hedera quotes, in seconds. */
export const HEDERA_MAX_TIMEOUT_SECONDS = 60;

/**
 * Fixed HBAR quotes per endpoint, in tinybars.
 * analyze $0.01 → 0.2 HBAR · upload $0.10 → 2 HBAR · retrieve $0.005 → 0.1 HBAR
 * signal $0.02 → 0.4 HBAR (market-signal-server.js)
 * (implied rate ≈ $0.05/HBAR, the Hedera testnet network exchange rate).
 */
export const HBAR_PRICES = {
  analyze: '20000000',
  upload: '200000000',
  retrieve: '10000000',
  signal: '40000000',
};

/** Same prices expressed in HTS USDC smallest units (6 decimals). */
export const HTS_USDC_PRICES = {
  analyze: '10000',
  upload: '100000',
  retrieve: '5000',
  signal: '20000',
};

/** Human-readable HBAR amounts, for health/docs only. */
export const HBAR_LABELS = {
  analyze: '0.2',
  upload: '2',
  retrieve: '0.1',
  signal: '0.4',
};

/**
 * Resolve the Hedera payTo account. Hedera requires a 0.0.x account id
 * (the facilitator runs with aliasPolicy "reject"), never an EVM address.
 *
 * @param {string|undefined} accountId - Preferred account id from env
 * @returns {string|undefined} A 0.0.x account id, or undefined when unusable
 */
export function hederaPayTo(accountId) {
  const value = (accountId || '').trim();
  return /^0\.0\.\d+$/.test(value) ? value : undefined;
}

/**
 * Build the Hedera `accepts` entries for an endpoint.
 *
 * @param {'analyze'|'upload'|'retrieve'} endpoint - Endpoint key in HBAR_PRICES
 * @param {string|undefined} payTo - Hedera account id receiving the payment
 * @param {object} [options]
 * @param {boolean} [options.htsUsdc] - Also quote HTS USDC
 * @returns {Array<object>} Payment options (empty when Hedera is off/unusable)
 */
export function hederaAccepts(endpoint, payTo, { htsUsdc = HTS_USDC_ENABLED } = {}) {
  const account = hederaPayTo(payTo);
  if (!HEDERA_X402_ENABLED || !account) return [];

  const accepts = [
    {
      scheme: 'exact',
      price: { amount: HBAR_PRICES[endpoint], asset: HBAR_ASSET },
      network: HEDERA_TESTNET,
      payTo: account,
      maxTimeoutSeconds: HEDERA_MAX_TIMEOUT_SECONDS,
    },
  ];

  if (htsUsdc) {
    accepts.push({
      scheme: 'exact',
      price: { amount: HTS_USDC_PRICES[endpoint], asset: HTS_USDC_TESTNET },
      network: HEDERA_TESTNET,
      payTo: account,
      maxTimeoutSeconds: HEDERA_MAX_TIMEOUT_SECONDS,
    });
  }

  return accepts;
}

/**
 * Build the facilitator clients for the paid rails.
 *
 * @param {object} options
 * @param {object} options.baseClient - Already-built Base facilitator client
 * @returns {Array<object>} Base client plus Blocky402 when Hedera is enabled
 */
export function facilitatorClients({ baseClient }) {
  const clients = [baseClient];
  if (HEDERA_X402_ENABLED) {
    clients.push(new HTTPFacilitatorClient({ url: BLOCKY402_FACILITATOR_URL }));
  }
  return clients;
}

/**
 * True when a payment header claims an eip155 (EVM) network.
 *
 * Only the EVM rail needs the 1200ms Permit2 propagation delay; Hedera payments
 * are judged from the consensus record instead. Unparsable or legacy headers
 * keep the EVM delay so the existing Base behaviour is preserved.
 *
 * @param {import('express').Request} req - Incoming request
 * @returns {boolean} Whether to treat this payment as EVM
 */
export function isEvmPayment(req) {
  const raw =
    req.headers['payment-signature'] || req.headers['x-payment'] || req.headers['payment'];
  if (!raw) return false;

  try {
    const decoded = JSON.parse(Buffer.from(String(raw).trim(), 'base64').toString('utf8'));
    const network =
      decoded?.accepted?.network ||
      decoded?.network ||
      decoded?.paymentPayload?.accepted?.network ||
      decoded?.paymentPayload?.network;
    if (!network) return true;
    return String(network).startsWith('eip155:');
  } catch {
    return true;
  }
}
