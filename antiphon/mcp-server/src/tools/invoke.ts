import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { paidFetch, paymentSummary } from "../lib/x402.js";
import { paidFailure, readPaidBody, toolError, toolText } from "../lib/paid-tool.js";

export function registerInvokeTools(server: McpServer) {
  server.tool(
    "invoke_x402_route",
    "Invoke a JSON x402 route (GET/POST), paying with native HBAR on Hedera Testnet or USDC on Base Sepolia. Call discover_service first. For multipart/binary use store_file or retrieve_file. Returns the service's data plus a payment receipt (settlement transaction and explorer link); a refused payment says which guard stopped it and that nothing was spent.",
    {
      endpoint: z.string().describe("Full endpoint URL from discover_service"),
      method: z.enum(["GET", "POST"]).default("POST"),
      body: z.record(z.string(), z.unknown()).optional().describe("JSON body for POST requests"),
    },
    async ({ endpoint, method, body }) => {
      try {
        const out = await paidFetch(endpoint, {
          method,
          headers: method === "POST" ? { "Content-Type": "application/json" } : undefined,
          body: method === "POST" && body ? JSON.stringify(body) : undefined,
        });
        if (!out.ok) return paidFailure("x402 request failed", out);

        const data = await readPaidBody(out.response);
        return toolText(JSON.stringify({ success: true, data, payment: paymentSummary(out) }));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`invoke_x402_route failed: ${msg}`);
      }
    },
  );
}
