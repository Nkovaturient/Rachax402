import type { SDGAgent } from "@/lib/data/types";

export function ArenaSystemsColumn({ agent }: { agent: SDGAgent }) {
  const meta = agent.unMeta;

  return (
    <aside
      className="space-y-3 lg:col-span-3"
      style={{ ["--agent-accent" as string]: agent.accentColor }}
    >
      <p className="label-caps">Systems</p>
      {meta && (
        <div className="rounded-lg border border-white/[0.08] border-l-2 border-l-[color:var(--agent-accent)] bg-white/[0.025] px-3.5 py-3">
          <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">UN platform</p>
          <p className="mt-1.5 text-[13px] text-primary">
            {meta.targetCount} targets · {meta.actionCount.toLocaleString()} actions
          </p>
        </div>
      )}
      {agent.systems.map((m) => (
        <div
          key={m.label}
          className="rounded-lg border border-white/[0.08] border-l-2 border-l-[color:var(--agent-accent)] bg-white/[0.025] px-3.5 py-3"
        >
          <p className="font-mono text-[9.5px] uppercase tracking-[0.12em] text-muted">{m.label}</p>
          <p className="num mt-1.5 text-[18px] font-medium leading-none text-primary">
            {m.value}
            {m.unit && <span className="ml-1 text-[11px] font-normal text-secondary">{m.unit}</span>}
          </p>
          {m.trend && <p className="mt-1.5 text-[10px] text-muted">{m.trend}</p>}
        </div>
      ))}
    </aside>
  );
}
