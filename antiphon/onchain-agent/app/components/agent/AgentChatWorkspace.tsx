"use client";

import Link from "next/link";
import type { SDGAgent } from "@/lib/data/types";
import type { AgentChatBindings } from "@/app/hooks/useAgent";
import { AgentChatPanel } from "./AgentChatPanel";
import { RuntimeLogPanel } from "./RuntimeLogPanel";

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

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-3 lg:flex-row">
      <div className="flex min-h-[280px] flex-1 flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0e0d0c] lg:min-h-0 lg:w-[60%] lg:flex-none">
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

      <div className="flex min-h-[220px] flex-1 flex-col lg:min-h-0 lg:w-[40%] lg:flex-none">
        <RuntimeLogPanel
          events={agentBindings.toolEvents}
          agentSlug={agentSlug}
          accentColor={accentColor}
        />
      </div>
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
