import type { ReactNode } from "react";

type Props = {
  title: ReactNode;
  body?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
};

/** Shared empty state: one quiet block instead of a bare "Loading…" string. */
export function EmptyState({ title, body, action, icon, className = "" }: Props) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-3 rounded-[var(--radius-md)] border border-dashed border-[color:var(--rule)] px-6 py-10 text-center ${className}`.trim()}
    >
      {icon ? <div className="text-muted">{icon}</div> : null}
      <p className="font-display text-[15px] font-medium text-primary">{title}</p>
      {body ? (
        <p className="max-w-[42ch] text-[12.5px] leading-relaxed text-secondary">{body}</p>
      ) : null}
      {action}
    </div>
  );
}
