#!/usr/bin/env node
/**
 * @antiphon/mcp-server — ERC-8004 discovery, x402 v2 payments, Pinata IPFS staging.
 * Transport: stdio (Cursor, Claude Desktop, any MCP client)
 *
 * Env:
 *   Pinata / discovery: PINATA_JWT, PINATA_GATEWAY, BASE_RPC_URL,
 *                       ERC8004_IDENTITY_REGISTRY, ERC8004_REPUTATION_REGISTRY
 *   x402, Base Sepolia (USDC, Permit2): RACHAX402_PRIVATE_KEY (also signs reputation), X402_NETWORK=eip155:84532
 *   x402, Hedera Testnet (native HBAR, on only when both are set): HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY
 *     payee allowlist: AGENT_A_HEDERA_ACCOUNT_ID + AGENT_B_HEDERA_ACCOUNT_ID + PINATA_HEDERA_ACCOUNT_ID,
 *       or HEDERA_X402_ALLOWED_PAYEES. AGENT_A_HEDERA_ACCOUNT_ID must be set for hire_antiphon_agent to pay.
 *     limits (HBAR, default 5): HEDERA_X402_MAX_HBAR per payment, HEDERA_X402_TURN_BUDGET_HBAR per server run
 *   rail order when both can pay: X402_PREFERRED_RAIL=hedera (default) | base
 * Values come from the host's environment first, then mcp-server/.env.
 */

// Must stay first: loads .env before the modules below read it at import time (see load-env.ts).
import "./load-env.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerDiscoverTools } from "./tools/discover.js";
import { registerAnalyzeTools } from "./tools/analyze.js";
import { registerStorageTools } from "./tools/storage.js";
import { registerReputationTools } from "./tools/reputation.js";
import { registerInvokeTools } from "./tools/invoke.js";
import { registerPnlTools } from "./tools/pnl.js";
import { registerHireTools } from "./tools/hire.js";
import { formatPolicy, getPayer } from "./lib/x402.js";

// stdout carries the MCP protocol, so the payment policy goes to stderr (no secrets in it).
for (const line of formatPolicy(getPayer().policy())) console.error(`[antiphon-mcp] ${line}`);

const server = new McpServer({
  name: "antiphon",
  version: "0.2.0",
});

registerDiscoverTools(server);
registerAnalyzeTools(server);
registerStorageTools(server);
registerReputationTools(server);
registerInvokeTools(server);
registerPnlTools(server);
registerHireTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
