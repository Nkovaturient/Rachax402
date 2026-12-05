/**
 * route.ts — Rachax402 AgentKit API Route
 *
 * Uses streamText so tool execution events keep the HTTP connection alive,
 * preventing browser/Vercel timeouts during 2-3 min agent pipelines.
 *
 * Branches: AgentA (on-chain commerce) vs SDG agents (research + briefs).
 */

import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { applyHostedModel, createAgent } from "./create-agent";
import { getWebSearchTool } from "./providers/webSearchProvider";
import { getSdgToolkitTools } from "./providers/sdgToolkitProvider";
import { ModelMessage, streamText, stepCountIs } from "ai";
import { setPendingFile, clearPendingFile } from "./file-context";
import { createTurnWorkflowState } from "./workflow-state";
import { getSessionUser } from "@/lib/auth/get-session-user";
import { isSdgSlug } from "@/lib/data/registry";
import {
  getOrCreateConversation,
  loadModelMessages,
  persistUserMessage,
  persistAssistantMessage,
} from "@/lib/conversations";
import { persistTurnMetric } from "@/lib/observability/domain-metrics";
import { SessionCapture } from "@/lib/tracing/session-capture";
import { commitSession } from "@/lib/tracing/entire-client";
import { autoFallbackOrder, selectAutoModel } from "@/lib/models/auto";
import { catalogById, parseModelChoice, type HostedModelId } from "@/lib/models/catalog";
import {
  estimateMessages,
  estimateTokens,
  fitMessagesToWindow,
  reservedOutputFor,
} from "@/lib/models/context";
import {
  configuredFreeModelIds,
  errorText,
  isHostedModelConfigured,
  languageModelFor,
  statusOf,
} from "@/lib/models/provider";

export const maxDuration = 300;

export async function POST(req: Request) {
  return _handlePost(req);
}

async function _handlePost(req: Request) {
  try {
    const session = await getSessionUser();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const contentType = req.headers.get("content-type") || "";
    let userMessage = "";
    let conversationId: string | undefined;
    let agentSlug = "agenta";
    let requestedModel: unknown;
    let pendingFile: {
      base64: string;
      filename: string;
      mimeType: string;
      sizeBytes: number;
    } | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const textInput = (formData.get("message") as string) || "";
      const file = formData.get("file") as File | null;
      conversationId = (formData.get("conversationId") as string) || undefined;
      agentSlug = (formData.get("agentSlug") as string) || agentSlug;
      const modelField = formData.get("model");
      requestedModel = typeof modelField === "string" ? modelField : undefined;

      userMessage = textInput;

      if (file && file.size > 0) {
        const arrayBuffer = await file.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString("base64");
        const isCSV =
          file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv";
        const mimeType = file.type || "application/octet-stream";

        pendingFile = {
          base64,
          filename: file.name,
          mimeType,
          sizeBytes: file.size,
        };

        if (isSdgSlug(agentSlug)) {
          userMessage +=
            (userMessage ? "\n\n" : "") +
            `[File attached: "${file.name}" (${(file.size / 1024).toFixed(1)} KB, ${mimeType})]` +
            "\nPlease read this file. Call parse_uploaded_file with the filename above, then analyze its contents.";
        } else {
          userMessage +=
            (userMessage ? "\n\n" : "") +
            `[File attached: "${file.name}" (${(file.size / 1024).toFixed(1)} KB, ${mimeType})]` +
            (isCSV
              ? "\nPlease analyze this CSV file. Call stageCsvForAnalysis with the filename above."
              : "\nPlease store this file on IPFS. Call paidStoreFile with the filename above.");
        }
      }
    } else {
      const body = await req.json();
      userMessage = body.userMessage || body.message || "";
      conversationId = body.conversationId;
      agentSlug = body.agentSlug || agentSlug;
      requestedModel = body.model;
    }

    if (!userMessage.trim()) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const conversation = await getOrCreateConversation(
      session.dbUser.id,
      agentSlug,
      conversationId,
    );

    if (pendingFile) {
      setPendingFile(conversation.id, pendingFile);
    }

    const workflow = createTurnWorkflowState(agentSlug);

    await persistUserMessage(conversation.id, userMessage);

    const historyForModel: ModelMessage[] = await loadModelMessages(
      conversation.id,
    );

    const choice = parseModelChoice(requestedModel);
    if (!choice) {
      return NextResponse.json({ error: "Unknown model" }, { status: 400 });
    }

    const freeModels = configuredFreeModelIds();
    if (choice === "auto" && freeModels.length === 0) {
      return NextResponse.json(
        {
          error:
            "No free model is configured. Export GROQ_API_KEY and/or GEMINI_API_KEY.",
        },
        { status: 400 },
      );
    }
    if (choice !== "auto" && !isHostedModelConfigured(choice)) {
      return NextResponse.json(
        { error: `${catalogById(choice).apiKeyEnv} is not set` },
        { status: 400 },
      );
    }

    const preliminary =
      choice === "auto"
        ? selectAutoModel({
            userText: userMessage,
            estimatedInputTokens: estimateMessages(historyForModel),
            available: freeModels,
          })
        : choice;

    const agent = await createAgent({
      agentSlug,
      conversationId: conversation.id,
      workflow,
      hostedModelId: preliminary,
    });

    const inputTokens = estimateTokens(agent.system) + estimateMessages(historyForModel);
    const resolved =
      choice === "auto"
        ? selectAutoModel({
            userText: userMessage,
            estimatedInputTokens: inputTokens,
            available: freeModels,
          })
        : choice;
    applyHostedModel(agent, resolved);
    const chain: HostedModelId[] =
      choice === "auto" ? autoFallbackOrder(resolved, freeModels) : [resolved];
    const searchBudget = workflow.sdg;

    const tools = isSdgSlug(agentSlug)
      ? {
          ...agent.tools,
          ...getSdgToolkitTools({
            agentSlug,
            budget: searchBudget,
            conversationId: conversation.id,
          }),
        }
      : {
          ...agent.tools,
          ...getWebSearchTool({ agentSlug, budget: searchBudget }),
        };

    let assistantText = "";
    const collectedToolResults: { toolName: string; result: unknown }[] = [];

    // Initialize session capture for unified tracing
    const sessionCapture = new SessionCapture(
      agentSlug,
      conversation.id,
      agent.releaseId,
    );
    sessionCapture.startSession();

    const encoder = new TextEncoder();
    let controllerClosed = false;

    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const enqueue = (data: string) => {
          if (controllerClosed) return;
          try {
            controller.enqueue(encoder.encode(data));
          } catch {
            controllerClosed = true;
          }
        };

        const heartbeat = setInterval(() => enqueue("h:\n"), 4000);

        try {
          const t0 = Date.now();
          let emitted = false;
          let lastError = "The model request failed.";
          let skipKeyEnv: string | null = null;
          let delivered = false;

          const pushText = (text: string) => {
            assistantText += text;
            emitted = true;
            enqueue(`0:${JSON.stringify(text)}\n`);
          };

          let runOpen = false;
          const openRun = (modelId: string, label: string) => {
            enqueue(`r:${JSON.stringify({ phase: "start", modelId, label })}\n`);
            runOpen = true;
          };
          const closeRun = () => {
            if (!runOpen) return;
            enqueue(
              `r:${JSON.stringify({ phase: "end", durationMs: Date.now() - t0 })}\n`,
            );
            runOpen = false;
          };

          for (const id of chain) {
            if (controllerClosed || delivered) break;
            const entry = catalogById(id);
            if (skipKeyEnv && entry.apiKeyEnv === skipKeyEnv) continue;

            let retry = false;
            const failOrRetry = (err: unknown) => {
              lastError = errorText(err);
              const status = statusOf(err);
              if ((status === 401 || status === 403) && choice === "auto") {
                skipKeyEnv = entry.apiKeyEnv;
              }
              if (!emitted && choice === "auto") {
                retry = true;
                console.error(`[agent] ${id} failed: ${lastError}`);
                return;
              }
              sessionCapture.recordError(err instanceof Error ? err : lastError);
              pushText(`Error: ${lastError}`);
              delivered = true;
            };

            try {
              const messages = fitMessagesToWindow({
                system: agent.system,
                messages: historyForModel,
                contextWindow: entry.contextWindow,
                reservedOutputTokens: reservedOutputFor(id),
                modelLabel: entry.label,
              });
              console.log(`[agent] model ${id}`);
              openRun(entry.id, entry.label);
              const result = streamText({
                model: languageModelFor(id),
                system: agent.system,
                tools: tools as any,
                messages,
                stopWhen: stepCountIs(agent.maxSteps),
                experimental_telemetry: {
                  isEnabled: !!process.env.SENTRY_DSN,
                  functionId: agentSlug,
                  metadata: {
                    conversationId: conversation.id,
                    releaseId: agent.releaseId,
                    modelId: id,
                  },
                  recordInputs: false,
                  recordOutputs: false,
                },
              });

              for await (const part of (result as { fullStream: AsyncIterable<{ type: string }> }).fullStream) {
                if (controllerClosed) break;
                const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

                if (part.type === "text-delta") {
                  const td =
                    (part as { textDelta?: string; delta?: string; text?: string }).textDelta ??
                    (part as { delta?: string }).delta ??
                    (part as { text?: string }).text;
                  if (td) pushText(td);
                } else if (part.type === "tool-input-start") {
                  emitted = true;
                  const name = (part as { toolName?: string }).toolName ?? "tool";
                  console.log(`[AgentA +${elapsed}s] → tool: ${name}`);
                  enqueue(`b:${JSON.stringify({ toolName: name })}\n`);
                  sessionCapture.recordToolCall(name);
                } else if (part.type === "tool-call") {
                  emitted = true;
                  const name = (part as { toolName?: string }).toolName ?? "tool";
                  console.log(`[AgentA +${elapsed}s] ▶ tool-call: ${name}`);
                } else if (part.type === "tool-result") {
                  emitted = true;
                  const output =
                    (part as { output?: unknown; result?: unknown }).output ??
                    (part as { result?: unknown }).result;
                  const name = (part as { toolName?: string }).toolName ?? "tool";
                  const snippet =
                    typeof output === "string"
                  ? output.slice(0, 500)
                  : JSON.stringify(output).slice(0, 500);
                  console.log(`[AgentA +${elapsed}s] ← ${name}: ${snippet}`);
                  collectedToolResults.push({ toolName: name, result: output });
                  enqueue(`a:${JSON.stringify({ toolName: name, result: output })}\n`);
                  const toolDuration = Date.now() - t0;
                  sessionCapture.recordToolResult(name, output, toolDuration);
                } else if (part.type === "error") {
                  const error = (part as { error?: unknown }).error;
                  console.error(`[AgentA +${elapsed}s] error:`, error);
                  failOrRetry(error);
                  break;
                } else if (!["tool-input-delta", "source"].includes(part.type)) {
                  console.log(`[AgentA +${elapsed}s] ${part.type}`);
                }
              }
            } catch (err) {
              failOrRetry(err);
            }

            if (!retry) {
              closeRun();
              delivered = true;
              break;
            }
          }

          if (!delivered && !emitted) {
            sessionCapture.recordError(lastError);
            pushText(`Error: ${lastError}`);
            closeRun();
          }

          console.log(`[AgentA] stream done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

          const final = assistantText.trim();
          if (final) {
            await persistAssistantMessage(conversation.id, final);
          }

          // Complete session capture
          const capturedSession = await sessionCapture.completeSession(final);

          commitSession(capturedSession)
            .then((checkpoint) => {
              if (checkpoint.error) {
                console.warn("[entire] Session file not saved:", checkpoint.error);
              }
            })
            .catch((err) => console.error("[entire] Session save error:", err));

          persistTurnMetric({
            conversationId: conversation.id,
            agentSlug,
            releaseId: agent.releaseId,
            durationMs: Date.now() - t0,
            toolResults: collectedToolResults,
            assistantText: final,
            capturedSession, // Pass session for SessionLog persistence
          }).catch((err) => console.error("[domain-metrics] write failed:", err));
        } catch (err) {
          console.error("[AgentA] stream error:", err);
        } finally {
          clearInterval(heartbeat);
          clearPendingFile(conversation.id);
          if (!controllerClosed) {
            controllerClosed = true;
            controller.close();
          }
        }
      },
      cancel() {
        controllerClosed = true;
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "X-Conversation-Id": conversation.id,
      },
    });
  } catch (error) {
    Sentry.captureException(error);
    console.error("[AgentA] Route error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "AgentA encountered an error. Check Anthropic API key and CDP credentials.",
      },
      { status: 500 },
    );
  }
}
