import type { SDGAgent } from "@/lib/data/types";

function KpiCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: string | number;
  accent?: string;
}) {
  return (
    <div className="flex min-w-[118px] flex-1 flex-col gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.025] px-3.5 py-3">
      <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">{label}</p>
      <p
        className="num text-[18px] font-medium leading-none text-primary"
        style={
          accent
            ? { color: `color-mix(in srgb, ${accent} 58%, #f6f1e6)` }
            : undefined
        }
      >
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
    </div>
  );
}

export function ArenaKpiRow({ agent }: { agent: SDGAgent }) {
  const meta = agent.unMeta;

  return (
    <div className="mb-6 space-y-4">
      {meta && (
        <div className="flex flex-wrap gap-2">
          <KpiCard label="Targets" value={meta.targetCount} accent={agent.accentColor} />
          <KpiCard label="Events" value={meta.eventCount} />
          <KpiCard label="Publications" value={meta.publicationCount} />
          <KpiCard label="Actions" value={meta.actionCount} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {agent.systems.slice(0, 3).map((m) => (
          <KpiCard
            key={m.label}
            label={m.label}
            value={`${m.value}${m.unit ? ` ${m.unit}` : ""}`}
            accent={agent.accentColor}
          />
        ))}
      </div>
    </div>
  );
}
