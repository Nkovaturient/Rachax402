/**
 * session-capture.ts - Unified tracing layer for agent runs
 * Captures tool calls, reasoning, and metrics for both Sentry and Entire.io
 */

import * as Sentry from "@sentry/nextjs";

type Span = ReturnType<typeof Sentry.startInactiveSpan>;

export interface SessionEvent {
  type: "tool_call" | "tool_result" | "reasoning" | "error";
  timestamp: number;
  toolName?: string;
  input?: unknown;
  output?: unknown;
  durationMs?: number;
  sentrySpanId?: string;
}

export interface SessionMetrics {
  totalDurationMs: number;
  toolCallCount: number;
  tokenUsage?: { input: number; output: number };
  costUsd?: number;
}

export interface CapturedSession {
  sessionId: string;
  conversationId: string;
  agentSlug: string;
  releaseId: string;
  startedAt: Date;
  completedAt?: Date;
  events: SessionEvent[];
  metrics: SessionMetrics;
  entireCheckpointId?: string;
  sentryTraceId?: string;
}

interface ActiveToolSpan {
  span: Span;
  startTime: number;
  toolName: string;
}

export class SessionCapture {
  private session: CapturedSession;
  private rootSpan: Span | null = null;
  private activeToolSpans: Map<string, ActiveToolSpan> = new Map();
  private startTime: number;

  constructor(agentSlug: string, conversationId: string, releaseId: string) {
    this.startTime = Date.now();
    this.session = {
      sessionId: `${agentSlug}-${conversationId}-${Date.now()}`,
      conversationId,
      agentSlug,
      releaseId,
      startedAt: new Date(),
      events: [],
      metrics: {
        totalDurationMs: 0,
        toolCallCount: 0,
      },
    };
  }

  /**
   * Initialize session with Sentry root span
   */
  startSession(): void {
    this.rootSpan = Sentry.startInactiveSpan({
      op: "gen_ai.invoke_agent",
      name: `agent_run ${this.session.agentSlug}`,
      attributes: {
        "agent.slug": this.session.agentSlug,
        "conversation.id": this.session.conversationId,
        "release.id": this.session.releaseId,
      },
    });

    if (this.rootSpan) {
      this.session.sentryTraceId = this.rootSpan.spanContext().traceId;
    }
  }

  /**
   * Record tool call start with Sentry child span
   */
  recordToolCall(toolName: string, input?: unknown): void {
    const event: SessionEvent = {
      type: "tool_call",
      timestamp: Date.now(),
      toolName,
      input,
    };

    this.session.events.push(event);
    this.session.metrics.toolCallCount++;

    // Create child span for this tool
    if (this.rootSpan) {
      const toolSpan = Sentry.startInactiveSpan({
        op: "gen_ai.tool_call",
        name: toolName,
        attributes: {
          "gen_ai.tool.name": toolName,
        },
      });

      if (toolSpan) {
        event.sentrySpanId = toolSpan.spanContext().spanId;
        this.activeToolSpans.set(toolName, {
          span: toolSpan,
          startTime: Date.now(),
          toolName,
        });
      }
    }
  }

  /**
   * Record tool result and finalize span
   */
  recordToolResult(toolName: string, output: unknown, durationMs: number): void {
    const event: SessionEvent = {
      type: "tool_result",
      timestamp: Date.now(),
      toolName,
      output,
      durationMs,
    };

    this.session.events.push(event);

    // Finalize tool span with attributes
    const activeSpan = this.activeToolSpans.get(toolName);
    if (activeSpan) {
      const attributes = this.extractToolAttributes(toolName, output);
      activeSpan.span.setAttributes({
        "gen_ai.tool.duration_ms": durationMs,
        ...attributes,
      });
      activeSpan.span.end();
      this.activeToolSpans.delete(toolName);
    }
  }

  /**
   * Record LLM reasoning chunk (optional)
   */
  recordReasoning(text: string): void {
    this.session.events.push({
      type: "reasoning",
      timestamp: Date.now(),
      output: text,
    });
  }

  /**
   * Record error event
   */
  recordError(error: Error | string, toolName?: string): void {
    this.session.events.push({
      type: "error",
      timestamp: Date.now(),
      toolName,
      output: error instanceof Error ? error.message : error,
    });

    if (this.rootSpan) {
      Sentry.captureException(error instanceof Error ? error : new Error(error));
    }
  }

  /**
   * Complete session with final metrics and Sentry finalization
   */
  async completeSession(assistantText: string): Promise<CapturedSession> {
    this.session.completedAt = new Date();
    this.session.metrics.totalDurationMs = Date.now() - this.startTime;

    // Finalize root span
    if (this.rootSpan) {
      this.rootSpan.setAttributes({
        "agent.tool_call_count": this.session.metrics.toolCallCount,
        "agent.duration_ms": this.session.metrics.totalDurationMs,
        "agent.output_length": assistantText.length,
      });
      this.rootSpan.end();
    }

    return this.session;
  }

  /**
   * Get current session data
   */
  getSession(): CapturedSession {
    return this.session;
  }

  /**
   * Extract tool-specific attributes for Sentry spans
   */
  private extractToolAttributes(
    toolName: string,
    output: unknown,
  ): Record<string, string | number | boolean> {
    const attrs: Record<string, string | number | boolean> = {};

    if (typeof output === "object" && output !== null) {
      const result = output as Record<string, unknown>;

      // x402 payment attributes (AgentA)
      if (
        toolName === "paidStoreFile" ||
        toolName === "paidRetrieveFile" ||
        toolName === "X402ActionProvider_retry_http_request_with_x402"
      ) {
        attrs["x402.payment_success"] = result.success === true || result.ok !== false;
        if (typeof result.amount_usdc === "string" || typeof result.amount_usdc === "number") {
          attrs["x402.usdc_amount"] = parseFloat(String(result.amount_usdc));
        }
      }

      // ERC-8004 reputation attributes (AgentA)
      if (toolName === "postReputation") {
        attrs["erc8004.reputation_posted"] = result.success === true;
        if (typeof result.rating === "number") {
          attrs["erc8004.rating"] = result.rating;
        }
      }

      // SDG brief attributes
      if (toolName === "compose_action_brief") {
        attrs["sdg.brief_completed"] = true;
        const briefText = String(result.brief || result.output || "");
        attrs["sdg.brief_sections"] = this.countBriefSections(briefText);
      }

      // Web search attributes (SDG)
      if (toolName === "web_search") {
        if (Array.isArray(result.results)) {
          attrs["sdg.search_results_count"] = result.results.length;
        }
      }
    }

    return attrs;
  }

  /**
   * Count SDG brief sections
   */
  private countBriefSections(text: string): number {
    const sections = ["Findings", "Citations", "Limits", "Actors", "Verify"];
    return sections.filter((s) => text.toLowerCase().includes(s.toLowerCase())).length;
  }

  /**
   * Set token usage metrics
   */
  setTokenUsage(input: number, output: number): void {
    this.session.metrics.tokenUsage = { input, output };
  }

  /**
   * Set cost metrics
   */
  setCost(costUsd: number): void {
    this.session.metrics.costUsd = costUsd;
  }
}

/**
 * Wrapper function for route handlers
 */
export async function withSessionCapture<T>(
  config: {
    agentSlug: string;
    conversationId: string;
    releaseId: string;
  },
  handler: (capture: SessionCapture) => Promise<T>,
): Promise<T> {
  const capture = new SessionCapture(
    config.agentSlug,
    config.conversationId,
    config.releaseId,
  );

  capture.startSession();

  try {
    return await handler(capture);
  } catch (error) {
    capture.recordError(error instanceof Error ? error : String(error));
    throw error;
  }
}
