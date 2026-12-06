import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { AGENTA_SERVICE_URL } from "../lib/services.js";
import { toolError, toolText } from "../lib/paid-tool.js";

const PNL_URL = `${AGENTA_SERVICE_URL}/api/v1/pnl`;

export function registerPnlTools(server: McpServer) {
  server.tool(
    "get_agent_pnl",
    `Read AgentA's live, on-chain revenue/cost P&L for free (GET ${PNL_URL}, no payment). ` +
      "Returns net P&L, total revenue, total spend, and the HCS audit topic those numbers come from. " +
      "Call this before hire_antiphon_agent to decide whether hiring AgentA is worth it.",
    {},
    async () => {
      try {
        const res = await fetch(PNL_URL, { signal: AbortSignal.timeout(15_000) });
        const text = await res.text();
        if (!res.ok) return toolError(`get_agent_pnl failed (${res.status}): ${text.slice(0, 500)}`);
        return toolText(text);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`get_agent_pnl failed: ${msg}`);
      }
    },
  );
}
