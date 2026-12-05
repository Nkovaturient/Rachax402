import { tool } from "ai";
import { z } from "zod";
import { getSdgAgent } from "@/lib/data/registry";
import { boostQuery } from "@/lib/search/site-hints";
import { searchTavily } from "@/lib/search/tavily";
import { getPendingFile } from "../file-context";
import { errorResult, type ErrorCategory, type SdgToolResult } from "@/lib/sdg/tool-errors";
import { TOOL_DESCRIPTIONS } from "@/lib/sdg/toolkit";
import { parseUploadedFile, SUPPORTED_LABEL } from "@/lib/sdg/file-parser";
import type { WebSearchPayload } from "@/lib/search/types";
import { delegateOnchainService } from "@/lib/agent/onchain-delegate";

const MAX_SEARCHES_PER_TURN = 2;

export function getSdgToolkitTools(options?: {
  agentSlug?: string;
  budget?: { searchCount: number };
  conversationId?: string;
}) {
  const agent =
    options?.agentSlug && options.agentSlug !== "agenta"
      ? getSdgAgent(options.agentSlug)
      : undefined;
  const dataSources = agent?.dataSources ?? [];

  const tools: Record<string, unknown> = {};

  // ── lookup_official_indicator ──────────────────────────────────────────

  tools.lookup_official_indicator = tool({
    description: TOOL_DESCRIPTIONS.lookup_official_indicator,
    inputSchema: z.object({
      country_iso: z
        .string()
        .describe("2-letter ISO country code (e.g. KE, NG, IN)"),
      indicator_key: z
        .string()
        .describe("Short name of the indicator (e.g. poverty_headcount, primary_enrollment, co2_per_capita)"),
      year_range: z
        .string()
        .optional()
        .describe('Optional year range as "YYYY-YYYY" or single year "YYYY"'),
    }),
    execute: async ({ country_iso, indicator_key, year_range }): Promise<SdgToolResult> => {
      const yearHint = year_range ? ` ${year_range}` : "";
      const query = `${indicator_key.replace(/_/g, " ")} ${country_iso.toUpperCase()} statistics${yearHint}`;

      const boosted = boostQuery(query, dataSources);
      const result: WebSearchPayload = await searchTavily(boosted);

      if (!result.ok || result.results.length === 0) {
        return {
          ok: false,
          error_category: "not_found",
          error: `No indicator data found for ${indicator_key} in ${country_iso.toUpperCase()}. Try search_verified_evidence with a broader query.`,
        };
      }

      return {
        ok: true,
        data: {
          indicator_key,
          country_iso: country_iso.toUpperCase(),
          year_range: year_range ?? null,
          results: result.results,
        },
      };
    },
  });

  // ── search_verified_evidence ───────────────────────────────────────────

  tools.search_verified_evidence = tool({
    description: TOOL_DESCRIPTIONS.search_verified_evidence,
    inputSchema: z.object({
      query: z.string().describe("Search query for current data or reports"),
    }),
    execute: async ({ query }): Promise<SdgToolResult<WebSearchPayload>> => {
      const budget = options?.budget;
      if (budget) {
        budget.searchCount += 1;
        if (budget.searchCount > MAX_SEARCHES_PER_TURN) {
          return {
            ok: false,
            error_category: "rate_limit",
            error: "Search limit reached (2 per turn). Use existing results or ask user for CSV.",
          };
        }
      }

      const boosted = boostQuery(query, dataSources);
      const result: WebSearchPayload = await searchTavily(boosted);

      if (!result.ok) {
        const message = result.error ?? "Search provider returned an error.";
        const blocked = /pii|query blocked/i.test(message);
        if (blocked && boosted !== query) {
          const plain = await searchTavily(query);
          if (plain.ok && plain.results.length > 0) {
            return { ok: true, data: plain };
          }
        }
        return {
          ok: false,
          error_category: blocked ? "validation" : "system_error",
          error: blocked
            ? `Search provider rejected the query (${message}). Rephrase once without site: filters or personal data.`
            : message,
        };
      }

      if (result.results.length === 0) {
        return {
          ok: false,
          error_category: "not_found",
          error: "No results found. Try different search terms or use lookup_official_indicator.",
        };
      }

      return { ok: true, data: result };
    },
  });

  // ── parse_uploaded_file ────────────────────────────────────────────────

  tools.parse_uploaded_file = tool({
    description: TOOL_DESCRIPTIONS.parse_uploaded_file,
    inputSchema: z.object({
      filename: z
        .string()
        .describe("Exact filename from the user's [File attached: \"...\"] message"),
    }),
    execute: async ({ filename }): Promise<SdgToolResult> => {
      const pending = getPendingFile(options?.conversationId);
      if (!pending) {
        return {
          ok: false,
          error_category: "not_found",
          error: `No file found. Ask the user to upload a file (${SUPPORTED_LABEL}).`,
        };
      }

      if (pending.filename !== filename) {
        return {
          ok: false,
          error_category: "validation",
          error: `File "${filename}" not found. The attached file is "${pending.filename}". Use the exact filename shown.`,
        };
      }

      if (pending.sizeBytes > 10 * 1024 * 1024) {
        return {
          ok: false,
          error_category: "validation",
          error: "File too large (max 10 MB). Ask user to trim or split the file.",
        };
      }

      return parseUploadedFile(pending);
    },
  });

  // ── compose_action_brief ───────────────────────────────────────────────

  tools.compose_action_brief = tool({
    description: TOOL_DESCRIPTIONS.compose_action_brief,
    inputSchema: z.object({
      findings: z
        .string()
        .describe("Bullet-point summary of key evidence from this session"),
      citations: z
        .string()
        .describe("List of source URLs referenced in findings"),
      limits: z
        .string()
        .describe("Acknowledged gaps in evidence or data quality"),
      actors: z
        .string()
        .describe("Recommended government, NGO, or community actors to act on findings"),
      verify: z
        .string()
        .describe("Checklist of steps to verify before acting on this brief"),
    }),
    execute: async (args): Promise<SdgToolResult> => {
      return {
        ok: true,
        data: {
          brief: {
            findings: args.findings,
            citations: args.citations,
            limits: args.limits,
            actors: args.actors,
            verify: args.verify,
          },
          handoff_note:
            "This brief was composed by the SDG agent from tool results. All claims should be verified by a human before action.",
        },
      };
    },
  });

  // ── request_onchain_service (AgentA delegation) ────────────────────────

  tools.request_onchain_service = tool({
    description:
      "Delegate to AgentA orchestrator for paid on-chain x402 data/services when official search is insufficient. " +
      "Use only when verified web search cannot satisfy the request. Returns structured result with endpoint and citations.",
    inputSchema: z.object({
      intent: z.string().describe("What paid on-chain data or service is needed"),
      capabilityHint: z
        .string()
        .optional()
        .describe("ERC-8004 capability tag e.g. csv-analysis, marine-dataset, file-storage"),
      budgetUsdc: z
        .number()
        .optional()
        .describe("Max USDC to spend. Omit it to use the $0.05 auto-approval ceiling. A higher value is refused until the user confirms."),
    }),
    execute: async ({ intent, capabilityHint, budgetUsdc }): Promise<SdgToolResult> => {
      const result = await delegateOnchainService({
        intent,
        capabilityHint,
        budgetUsdc,
      });

      if (!result.ok) {
        const message = result.error ?? "On-chain delegation failed";
        return {
          ok: false,
          error_category: delegateErrorCategory(message),
          error: message,
        };
      }

      return {
        ok: true,
        data: {
          intent: result.intent,
          capability: result.capability,
          endpoint: result.endpoint,
          price: result.price,
          agentAddress: result.agentAddress,
          result: result.response,
          citation: result.endpoint
            ? `On-chain x402 service: ${result.endpoint}`
            : undefined,
        },
      };
    },
  });

  // ── escalate_for_human ─────────────────────────────────────────────────

  tools.escalate_for_human = tool({
    description: TOOL_DESCRIPTIONS.escalate_for_human,
    inputSchema: z.object({
      reason: z
        .enum(["weak_evidence", "permission_denied", "high_stakes", "user_requested"])
        .describe("Reason for escalation"),
      summary: z
        .string()
        .describe("What the agent attempted, what failed, and what the human should review"),
    }),
    execute: async ({ reason, summary }): Promise<SdgToolResult> => {
      return {
        ok: true,
        data: {
          escalated: true,
          reason,
          summary,
          handoff: `Session escalated for human review.\nReason: ${reason}\nSummary: ${summary}\n\nA human reviewer should examine the session log before any decisions are made.`,
        },
      };
    },
  });

  return tools;
}

function delegateErrorCategory(message: string): ErrorCategory {
  const lower = message.toLowerCase();
  if (lower.includes("budget") || lower.includes("auto-approval") || lower.includes("confirm spend")) {
    return "permission";
  }
  if (lower.includes("no agents registered") || lower.includes("not configured")) {
    return "not_found";
  }
  if (lower.includes("inputcid") || lower.includes("cannot upload") || lower.includes("requires")) {
    return "validation";
  }
  return "system_error";
}
