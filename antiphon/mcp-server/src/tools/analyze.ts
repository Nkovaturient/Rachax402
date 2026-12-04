import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { pinFileToPinata } from "../lib/pinata.js";
import { paidFetch, paymentSummary } from "../lib/x402.js";
import { isRecord, paidFailure, readPaidBody, toolError, toolText } from "../lib/paid-tool.js";

export function registerAnalyzeTools(server: McpServer) {
  server.tool(
    "stage_csv",
    "Upload a CSV file to Pinata IPFS for FREE to get an inputCID. Required before analyze_csv.",
    {
      base64CsvData: z.string().describe("Base64-encoded CSV content"),
      filename: z.string().describe("Original filename e.g. 'sales-data.csv'"),
    },
    async ({ base64CsvData, filename }) => {
      try {
        const buffer = Buffer.from(base64CsvData, "base64");
        const { cid, url } = await pinFileToPinata(buffer, filename, "text/csv");

        return toolText(
          JSON.stringify({
            inputCID: cid,
            filename,
            sizeBytes: buffer.length,
            ipfsUrl: url,
          }),
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`Pinata staging failed: ${msg}`);
      }
    }
  );

  server.tool(
    "analyze_csv",
    "Pay the DataAnalyzer service via x402 (native HBAR on Hedera Testnet or USDC on Base Sepolia) and submit a CSV for statistical analysis. Requires an inputCID from stage_csv and the endpoint URL from discover_service. Returns resultCID with analysis stats and insights, plus a payment receipt (settlement transaction and explorer link).",
    {
      endpoint: z.string().describe("DataAnalyzer /analyze endpoint URL from discover_service"),
      inputCID: z.string().describe("IPFS CID of the staged CSV from stage_csv"),
      requirements: z.string().default("statistical analysis").describe("Analysis focus area"),
    },
    async ({ endpoint, inputCID, requirements }) => {
      try {
        const out = await paidFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ inputCID, requirements }),
        });
        if (!out.ok) return paidFailure("Analysis request failed", out);

        const data = await readPaidBody(out.response);
        return toolText(JSON.stringify({ ...(isRecord(data) ? data : { data }), payment: paymentSummary(out) }, null, 2));
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`analyze_csv failed: ${msg}`);
      }
    }
  );
}
