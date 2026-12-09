"use client";

import { useState, useRef, useCallback, useEffect } from "react";
import { useAgent, type AgentChatBindings } from "@/app/hooks/useAgent";
import { ToolLog } from "@/app/components/ToolLog";
import { AgentMarkdown } from "@/app/components/AgentMarkdown";
import { Select } from "@/app/components/ui/Select";
import { Button } from "@/app/components/ui/Button";
import {
  MODEL_SESSION_KEY,
  publicModelOptions,
  type PublicModelOption,
} from "@/lib/models/catalog";

const PIN_THRESHOLD_PX = 80;
const COMPOSER_MAX_H = 144;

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
  onShowRuntime?: () => void;
  runtimeCollapsed?: boolean;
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
  onShowRuntime,
  runtimeCollapsed = false,
  bindings,
}: Props & { bindings: AgentChatBindings }) {
  const isWorkspace = variant === "workspace";
  const bubbleMax = isWorkspace
    ? "max-w-full"
    : variant === "center"
      ? "max-w-[90%]"
      : "max-w-[85%]";
  const [input, setInput] = useState("");
  const [modelChoice, setModelChoice] = useState("auto");
  const [modelOptions, setModelOptions] = useState<PublicModelOption[]>(() =>
    publicModelOptions(false),
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPinnedToBottom, setIsPinnedToBottom] = useState(true);
  const { messages, toolEvents, sendMessage, isThinking, clearHistory } = bindings;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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
    setIsPinnedToBottom(el.scrollHeight - el.scrollTop - el.clientHeight < PIN_THRESHOLD_PX);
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

  useEffect(() => {
    let cancelled = false;
    const saved = window.sessionStorage.getItem(MODEL_SESSION_KEY);
    const defaults = publicModelOptions(false);
    if (saved && defaults.some((option) => option.id === saved)) {
      setModelChoice(saved);
    }
    fetch("/api/agent/models")
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { models?: PublicModelOption[] } | null) => {
        if (cancelled || !data?.models?.length) return;
        setModelOptions(data.models);
        const current = window.sessionStorage.getItem(MODEL_SESSION_KEY);
        if (current && data.models.some((option) => option.id === current)) {
          setModelChoice(current);
          return;
        }
        if (current) window.sessionStorage.removeItem(MODEL_SESSION_KEY);
        setModelChoice("auto");
      })
      .catch(() => {
        /* keep the static free catalog */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  /* Auto-grow the composer, capped so the transcript keeps its space. */
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_H)}px`;
  }, [input]);

  const handleSend = async () => {
    if ((!input.trim() && !selectedFile) || isThinking) return;
    const msg = input;
    const file = selectedFile;
    setInput("");
    setSelectedFile(null);
    setIsPinnedToBottom(true);
    await sendMessage(msg || "Please process this file.", {
      ...(file ? { file } : {}),
      model: modelChoice,
    });
  };

  const sessionId = conversationId ?? bindings.conversationId;
  const lastIndex = messages.length - 1;
  const canSend = Boolean(input.trim() || selectedFile) && !isThinking;

  return (
    <div className={`flex h-full min-h-0 flex-col ${className}`}>
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[color:var(--rule)] px-4 py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            aria-hidden
            className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
            style={{ backgroundColor: accentColor }}
          />
          <span className="truncate font-mono text-[11px] text-secondary">{headerLabel}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onShowRuntime && runtimeCollapsed && (
            <button type="button" onClick={onShowRuntime} className="btn btn-quiet btn-sm">
              Runtime
            </button>
          )}
          <button type="button" onClick={clearHistory} className="btn btn-quiet btn-sm">
            Clear
          </button>
        </div>
      </div>
      {isWorkspace && sessionId && (
        <p className="shrink-0 truncate border-b border-[color:var(--rule-faint)] px-4 py-1 font-mono text-[11px] text-muted">
          session · {sessionId.slice(0, 12)}…
        </p>
      )}

      <div className="relative min-h-0 flex-grow">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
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
          className={`h-full space-y-3 overflow-y-auto ${isWorkspace ? "p-4 lg:p-5" : "p-4"}`}
        >
          {messages.length === 0 && !isThinking && (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <p className="font-display text-[15px] font-medium text-primary">{emptyTitle}</p>
              {emptyHint && (
                <p className="max-w-[42ch] text-[12.5px] leading-relaxed text-secondary">
                  {emptyHint}
                </p>
              )}
              {exampleTasks.length > 0 && (
                <div className="flex w-full max-w-md flex-col gap-2 text-left">
                  {exampleTasks.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setInput(t);
                        textareaRef.current?.focus();
                      }}
                      className="rounded-lg border border-[color:var(--rule)] px-3 py-2 text-[11.5px] leading-relaxed text-secondary transition-colors duration-150 hover:border-[color:var(--rule-strong)] hover:text-primary"
                    >
                      {t}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={`flex ${msg.sender === "user" ? "justify-end" : "justify-start"}`}>
              <div
                className={`${bubbleMax} rounded-xl px-3.5 py-2.5 ${
                  msg.sender === "user"
                    ? isWorkspace
                      ? "rounded-tr-sm text-[#0a0908]"
                      : "gradient-rachax rounded-tr-sm"
                    : "rounded-tl-sm border border-[color:var(--rule)] bg-[color:var(--panel)]"
                }`}
                style={
                  msg.sender === "user" && isWorkspace
                    ? { backgroundColor: accentColor }
                    : undefined
                }
              >
                {msg.sender === "agent" ? (
                  isThinking && i === lastIndex && !msg.text.trim() ? (
                    <TypingDots color={accentColor} />
                  ) : (
                    <AgentMarkdown content={msg.text} />
                  )
                ) : (
                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed">{msg.text}</p>
                )}
              </div>
            </div>
          ))}
        </div>

        {isDragging && (
          <div className="pointer-events-none absolute inset-2 flex items-center justify-center rounded-xl border border-dashed border-[color:var(--focus-border)] bg-[color:var(--focus-halo)] text-[12px] font-medium text-primary">
            Drop to attach
          </div>
        )}
      </div>

      <div className="shrink-0 border-t border-[color:var(--rule)] p-3">
        {selectedFile && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-[color:var(--rule)] bg-[color:var(--panel)] px-2.5 py-1.5 text-[11px]">
            <span className="flex-1 truncate text-primary">{selectedFile.name}</span>
            <button
              type="button"
              onClick={() => setSelectedFile(null)}
              aria-label="Remove file"
              className="text-muted transition-colors hover:text-primary"
            >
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

        <div className="rounded-xl border border-[color:var(--rule-strong)] bg-[color:var(--panel)] p-1.5 transition-[border-color,box-shadow] duration-200 focus-within:border-[color:var(--focus-border)] focus-within:shadow-[0_0_0_3px_var(--focus-halo)]">
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            disabled={isThinking}
            placeholder={placeholder}
            aria-label={placeholder}
            className="w-full resize-none bg-transparent px-2 py-2 text-[13.5px] leading-relaxed text-primary outline-none placeholder:text-muted disabled:opacity-60"
          />

          <div className="flex items-center gap-1.5 px-0.5 pb-0.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach a file"
              title="Attach a file"
              className="icon-btn"
            >
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
                <path
                  d="M9.5 3.5 5 8a2.5 2.5 0 0 0 3.5 3.5l4.2-4.2a4 4 0 0 0-5.7-5.6L2.6 6.1a5.5 5.5 0 0 0 7.8 7.8l3-3"
                  stroke="currentColor"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>

            <Select
              id={`${agentSlug}-model`}
              label="Model"
              size="sm"
              value={modelChoice}
              disabled={isThinking}
              onChange={(next) => {
                setModelChoice(next);
                window.sessionStorage.setItem(MODEL_SESSION_KEY, next);
              }}
              options={modelOptions.map((option) => ({
                value: option.id,
                label: option.label,
                hint: option.hint,
              }))}
              className="w-[7rem] shrink-0 sm:w-[12rem]"
            />

            <span className="hidden text-[11px] text-muted sm:inline">
              Enter to send · Shift+Enter for a new line
            </span>

            <Button
              size="sm"
              variant="primary"
              onClick={handleSend}
              disabled={!canSend}
              loading={isThinking}
              className="ml-auto px-4"
            >
              {isThinking ? "Sending" : "Send"}
            </Button>
          </div>
        </div>
      </div>
      {!hideToolLog && <ToolLog events={toolEvents} agentSlug={agentSlug} />}
    </div>
  );
}

function TypingDots({ color }: { color: string }) {
  return (
    <span className="flex h-5 items-center gap-1" aria-label="Agent is replying">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full"
          style={{ backgroundColor: color, animationDelay: `${i * 0.15}s` }}
        />
      ))}
    </span>
  );
}
