import type { ModelMessage } from "ai";
import { catalogById, type HostedModelId } from "@/lib/models/catalog";

export const RESERVED_OUTPUT_TOKENS = 8192;

export class ContextOverflowError extends Error {
  constructor(modelLabel: string, estimated: number, budget: number) {
    super(
      `This conversation is too long for ${modelLabel} (${estimated} tokens estimated, ${budget} available after the output reserve).`,
    );
    this.name = "ContextOverflowError";
  }
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function reservedOutputFor(id: HostedModelId): number {
  return Math.min(RESERVED_OUTPUT_TOKENS, catalogById(id).maxOutput);
}

function contentChars(content: unknown): number {
  if (typeof content === "string") return content.length;
  if (!Array.isArray(content)) return JSON.stringify(content ?? "").length;
  let chars = 0;
  for (const part of content) {
    if (typeof part === "string") {
      chars += part.length;
      continue;
    }
    if (part && typeof part === "object" && "text" in part && typeof (part as { text: unknown }).text === "string") {
      chars += (part as { text: string }).text.length;
      continue;
    }
    chars += JSON.stringify(part).length;
  }
  return chars;
}

export function messageTokens(content: unknown): number {
  return Math.ceil(contentChars(content) / 4) + 4;
}

export function estimateMessages(messages: readonly { content: unknown }[]): number {
  let total = 0;
  for (const message of messages) total += messageTokens(message.content);
  return total;
}

export function fitMessagesToWindow(input: {
  system: string;
  messages: ModelMessage[];
  contextWindow: number;
  reservedOutputTokens: number;
  modelLabel: string;
}): ModelMessage[] {
  const budget = input.contextWindow - input.reservedOutputTokens;
  const systemTokens = estimateTokens(input.system);
  if (budget <= 0 || systemTokens >= budget) {
    throw new ContextOverflowError(input.modelLabel, systemTokens, Math.max(budget, 0));
  }

  let used = systemTokens;
  const kept: ModelMessage[] = [];
  for (let i = input.messages.length - 1; i >= 0; i--) {
    const tokens = messageTokens(input.messages[i].content);
    if (used + tokens > budget) {
      if (kept.length === 0) {
        throw new ContextOverflowError(input.modelLabel, systemTokens + tokens, budget);
      }
      break;
    }
    used += tokens;
    kept.push(input.messages[i]);
  }
  return kept.reverse();
}
