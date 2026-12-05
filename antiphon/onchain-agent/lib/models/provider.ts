import { anthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  catalogById,
  CATALOG,
  type CatalogEntry,
  type HostedModelId,
} from "@/lib/models/catalog";

const clients = new Map<string, ReturnType<typeof createOpenAI>>();

function openAiCompatible(entry: CatalogEntry) {
  const apiKey = process.env[entry.apiKeyEnv]?.trim();
  if (!apiKey) {
    throw new Error(`${entry.apiKeyEnv} is not set`);
  }
  const baseURL = process.env[entry.baseUrlEnv]?.trim() || entry.defaultBaseUrl;
  const cacheKey = `${entry.provider}:${baseURL}`;
  const existing = clients.get(cacheKey);
  if (existing) return existing;
  const client = createOpenAI({
    apiKey,
    baseURL,
    name: entry.provider,
  });
  clients.set(cacheKey, client);
  return client;
}

export function languageModelFor(id: HostedModelId) {
  const entry = catalogById(id);
  switch (id) {
    case "groq-gpt-oss-20b":
    case "groq-qwen3-8-27b":
    case "groq-gpt-oss-120b":
    case "gemini-3-8-flash":
      return openAiCompatible(entry).chat(entry.slug);
    case "claude-sonnet-4-6": {
      if (!process.env.ANTHROPIC_API_KEY?.trim()) {
        throw new Error("ANTHROPIC_API_KEY is not set");
      }
      return anthropic(entry.slug);
    }
    default: {
      const exhaustive: never = id;
      return exhaustive;
    }
  }
}

export function isHostedModelConfigured(id: HostedModelId): boolean {
  return Boolean(process.env[catalogById(id).apiKeyEnv]?.trim());
}

export function configuredFreeModelIds(): HostedModelId[] {
  return CATALOG.filter((entry) => entry.billing === "free" && isHostedModelConfigured(entry.id)).map(
    (entry) => entry.id,
  );
}

export function errorText(err: unknown): string {
  if (err instanceof Error && err.message.trim()) return err.message;
  return "The model request failed.";
}

export function statusOf(err: unknown): number | undefined {
  const seen = new Set<unknown>();
  let current: unknown = err;
  while (typeof current === "object" && current !== null && !seen.has(current)) {
    seen.add(current);
    const record = current as { statusCode?: unknown; status?: unknown; cause?: unknown };
    if (typeof record.statusCode === "number") return record.statusCode;
    if (typeof record.status === "number") return record.status;
    current = record.cause;
  }
  return undefined;
}
