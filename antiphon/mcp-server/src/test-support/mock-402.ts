/**
 * A local x402 v2 service for hermetic tests. It plays what antiphon/server does: an unpaid request gets a
 * 402 with the quotes in the `PAYMENT-REQUIRED` header; a request carrying `PAYMENT-SIGNATURE` gets a 200
 * (or a failure, on demand) with the receipt in `PAYMENT-RESPONSE`. Nothing is verified or settled: the
 * point is to prove what the client signs, sends and reports, with throwaway keys and zero spend.
 */

import http from "node:http";
import type { AddressInfo } from "node:net";
import {
  decodePaymentSignatureHeader,
  encodePaymentRequiredHeader,
  encodePaymentResponseHeader,
} from "@x402/core/http";
import type { PaymentPayload, PaymentRequired } from "@x402/core/types";

export const FEE_PAYER = "0.0.3003";
export const HEDERA_TX = "0.0.3003@1700000000.000000001";
export const BASE_TX = `0x${"ab".repeat(32)}`;
export const BASE_USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const BASE_PAYEE = "0x000000000000000000000000000000000000b0b0";

export type Offer = {
  network: string;
  asset: string;
  amount: string;
  payTo: string;
  extra?: Record<string, unknown>;
};

/** Native HBAR on Hedera Testnet. Amounts are tinybars. */
export const hbar = (amount: string, payTo: string): Offer => ({
  network: "hedera:testnet",
  asset: "0.0.0",
  amount,
  payTo,
  extra: { feePayer: FEE_PAYER },
});

/** HTS USDC on Hedera Testnet, which the server must never pick. */
export const htsUsdc = (amount: string, payTo: string): Offer => ({
  network: "hedera:testnet",
  asset: "0.0.429274",
  amount,
  payTo,
  extra: { feePayer: FEE_PAYER },
});

/** USDC on Base via Permit2, shaped like the live services' quote. Amounts are USDC base units (6 decimals). */
export const baseUsdc = (amount: string, network = "eip155:84532", asset = BASE_USDC): Offer => ({
  network,
  asset,
  amount,
  payTo: BASE_PAYEE,
  extra: { assetTransferMethod: "permit2", name: "USD Coin", version: "2" },
});

export type Reply = { headers?: Record<string, string>; body?: string };

export type PaidRequest = {
  path: string;
  /** Path and query, as requested. */
  url: string;
  method: string;
  /** The network the client chose to pay on. */
  network: string;
  headers: http.IncomingHttpHeaders;
  /** The body as UTF-8 text. */
  body: string;
  /** The body as received, byte for byte (use this for binary uploads). */
  raw: Buffer;
  payload: PaymentPayload;
};

type Route = {
  offers: Offer[];
  /** Answers a paid request. Defaults to `{"result":"ok"}`. */
  reply?: Reply;
  /** Answers like a v1 service: requirements in the JSON body, no PAYMENT-REQUIRED header. */
  v1?: boolean;
};

/** How the mock answers a paid request: settle, fail settlement, answer 500, or drop the connection. */
export type SettlementMode = "ok" | "failed" | "server-error" | "drop";

export async function startMockService() {
  const routes = new Map<string, Route>();
  const paid: PaidRequest[] = [];
  let unpaidRequests = 0;
  let settlement: SettlementMode = "ok";
  let origin = "";

  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks);
    const body = raw.toString("utf8");

    const path = new URL(req.url ?? "/", "http://mock.test").pathname;
    const route = routes.get(path);
    if (!route) {
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ free: true }));
      return;
    }

    if (route.v1) {
      res
        .writeHead(402, { "content-type": "application/json" })
        .end(
          JSON.stringify({
            x402Version: 1,
            accepts: [
              {
                scheme: "exact",
                network: "base-sepolia",
                maxAmountRequired: "10000",
                resource: `${origin}${path}`,
                description: "legacy",
                mimeType: "application/json",
                payTo: BASE_PAYEE,
                maxTimeoutSeconds: 60,
                asset: BASE_USDC,
                extra: { name: "USDC", version: "2" },
              },
            ],
          }),
        );
      return;
    }

    const signature = req.headers["payment-signature"];
    if (typeof signature !== "string") {
      unpaidRequests++;
      const required: PaymentRequired = {
        x402Version: 2,
        resource: { url: `${origin}${path}`, description: "mock", mimeType: "application/json" },
        accepts: route.offers.map((o) => ({ scheme: "exact", maxTimeoutSeconds: 60, ...o })) as PaymentRequired["accepts"],
      };
      res
        .writeHead(402, { "content-type": "application/json", "PAYMENT-REQUIRED": encodePaymentRequiredHeader(required) })
        .end("{}");
      return;
    }

    const payload = decodePaymentSignatureHeader(signature);
    const network = payload.accepted.network;
    paid.push({ path, url: req.url ?? path, method: req.method ?? "GET", network, headers: req.headers, body, raw, payload });

    if (settlement === "drop") {
      req.socket.destroy();
      return;
    }
    if (settlement === "server-error") {
      res.writeHead(500, { "content-type": "text/plain" }).end("upstream exploded");
      return;
    }
    if (settlement === "failed") {
      const header = encodePaymentResponseHeader({ success: false, errorReason: "insufficient_funds", transaction: "", network });
      res.writeHead(402, { "PAYMENT-RESPONSE": header }).end("{}");
      return;
    }
    const header = encodePaymentResponseHeader({
      success: true,
      transaction: network.startsWith("hedera:") ? HEDERA_TX : BASE_TX,
      network,
    });
    res
      .writeHead(200, { "content-type": "application/json", "PAYMENT-RESPONSE": header, ...route.reply?.headers })
      .end(route.reply?.body ?? JSON.stringify({ result: "ok" }));
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    origin,
    paid,
    /** Requests that arrived without a payment (the first leg of every paid call). */
    get unpaidRequests() {
      return unpaidRequests;
    },
    route(path: string, offers: Offer[], extra: Omit<Route, "offers"> = {}) {
      routes.set(path, { offers, ...extra });
    },
    settlement(mode: SettlementMode) {
      settlement = mode;
    },
    reset() {
      routes.clear();
      paid.length = 0;
      unpaidRequests = 0;
      settlement = "ok";
    },
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

export type MockService = Awaited<ReturnType<typeof startMockService>>;
