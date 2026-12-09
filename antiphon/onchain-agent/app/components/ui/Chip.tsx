import type { ReactNode } from "react";

const TONE = {
  neutral: "border-[color:var(--rule)] bg-[color:var(--panel)] text-secondary",
  accent: "border-[color:color-mix(in_srgb,var(--color-signal)_45%,transparent)] bg-[color:color-mix(in_srgb,var(--color-signal)_12%,transparent)] text-primary",
  positive: "border-[#7ee2b8]/30 bg-[#7ee2b8]/10 text-[#7ee2b8]",
  warning: "border-[#f2a65a]/30 bg-[#f2a65a]/10 text-[#f2a65a]",
  danger: "border-red-400/30 bg-red-400/10 text-red-300",
} as const;

type Props = {
  children: ReactNode;
  tone?: keyof typeof TONE;
  dot?: string;
  className?: string;
};

/** Small mono label chip. Identity dots carry the accent colour, not decoration. */
export function Chip({ children, tone = "neutral", dot, className = "" }: Props) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[11px] uppercase tracking-[0.06em] ${TONE[tone]} ${className}`.trim()}
    >
      {dot ? (
        <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dot }} />
      ) : null}
      {children}
    </span>
  );
}
