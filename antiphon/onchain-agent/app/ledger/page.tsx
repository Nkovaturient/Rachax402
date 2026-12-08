import Link from "next/link";
import { getLedgerSummaryAndEntries } from "@/lib/hedera/hcs-ledger";
import {
  fetchAccountInfo,
  fetchHbarUsdRate,
  getHashScanAccountUrl,
  getHederaNetwork,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";

export const dynamic = "force-dynamic";

const TH = "py-2 pr-4 text-left font-mono text-[9.5px] uppercase tracking-[0.1em] text-muted";
const TD = "py-2 pr-4 text-[11.5px] text-secondary";

function KpiCard({ label, value, tone }: { label: string; value: string; tone?: "positive" | "negative" }) {
  const toneClass = tone === "positive" ? "text-[#7ee2b8]" : tone === "negative" ? "text-red-300" : "text-primary";
  return (
    <div className="flex min-w-[130px] flex-1 flex-col gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3.5 py-3">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p className={`num text-[18px] font-medium leading-none ${toneClass}`}>{value}</p>
    </div>
  );
}

function SectionHeading({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="label-caps">{title}</h2>
      {meta && <span className="font-mono text-[10px] text-muted">{meta}</span>}
    </div>
  );
}

function usd(n: number): string {
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toFixed(4)}`;
}

function hbar(n: number | null | undefined): string {
  return n != null ? `${n.toFixed(4)} HBAR` : "—";
}

function timestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function FilterLink({ label, value, active }: { label: string; value: string; active: boolean }) {
  return (
    <Link
      href={value === "all" ? "/ledger" : `/ledger?filter=${value}`}
      className={`rounded-full border px-3 py-1 text-[11px] transition-colors ${
        active
          ? "border-[#e9ff6b]/40 bg-[#e9ff6b]/10 text-[#e9ff6b]"
          : "border-white/[0.09] text-muted hover:text-secondary"
      }`}
    >
      {label}
    </Link>
  );
}

export default async function LedgerPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const { filter: rawFilter } = await searchParams;
  const filter = rawFilter === "revenue" || rawFilter === "cost" ? rawFilter : "all";

  const network = getHederaNetwork();
  const { accountId } = getHederaOperatorConfig();

  const [{ entries, decisions, summary }, account, hbarUsd] = await Promise.all([
    getLedgerSummaryAndEntries(50),
    accountId ? fetchAccountInfo(accountId, network) : Promise.resolve(null),
    fetchHbarUsdRate(network),
  ]);

  const filteredEntries =
    filter === "all" ? entries : entries.filter((e) => e.type === filter.toUpperCase());

  return (
    <main className="shell space-y-12 py-12">
      <header className="flex flex-col gap-4 border-b border-white/[0.08] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="label-caps mb-3">Live proof</p>
          <h1 className="type-h2 text-primary">AgentA ledger</h1>
          <p className="mt-3 font-mono text-[11px] text-muted">
            {summary.network} · topic{" "}
            {summary.topicId ? (
              <a href={summary.topicHashScanUrl} target="_blank" rel="noreferrer" className="underline">
                {summary.topicId}
              </a>
            ) : (
              "—"
            )}
          </p>
        </div>
        <a href="/ledger" className="btn btn-ghost btn-sm self-start sm:self-auto">
          Refresh
        </a>
      </header>

      <section className="flex flex-wrap gap-2">
        <KpiCard
          label="Net P&L"
          value={usd(summary.netPnlUsd)}
          tone={summary.netPnlUsd > 0 ? "positive" : summary.netPnlUsd < 0 ? "negative" : undefined}
        />
        <KpiCard label="Total revenue" value={usd(summary.totalRevenueUsd)} />
        <KpiCard label="Total spend" value={usd(summary.totalSpendUsd)} />
        <KpiCard
          label="Agent balance"
          value={account ? `${account.hbarBalance.toFixed(2)} HBAR` : "—"}
        />
        <KpiCard label="HBAR / USD" value={hbarUsd ? `$${hbarUsd.toFixed(4)}` : "—"} />
        <KpiCard label="Agent account" value={accountId || "—"} />
      </section>

      <section>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeading title="Revenue & cost ledger" meta={`${summary.entryCount} entries`} />
        </div>
        <div className="mb-4 flex gap-2">
          <FilterLink label="All" value="all" active={filter === "all"} />
          <FilterLink label="Revenue" value="revenue" active={filter === "revenue"} />
          <FilterLink label="Cost" value="cost" active={filter === "cost"} />
        </div>
        {filteredEntries.length === 0 ? (
          <p className="text-[12px] text-muted">No entries for this filter.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                  <th className={TH}>Type</th>
                  <th className={TH}>Category</th>
                  <th className={TH}>Counterparty</th>
                  <th className={`${TH} text-right`}>Amount</th>
                  <th className={TH}>Time</th>
                  <th className={TH}>HCS seq</th>
                  <th className={`${TH} pr-0`}>Tx</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.map((e) => (
                  <tr key={e.id} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.02]">
                    <td className={`${TD} font-mono ${e.type === "REVENUE" ? "text-[#7ee2b8]" : "text-[#f2a65a]"}`}>
                      {e.type}
                    </td>
                    <td className={TD}>{e.category}</td>
                    <td className={`${TD} font-mono text-[#b39dfa]`}>
                      {e.counterparty ? (
                        <a
                          href={getHashScanAccountUrl(e.counterparty, network)}
                          target="_blank"
                          rel="noreferrer"
                          className="underline"
                        >
                          {e.counterparty}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${TD} text-right`}>
                      {usd(e.amountUsd)}
                      <span className="ml-1 text-muted">({hbar(e.amountHbar)})</span>
                    </td>
                    <td className={TD}>{timestamp(e.createdAt)}</td>
                    <td className={TD}>{e.hcsSequenceNumber ?? "—"}</td>
                    <td className={`${TD} pr-0`}>
                      {e.txId ? (
                        <a
                          href={e.hashScanUrl ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#7ee2b8] underline underline-offset-2"
                        >
                          HashScan ↗
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section>
        <SectionHeading title="DeFi decision feed" meta={`${decisions.length} decisions`} />
        {decisions.length === 0 ? (
          <p className="text-[12px] text-muted">
            No DeFi decisions yet — the guarded DeFi agent (Slice 6) hasn&apos;t run.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-white/[0.08]">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] bg-white/[0.02]">
                  <th className={TH}>Action</th>
                  <th className={TH}>Guard</th>
                  <th className={TH}>Reasoning</th>
                  <th className={TH}>Time</th>
                  <th className={`${TH} pr-0`}>Tx</th>
                </tr>
              </thead>
              <tbody>
                {decisions.map((d) => {
                  // HOLD = the agent itself skipped a trade before acting (oracle check); GUARD_TEST/SWAP
                  // rejections come from the on-chain Guard. Both are "not executed", but for a different
                  // reason, so the label and color say which.
                  const label = d.guardAllowed ? "Allowed" : d.actionType === "HOLD" ? "Skipped" : "Blocked";
                  const toneClass = d.guardAllowed
                    ? "text-[#7ee2b8]"
                    : d.actionType === "HOLD"
                      ? "text-[#f2a65a]"
                      : "text-red-300";
                  return (
                    <tr key={d.id} className="border-t border-white/[0.05] transition-colors hover:bg-white/[0.02]">
                      <td className={`${TD} font-mono`}>{d.actionType}</td>
                      <td className={`${TD} ${toneClass}`}>{label}</td>
                      <td className={TD} title={d.reasoning}>
                        {d.reasoning.length > 140 ? `${d.reasoning.slice(0, 140)}…` : d.reasoning}
                      </td>
                      <td className={TD}>{timestamp(d.createdAt)}</td>
                      <td className={`${TD} pr-0`}>
                        {d.txHash ? (
                          <a
                            href={d.hashScanUrl ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[#7ee2b8] underline underline-offset-2"
                          >
                            HashScan ↗
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
