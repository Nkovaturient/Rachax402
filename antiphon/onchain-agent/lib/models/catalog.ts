export type HostedModelId =
  | "groq-gpt-oss-20b"
  | "groq-qwen3-8-27b"
  | "groq-gpt-oss-120b"
  | "gemini-3-8-flash"
  | "claude-sonnet-4-6";

export type ModelChoice = "auto" | HostedModelId;

export type ModelRole = "fast" | "coding" | "reasoning" | "long" | "metered";

export type ModelProvider = "groq" | "gemini" | "anthropic";

export type CatalogEntry = {
  id: HostedModelId;
  label: string;
  hint: string;
  role: ModelRole;
  provider: ModelProvider;
  billing: "free" | "metered";
  contextWindow: number;
  maxOutput: number;
  dailyFreeQuota: number | null;
  quotaNote: string;
  strengths: string;
  apiKeyEnv: string;
  baseUrlEnv: string;
  defaultBaseUrl: string;
  slug: string;
};

const GROQ_QUOTA =
  "Free plan is $0. A payment method is required only when upgrading to Developer. The published rate-limit table is the Developer-plan base, so the Free-plan daily cap is unpublished. HTTP 429 is the quota signal.";

const GEMINI_QUOTA =
  "Free tier input and output are free of charge without a billing account. Per-model RPM/RPD are shown only in AI Studio, so no numeric daily quota is stored. HTTP 429 is the quota signal.";

export const CATALOG: readonly CatalogEntry[] = [
  {
    id: "groq-gpt-oss-20b",
    label: "GPT-OSS 20B",
    hint: "fast",
    role: "fast",
    provider: "groq",
    billing: "free",
    contextWindow: 131_072,
    maxOutput: 65_536,
    dailyFreeQuota: null,
    quotaNote: GROQ_QUOTA,
    strengths: "Fast chat and tool calls",
    apiKeyEnv: "GROQ_API_KEY",
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    slug: "openai/gpt-oss-20b",
  },
  {
    id: "groq-qwen3-8-27b",
    label: "Qwen 3.8 27B",
    hint: "coding",
    role: "coding",
    provider: "groq",
    billing: "free",
    contextWindow: 131_072,
    maxOutput: 16_384,
    dailyFreeQuota: null,
    quotaNote: GROQ_QUOTA,
    strengths: "Coding and tool use",
    apiKeyEnv: "GROQ_API_KEY",
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    slug: "qwen/qwen3.8-27b",
  },
  {
    id: "groq-gpt-oss-120b",
    label: "GPT-OSS 120B",
    hint: "reasoning",
    role: "reasoning",
    provider: "groq",
    billing: "free",
    contextWindow: 131_072,
    maxOutput: 65_536,
    dailyFreeQuota: null,
    quotaNote: GROQ_QUOTA,
    strengths: "Harder reasoning and tool use",
    apiKeyEnv: "GROQ_API_KEY",
    baseUrlEnv: "GROQ_BASE_URL",
    defaultBaseUrl: "https://api.groq.com/openai/v1",
    slug: "openai/gpt-oss-120b",
  },
  {
    id: "gemini-3-8-flash",
    label: "Gemini 3.8 Flash",
    hint: "long context",
    role: "long",
    provider: "gemini",
    billing: "free",
    contextWindow: 1_048_576,
    maxOutput: 65_536,
    dailyFreeQuota: null,
    quotaNote: GEMINI_QUOTA,
    strengths: "Long context",
    apiKeyEnv: "GEMINI_API_KEY",
    baseUrlEnv: "GEMINI_BASE_URL",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    slug: "gemini-3.8-flash",
  },
  {
    id: "claude-sonnet-4-6",
    label: "Claude Sonnet",
    hint: "Anthropic",
    role: "metered",
    provider: "anthropic",
    billing: "metered",
    contextWindow: 1_000_000,
    maxOutput: 131_072,
    dailyFreeQuota: null,
    quotaNote: "Pay-per-token Anthropic model. Excluded from Auto.",
    strengths: "Existing Claude path",
    apiKeyEnv: "ANTHROPIC_API_KEY",
    baseUrlEnv: "ANTHROPIC_BASE_URL",
    defaultBaseUrl: "https://api.anthropic.com",
    slug: "claude-sonnet-4-6",
  },
];

export const MODEL_SESSION_KEY = "antiphon-model";

export type PublicModelOption = {
  id: ModelChoice;
  label: string;
  hint: string;
};

export function catalogById(id: HostedModelId): CatalogEntry {
  const found = CATALOG.find((entry) => entry.id === id);
  if (!found) {
    throw new Error(`Unknown model ${id}`);
  }
  return found;
}

export function isHostedModelId(value: string): value is HostedModelId {
  return CATALOG.some((entry) => entry.id === value);
}

export function parseModelChoice(value: unknown): ModelChoice | null {
  if (value == null || value === "") return "auto";
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (trimmed === "auto") return "auto";
  if (isHostedModelId(trimmed)) return trimmed;
  return null;
}

export function publicModelOptions(includeClaude: boolean): PublicModelOption[] {
  const models = CATALOG.filter(
    (entry) => entry.billing === "free" || (includeClaude && entry.id === "claude-sonnet-4-6"),
  );
  return [
    { id: "auto", label: "Auto", hint: "balanced" },
    ...models.map((entry) => ({
      id: entry.id,
      label: entry.label,
      hint: entry.hint,
    })),
  ];
}
