/**
 * `createAgent` caches the agent per conversation, so its tools keep the workflow object from
 * the conversation's first turn. Resetting that object in place is what scopes the turn guards.
 *
 * Run: npm test
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createTurnWorkflowState, resetTurnWorkflowState } from "@/app/api/agent/workflow-state";

describe("resetTurnWorkflowState", () => {
  it("clears this turn's guards and spend without replacing the objects tools hold", () => {
    const state = createTurnWorkflowState("agenta");
    const heldAgenta = state.agenta;
    const heldSdg = state.sdg;

    state.agenta.discovered = true;
    state.agenta.paidTaskSucceeded = true;
    state.agenta.checkCanRatePassed = true;
    state.agenta.hederaSpentTinybars = 250_000_000;
    state.sdg.searchCount = 4;

    resetTurnWorkflowState(state);

    assert.deepEqual(state, createTurnWorkflowState("agenta"));
    assert.equal(state.agenta, heldAgenta);
    assert.equal(state.sdg, heldSdg);
  });

  it("keeps the agent slug", () => {
    const state = createTurnWorkflowState("agenta");
    resetTurnWorkflowState(state);
    assert.equal(state.agentSlug, "agenta");
  });
});
