/**
 * POST /api/v1/hire — x402-gated "hire AgentA" endpoint (Hedera Testnet, Blocky402).
 *
 * This is the one door that can produce genuine external REVENUE: `payTo` is AgentA's
 * own Hedera account (HEDERA_ACCOUNT_ID), not AgentB's. A stranger who pays this route
 * settles directly into the same account AgentA spends from on /signal or /analyze —
 * one account, two HashScan transactions (inbound hire, outbound subcontract), which is
 * the only shape that proves earn-then-spend rather than a self-funded demo loop.
 *
 * Do not point this endpoint's payTo at a second key the builder controls — that would
 * prove the spend again, not the earn, and does not satisfy "Most Profitable Agent".
 */
import { NextResponse } from "next/server";
import {
  x402ResourceServer,
  x402HTTPResourceServer,
  HTTPFacilitatorClient,
  type HTTPAdapter,
  type HTTPRequestContext,
} from "@x402/core/server";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import {
  describeMissingOperator,
  fetchHbarUsdRate,
  getHashScanTxUrl,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";
import { recordLedgerEntry } from "@/lib/hedera/hcs-ledger";

// The x402 rail always quotes Hedera TESTNET here, same as /analyze, /upload, /retrieve,
// and /signal in antiphon/server — independent of which network the data feeds describe.
const HEDERA_NETWORK_CAIP2 = "hedera:testnet" as const;
const HBAR_ASSET = "0.0.0";
const HIRE_PRICE_TINYBARS = "40000000"; // 0.4 HBAR
const HIRE_PRICE_LABEL = "0.4";
const HIRE_MAX_TIMEOUT_SECONDS = 60;
const BLOCKY402_FACILITATOR_URL =
  process.env.BLOCKY402_FACILITATOR_URL || "https://api.testnet.blocky402.com";
const ROUTE_PATTERN = "POST /api/v1/hire";

let httpServerPromise: Promise<x402HTTPResourceServer> | null = null;

function buildHttpServer(payTo: string): Promise<x402HTTPResourceServer> {
  const facilitator = new HTTPFacilitatorClient({ url: BLOCKY402_FACILITATOR_URL });
  const resourceServer = new x402ResourceServer([facilitator]).register(
    HEDERA_NETWORK_CAIP2,
    new ExactHederaScheme(),
  );
  const httpServer = new x402HTTPResourceServer(resourceServer, {
    [ROUTE_PATTERN]: {
      accepts: {
        scheme: "exact",
        price: { amount: HIRE_PRICE_TINYBARS, asset: HBAR_ASSET },
        network: HEDERA_NETWORK_CAIP2,
        payTo,
        maxTimeoutSeconds: HIRE_MAX_TIMEOUT_SECONDS,
      },
      description:
        "Hire AgentA for one on-demand briefing job, settled in HBAR via Blocky402.",
      mimeType: "application/json",
    },
  });
  return httpServer.initialize().then(() => httpServer);
}

/** Lazily built, cached across requests — the resource server fetches facilitator support once. */
function getHttpServer(payTo: string): Promise<x402HTTPResourceServer> {
  if (!httpServerPromise) {
    httpServerPromise = buildHttpServer(payTo).catch((err) => {
      httpServerPromise = null;
      throw err;
    });
  }
  return httpServerPromise;
}

function buildAdapter(request: Request, url: URL, body: unknown): HTTPAdapter {
  return {
    getHeader: (name) => request.headers.get(name) ?? undefined,
    getMethod: () => request.method,
    getPath: () => url.pathname,
    getUrl: () => request.url,
    getAcceptHeader: () => request.headers.get("accept") ?? "",
    getUserAgent: () => request.headers.get("user-agent") ?? "",
    getQueryParams: () => Object.fromEntries(url.searchParams.entries()),
    getQueryParam: (name) => url.searchParams.get(name) ?? undefined,
    getBody: () => body,
  };
}

export async function POST(request: Request) {
  const cfg = getHederaOperatorConfig();
  const missing = describeMissingOperator(cfg);
  if (missing) {
    return NextResponse.json({ error: "hire endpoint unavailable", detail: missing }, { status: 503 });
  }

  const url = new URL(request.url);
  let body: unknown;
  try {
    body = await request.clone().json();
  } catch {
    body = undefined;
  }

  const adapter = buildAdapter(request, url, body);
  const context: HTTPRequestContext = {
    adapter,
    path: url.pathname,
    method: "POST",
    paymentHeader:
      request.headers.get("x-payment") ??
      request.headers.get("payment-signature") ??
      undefined,
    routePattern: ROUTE_PATTERN,
  };

  const httpServer = await getHttpServer(cfg.accountId);
  const result = await httpServer.processHTTPRequest(context);

  if (result.type === "no-payment-required") {
    return NextResponse.json({ error: "payment configuration error" }, { status: 500 });
  }

  if (result.type === "payment-error") {
    return NextResponse.json(result.response.body ?? {}, {
      status: result.response.status,
      headers: result.response.headers,
    });
  }

  // payment-verified: do the hired work, then settle.
  const task = typeof (body as { task?: unknown })?.task === "string"
    ? (body as { task: string }).task
    : "market/data briefing";
  const hbarUsd = await fetchHbarUsdRate(cfg.network);
  const amountHbar = Number(result.paymentRequirements.amount) / 1e8;

  const jobResult = {
    status: "success",
    agent: "AgentA",
    hiredFor: task,
    network: `hedera:${cfg.network}`,
    hbarUsd,
    priceHbar: HIRE_PRICE_LABEL,
    deliverables: [
      "GET /signal — live Hedera market signal (Mirror Node + CoinGecko + SaucerSwap quote)",
      "POST /analyze — CSV statistics and transformation",
    ],
    note: "This hire is settled in HBAR via Blocky402 on Hedera Testnet and logged as external REVENUE on AgentA's on-chain ledger.",
    generatedAt: new Date().toISOString(),
  };
  const responseBody = Buffer.from(JSON.stringify(jobResult));

  const settleResult = await httpServer.processSettlement(
    result.paymentPayload,
    result.paymentRequirements,
    result.declaredExtensions,
    { request: context, responseBody, responseHeaders: { "content-type": "application/json" } },
    undefined,
    result.beforeHandlerSettlement,
  );

  if (!settleResult.success) {
    return NextResponse.json(settleResult.response.body ?? { error: settleResult.errorMessage }, {
      status: settleResult.response.status,
      headers: settleResult.response.headers,
    });
  }

  const ledger = await recordLedgerEntry({
    type: "REVENUE",
    category: "x402_inbound",
    counterparty: settleResult.payer,
    endpoint: "/api/v1/hire",
    amountUsd: hbarUsd ? Number((amountHbar * hbarUsd).toFixed(6)) : 0,
    amountHbar,
    tokenSymbol: "HBAR",
    txId: settleResult.transaction,
    metadata: {
      scheme: "exact",
      asset: result.paymentRequirements.asset,
      task,
      hashScanUrl: getHashScanTxUrl(settleResult.transaction, cfg.network),
    },
    network: cfg.network,
  });

  return NextResponse.json(
    { ...jobResult, settlement: { transaction: settleResult.transaction, payer: settleResult.payer }, ledger: ledger.hcs },
    { headers: settleResult.headers },
  );
}
