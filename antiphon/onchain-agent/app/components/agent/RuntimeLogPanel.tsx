"use client";

import { useEffect, useRef } from "react";
import type { ToolEvent } from "@/app/components/ToolLog";
import type { LiveRun } from "@/lib/chat/session-cache";

type Props = {
  events: ToolEvent[];
  runs: LiveRun[];
  agentSlug: string;
  accentColor: string;
  onCollapse?: () => void;
};

function RuntimeEventRow({
  event,
  accentColor,
}: {
  event: ToolEvent;
  accentColor: string;
}) {
  return (
    <div className="flex gap-2 rounded-md border border-[color:var(--rule)] bg-[color:var(--panel)] px-3 py-2.5 font-mono text-[11px]">
      {event.status === "pending" ? (
        <span className="shrink-0 animate-pulse text-[color:var(--color-signal)]">⟳</span>
      ) : (
        <span className="shrink-0" style={{ color: accentColor }}>
          ✓
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-primary">{event.tool}</span>
          {event.durationMs != null && event.status === "done" && (
            <span className="text-muted">{event.durationMs}ms</span>
          )}
        </div>
        <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed text-secondary">
          {event.status === "pending"
            ? event.query
              ? `q: ${event.query}`
              : "…"
            : event.preview || event.result.slice(0, 500)}
        </p>
      </div>
    </div>
  );
}

export function RuntimeLogPanel({ events, runs, agentSlug, accentColor, onCollapse }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pending = events.filter((e) => e.status === "pending").length;
  const toolsFor = (runId: string) => events.filter((event) => event.runId === runId);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [events.length, pending, events]);

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[color:var(--rule)] bg-[color:var(--surface-canvas)]">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-[color:var(--rule)] px-4 py-2.5">
        <span className="label-caps">Runtime</span>
        <span
          aria-hidden
          className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        <span className="flex-1 truncate font-mono text-[11px] text-muted">{agentSlug}</span>
        <span className="shrink-0 font-mono text-[11px] text-secondary">
          {events.length} call{events.length !== 1 ? "s" : ""}
          {pending > 0 && ` · ${pending} active`}
        </span>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse runtime"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[color:rgba(255,255,255,0.55)] bg-[color:rgba(255,255,255,0.16)] text-[color:var(--fg-1)] transition-colors hover:border-[color:rgba(255,255,255,0.85)] hover:bg-[color:rgba(255,255,255,0.24)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--focus-ring)]"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0">
              <path
                d="M6 3.5 10.5 8 6 12.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        )}
      </div>

      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {runs.length === 0 ? (
          <p className="px-1 py-10 text-center text-[11.5px] leading-relaxed text-muted">
            Tool calls will appear here during a run.
          </p>
        ) : (
          runs.map((run) => {
            const tools = toolsFor(run.id);
            return (
              <div key={run.id} className="space-y-2">
                <div className="sticky top-0 z-10 -mx-1 flex items-center gap-2 bg-[color:var(--surface-canvas)] px-1 py-1 font-mono text-[11px]">
                  <span
                    aria-hidden
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${run.status === "running" ? "animate-pulse" : ""}`}
                    style={{ backgroundColor: accentColor }}
                  />
                  <span className="min-w-0 flex-1 truncate text-primary">{run.label}</span>
                  <span className="shrink-0 text-muted">
                    {run.status === "running"
                      ? "running"
                      : run.durationMs != null
                        ? `${run.durationMs}ms`
                        : "done"}
                    {run.status === "done" && tools.length === 0 ? " · no tools" : ""}
                  </span>
                </div>
                {tools.map((event, i) => (
                  <RuntimeEventRow
                    key={`${event.timestamp}-${i}`}
                    event={event}
                    accentColor={accentColor}
                  />
                ))}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
