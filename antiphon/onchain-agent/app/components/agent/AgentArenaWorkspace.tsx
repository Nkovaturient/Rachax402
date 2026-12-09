"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { SDGAgent } from "@/lib/data/types";
import { useAgent } from "@/app/hooks/useAgent";
import { AgentChatWorkspace, sdgToChatConfig } from "./AgentChatWorkspace";
import { ArenaHeaderBand } from "./arena/ArenaHeaderBand";
import { ArenaKpiRow } from "./arena/ArenaKpiRow";
import { ArenaCenterHero } from "./arena/ArenaCenterHero";
import { ArenaSystemsColumn } from "./arena/ArenaSystemsColumn";
import { ArenaToolsColumn } from "./arena/ArenaToolsColumn";
import { Reveal } from "@/app/components/ui/Reveal";

type Mode = "dashboard" | "workspace";

function ArenaNavButtons({
  mode,
  onOverview,
  onWorkspace,
}: {
  mode: Mode;
  onOverview: () => void;
  onWorkspace: () => void;
}) {
  return (
    <nav
      className="mb-5 flex w-full shrink-0 items-center justify-between gap-3"
      aria-label="Arena navigation"
    >
      <Link href="/marketplace" className="btn btn-ghost btn-sm">
        <span aria-hidden>←</span>
        Marketplace
      </Link>

      <div className="segmented" role="group" aria-label="Arena view">
        <button
          type="button"
          onClick={onOverview}
          data-active={mode === "dashboard"}
          aria-pressed={mode === "dashboard"}
          className="segmented-item"
        >
          Overview
        </button>
        <button
          type="button"
          onClick={onWorkspace}
          data-active={mode === "workspace"}
          aria-pressed={mode === "workspace"}
          className="segmented-item"
        >
          Workspace
        </button>
      </div>
    </nav>
  );
}

function WorkspaceCompactHeader({ agent }: { agent: SDGAgent }) {
  return (
    <div className="mb-3 shrink-0 border-b border-[color:var(--rule)] pb-3">
      <p className="label-caps mb-1">SDG {String(agent.number).padStart(2, "0")}</p>
      <h1 className="font-display text-[17px] font-medium tracking-tight text-primary">
        {agent.name}
        <span className="font-normal text-muted"> · {agent.role}</span>
      </h1>
    </div>
  );
}

export function AgentArenaWorkspace({ agent }: { agent: SDGAgent }) {
  const searchParams = useSearchParams();
  const chatParam = searchParams.get("chat");
  const [mode, setMode] = useState<Mode>(chatParam === "1" ? "workspace" : "dashboard");
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    if (chatParam === "1") setMode("workspace");
  }, [chatParam]);

  useEffect(() => {
    if (mode !== "workspace") return;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => setAuthed(!!data.user));
  }, [mode]);

  const loginHref = `/login?next=${encodeURIComponent(`/agent/${agent.slug}?chat=1`)}`;

  const openWorkspace = () => {
    setMode("workspace");
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      const ok = !!data.user;
      setAuthed(ok);
      if (!ok) window.location.href = loginHref;
    });
  };

  const isWorkspace = mode === "workspace";

  return (
    <div
      className={`mx-auto flex w-full flex-col ${
        isWorkspace
          ? "h-[calc(100dvh-4rem)] max-w-[min(1400px,96vw)] px-4 py-4 sm:px-6"
          : "max-w-6xl px-4 py-10 sm:px-6"
      }`}
      style={{ ["--agent-accent" as string]: agent.accentColor }}
    >
      {isWorkspace ? (
        <WorkspaceCompactHeader agent={agent} />
      ) : (
        <ArenaHeaderBand agent={agent} />
      )}

      <ArenaNavButtons
        mode={mode}
        onOverview={() => setMode("dashboard")}
        onWorkspace={() => {
          if (mode !== "workspace") openWorkspace();
        }}
      />

      {mode === "dashboard" ? (
        <>
          <Reveal>
            <ArenaKpiRow agent={agent} />
          </Reveal>
          <Reveal delay={70}>
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <ArenaSystemsColumn agent={agent} />
              <div className="lg:col-span-6">
                <ArenaCenterHero agent={agent} />
              </div>
              <ArenaToolsColumn agent={agent} />
            </div>
          </Reveal>
          <Reveal delay={130} className="mt-10 flex flex-col items-center gap-3">
            <button type="button" onClick={openWorkspace} className="btn btn-primary w-full sm:w-auto">
              Start a research run
            </button>
            <p className="max-w-lg text-center text-[11px] leading-relaxed text-muted">
              Data sources: {agent.dataSources.join(" · ")}
            </p>
          </Reveal>
        </>
      ) : (
        <ArenaWorkspacePane agent={agent} authed={authed} loginHref={loginHref} />
      )}
    </div>
  );
}

function ArenaWorkspacePane({
  agent,
  authed,
  loginHref,
}: {
  agent: SDGAgent;
  authed: boolean | null;
  loginHref: string;
}) {
  const agentBindings = useAgent(agent.slug);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <AgentChatWorkspace
        config={sdgToChatConfig(agent)}
        agentBindings={agentBindings}
        authed={authed}
        loginHref={loginHref}
      />
    </div>
  );
}
