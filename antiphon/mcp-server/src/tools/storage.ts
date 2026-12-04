import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { paidFetch, paymentSummary } from "../lib/x402.js";
import { ipfsGatewayUrl } from "../lib/pinata.js";
import { isRecord, paidFailure, readPaidBody, toolError, toolText } from "../lib/paid-tool.js";

export function registerStorageTools(server: McpServer) {
  server.tool(
    "store_file",
    "Pay AgentB IPFS storage via x402 (native HBAR on Hedera Testnet or USDC on Base Sepolia) and upload a file. Requires endpoint from discover_service('store'). Returns the CID plus a payment receipt (settlement transaction and explorer link).",
    {
      base64Data: z.string().describe("Base64-encoded file content"),
      filename: z.string().describe("Original filename with extension e.g. 'report.pdf'"),
      mimeType: z.string().default("application/octet-stream").describe("MIME type of the file"),
      endpoint: z.string().describe("IPFS /upload endpoint URL from discover_service"),
    },
    async ({ base64Data, filename, mimeType, endpoint }) => {
      try {
        const buffer = Buffer.from(base64Data, "base64");
        const file = new File([buffer], filename, { type: mimeType });
        const formData = new FormData();
        formData.append("file", file);

        const out = await paidFetch(endpoint, {
          method: "POST",
          body: formData,
        });
        if (!out.ok) return paidFailure("Upload failed", out);

        const result = await readPaidBody(out.response);
        const body = isRecord(result) ? result : {};
        const nested = isRecord(body.data) ? body.data : {};
        const cid = nested.cid ?? body.cid ?? "unknown";

        return toolText(
          JSON.stringify({
            success: true, cid, filename,
            sizeBytes: buffer.length,
            ipfsUrl: ipfsGatewayUrl(String(cid)),
            payment: paymentSummary(out),
          }),
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`store_file failed: ${msg}`);
      }
    }
  );

  server.tool(
    "retrieve_file",
    "Pay AgentB IPFS storage via x402 (native HBAR on Hedera Testnet or USDC on Base Sepolia) and retrieve a file by CID. Returns file metadata plus a payment receipt (settlement transaction and explorer link).",
    {
      cid: z.string().describe("IPFS CID of the file to retrieve"),
      endpoint: z.string().describe("IPFS /retrieve endpoint URL from discover_service"),
    },
    async ({ cid, endpoint }) => {
      try {
        const url = `${endpoint}?cid=${encodeURIComponent(cid)}`;
        const out = await paidFetch(url, { method: "GET" });
        if (!out.ok) return paidFailure("Retrieve failed", out);

        const res = out.response;
        const contentType = res.headers.get("content-type") || "application/octet-stream";
        const returnedCid = res.headers.get("X-CID") || cid;
        const arrayBuffer = await res.arrayBuffer();
        const sizeKb = (arrayBuffer.byteLength / 1024).toFixed(1);

        return toolText(
          JSON.stringify({
            success: true,
            cid: returnedCid,
            contentType,
            sizeBytes: arrayBuffer.byteLength,
            ipfsUrl: ipfsGatewayUrl(returnedCid),
            note: `Retrieved ${sizeKb}KB. Access via IPFS gateway URL.`,
            payment: paymentSummary(out),
          }),
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return toolError(`retrieve_file failed: ${msg}`);
      }
    }
  );
}
