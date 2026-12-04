/**
 * Shared shaping for the paid tools (analyze_csv, store_file, retrieve_file, invoke_x402_route):
 * one receipt shape on success, one plain sentence on refusal or failure.
 */

import { describeFailure, type FailedOutcome } from "./x402.js";

export type ToolText = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

export const toolText = (text: string): ToolText => ({ content: [{ type: "text", text }] });

export const toolError = (text: string): ToolText => ({ content: [{ type: "text", text }], isError: true });

/** `Analysis request failed (402): Payment refused, nothing was spent. Hedera guard: ...` */
export function paidFailure(label: string, outcome: FailedOutcome): ToolText {
  const where = outcome.status ? ` (${outcome.status})` : "";
  return toolError(`${label}${where}: ${describeFailure(outcome)}`);
}

/** The service's JSON, or its text when it is not JSON. Never throws, so a paid response is not lost to a parse error. */
export async function readPaidBody(response: Response): Promise<unknown> {
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    return raw.slice(0, 2000);
  }
}

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
