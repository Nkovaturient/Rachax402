/**
 * Per-request workflow guards for AgentA and SDG tool loops.
 */

export type AgentaWorkflowState = {
  discovered: boolean;
  paidTaskSucceeded: boolean;
  checkCanRatePassed: boolean;
  /** Tinybars AgentA has committed to x402 payments on Hedera this turn (1 HBAR = 1e8). */
  hederaSpentTinybars: number;
};

export type SdgWorkflowState = {
  searchCount: number;
};

export type TurnWorkflowState = {
  agentSlug: string;
  agenta: AgentaWorkflowState;
  sdg: SdgWorkflowState;
};

export function createTurnWorkflowState(agentSlug: string): TurnWorkflowState {
  return {
    agentSlug,
    agenta: {
      discovered: false,
      paidTaskSucceeded: false,
      checkCanRatePassed: false,
      hederaSpentTinybars: 0,
    },
    sdg: { searchCount: 0 },
  };
}

/**
 * Starts a new turn on a state object the tools already hold. `createAgent` caches the agent
 * per conversation, so its tools keep the workflow object from the conversation's first turn;
 * resetting that object in place is what makes "this turn" guards (paid before rating, the
 * Hedera spend budget) mean this turn.
 */
export function resetTurnWorkflowState(state: TurnWorkflowState): void {
  const fresh = createTurnWorkflowState(state.agentSlug);
  Object.assign(state.agenta, fresh.agenta);
  Object.assign(state.sdg, fresh.sdg);
}

export const PAID_X402_TOOLS = new Set([
  "paidStoreFile",
  "paidRetrieveFile",
  "invokeX402Route",
  "X402ActionProvider_retry_http_request_with_x402",
  "X402ActionProvider_make_http_request_with_x402",
  "request_onchain_service",
]);
