import type { SDGAgent } from "@/lib/data/types";

export function ArenaToolsColumn({ agent }: { agent: SDGAgent }) {
  return (
    <aside className="space-y-3 lg:col-span-3">
      <p className="label-caps">Tools</p>
      {agent.tools.map((t) => (
        <div
          key={t.label}
          className="rounded-lg border border-white/[0.08] bg-white/[0.025] px-3.5 py-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-medium text-primary">{t.label}</p>
            <span className="font-mono text-[9px] uppercase tracking-[0.1em] text-muted">
              {t.capability}
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-secondary">{t.description}</p>
        </div>
      ))}
    </aside>
  );
}
