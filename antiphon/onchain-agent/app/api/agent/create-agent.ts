/**
 * create-agent.ts — Rachax402 Agent Orchestrator
 *
 * AgentA: autonomous on-chain services via AgentKit + ERC-8004 + x402 + Storacha.
 * SDG agents: research-only, shared SDG toolkit, no blockchain coupling.
 */

import { anthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import { getVercelAITools } from "@coinbase/agentkit-vercel-ai-sdk";
import { jsonSchema } from "ai";
import { prepareAgentkitAndWalletProvider } from "./prepare-agentkit";
import { isHederaNetwork, normalizeCdpNetworkId } from "./network-config";
import { discoveryRegistries, getERC8004Tools } from "./providers/erc8004Provider";
import { getHederaStatusTools } from "./providers/hederaStatusProvider";
import { getPinataTools } from "./providers/pinataProvider";
import { getSdgToolkitTools } from "./providers/sdgToolkitProvider";
import { getSystemPromptBlock, isSdgSlug } from "@/lib/data/registry";
import { getAgentaBasePrompt } from "./system-prompts/agenta";
import { resolveRequestNetworkId } from "@/lib/network/active-network";
import {
  getHederaContracts,
  getHederaNetwork,
  getHederaOperatorConfig,
} from "@/lib/hedera/client";
import { getSdgBasePrompt } from "./system-prompts/sdg-base";
import { resolveRelease, updatePromptHash } from "@/lib/agent/release";
import { resetTurnWorkflowState, type TurnWorkflowState } from "./workflow-state";
import type { HostedModelId } from "@/lib/models/catalog";
import { languageModelFor } from "@/lib/models/provider";

/**
 * Converts AgentKit tools from AI SDK v4 format (`parameters`) to v5 format (`inputSchema`).
 *
 * getVercelAITools() returns tools built against AI SDK v4 where schemas live in `parameters`
 * (a plain JSON Schema object). AI SDK v5's Anthropic provider reads only `inputSchema`,
 * so tools without it produce `input_schema.type: Field required` from the Anthropic API.
 *
 * We also fix any broken `type` field (e.g. "None" or "undefined") to "object".
 * For ERC20ActionProvider_get_balance: remove `address` from schema so the default (Smart Wallet) is used.
 */
function sanitizeAgentKitTools(
  rawTools: Record<string, unknown>
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [name, rawTool] of Object.entries(rawTools)) {
    const t = rawTool as Record<string, unknown>;

    // Only process v4-format tools that have `parameters` but no `inputSchema`
    if (!("parameters" in t) || "inputSchema" in t) {
      sanitized[name] = rawTool;
      continue;
    }

    const params = t.parameters as Record<string, unknown> | undefined | null;
    const paramType = params && typeof params === "object" ? params.type : undefined;
    const needsFix = typeof paramType !== "string" || paramType !== "object";

    let base = typeof params === "object" && params !== null ? { ...params } : {};
    if (needsFix) {
      console.log(`[AgentKit schema fix] ${name}: replaced parameters.type="${String(paramType)}" → "object"`);
    }

    if (name === "ERC20ActionProvider_get_balance") {
      const props = (base.properties as Record<string, unknown>) || {};
      delete props.address;
      base = { ...base, properties: props };
      const required = Array.isArray(base.required) ? base.required.filter((r: unknown) => r !== "address") : base.required;
      if (required) base = { ...base, required };
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    sanitized[name] = { ...t, inputSchema: jsonSchema({ ...base, type: "object" } as any) };
  }

  return sanitized;
}

type Agent = {
  tools: Record<string, unknown>;
  system: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: any;
  maxSteps: number;
  releaseId: string;
  hostedModelId?: HostedModelId;
  /** The turn state the tools were built with; reset on every cache hit. */
  workflow?: TurnWorkflowState;
};

export function applyHostedModel(agent: Agent, hostedModelId: HostedModelId): Agent {
  if (agent.hostedModelId === hostedModelId) return agent;
  agent.model = languageModelFor(hostedModelId);
  agent.hostedModelId = hostedModelId;
  return agent;
}

export const agentCache = new Map<string, Agent>();

export function invalidateAgentCache(agentSlug: string) {
  for (const key of [...agentCache.keys()]) {
    if (key === agentSlug || key.startsWith(`${agentSlug}:`)) {
      agentCache.delete(key);
    }
  }
}

/** DeepSeek API model id (sent on the wire). */
const DEEPSEEK_CHAT_MODEL = "deepseek-chat";

/**
 * @ai-sdk/openai treats any model id outside gpt-3/gpt-4/chatgpt-4o/gpt-5-chat as a
 * "reasoning" model and maps system → role "developer". DeepSeek only accepts "system".
 * Using gpt-4 here selects system mode; the custom fetch rewrites model to DeepSeek.
 */
const DEEPSEEK_OPENAI_COMPAT_MODEL_ID = "gpt-4";

function createDeepSeekProvider() {
  return createOpenAI({
    apiKey: process.env.DEEPSEEK_API_KEY,
    baseURL: "https://api.deepseek.com/v1",
    name: "deepseek",
    fetch: async (input, init) => {
      if (init?.body && typeof init.body === "string") {
        try {
          const body = JSON.parse(init.body) as {
            model?: string;
            messages?: Array<{ role?: string }>;
          };
          let patched = false;

          if (body.model === DEEPSEEK_OPENAI_COMPAT_MODEL_ID) {
            body.model = DEEPSEEK_CHAT_MODEL;
            patched = true;
          }

          if (body.messages?.some((m) => m.role === "developer")) {
            body.messages = body.messages.map((m) =>
              m.role === "developer" ? { ...m, role: "system" } : m,
            );
            patched = true;
          }

          if (patched) {
            init = { ...init, body: JSON.stringify(body) };
          }
        } catch {
          // non-JSON body — pass through
        }
      }
      return fetch(input, init);
    },
  });
}

async function createAgentaAgent(
  releaseId: string,
  modelId: string,
  options?: {
    conversationId?: string;
    workflow?: TurnWorkflowState;
    networkId?: string;
    hostedModelId?: HostedModelId;
  },
): Promise<Agent> {
  const hostedModelId = options?.hostedModelId;
  if (!hostedModelId && !process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY required in .env");
  }

  const model = hostedModelId
    ? languageModelFor(hostedModelId)
    : anthropic(modelId || "claude-sonnet-4-6");

  const requestedNetwork = options?.networkId || normalizeCdpNetworkId();
  if (isHederaNetwork(requestedNetwork)) {
    const hederaNet = getHederaNetwork(requestedNetwork);
    const contracts = getHederaContracts(hederaNet);
    const operator = getHederaOperatorConfig();
    const system = getAgentaBasePrompt({
      cdpNetworkId: requestedNetwork,
      smartWalletAddress: operator.accountId,
      erc8004Identity: contracts.identityRegistry,
      erc8004Reputation: contracts.reputationRegistry,
      hcsTopicId: operator.topicId,
    });
    const overlay = getSystemPromptBlock("agenta");
    const fullSystem = overlay ? `${system}\n\n${overlay}` : system;
    await updatePromptHash(releaseId, fullSystem);

    return {
      model,
      system: fullSystem,
      tools: {
        ...getERC8004Tools(requestedNetwork, { workflow: options?.workflow }),
        ...getPinataTools(undefined, {
          conversationId: options?.conversationId,
          workflow: options?.workflow,
          hederaNetwork: hederaNet,
        }),
        ...getHederaStatusTools(requestedNetwork),
      },
      maxSteps: 15,
      releaseId,
      hostedModelId,
      workflow: options?.workflow,
    };
  }

  const { agentkit, walletProvider } = await prepareAgentkitAndWalletProvider(
    requestedNetwork,
  );
  const smartWalletAddress = walletProvider.getAddress();
  const registries = discoveryRegistries(requestedNetwork);

  const system = getAgentaBasePrompt({
    cdpNetworkId: requestedNetwork,
    smartWalletAddress,
    erc8004Identity: registries.identity,
    erc8004Reputation: registries.reputation,
  });

  const overlay = getSystemPromptBlock("agenta");
  const fullSystem = overlay ? `${system}\n\n${overlay}` : system;

  await updatePromptHash(releaseId, fullSystem);

  const rawAgentKitTools = getVercelAITools(agentkit);

  console.log("[AgentKit tools] Before sanitizing:");
  for (const [name, t] of Object.entries(rawAgentKitTools)) {
    const paramType = (t as any)?.parameters?.type;
    if (paramType !== "object" && paramType !== undefined) {
      console.log(`  ⚠ ${name}: parameters.type = "${paramType}"`);
    }
  }

  const agentKitTools = sanitizeAgentKitTools(rawAgentKitTools);
  const erc8004Tools = getERC8004Tools(requestedNetwork, {
    walletProvider,
    workflow: options?.workflow,
  });
  const pinataTools = getPinataTools(walletProvider, {
    conversationId: options?.conversationId,
    workflow: options?.workflow,
  });

  const tools = {
    ...agentKitTools,
    ...erc8004Tools,
    ...pinataTools,
  };

  return {
    model,
    system: fullSystem,
    tools,
    maxSteps: 15,
    releaseId,
    hostedModelId,
    workflow: options?.workflow,
  };
}

async function createSdgAgent(
  slug: string,
  releaseId: string,
  modelId: string,
  options?: { conversationId?: string; hostedModelId?: HostedModelId },
): Promise<Agent> {
  const hostedModelId = options?.hostedModelId;
  if (!hostedModelId && !process.env.DEEPSEEK_API_KEY) {
    throw new Error("DEEPSEEK_API_KEY required in .env");
  }

  const basePrompt = getSdgBasePrompt();
  const overlay = getSystemPromptBlock(slug);
  const fullSystem = overlay ? `${basePrompt}\n\n${overlay}` : basePrompt;

  await updatePromptHash(releaseId, fullSystem);

  const tools = getSdgToolkitTools({
    agentSlug: slug,
    conversationId: options?.conversationId,
  });

  const resolvedModel = modelId || DEEPSEEK_CHAT_MODEL;
  const model = hostedModelId
    ? languageModelFor(hostedModelId)
    : createDeepSeekProvider().chat(
        resolvedModel === DEEPSEEK_CHAT_MODEL
          ? DEEPSEEK_OPENAI_COMPAT_MODEL_ID
          : resolvedModel,
      );

  return {
    model,
    system: fullSystem,
    tools,
    maxSteps: 12,
    releaseId,
    hostedModelId,
  };
}

export async function createAgent(options?: {
  agentSlug?: string;
  conversationId?: string;
  workflow?: TurnWorkflowState;
  hostedModelId?: HostedModelId;
}): Promise<Agent> {
  const slug = options?.agentSlug ?? "agenta";
  const networkId = isSdgSlug(slug) ? "sdg" : await resolveRequestNetworkId();
  const cacheKey = `${slug}:${networkId}:${options?.conversationId ?? "default"}`;
  const cached = agentCache.get(cacheKey);
  if (cached) {
    if (cached.workflow) resetTurnWorkflowState(cached.workflow);
    if (options?.hostedModelId) applyHostedModel(cached, options.hostedModelId);
    return cached;
  }

  const release = await resolveRelease(slug);

  let agent: Agent;

  if (isSdgSlug(slug)) {
    agent = await createSdgAgent(slug, release.id, release.modelId, {
      conversationId: options?.conversationId,
      hostedModelId: options?.hostedModelId,
    });
  } else {
    agent = await createAgentaAgent(release.id, release.modelId, {
      conversationId: options?.conversationId,
      workflow: options?.workflow,
      networkId,
      hostedModelId: options?.hostedModelId,
    });
  }

  agentCache.set(cacheKey, agent);
  return agent;
}
