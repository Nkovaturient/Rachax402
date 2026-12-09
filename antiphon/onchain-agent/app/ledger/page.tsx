import Link from "next/link";
import { getLedgerSummaryAndEntries } from "@/lib/hedera/hcs-ledger";
import {
  fetchAccountInfo,
  fetchHbarUsdRate,
  getHashScanAccountUrl,
  getHederaNetwork,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Kpi } from "@/app/components/ui/Kpi";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

export const dynamic = "force-dynamic";

const TH = "py-2.5 pr-4 text-left font-mono text-[11px] uppercase tracking-[0.1em] text-muted";
const TD = "py-2.5 pr-4 text-[12px] text-secondary";

function SectionHeading({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="label-caps">{title}</h2>
      {meta && <span className="font-mono text-[11px] text-muted">{meta}</span>}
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
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function FilterLink({ label, value, active }: { label: string; value: string; active: boolean }) {
  return (
    <Link
      href={value === "all" ? "/ledger" : `/ledger?filter=${value}`}
      aria-current={active ? "page" : undefined}
      className={`rounded-full border px-3 py-1 text-[11px] transition-colors duration-150 ${
        active
          ? "border-[color:color-mix(in_srgb,var(--color-signal)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--color-signal)_12%,transparent)] text-primary"
          : "border-[color:var(--rule)] text-muted hover:border-[color:var(--rule-strong)] hover:text-secondary"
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
      <header className="flex flex-col gap-4 border-b border-[color:var(--rule)] pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Eyebrow className="mb-3">Live proof</Eyebrow>
          <SpotlightText as="h1" className="type-h2 text-primary" lines={["AgentA ledger"]} />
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

      <Reveal as="section" y={12} blur={0} className="flex flex-wrap gap-2">
        <Kpi
          label="Net P&L"
          value={usd(summary.netPnlUsd)}
          tone={summary.netPnlUsd > 0 ? "positive" : summary.netPnlUsd < 0 ? "negative" : "default"}
        />
        <Kpi label="Total revenue" value={usd(summary.totalRevenueUsd)} />
        <Kpi label="Total spend" value={usd(summary.totalSpendUsd)} />
        <Kpi
          label="Agent balance"
          value={account ? `${account.hbarBalance.toFixed(2)} HBAR` : "—"}
        />
        <Kpi label="HBAR / USD" value={hbarUsd ? `$${hbarUsd.toFixed(4)}` : "—"} />
        <Kpi label="Agent account" value={accountId || "—"} />
      </Reveal>

      <Reveal as="section" delay={60} y={14} blur={0}>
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
          <div className="resp-table-wrap overflow-hidden rounded-xl border border-[color:var(--rule)]">
            <table className="resp-table w-full border-collapse">
              <thead>
                <tr className="border-b border-[color:var(--rule)] bg-[color:var(--panel)]">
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
                  <tr
                    key={e.id}
                    className="border-t border-[color:var(--rule-faint)] transition-colors hover:bg-[color:var(--panel)]"
                  >
                    <td
                      data-label="Type"
                      className={`${TD} font-mono ${
                        e.type === "REVENUE"
                          ? "text-[color:var(--success-fg)]"
                          : "text-[color:var(--warning-fg)]"
                      }`}
                    >
                      {e.type}
                    </td>
                    <td data-label="Category" className={TD}>
                      {e.category}
                    </td>
                    <td data-label="Counterparty" className={`${TD} font-mono text-[color:var(--color-erc8004)]`}>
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
                    <td data-label="Amount" className={`${TD} text-right`}>
                      {usd(e.amountUsd)}
                      <span className="ml-1 text-muted">({hbar(e.amountHbar)})</span>
                    </td>
                    <td data-label="Time" className={TD}>
                      {timestamp(e.createdAt)}
                    </td>
                    <td data-label="HCS seq" className={TD}>
                      {e.hcsSequenceNumber ?? "—"}
                    </td>
                    <td data-label="Tx" className={`${TD} pr-0`}>
                      {e.txId ? (
                        <a
                          href={e.hashScanUrl ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[color:var(--success-fg)] underline underline-offset-2"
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
      </Reveal>

      <Reveal as="section" delay={110} y={14} blur={0}>
        <SectionHeading title="DeFi decision feed" meta={`${decisions.length} decisions`} />
        {decisions.length === 0 ? (
          <p className="text-[12px] text-muted">
            No DeFi decisions yet — the guarded DeFi agent (Slice 6) hasn&apos;t run.
          </p>
        ) : (
          <div className="resp-table-wrap overflow-hidden rounded-xl border border-[color:var(--rule)]">
            <table className="resp-table w-full border-collapse">
              <thead>
                <tr className="border-b border-[color:var(--rule)] bg-[color:var(--panel)]">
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
                    ? "text-[color:var(--success-fg)]"
                    : d.actionType === "HOLD"
                      ? "text-[color:var(--warning-fg)]"
                      : "text-[color:var(--danger-fg)]";
                  return (
                    <tr
                      key={d.id}
                      className="border-t border-[color:var(--rule-faint)] transition-colors hover:bg-[color:var(--panel)]"
                    >
                      <td data-label="Action" className={`${TD} font-mono`}>
                        {d.actionType}
                      </td>
                      <td data-label="Guard" className={`${TD} ${toneClass}`}>
                        {label}
                      </td>
                      <td data-label="Reasoning" className={TD} title={d.reasoning}>
                        {d.reasoning.length > 140 ? `${d.reasoning.slice(0, 140)}…` : d.reasoning}
                      </td>
                      <td data-label="Time" className={TD}>
                        {timestamp(d.createdAt)}
                      </td>
                      <td data-label="Tx" className={`${TD} pr-0`}>
                        {d.txHash ? (
                          <a
                            href={d.hashScanUrl ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[color:var(--success-fg)] underline underline-offset-2"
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
      </Reveal>
    </main>
  );
}
