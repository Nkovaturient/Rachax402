import { Eyebrow } from "@/app/components/ui/Eyebrow";
import type { SDGAgent } from "@/lib/data/types";

export function ArenaToolsColumn({ agent }: { agent: SDGAgent }) {
  return (
    <aside className="space-y-3 lg:col-span-3">
      <Eyebrow pip={false}>Tools</Eyebrow>
      {agent.tools.map((t) => (
        <div
          key={t.label}
          className="rounded-[var(--radius-sm)] border border-[color:var(--rule)] bg-[color:var(--panel)] px-3.5 py-3"
        >
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[13px] font-medium text-primary">{t.label}</p>
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
              {t.capability}
            </span>
          </div>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-secondary">{t.description}</p>
        </div>
      ))}
    </aside>
  );
}
