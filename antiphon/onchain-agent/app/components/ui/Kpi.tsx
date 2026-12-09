import type { ReactNode } from "react";

type Tone = "default" | "positive" | "negative" | "warning";

const TONE_CLASS: Record<Tone, string> = {
  default: "text-primary",
  positive: "text-[#7ee2b8]",
  negative: "text-red-300",
  warning: "text-[#f2a65a]",
};

type Props = {
  label: ReactNode;
  value: ReactNode;
  hint?: ReactNode;
  tone?: Tone;
  accent?: string;
  className?: string;
};

/** One KPI card for every surface (arena, ledger, admin). */
export function Kpi({ label, value, hint, tone = "default", accent, className = "" }: Props) {
  return (
    <div
      className={`flex min-w-[7.5rem] flex-1 flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[color:var(--rule)] bg-[color:var(--panel)] px-3.5 py-3 ${className}`.trim()}
    >
      <p className="font-mono text-[11px] uppercase leading-tight tracking-[0.12em] text-muted">
        {label}
      </p>
      <p
        className={`num text-[18px] font-medium leading-none ${TONE_CLASS[tone]}`}
        style={
          accent && tone === "default"
            ? { color: `color-mix(in srgb, ${accent} 58%, var(--fg-1))` }
            : undefined
        }
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-[11px] leading-snug text-muted">{hint}</p> : null}
    </div>
  );
}
