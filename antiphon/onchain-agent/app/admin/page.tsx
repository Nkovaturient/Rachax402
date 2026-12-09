"use client";

import { useEffect, useState } from "react";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Kpi } from "@/app/components/ui/Kpi";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

interface SlugStats {
  runs: number;
  errorRate: number;
  p95DurationMs: number;
  x402SuccessRate: number | null;
  totalUsdc: number | null;
  briefCompleteRate: number | null;
  citationAvg: number | null;
  escalationRate: number | null;
}

interface Release {
  id: string;
  agentSlug: string;
  version: number;
  modelId: string;
  promptHash: string;
  isActive: boolean;
  createdAt: string;
}

interface MetricsResponse {
  bySlug: Record<string, SlugStats>;
  releases: Release[];
  since: string;
}

interface SessionLog {
  id: string;
  conversationId: string;
  agentSlug: string;
  sentryTraceId: string | null;
  entireCheckpointId: string | null;
  entireOriginUrl: string | null;
  metrics: {
    totalDurationMs: number;
    toolCallCount: number;
  };
  createdAt: string;
}

interface SessionsResponse {
  sessions: SessionLog[];
  total: number;
}

interface GuardStatus {
  guardAddress: string;
  agentOperator: string;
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

interface OracleCheck {
  mode: "mainnet" | "testnet";
  aligned: boolean;
  summary: string;
}

type SwapAttempt =
  | { executed: true; txHash: string; hashScanUrl: string; oracleCheck: OracleCheck }
  | { executed: false; reason: string; oracleCheck: OracleCheck };

interface DefiDemoResult {
  allowed: SwapAttempt;
  blocked: { txHash: string; hashScanUrl: string; reason: string };
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return <Kpi label={label} value={value} />;
}

function pct(n: number | null) {
  if (n === null) return "—";
  return `${(n * 100).toFixed(0)}%`;
}
function ms(n: number) {
  return n >= 1000 ? `${(n / 1000).toFixed(1)}s` : `${n}ms`;
}

function plainGuardError(raw: string, hasStatus: boolean): string {
  if (/FAIL_INVALID|getRemainingDailyLimitWei/i.test(raw)) {
    return hasStatus
      ? "Hedera’s RPC blipped. Caps below are the last good read."
      : "Hedera’s RPC didn’t answer. Retry.";
  }
  if (raw.length > 160) return "Couldn’t read the guard. Retry.";
  return raw;
}

function SectionHeading({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="label-caps">{title}</h2>
      {meta && <span className="font-mono text-[11px] text-muted">{meta}</span>}
    </div>
  );
}

const TH = "py-2.5 pr-4 text-left font-mono text-[11px] uppercase tracking-[0.1em] text-muted";
const TD = "py-2.5 pr-4 text-[12px] text-secondary";

export default function AdminPage() {
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [sessions, setSessions] = useState<SessionsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rolling, setRolling] = useState<string | null>(null);
  const [guardStatus, setGuardStatus] = useState<GuardStatus | null>(null);
  const [guardError, setGuardError] = useState<string | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);
  const [demoResult, setDemoResult] = useState<DefiDemoResult | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  function loadGuardStatus() {
    setGuardError(null);
    fetch("/api/admin/defi-demo")
      .then((r) => r.json())
      .then((json) => {
        if (json.ok) setGuardStatus(json.status);
        else setGuardError(plainGuardError(json.error ?? "Couldn’t read the guard.", guardStatus !== null));
      })
      .catch(() => setGuardError("Couldn’t read the guard."));
  }

  useEffect(() => {
    loadGuardStatus();
  }, []);

  async function runDefiDemo() {
    setDemoRunning(true);
    setDemoError(null);
    setDemoResult(null);
    try {
      const res = await fetch("/api/admin/defi-demo", { method: "POST" });
      const json = await res.json();
      if (json.ok) {
        setDemoResult(json.result);
        loadGuardStatus();
      } else {
        setDemoError(plainGuardError(json.error ?? "Demo didn’t finish.", guardStatus !== null));
      }
    } catch {
      setDemoError("Demo didn’t finish.");
    } finally {
      setDemoRunning(false);
    }
  }

  useEffect(() => {
    Promise.all([
      fetch("/api/admin/metrics").then((r) => r.json()),
      fetch("/api/admin/sessions?limit=10").then((r) => r.json()),
    ])
      .then(([metricsData, sessionsData]) => {
        setData(metricsData);
        setSessions(sessionsData);
      })
      .catch(() => setError("Failed to load data"));
  }, []);

  async function rollback(agentSlug: string, version: number) {
    setRolling(`${agentSlug}@v${version}`);
    const res = await fetch("/api/admin/releases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ agentSlug, version }),
    });
    const json = await res.json();
    setRolling(null);
    if (json.ok) {
      setData((prev) =>
        prev
          ? {
              ...prev,
              releases: prev.releases.map((r) =>
                r.agentSlug === agentSlug
                  ? { ...r, isActive: r.version === version }
                  : r,
              ),
            }
          : prev,
      );
    }
  }

  if (error) return <p className="p-10 text-[13px] text-[color:var(--danger-fg)]">{error}</p>;
  if (!data)
    return <p className="p-10 text-[13px] text-muted">Loading ops metrics…</p>;

  const sentryUrl = process.env.NEXT_PUBLIC_SENTRY_ORG_URL ?? "https://sentry.io";

  const agentaStats = data.bySlug["agenta"];
  const sdgSlugs = Object.keys(data.bySlug).filter((s) => s !== "agenta").sort();

  const releasesBySlug: Record<string, Release[]> = {};
  for (const r of data.releases) {
    (releasesBySlug[r.agentSlug] ??= []).push(r);
  }

  return (
    <main className="shell space-y-12 py-12">
      <header className="flex flex-col gap-4 border-b border-[color:var(--rule)] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow className="mb-3">Operations</Eyebrow>
          <SpotlightText as="h1" className="type-h2 text-primary" lines={["Antiphon ops"]} />
          <p className="mt-3 font-mono text-[11px] text-muted">
            Last 7 days · since {new Date(data.since).toLocaleDateString()}
          </p>
        </div>
        <a
          href={sentryUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-ghost btn-sm self-start sm:self-auto"
        >
          Sentry AI agents ↗
        </a>
      </header>

      <section>
        <SectionHeading title="AgentA · on-chain" />
        {agentaStats ? (
          <div className="flex flex-wrap gap-2">
            <KpiCard label="Runs" value={String(agentaStats.runs)} />
            <KpiCard label="Tool error rate" value={pct(agentaStats.errorRate)} />
            <KpiCard label="p95 duration" value={ms(agentaStats.p95DurationMs)} />
            <KpiCard label="x402 success" value={pct(agentaStats.x402SuccessRate)} />
            <KpiCard
              label="Total USDC"
              value={agentaStats.totalUsdc !== null ? `$${agentaStats.totalUsdc.toFixed(4)}` : "—"}
            />
          </div>
        ) : (
          <p className="text-[12px] text-muted">No AgentA runs in window.</p>
        )}
      </section>

      <section>
        <SectionHeading title="SDG agents" meta={`${sdgSlugs.length} active`} />
        {sdgSlugs.length === 0 ? (
          <p className="text-[12px] text-muted">No SDG runs in window.</p>
        ) : (
          <div className="resp-table-wrap overflow-x-auto rounded-xl border border-[color:var(--rule)]">
            <table className="resp-table w-full border-collapse">
              <thead>
                <tr className="border-b border-[color:var(--rule)] bg-[color:var(--panel)]">
                  <th className={TH}>Agent</th>
                  <th className={`${TH} text-right`}>Runs</th>
                  <th className={`${TH} text-right`}>Err%</th>
                  <th className={`${TH} text-right`}>p95</th>
                  <th className={`${TH} text-right`}>Brief%</th>
                  <th className={`${TH} text-right`}>Citations</th>
                  <th className={`${TH} pr-0 text-right`}>Escalated%</th>
                </tr>
              </thead>
              <tbody>
                {sdgSlugs.map((slug) => {
                  const s = data.bySlug[slug];
                  return (
                    <tr
                      key={slug}
                      className="border-t border-[color:var(--rule-faint)] transition-colors hover:bg-[color:var(--panel)]"
                    >
                      <td data-label="Agent" className={`${TD} font-mono text-[color:var(--color-erc8004)]`}>
                        {slug}
                      </td>
                      <td data-label="Runs" className={`${TD} text-right`}>
                        {s.runs}
                      </td>
                      <td data-label="Err%" className={`${TD} text-right`}>
                        {pct(s.errorRate)}
                      </td>
                      <td data-label="p95" className={`${TD} text-right`}>
                        {ms(s.p95DurationMs)}
                      </td>
                      <td data-label="Brief%" className={`${TD} text-right`}>
                        {pct(s.briefCompleteRate)}
                      </td>
                      <td data-label="Citations" className={`${TD} text-right`}>
                        {s.citationAvg !== null ? s.citationAvg.toFixed(1) : "—"}
                      </td>
                      <td data-label="Escalated%" className={`${TD} pr-0 text-right`}>
                        {pct(s.escalationRate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <SectionHeading title="Recent sessions · unified tracing" />
        {sessions && sessions.sessions.length > 0 ? (
          <div className="resp-table-wrap overflow-x-auto rounded-xl border border-[color:var(--rule)]">
            <table className="resp-table w-full border-collapse">
              <thead>
                <tr className="border-b border-[color:var(--rule)] bg-[color:var(--panel)]">
                  <th className={TH}>Agent</th>
                  <th className={TH}>Time</th>
                  <th className={`${TH} text-right`}>Duration</th>
                  <th className={`${TH} text-right`}>Tools</th>
                  <th className={TH}>Sentry</th>
                  <th className={`${TH} pr-0`}>Entire</th>
                </tr>
              </thead>
              <tbody>
                {sessions.sessions.map((s) => (
                  <tr
                    key={s.id}
                    className="border-t border-[color:var(--rule-faint)] transition-colors hover:bg-[color:var(--panel)]"
                  >
                    <td data-label="Agent" className={`${TD} font-mono text-[color:var(--color-erc8004)]`}>
                      {s.agentSlug}
                    </td>
                    <td data-label="Time" className={TD}>
                      {new Date(s.createdAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td data-label="Duration" className={`${TD} text-right`}>
                      {ms(s.metrics.totalDurationMs)}
                    </td>
                    <td data-label="Tools" className={`${TD} text-right`}>
                      {s.metrics.toolCallCount}
                    </td>
                    <td data-label="Sentry" className={TD}>
                      {s.sentryTraceId ? (
                        <a
                          href={`${sentryUrl}/performance/trace/${s.sentryTraceId}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[color:var(--success-fg)] underline underline-offset-2"
                        >
                          Trace ↗
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td data-label="Entire" className={`${TD} pr-0`}>
                      {s.entireOriginUrl || s.entireCheckpointId ? (
                        <a
                          href={
                            s.entireOriginUrl ||
                            `https://entire.io/rachax402/antiphon/session/${s.entireCheckpointId}`
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[color:var(--color-erc8004)] underline underline-offset-2"
                        >
                          Session ↗
                        </a>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-[12px] text-muted">No sessions recorded yet.</p>
        )}
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeading title="Guarded swap · Hedera Testnet" />
          <button
            type="button"
            onClick={runDefiDemo}
            disabled={demoRunning || guardStatus?.paused}
            className="btn btn-ghost btn-sm disabled:opacity-40"
          >
            {demoRunning ? "Running…" : "Run demo"}
          </button>
        </div>
        {guardError && (
          <p className="mb-3 text-[12px] text-[color:var(--danger-fg)]">
            {guardError}{" "}
            <button type="button" onClick={loadGuardStatus} className="underline">
              Retry
            </button>
          </p>
        )}
        {guardStatus && (
          <div className="mb-4 flex flex-wrap gap-2">
            <KpiCard label="Operator match" value={guardStatus.operatorMatches ? "Yes" : "No"} />
            <KpiCard label="Paused" value={guardStatus.paused ? "Yes" : "No"} />
            <KpiCard label="Max tx cap" value={`${guardStatus.maxTxAmountHbar} HBAR`} />
            <KpiCard label="Daily cap" value={`${guardStatus.dailySpendLimitHbar} HBAR`} />
            <KpiCard label="Remaining today" value={`${guardStatus.remainingDailyLimitHbar} HBAR`} />
            <KpiCard label="Slippage floor" value={`${guardStatus.maxSlippageBps / 100}%`} />
          </div>
        )}
        {demoError && <p className="mb-3 text-[12px] text-[color:var(--danger-fg)]">{demoError}</p>}
        {demoResult && (
          <div className="space-y-1.5 text-[11.5px]">
            <p className={`font-mono ${demoResult.allowed.oracleCheck.aligned ? "text-[color:var(--success-fg)]" : "text-[color:var(--warning-fg)]"}`}>
              {demoResult.allowed.oracleCheck.summary}
            </p>
            {demoResult.allowed.executed ? (
              <p className="font-mono text-[color:var(--success-fg)]">
                Swap settled:{" "}
                <a href={demoResult.allowed.hashScanUrl} target="_blank" rel="noreferrer" className="underline">
                  HashScan ↗
                </a>
              </p>
            ) : (
              <p className="font-mono text-[color:var(--warning-fg)]">
                Swap skipped — no HBAR moved (see oracle check above).
              </p>
            )}
            <p className="font-mono text-[color:var(--warning-fg)]">
              Block refused ({demoResult.blocked.reason}):{" "}
              <a href={demoResult.blocked.hashScanUrl} target="_blank" rel="noreferrer" className="underline">
                HashScan ↗
              </a>
            </p>
          </div>
        )}
        <p className="mt-2 max-w-[68ch] text-[11px] leading-relaxed text-muted">
          Before swapping, the agent checks the pool&apos;s quote against the Hedera Mirror Node
          rate (cross-checked with CoinGecko) — an out-of-line quote skips the trade instead of
          running it. The 1 HBAR swap then proves a trade inside the cap settles; the second call
          shows an over-cap trade is refused and no HBAR moves. Each decision is on the{" "}
          <a href="/ledger" className="underline">
            ledger
          </a>
          .
        </p>
      </section>

      <section>
        <SectionHeading title="Releases & rollback" />
        <div className="space-y-3">
          {Object.entries(releasesBySlug).map(([slug, rels]) => (
            <div key={slug} className="rounded-xl border border-[color:var(--rule)] bg-[color:var(--panel)] p-4">
              <p className="mb-3 font-mono text-[11.5px] text-[color:var(--color-erc8004)]">{slug}</p>
              <div className="space-y-1.5">
                {rels.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px]"
                  >
                    <span className={r.isActive ? "text-[color:var(--success-fg)]" : "text-muted"}>
                      v{r.version} {r.isActive && "● active"}
                    </span>
                    <span className="text-secondary">{r.modelId}</span>
                    <span className="text-muted/70">{r.promptHash}</span>
                    {!r.isActive && (
                      <button
                        type="button"
                        onClick={() => rollback(slug, r.version)}
                        disabled={rolling !== null}
                        className="btn btn-ghost btn-sm ml-auto h-7 px-2.5 text-[11px] disabled:opacity-40"
                      >
                        {rolling === `${slug}@v${r.version}` ? "…" : "Rollback"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
