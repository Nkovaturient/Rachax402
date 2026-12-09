import Link from "next/link";
import type { SDGAgent } from "@/lib/data/types";
import { SdgIcon } from "@/app/components/SdgIcon";

export function AgentCard({
  agent,
  variant = "default",
}: {
  agent: SDGAgent;
  variant?: "default" | "compact";
}) {
  const id = String(agent.number).padStart(2, "0");
  const isCompact = variant === "compact";

  return (
    <Link
      href={`/agent/${agent.slug}`}
      className={`group relative flex h-full flex-col overflow-hidden rounded-xl border border-[color:var(--rule)] bg-[color:var(--surface-canvas)] accent-rim accent-rim-hover agent-card-hover ${
        isCompact ? "p-5" : "p-5"
      }`}
      style={{ ["--agent-accent" as string]: agent.accentColor }}
    >
      <span
        aria-hidden
        className="absolute inset-x-0 top-0 h-px opacity-60"
        style={{
          background: `linear-gradient(90deg, ${agent.accentColor}, transparent 72%)`,
        }}
      />

      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
          SDG {id}
        </span>
        <span
          aria-hidden
          className="h-1.5 w-1.5 rounded-full opacity-70 transition-opacity group-hover:opacity-100"
          style={{ backgroundColor: agent.accentColor }}
        />
      </div>

      <div className="mt-4 flex items-start gap-3">
        <SdgIcon number={agent.number} accentColor={agent.accentColor} size={isCompact ? 34 : 38} />
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] font-medium leading-tight tracking-tight text-primary">
            {agent.name}
          </p>
          <p className="mt-1 truncate text-[11.5px] text-muted">{agent.role}</p>
        </div>
      </div>

      <p
        className={`mt-4 text-[12.5px] leading-relaxed text-secondary ${
          isCompact ? "line-clamp-2" : "line-clamp-3"
        }`}
      >
        {agent.description}
      </p>

      <div className="mt-auto flex items-center justify-between gap-3 pt-5">
        {isCompact ? (
          <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
            {agent.sdgTitle}
          </span>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {agent.connectionBadges.slice(0, 2).map((badge) => (
              <span key={badge} className="chip">
                {badge}
              </span>
            ))}
          </div>
        )}
        <span
          aria-hidden
          className="text-[12px] text-muted transition-all duration-200 group-hover:translate-x-0.5 group-hover:text-primary"
        >
          →
        </span>
      </div>
    </Link>
  );
}
