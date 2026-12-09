"use client";

import { useState } from "react";

export interface ToolEvent {
  tool: string;
  status: "pending" | "done";
  result: string;
  timestamp: number;
  durationMs?: number;
  query?: string;
  preview?: string;
  runId?: string;
}

type Props = {
  events: ToolEvent[];
  agentSlug?: string;
  compact?: boolean;
};

export function ToolLog({ events, agentSlug, compact }: Props) {
  const [expanded, setExpanded] = useState(!compact);

  if (events.length === 0) return null;

  const pending = events.filter((e) => e.status === "pending").length;
  const label = agentSlug ?? "agent";

  return (
    <div className={`w-full ${compact ? "" : "mt-2 max-w-2xl"}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2 rounded-t-lg border border-[color:var(--rule)] bg-[color:var(--panel)] px-3 py-2 text-left transition-colors hover:bg-[color:var(--surface-panel-strong)]"
      >
        <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-[#7ee2b8]" />
        <span className="flex-1 font-mono text-[11px] text-secondary">
          {label}
          <span className="ml-2 text-muted">
            {events.length} call{events.length !== 1 && "s"}
            {pending > 0 && <span className="ml-1 text-[#dfff00]/80">· {pending} running</span>}
          </span>
        </span>
        <span className="text-[11px] text-muted">{expanded ? "▾" : "▸"}</span>
      </button>

      {expanded && (
        <div className="max-h-72 min-h-24 overflow-y-auto rounded-b-lg border border-t-0 border-[color:var(--rule)] bg-[color:var(--surface-canvas)]">
          <div className="space-y-2 px-3 py-2.5">
            {events.map((e, i) => (
              <div key={i} className="rounded-md border border-[color:var(--rule-faint)] bg-[color:var(--panel)] px-3 py-2">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  {e.status === "pending" ? (
                    <span className="shrink-0 animate-pulse text-[11px] text-[#dfff00]/70">⟳</span>
                  ) : (
                    <span className="shrink-0 text-[11px] text-[#7ee2b8]">✓</span>
                  )}
                  <span className="shrink-0 font-mono text-[11px] font-medium text-[#b39dfa]">
                    {e.tool}
                  </span>
                  {e.durationMs != null && e.status === "done" && (
                    <span className="font-mono text-[11px] text-muted">{e.durationMs}ms</span>
                  )}
                </div>
                <div className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-secondary">
                  {e.status === "pending"
                    ? e.query
                      ? `q: ${e.query}…`
                      : "…"
                    : e.preview || e.result || "—"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
