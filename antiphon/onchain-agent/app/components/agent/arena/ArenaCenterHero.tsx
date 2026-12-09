import { SdgIcon } from "@/app/components/SdgIcon";
import { GridMarker } from "@/app/components/ui/GridMarker";
import type { SDGAgent } from "@/lib/data/types";

export function ArenaCenterHero({ agent }: { agent: SDGAgent }) {
  const callouts: string[] = [];
  for (const label of [
    ...agent.connectionBadges.slice(0, 2),
    ...agent.dataSources.slice(0, 2),
  ]) {
    if (!callouts.includes(label)) callouts.push(label);
    if (callouts.length >= 4) break;
  }

  return (
    <div
      className="relative flex h-full flex-col items-center justify-center overflow-hidden rounded-[var(--radius-md)] border border-[color:var(--rule)] bg-[color:var(--panel)] px-6 py-10 text-center"
      style={{ ["--agent-accent" as string]: agent.accentColor }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-px"
        style={{
          background: `linear-gradient(90deg, transparent, ${agent.accentColor}, transparent)`,
        }}
      />
      <GridMarker
        size={168}
        seed={agent.number}
        accent={agent.accentColor}
        opacity={0.07}
        className="pointer-events-none absolute -right-6 -bottom-8"
      />
      <svg
        viewBox="0 0 200 200"
        className="pointer-events-none absolute h-56 w-56 opacity-40 mesh-orbit"
        aria-hidden
        style={{ transformOrigin: "center" }}
      >
        <circle
          cx="100"
          cy="100"
          r="88"
          fill="none"
          stroke={agent.accentColor}
          strokeWidth="0.75"
          strokeOpacity="0.3"
          strokeDasharray="2 8"
        />
        <circle
          cx="100"
          cy="100"
          r="56"
          fill="none"
          stroke="var(--rule)"
          strokeWidth="0.75"
        />
      </svg>

      <div className="relative flex flex-col items-center gap-4">
        <SdgIcon number={agent.number} accentColor={agent.accentColor} size={52} />
        <p className="max-w-[36ch] text-[12.5px] leading-relaxed text-secondary">
          {agent.description}
        </p>
        <div className="flex flex-wrap justify-center gap-1.5">
          {callouts.map((label) => (
            <span key={label} className="chip">
              {label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
