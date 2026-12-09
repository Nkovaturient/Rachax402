import type { SDGAgent } from "@/lib/data/types";
import { Kpi } from "@/app/components/ui/Kpi";

export function ArenaKpiRow({ agent }: { agent: SDGAgent }) {
  const meta = agent.unMeta;

  return (
    <div className="mb-6 space-y-4">
      {meta && (
        <div className="flex flex-wrap gap-2">
          <Kpi label="Targets" value={meta.targetCount} accent={agent.accentColor} />
          <Kpi label="Events" value={meta.eventCount} />
          <Kpi label="Publications" value={meta.publicationCount} />
          <Kpi label="Actions" value={meta.actionCount} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {agent.systems.slice(0, 3).map((m) => (
          <Kpi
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
