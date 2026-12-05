import type { ToolEvent } from "@/app/components/ToolLog";

export type StoredMessage = {
  text: string;
  sender: "user" | "agent";
  timestamp: number;
};

export type StoredChat = {
  conversationId: string;
  messages: StoredMessage[];
};

export type LiveRun = {
  id: string;
  modelId: string;
  label: string;
  status: "running" | "done";
  startedAt: number;
  durationMs?: number;
};

export type LiveSlot = {
  conversationId: string | null;
  messages: StoredMessage[];
  runs: LiveRun[];
  toolEvents: ToolEvent[];
};

const PREFIX = "antiphon-chat:";
const memory = new Map<string, LiveSlot>();

const emptySlot = (): LiveSlot => ({
  conversationId: null,
  messages: [],
  runs: [],
  toolEvents: [],
});

function readStored(slug: string): StoredChat | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PREFIX + slug);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredChat;
    if (!parsed || typeof parsed.conversationId !== "string" || !Array.isArray(parsed.messages)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function readChat(slug: string): LiveSlot {
  const live = memory.get(slug);
  if (live) return live;
  const stored = readStored(slug);
  if (!stored) return emptySlot();
  return {
    conversationId: stored.conversationId,
    messages: stored.messages,
    runs: [],
    toolEvents: [],
  };
}

export function writeLive(slug: string, slot: LiveSlot, persist: boolean) {
  memory.set(slug, slot);
  if (!persist || !slot.conversationId || typeof window === "undefined") return;
  try {
    const body: StoredChat = {
      conversationId: slot.conversationId,
      messages: slot.messages,
    };
    window.sessionStorage.setItem(PREFIX + slug, JSON.stringify(body));
  } catch {
    /* quota */
  }
}

export function clearChat(slug: string) {
  memory.delete(slug);
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(PREFIX + slug);
}

export function clearAllChats() {
  memory.clear();
  if (typeof window === "undefined") return;
  const keys: string[] = [];
  for (let i = 0; i < window.sessionStorage.length; i++) {
    const key = window.sessionStorage.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  for (const key of keys) window.sessionStorage.removeItem(key);
}

export function sameTranscript(a: readonly StoredMessage[], b: readonly StoredMessage[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].sender !== b[i].sender || a[i].text !== b[i].text) return false;
  }
  return true;
}
