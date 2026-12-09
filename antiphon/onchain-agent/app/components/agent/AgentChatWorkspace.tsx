"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { SDGAgent } from "@/lib/data/types";
import type { AgentChatBindings } from "@/app/hooks/useAgent";
import { AgentChatPanel } from "./AgentChatPanel";
import { RuntimeLogPanel } from "./RuntimeLogPanel";

const RUNTIME_KEY = "antiphon-runtime";
const RUNTIME_OPEN = 420;
const RUNTIME_RAIL = 44;

export type ChatWorkspaceConfig = {
  accentColor: string;
  agentSlug: string;
  name: string;
  sdgTitle: string;
  description: string;
  exampleTasks?: string[];
  headerLabel: string;
  placeholder: string;
  emptyTitle: string;
};

type Props = {
  config: ChatWorkspaceConfig;
  agentBindings: AgentChatBindings;
  authed: boolean | null;
  loginHref: string;
};

export function AgentChatWorkspace({
  config,
  agentBindings,
  authed,
  loginHref,
}: Props) {
  const {
    accentColor,
    agentSlug,
    name,
    sdgTitle,
    description,
    exampleTasks = [],
    headerLabel,
    placeholder,
    emptyTitle,
  } = config;
  const [runtimeOpen, setRuntimeOpen] = useState(true);
  const [mobileRuntime, setMobileRuntime] = useState(false);
  const [animateRuntime, setAnimateRuntime] = useState(false);
  const [desktop, setDesktop] = useState<boolean | null>(null);

  useEffect(() => {
    setRuntimeOpen(window.sessionStorage.getItem(RUNTIME_KEY) !== "0");
    setAnimateRuntime(true);
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const setOpen = (next: boolean) => {
    setRuntimeOpen(next);
    window.sessionStorage.setItem(RUNTIME_KEY, next ? "1" : "0");
  };

  const runtimeCollapsed =
    desktop === null ? false : desktop ? !runtimeOpen : !mobileRuntime;

  const runtimePanel = (onCollapse: () => void) => (
    <RuntimeLogPanel
      events={agentBindings.toolEvents}
      runs={agentBindings.runs}
      agentSlug={agentSlug}
      accentColor={accentColor}
      onCollapse={onCollapse}
    />
  );

  return (
    <div className="relative flex h-full min-h-0 flex-1 flex-col gap-3 lg:flex-row">
      <div className="flex min-h-[280px] min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-[color:var(--rule)] bg-[color:var(--surface-canvas)] lg:min-h-0">
        {authed === null ? (
          <div className="flex flex-grow items-center justify-center text-[13px] text-muted">
            Checking session…
          </div>
        ) : authed ? (
          <AgentChatPanel
            agentSlug={agentSlug}
            agentBindings={agentBindings}
            headerLabel={headerLabel}
            placeholder={placeholder}
            emptyTitle={emptyTitle}
            emptyHint={description}
            exampleTasks={exampleTasks}
            hideToolLog
            variant="workspace"
            accentColor={accentColor}
            conversationId={agentBindings.conversationId}
            onShowRuntime={() => {
              if (window.matchMedia("(min-width: 1024px)").matches) setOpen(true);
              else setMobileRuntime(true);
            }}
            runtimeCollapsed={runtimeCollapsed}
            className="h-full min-h-0 flex-grow"
          />
        ) : (
          <div className="flex flex-grow flex-col items-center justify-center gap-5 p-8 text-center">
            <p className="max-w-[30ch] text-[13px] leading-relaxed text-secondary">
              Sign in to chat with {name} and use its research tools.
            </p>
            <Link href={loginHref} className="btn btn-primary btn-sm">
              Sign in
            </Link>
          </div>
        )}
      </div>

      <div
        className={`relative hidden h-full shrink-0 overflow-hidden lg:block ${
          animateRuntime ? "transition-[width] duration-300 ease-out" : ""
        }`}
        style={{ width: runtimeOpen ? RUNTIME_OPEN : RUNTIME_RAIL }}
      >
        <div className="h-full" style={{ width: RUNTIME_OPEN }}>
          {runtimePanel(() => setOpen(false))}
        </div>
        {!runtimeOpen && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            aria-label="Expand runtime"
            className="absolute inset-0 flex flex-col items-center gap-3 rounded-xl border border-[color:var(--rule)] bg-[color:var(--surface-canvas)] py-4"
          >
            <span
              aria-hidden
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
            <span className="label-caps [writing-mode:vertical-rl]">Runtime</span>
            <span className="font-mono text-[11px] text-muted">{agentBindings.runs.length}</span>
          </button>
        )}
      </div>

      {mobileRuntime && (
        <div className="absolute inset-0 z-20 flex justify-end bg-black/55 lg:hidden">
          <button
            type="button"
            aria-label="Close runtime"
            className="absolute inset-0"
            onClick={() => setMobileRuntime(false)}
          />
          <div className="relative h-full w-[min(100%,420px)]">
            {runtimePanel(() => setMobileRuntime(false))}
          </div>
        </div>
      )}
    </div>
  );
}

export function sdgToChatConfig(agent: SDGAgent): ChatWorkspaceConfig {
  return {
    accentColor: agent.accentColor,
    agentSlug: agent.slug,
    name: agent.name,
    sdgTitle: agent.sdgTitle,
    description: agent.description,
    exampleTasks: agent.exampleTasks,
    headerLabel: `${agent.name} · ${agent.role} · Live research`,
    placeholder: `Ask ${agent.name} about ${agent.sdgTitle}…`,
    emptyTitle: `${agent.name} is ready`,
  };
}
