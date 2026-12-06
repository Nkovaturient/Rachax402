import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { AGENTA_SERVICE_URL } from "../lib/services.js";
import { paidFetch, paymentSummary } from "../lib/x402.js";
import { isRecord, paidFailure, readPaidBody, toolError, toolText } from "../lib/paid-tool.js";

const HIRE_URL = `${AGENTA_SERVICE_URL}/api/v1/hire`;

export function registerHireTools(server: McpServer) {
  server.tool(
    "hire_antiphon_agent",
    `Hire AgentA for one on-demand briefing job: pays ${HIRE_URL} via x402 (native HBAR on Hedera ` +
      "Testnet, settled by Blocky402) and returns AgentA's job result plus a payment receipt " +
      "(settlement transaction and HashScan link). payTo is AgentA's own account, disclosed in the live " +
      "402 response, so this is real external revenue for AgentA, not a self-payment. Requires " +
      "AGENT_A_HEDERA_ACCOUNT_ID (or HEDERA_X402_ALLOWED_PAYEES) to include AgentA's account — see README. " +
      "Call get_agent_pnl first to see whether AgentA is worth hiring; a refusal says which guard stopped " +
      "it and that nothing was spent.",
    {
      task: z.string().default("Hired via MCP").describe("What you are hiring AgentA for, e.g. 'market/data briefing'"),
    },
    async ({ task }) => {
      try {
        const out = await paidFetch(HIRE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ task }),
        });
        if (!out.ok) return paidFailure("hire_antiphon_agent failed", out);

        const data = await readPaidBody(out.response);
        return toolText(
          JSON.stringify({ ...(isRecord(data) ? data : { data }), payment: paymentSummary(out) }, null, 2),
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`hire_antiphon_agent failed: ${msg}`);
      }
    },
  );
}
