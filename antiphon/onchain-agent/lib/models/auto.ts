import {
  catalogById,
  type HostedModelId,
} from "@/lib/models/catalog";
import { reservedOutputFor } from "@/lib/models/context";

const FAST_MAX_CHARS = 1600;

const CODING_RE =
  /```|\b(code|coding|function|class|implement|refactor|debug|typescript|javascript|python|sql|solidity|contract|compile|regex|algorithm|stack trace|bug)\b/i;

const REASONING_RE =
  /\b(prove|derive|optimi[sz]e|trade-?offs?|step by step|reason through|analy[sz]e|compare|architecture)\b/i;

function pick(
  available: readonly HostedModelId[],
  ...roles: Array<"fast" | "coding" | "reasoning" | "long">
): HostedModelId {
  for (const role of roles) {
    const found = available.find((id) => catalogById(id).role === role);
    if (found) return found;
  }
  const fallback = available[0];
  if (!fallback) {
    throw new Error(
      "No free model is configured. Export GROQ_API_KEY and/or GEMINI_API_KEY.",
    );
  }
  return fallback;
}

function taskModel(userText: string, available: readonly HostedModelId[]): HostedModelId {
  const text = userText.trim();
  const coding = CODING_RE.test(text);
  const reasoning = REASONING_RE.test(text);
  if (coding) return pick(available, "coding", "reasoning", "fast");
  if (reasoning || text.length > FAST_MAX_CHARS) {
    return pick(available, "reasoning", "coding", "fast");
  }
  return pick(available, "fast", "reasoning", "coding");
}

export function selectAutoModel(input: {
  userText: string;
  estimatedInputTokens: number;
  available: readonly HostedModelId[];
}): HostedModelId {
  if (input.available.length === 0) {
    throw new Error(
      "No free model is configured. Export GROQ_API_KEY and/or GEMINI_API_KEY.",
    );
  }

  const task = taskModel(input.userText, input.available);
  const taskEntry = catalogById(task);
  const needed = input.estimatedInputTokens + reservedOutputFor(task);
  if (needed <= taskEntry.contextWindow) return task;

  const fitting = input.available
    .filter((id) => input.estimatedInputTokens + reservedOutputFor(id) <= catalogById(id).contextWindow)
    .sort((a, b) => catalogById(b).contextWindow - catalogById(a).contextWindow);
  if (fitting.length > 0) return fitting[0];

  return [...input.available].sort(
    (a, b) => catalogById(b).contextWindow - catalogById(a).contextWindow,
  )[0];
}

export function autoFallbackOrder(
  primary: HostedModelId,
  available: readonly HostedModelId[],
): HostedModelId[] {
  const primaryKey = catalogById(primary).apiKeyEnv;
  const others = available.filter((id) => id !== primary);
  const byWindow = (a: HostedModelId, b: HostedModelId) =>
    catalogById(b).contextWindow - catalogById(a).contextWindow;
  const sameKey = others.filter((id) => catalogById(id).apiKeyEnv === primaryKey).sort(byWindow);
  const otherKey = others.filter((id) => catalogById(id).apiKeyEnv !== primaryKey).sort(byWindow);
  return [primary, ...sameKey, ...otherKey];
}
