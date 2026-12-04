import { SdgIcon } from "@/app/components/SdgIcon";
import type { SDGAgent } from "@/lib/data/types";

export function ArenaHeaderBand({ agent }: { agent: SDGAgent }) {
  const meta = agent.unMeta;

  return (
    <div className="mb-7 border-b border-white/[0.08] pb-7">
      <div className="flex flex-wrap items-center gap-3">
        <span
          className="chip"
          style={{
            color: `color-mix(in srgb, ${agent.accentColor} 55%, #f6f1e6)`,
            borderColor: `color-mix(in srgb, ${agent.accentColor} 40%, transparent)`,
          }}
        >
          SDG {String(agent.number).padStart(2, "0")}
        </span>
        <span className="label-caps">{agent.sdgTitle}</span>
      </div>

      <div className="mt-5 flex items-start gap-4">
        <SdgIcon number={agent.number} accentColor={agent.accentColor} size={44} />
        <div className="min-w-0">
          <h1 className="type-h2 text-primary">{agent.name}</h1>
          <p className="mt-1.5 text-[13px] text-secondary">
            {agent.role} <span className="text-muted">· goal-aligned research agent</span>
          </p>
        </div>
      </div>

      {meta && (
        <div className="mt-5 flex flex-wrap gap-2">
          <a
            href={meta.goalPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="chip transition-colors hover:border-white/25 hover:text-primary"
          >
            UN goal page ↗
          </a>
          <a
            href={meta.progressReportUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="chip transition-colors hover:border-white/25 hover:text-primary"
          >
            Progress report 2025 ↗
          </a>
        </div>
      )}
    </div>
  );
}
