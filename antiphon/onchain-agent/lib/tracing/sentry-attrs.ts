/**
 * sentry-attrs.ts - Structured Sentry attributes for agent tracing
 * Defines standard attributes and tags for Sentry AI agent monitoring
 */

type Attributes = Record<string, string | number | boolean>;

/**
 * Standard Sentry tags for agent runs
 */
export interface AgentTags {
  agent_slug: string;
  session_type: "on-chain" | "research";
  has_x402_payment?: boolean;
  has_reputation_post?: boolean;
  has_web_search?: boolean;
}

/**
 * Get agent session type from slug
 */
export function getSessionType(agentSlug: string): "on-chain" | "research" {
  return agentSlug === "agenta" ? "on-chain" : "research";
}

/**
 * Create Sentry tags for agent run
 */
export function createAgentTags(
  agentSlug: string,
  hasX402?: boolean,
  hasReputation?: boolean,
  hasWebSearch?: boolean,
): AgentTags {
  const tags: AgentTags = {
    agent_slug: agentSlug,
    session_type: getSessionType(agentSlug),
  };

  if (hasX402 !== undefined) {
    tags.has_x402_payment = hasX402;
  }

  if (hasReputation !== undefined) {
    tags.has_reputation_post = hasReputation;
  }

  if (hasWebSearch !== undefined) {
    tags.has_web_search = hasWebSearch;
  }

  return tags;
}

/**
 * Create Sentry attributes for tool execution
 */
export function createToolAttributes(
  toolName: string,
  durationMs: number,
  additionalAttrs?: Record<string, string | number | boolean>,
): Attributes {
  const attrs: Attributes = {
    "gen_ai.tool.name": toolName,
    "gen_ai.tool.duration_ms": durationMs,
  };

  if (additionalAttrs) {
    Object.assign(attrs, additionalAttrs);
  }

  return attrs;
}

/**
 * Create x402 payment attributes
 */
export function createX402Attributes(
  success: boolean,
  usdcAmount?: number,
  txHash?: string,
): Attributes {
  const attrs: Attributes = {
    "x402.payment_success": success,
  };

  if (usdcAmount !== undefined) {
    attrs["x402.usdc_amount"] = usdcAmount;
  }

  if (txHash) {
    attrs["x402.transaction_hash"] = txHash;
  }

  return attrs;
}

/**
 * Create ERC-8004 reputation attributes
 */
export function createReputationAttributes(
  posted: boolean,
  rating?: number,
  agentAddress?: string,
): Attributes {
  const attrs: Attributes = {
    "erc8004.reputation_posted": posted,
  };

  if (rating !== undefined) {
    attrs["erc8004.rating"] = rating;
  }

  if (agentAddress) {
    attrs["erc8004.agent_address"] = agentAddress;
  }

  return attrs;
}

/**
 * Create SDG brief attributes
 */
export function createSdgBriefAttributes(
  citationsFound: number,
  briefSections: number,
  escalated: boolean,
): Attributes {
  return {
    "sdg.citations_found": citationsFound,
    "sdg.brief_sections": briefSections,
    "sdg.escalated": escalated,
  };
}

/**
 * Create web search attributes
 */
export function createWebSearchAttributes(
  resultsCount: number,
  query?: string,
): Attributes {
  const attrs: Attributes = {
    "sdg.search_results_count": resultsCount,
  };

  if (query) {
    attrs["sdg.search_query"] = query;
  }

  return attrs;
}

/**
 * Extract and create attributes from tool result
 */
export function extractToolResultAttributes(
  toolName: string,
  result: unknown,
): Attributes {
  const attrs: Attributes = {};

  if (typeof result === "object" && result !== null) {
    const output = result as Record<string, unknown>;

    // x402 payment tools
    if (
      toolName === "paidStoreFile" ||
      toolName === "paidRetrieveFile" ||
      toolName === "X402ActionProvider_retry_http_request_with_x402"
    ) {
      const success = output.success === true || output.ok !== false;
      Object.assign(attrs, createX402Attributes(success));

      if (typeof output.amount_usdc === "string" || typeof output.amount_usdc === "number") {
        attrs["x402.usdc_amount"] = parseFloat(String(output.amount_usdc));
      }
    }

    // ERC-8004 reputation
    if (toolName === "postReputation") {
      const success = output.success === true;
      const rating = typeof output.rating === "number" ? output.rating : undefined;
      Object.assign(attrs, createReputationAttributes(success, rating));
    }

    // SDG compose brief
    if (toolName === "compose_action_brief") {
      const briefText = String(output.brief || output.output || "");
      const sections = countBriefSections(briefText);
      attrs["sdg.brief_sections"] = sections;
      attrs["sdg.brief_completed"] = true;
    }

    // Web search
    if (toolName === "web_search" && Array.isArray(output.results)) {
      Object.assign(attrs, createWebSearchAttributes(output.results.length));
    }

    // Citation extraction
    if (toolName === "extract_citations" && typeof output.count === "number") {
      attrs["sdg.citations_found"] = output.count;
    }
  }

  return attrs;
}

/**
 * Count SDG brief sections
 */
function countBriefSections(text: string): number {
  const sections = ["Findings", "Citations", "Limits", "Actors", "Verify"];
  return sections.filter((s) => text.toLowerCase().includes(s.toLowerCase())).length;
}

/**
 * Create agent completion attributes
 */
export function createCompletionAttributes(
  toolCallCount: number,
  durationMs: number,
  outputLength: number,
  tokenUsage?: { input: number; output: number },
  costUsd?: number,
): Attributes {
  const attrs: Attributes = {
    "agent.tool_call_count": toolCallCount,
    "agent.duration_ms": durationMs,
    "agent.output_length": outputLength,
  };

  if (tokenUsage) {
    attrs["agent.tokens.input"] = tokenUsage.input;
    attrs["agent.tokens.output"] = tokenUsage.output;
    attrs["agent.tokens.total"] = tokenUsage.input + tokenUsage.output;
  }

  if (costUsd !== undefined) {
    attrs["agent.cost_usd"] = costUsd;
  }

  return attrs;
}
