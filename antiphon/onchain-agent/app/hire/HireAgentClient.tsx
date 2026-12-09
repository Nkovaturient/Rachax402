"use client";

import { useState } from "react";
import Link from "next/link";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { wrapFetchWithPayment } from "@x402/fetch";
import { connectWallet, createHashConnectSigner, getHashConnect } from "@/lib/hedera/hashconnect-signer";

const HEDERA_TESTNET = "hedera:testnet";
const HBAR_ASSET = "0.0.0";
const HIRE_PRICE_HBAR = "0.4";
const HIRE_MAX_HBAR = 0.5;

type Status = "idle" | "connecting" | "paying" | "success" | "error";

export default function HireAgentClient() {
  const [accountId, setAccountId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [settlementTx, setSettlementTx] = useState<string | null>(null);
  const [jobResult, setJobResult] = useState<Record<string, unknown> | null>(null);

  async function handleConnect() {
    setStatus("connecting");
    setMessage("");
    try {
      const id = await connectWallet();
      setAccountId(id);
      setStatus("idle");
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleHire() {
    setStatus("paying");
    setMessage("");
    setSettlementTx(null);
    setJobResult(null);
    try {
      let activeAccountId = accountId;
      if (!activeAccountId) {
        activeAccountId = await connectWallet();
        setAccountId(activeAccountId);
      }

      const hashconnect = await getHashConnect();
      const signer = createHashConnectSigner(activeAccountId, hashconnect);
      const client = new x402Client().register("hedera:*", new ExactHederaScheme(signer));
      client.setSpendControls({
        allowedAssets: [
          { network: HEDERA_TESTNET, asset: HBAR_ASSET, maxAmountPerPayment: String(Math.round(HIRE_MAX_HBAR * 1e8)) },
        ],
      });
      const httpClient = new x402HTTPClient(client);
      const fetchWithPayment = wrapFetchWithPayment(fetch, client);

      const response = await fetchWithPayment("/api/v1/hire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: "Hired from the Hire Agent page" }),
      });
      const body = await response.json();

      if (!response.ok) {
        setStatus("error");
        setMessage(typeof body?.error === "string" ? body.error : `Request failed (${response.status})`);
        return;
      }

      const settlement = httpClient.getPaymentSettleResponse((name) => response.headers.get(name));
      setSettlementTx(settlement?.transaction ?? null);
      setJobResult(body);
      setStatus("success");
    } catch (err) {
      console.error("[hire] payment failed:", err);
      setStatus("error");
      setMessage(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="m-auto w-full max-w-[36rem]">
      <div className="reveal surface-raised rounded-2xl p-6 transition-shadow duration-300 sm:p-8">
        <Eyebrow className="mb-3">One paid job</Eyebrow>
        <h1 className="font-display text-2xl font-medium tracking-tight text-primary sm:text-[1.7rem]">
          Hire Agent_A
        </h1>
        <p className="mt-2 max-w-[46ch] text-[13.5px] leading-relaxed text-secondary">
          Pay {HIRE_PRICE_HBAR} HBAR from your wallet. AgentA returns the live HBAR price, then can
          run a market signal or a CSV analysis for you.
        </p>

        <ul className="mt-4 flex flex-wrap gap-1.5">
          {["0.4 HBAR", "Hedera Testnet", "x402", "HashScan receipt"].map((label) => (
            <li
              key={label}
              className="chip transition-colors duration-200 hover:border-[color:var(--fg-3)] hover:text-primary"
            >
              {label}
            </li>
          ))}
        </ul>

        <ul className="mt-5 grid gap-2 sm:grid-cols-3">
          {[
            ["Live price", "HBAR in USD, read when you pay."],
            ["Market signal", "Mirror Node, CoinGecko, and a pool quote."],
            ["CSV analysis", "A file in, statistics back. AgentA pays that call."],
          ].map(([title, body]) => (
            <li
              key={title}
              className="rounded-xl border border-[color:var(--rule)] bg-[color:var(--panel)] px-3 py-3 transition-colors duration-200 hover:border-[color:var(--rule-strong)]"
            >
              <p className="text-[12px] font-medium text-primary">{title}</p>
              <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{body}</p>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-[color:var(--rule)] bg-[color:var(--panel)] px-4 py-3 text-[12px] text-secondary">
          <span className="text-muted">Wallet</span>
          <span className="truncate font-mono text-[11px]">{accountId ?? "Not connected"}</span>
        </div>

        <p className="mt-3 text-[11px] leading-relaxed text-muted">
          HashPack may say you receive nothing. The {HIRE_PRICE_HBAR} HBAR is paid to AgentA, not back to you.
        </p>

        {!accountId ? (
          <button
            type="button"
            onClick={handleConnect}
            disabled={status === "connecting"}
            className="btn btn-ghost btn-block mt-6"
          >
            {status === "connecting" ? "Opening HashPack..." : "Connect HashPack"}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleHire}
            disabled={status === "paying"}
            className="btn btn-primary btn-block mt-6"
          >
            {status === "paying"
              ? "Paying..."
              : status === "success"
                ? `Hired ✓ — Hire again (${HIRE_PRICE_HBAR} HBAR)`
                : `Fund again — ${HIRE_PRICE_HBAR} HBAR`}
          </button>
        )}

        {status === "error" && (
          <p className="status-danger mt-4 rounded-lg px-3 py-2 text-[12px]">{message}</p>
        )}

        {status === "success" && settlementTx && (
          <div className="status-success mt-4 rounded-lg px-3 py-2 text-[12px]">
            <p>Paid. {HIRE_PRICE_HBAR} HBAR settled to AgentA.</p>
            <a
              href={`https://hashscan.io/testnet/transaction/${settlementTx}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block break-all underline"
            >
              {settlementTx}
            </a>
          </div>
        )}

        {status === "success" && (
          <Link href="/agent/agenta" className="btn btn-primary btn-block mt-3">
            Continue to AgentA Arena →
          </Link>
        )}

        {jobResult ? (
          <pre className="mt-4 max-h-64 overflow-auto rounded-lg border border-[color:var(--rule)] bg-[color:var(--panel)] p-3 text-[11px] text-secondary">
            {JSON.stringify(jobResult, null, 2)}
          </pre>
        ) : null}

        <p className="mt-7 text-center text-[11px] text-muted">
          <Link href="/" className="transition-colors hover:text-secondary">
            Back to home
          </Link>
        </p>
      </div>
    </div>
  );
}
