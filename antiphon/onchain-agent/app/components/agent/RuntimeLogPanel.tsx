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
    <div className="flex gap-2 rounded-md border border-white/[0.07] bg-white/[0.02] px-3 py-2.5 font-mono text-[10.5px]">
      {event.status === "pending" ? (
        <span className="shrink-0 animate-pulse text-[#dfff00]/70">⟳</span>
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
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0d0c]">
      <div className="flex shrink-0 items-center gap-2.5 border-b border-white/[0.07] px-4 py-2.5">
        <span className="label-caps">Runtime</span>
        <span
          aria-hidden
          className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
          style={{ backgroundColor: accentColor }}
        />
        <span className="flex-1 truncate font-mono text-[10px] text-muted">{agentSlug}</span>
        <span className="shrink-0 font-mono text-[10px] text-secondary">
          {events.length} call{events.length !== 1 ? "s" : ""}
          {pending > 0 && ` · ${pending} active`}
        </span>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            aria-label="Collapse runtime"
            className="shrink-0 rounded-md border border-white/[0.08] px-1.5 py-0.5 text-[10px] text-muted hover:text-primary"
          >
            ›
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
                <div className="flex items-center gap-2 px-1 font-mono text-[10.5px]">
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
