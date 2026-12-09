"use client";

import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AgentChatWorkspace, type ChatWorkspaceConfig } from "./AgentChatWorkspace";
import { useAgent } from "@/app/hooks/useAgent";
import { AGENTA_SLUG, agentaConfig } from "@/lib/data/registry";
import {
  NETWORK_CHANGE_EVENT,
  type DemoNetworkId,
  arenaHeaderLabel,
  isDemoNetworkSelectable,
  readNetworkCookieFromDocument,
} from "@/lib/network/selection";

const AGENTA_ACCENT = "#dfff00";

function agentaChatConfig(network: DemoNetworkId): ChatWorkspaceConfig {
  return {
    accentColor: AGENTA_ACCENT,
    agentSlug: AGENTA_SLUG,
    name: agentaConfig.name,
    sdgTitle: "Orchestrator",
    description: agentaConfig.description,
    exampleTasks: [],
    headerLabel: arenaHeaderLabel(network),
    placeholder: "Ask AgentA to analyze, store, or retrieve…",
    emptyTitle: "AgentA is ready",
  };
}

export function AgentAArena() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [network, setNetwork] = useState<DemoNetworkId>("base-sepolia");
  const agentBindings = useAgent(AGENTA_SLUG);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setAuthed(!!data.user));
  }, []);

  useEffect(() => {
    const apply = (id: DemoNetworkId) => {
      if (isDemoNetworkSelectable(id)) setNetwork(id);
    };
    const fromCookie = readNetworkCookieFromDocument();
    if (fromCookie) apply(fromCookie);
    const onChange = (event: Event) => {
      const id = (event as CustomEvent<DemoNetworkId>).detail;
      if (id) apply(id);
    };
    window.addEventListener(NETWORK_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(NETWORK_CHANGE_EVENT, onChange);
  }, []);

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem)] w-full max-w-[min(1400px,96vw)] flex-col px-4 py-4 sm:px-6">
      <div className="mb-3 flex shrink-0 items-center justify-between gap-3 border-b border-[color:var(--rule)] pb-3">
        <div className="min-w-0">
          <p className="label-caps mb-1">Orchestrator</p>
          <h1 className="font-display text-[17px] font-medium tracking-tight text-primary">
            {agentaConfig.name}
            <span className="font-normal text-muted"> · {agentaConfig.role}</span>
          </h1>
        </div>
        <Link href="/marketplace" className="btn btn-ghost btn-sm shrink-0">
          <span aria-hidden>←</span>
          SDG agents
        </Link>
      </div>

      <div className="flex min-h-0 flex-1 flex-col">
        <AgentChatWorkspace
          config={agentaChatConfig(network)}
          agentBindings={agentBindings}
          authed={authed}
          loginHref="/login?next=/agent/agenta"
        />
      </div>
    </div>
  );
}
