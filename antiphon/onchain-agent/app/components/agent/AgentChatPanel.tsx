"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useAgent, type AgentChatBindings } from "@/app/hooks/useAgent";
import { ToolLog } from "@/app/components/ToolLog";
import { AgentMarkdown } from "@/app/components/AgentMarkdown";

const PIN_THRESHOLD_PX = 80;

type Props = {
  agentSlug: string;
  headerLabel: string;
  placeholder?: string;
  emptyTitle?: string;
  emptyHint?: string;
  exampleTasks?: string[];
  className?: string;
  hideToolLog?: boolean;
  variant?: "drawer" | "center" | "workspace";
  agentBindings?: AgentChatBindings;
  accentColor?: string;
  conversationId?: string | null;
};

export function AgentChatPanel(props: Props) {
  if (props.agentBindings) {
    return <AgentChatPanelInner {...props} bindings={props.agentBindings} />;
  }
  return <AgentChatPanelWithHook {...props} />;
}

function AgentChatPanelWithHook(props: Props) {
  const bindings = useAgent(props.agentSlug);
  return <AgentChatPanelInner {...props} bindings={bindings} />;
}

function AgentChatPanelInner({
  agentSlug,
  headerLabel,
  placeholder = "Ask a question…",
  emptyTitle = "Ready",
  emptyHint,
  exampleTasks = [],
  className = "",
  hideToolLog = false,
  variant = "drawer",
  accentColor = "#a9a296",
  conversationId = null,
  bindings,
}: Props & { bindings: AgentChatBindings }) {
  const isWorkspace = variant === "workspace";
  const bubbleMax = isWorkspace
    ? "max-w-full"
    : variant === "center"
      ? "max-w-[90%]"
      : "max-w-[85%]";
  const [input, setInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);
  const { messages, toolEvents, sendMessage, isThinking, clearHistory, hydrated } =
    bindings;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevMessageCountRef = useRef(0);
  const wasThinkingRef = useRef(false);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "auto") => {
    scrollContainerRef.current?.scrollTo({
      top: scrollContainerRef.current.scrollHeight,
      behavior,
    });
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setIsPinnedToBottom(
      el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD_PX,
    );
  }, []);

  useEffect(() => {
    const userJustSent = messages.length > prevMessageCountRef.current && !isThinking;
    const streamJustEnded = wasThinkingRef.current && !isThinking;
    if (isPinnedToBottom || userJustSent) {
      scrollToBottom(userJustSent || streamJustEnded ? "smooth" : "auto");
    }
    prevMessageCountRef.current = messages.length;
    wasThinkingRef.current = isThinking;
  }, [messages, isThinking, isPinnedToBottom, scrollToBottom]);

  const handleSend = async () => {
    if ((!input.trim() && !selectedFile) || isThinking) return;
    const msg = input;
    const file = selectedFile;
    setInput("");
    setSelectedFile(null);
    setIsPinnedToBottom(true);
    await sendMessage(msg || "Please process this file.", file ? { file } : undefined);
  };

  if (!hydrated) {
    return (
      <div className={`flex items-center justify-center p-8 ${className}`}>
        <p className="text-[13px] text-muted">Loading conversation…</p>
      </div>
    );
  }

  const sessionId = conversationId ?? bindings.conversationId;

  return (
    <div className={`flex h-full min-h-0 flex-col ${className}`}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span className="truncate font-mono text-[10.5px] text-secondary">{headerLabel}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {isWorkspace && (
            <button
              type="button"
              disabled
              title="Coming soon"
              className="cursor-not-allowed rounded-md border border-white/[0.08] px-2 py-1 text-[10px] text-muted opacity-50"
            >
              New chat
            </button>
          )}
          <button type="button" onClick={clearHistory} className="btn btn-quiet btn-sm">
            Clear
          </button>
        </div>
      </div>
      {isWorkspace && sessionId && (
        <p className="shrink-0 truncate border-b border-white/[0.05] px-4 py-1 font-mono text-[10px] text-muted">
          session · {sessionId.slice(0, 12)}…
        </p>
      )}

      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className={`min-h-0 flex-grow space-y-3 overflow-y-auto ${isWorkspace ? "p-4 lg:p-5" : "p-4"}`}
      >
        {messages.length === 0 && !isThinking && (
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <p className="font-display text-[15px] font-medium text-primary">{emptyTitle}</p>
            {emptyHint && (
              <p className="max-w-[42ch] text-[12.5px] leading-relaxed text-secondary">{emptyHint}</p>
            )}
            {exampleTasks.length > 0 && (
              <div className="flex w-full max-w-md flex-col gap-2 text-left">
                {exampleTasks.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setInput(t)}
                    className="rounded-lg border border-white/[0.08] px-3 py-2 text-[11.5px] leading-relaxed text-secondary transition-colors hover:border-white/20 hover:text-primary"
                  >
                    {t}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`${bubbleMax} rounded-xl px-3.5 py-2.5 ${
                msg.sender === "user"
                  ? isWorkspace
                    ? "rounded-tr-sm text-[#0a0908]"
                    : "gradient-rachax rounded-tr-sm"
                  : "rounded-tl-sm border border-white/[0.09] bg-white/[0.035]"
              }`}
              style={
                msg.sender === "user" && isWorkspace
                  ? { backgroundColor: accentColor }
                  : undefined
              }
            >
              {msg.sender === "agent" ? (
                <AgentMarkdown content={msg.text || "…"} />
              ) : (
                <p className="text-[13px] leading-relaxed whitespace-pre-wrap">{msg.text}</p>
              )}
            </div>
          </div>
        ))}

        {isThinking && messages[messages.length - 1]?.sender !== "agent" && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 rounded-xl rounded-tl-sm border border-white/[0.09] bg-white/[0.035] px-3.5 py-2.5">
              <span className="text-[12.5px] italic text-secondary">Reasoning…</span>
              <div className="flex gap-0.5">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="h-1 w-1 animate-bounce rounded-full"
                    style={{
                      backgroundColor: accentColor,
                      animationDelay: `${i * 0.15}s`,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/[0.07] p-3">
        {!selectedFile ? (
          <div
            role="button"
            tabIndex={0}
            onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) setSelectedFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border border-dashed px-3 py-2 text-center text-[11px] transition-colors ${
              isDragging
                ? "border-[#dfff00]/60 text-[#dfff00]"
                : "border-white/[0.12] text-muted hover:border-white/25 hover:text-secondary"
            }`}
          >
            Drop CSV or file · or type CID
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-white/[0.1] px-3 py-2 text-[11px]">
            <span className="flex-1 truncate text-primary">{selectedFile.name}</span>
            <button type="button" onClick={() => setSelectedFile(null)} aria-label="Remove file">
              ✕
            </button>
          </div>
        )}
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setSelectedFile(f);
            e.target.value = "";
          }}
        />
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            disabled={isThinking}
            placeholder={placeholder}
            aria-label={placeholder}
            className="field flex-grow !py-2.5"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={isThinking || (!input.trim() && !selectedFile)}
            className="btn btn-primary btn-sm h-10 px-4 disabled:opacity-40"
          >
            {isThinking ? "…" : "Send"}
          </button>
        </div>
      </div>
      {!hideToolLog && <ToolLog events={toolEvents} agentSlug={agentSlug} />}
    </div>
  );
}
