# Antiphon — Onchain Agent

[![Live](https://img.shields.io/badge/Live-antiphon--sdg.vercel.app-7c3aed?style=flat-square)](https://antiphon-sdg.vercel.app/) [![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/) [![AgentKit](https://img.shields.io/badge/AgentKit-CDP-0052FF?logo=coinbase)](https://docs.cdp.coinbase.com/agentkit/) [![x402](https://img.shields.io/badge/x402-payments-10b981)](https://www.x402.org/) [![Base](https://img.shields.io/badge/Base-Sepolia-0052FF)](https://docs.base.org/) [![Pinata](https://img.shields.io/badge/Pinata-IPFS-6C5CE7)](https://docs.pinata.cloud/)

> Part of [Rachax402](https://github.com/Nkovaturient/Rachax402). **AgentA** (on-chain commerce) + **17 SDG agents** (research briefs) in one Next.js app.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        LLM Hosts                                │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐    │
│  │ Next.js UI   │  │ Cursor /     │  │ Any MCP-compatible │    │
│  │ (this app)   │  │ Claude Desktop│  │ app                │    │
│  └──────┬───────┘  └──────┬───────┘  └────────┬───────────┘    │
│         │                 │                    │                │
│         ▼                 └────────┬───────────┘                │
│  ┌──────────────┐          ┌──────▼──────────┐                  │
│  │ AgentA:      │          │ @rachax402/     │                  │
│  │ AgentKit +   │          │ mcp-server      │                  │
│  │ ERC-8004 +   │          │ (stdio)         │                  │
│  │ x402 +       │          │ 8 tools         │                  │
│  │ Pinata       │          └──────┬──────────┘                  │
│  ├──────────────┤                 │                             │
│  │ SDG agents:  │                 │                             │
│  │ sdg-01…17    │                 │                             │
│  │ Research +   │                 │                             │
│  │ action briefs│                 │                             │
│  └──────┬───────┘                 │                             │
│         │                         │                             │
└─────────┼─────────────────────────┼─────────────────────────────┘
          │                         │
          ▼                         ▼
┌─────────────────────────────────────────────────────────────────┐
│                   On-Chain (Base Sepolia)                        │
│  ERC-8004 IdentityRegistry   0x1352abA587fF...                  │
│  ERC-8004 ReputationRegistry 0x3FdD300147...                    │
└─────────────────────────────────────────────────────────────────┘
          │  AgentA only: discoverAgents() → agentCard CID → IPFS → endpoint
          ▼
┌─────────────────────────────────────────────────────────────────┐
│               Railway Services (x402-gated)                     │
│  DataAnalyzer    POST /analyze   $0.01 USDC  0xEAB418...       │
│  IpfsStorage     POST /upload    $0.10 USDC  0x9D48b6...       │
│  (Pinata)        GET  /retrieve  $0.005 USDC                    │
└─────────────────────────────────────────────────────────────────┘
```

## Products

| Product | Route | Stack | User outcome |
|---------|-------|-------|-------------|
| **AgentA** | `/agent/agenta` | AgentKit + ERC-8004 + x402 + Pinata | Discover → pay → verify on-chain services |
| **SDG agents** | `/agent/sdg-01`…`/agent/sdg-17` | SDG toolkit (5 tools): lookup, search, CSV, brief, escalate | Grounded evidence → analysis → action brief → human executes |

SDG agents never receive on-chain tools or protocol copy. Each is a lightweight persona overlay on a shared research toolkit.

## Demo network switch

Header control → cookie `antiphon-network` → AgentA tools. Env `NETWORK_ID` applies only when the cookie is missing.

| Selection | What runs |
|---|---|
| Base Sepolia / Base | CDP smart wallet, ERC-8004 on that chain, Permit2 x402 |
| Hedera Testnet | AgentA pays native HBAR over x402 (capped, allowlisted), reads its Mirror Node account and the HCS topic `0.0.11713126`. Registries and the treasury Guard are deployed but no services are registered yet (give AgentA the service URL), and reputation is not wired. No Permit2 |
| Hedera Mainnet | Disabled until `NEXT_PUBLIC_HEDERA_MAINNET_READY=true` |

```bash
cd antiphon/onchain-agent && npm run dev
# /agent/agenta → Hedera Testnet → "read the HCS audit topic"
```

## Agentic Services Workflow (AgentA only)

**CSV analyze**
```
User uploads CSV → discoverService('analyze') → stageCsvForAnalysis(filename)
→ X402 POST /analyze → 402 → sign EIP-712 → paid → resultCID + stats
→ checkCanRate → postReputation
```

**File store**
```
User uploads file → discoverService('store') → paidStoreFile(filename, endpoint)
→ X402 POST /upload → paid → CID
```

**File retrieve**
```
User types CID → discoverService('retrieve') → paidRetrieveFile(cid, endpoint)
→ X402 GET /retrieve → paid → file
```

File bytes are stored per-conversation server-side (`file-context.ts`). Tools receive only `filename` — no base64 in LLM output.

In local dev (`npm run dev`), discovery routes paid calls to `localhost:8000` (storage) and `localhost:8001` (analyzer) instead of Railway URLs. Override with `LOCAL_STORAGE_URL` / `LOCAL_ANALYZER_URL`.

## Getting Started

### Prerequisites

| Key | Source |
|-----|--------|
| `ANTHROPIC_API_KEY` | [Anthropic Console](https://console.anthropic.com/) — explicit Claude option only; Auto uses the free models |
| `GROQ_API_KEY` and/or `GEMINI_API_KEY` | Free session model selector (no deposit). Optional `GROQ_BASE_URL`, `GEMINI_BASE_URL` |
| `CDP_API_KEY_NAME` + `CDP_API_KEY_PRIVATE_KEY` | [CDP Portal](https://portal.cdp.coinbase.com/) |
| `PINATA_JWT` + `PINATA_GATEWAY` | [Pinata](https://app.pinata.cloud/) — free staging (`pinFileToIPFS` + `pinJSONToIPFS` scopes) |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | [Supabase Dashboard](https://supabase.com/dashboard) → Project Settings → API |
| `DATABASE_URL` + `DIRECT_URL` | Supabase → Project Settings → Database (pooler + direct) |
| `TAVILY_API_KEY` | [Tavily](https://tavily.com/) — powers SDG agent `search_verified_evidence` |

The composer defaults to Auto. The choice is `sessionStorage` key `antiphon-model` and is sent as `model`. Claude is listed only when `ANTHROPIC_API_KEY` is set. Auto returns 400 if neither free key is set.

### Auth & Database (Supabase + Prisma)

1. Create a Supabase project and enable **Email (magic link)** and **Google** under Authentication → Providers.
2. Set **Site URL** to `http://localhost:3000` (and your production URL). Add redirect URL: `http://localhost:3000/auth/callback`.
3. Copy API keys and Postgres connection strings into `.env` (see `.env.example`).
4. Push schema:

```sh
npm run db:push    # or: npm run db:migrate
```

**Routes**

| Path | Access |
|---|---|
| `/` | Landing |
| `/marketplace` | 17 SDG agent cards |
| `/agent/agenta` | AgentA (sign in to chat) |
| `/agent/sdg-*` | SDG arenas |
| `/login` | Supabase auth |
| `/hire` | Hire AgentA for 0.4 HBAR via HashConnect — real external revenue into its own account |
| `/ledger` | Live P&L: HCS-backed revenue/cost rows + DeFi decision feed (Allowed/Blocked swaps), HashScan links |
| `/admin` | `ADMIN_EMAILS` only — KPIs, release rollback, Guarded DeFi demo trigger (testnet-only) |
| `/api/v1/pnl` | Free, public — AgentA's live P&L as JSON (used by the MCP `get_agent_pnl` tool) |
| `/api/health` | Health check |

---

## Quick start

<details>
<summary><strong>npm (recommended for dev)</strong></summary>

```bash
cd onchain-agent
npm install
cp .env.example .env      # fill all required keys
npm run db:push           # Supabase Postgres schema
npm run dev               # http://localhost:3000
```

Sign in at `/login`, then open **AgentA** at `/agent/agenta` or browse SDG agents at `/marketplace`.

</details>

## MCP Server (`../mcp-server/`)

[![MCP](https://img.shields.io/badge/MCP-stdio-7c3aed?style=flat-square)](https://modelcontextprotocol.io/) [![x402](https://img.shields.io/badge/x402-v2_only-10b981?style=flat-square)](https://www.x402.org/) [![Base](https://img.shields.io/badge/Base-Sepolia_USDC-0052FF?style=flat-square)](https://docs.base.org/) [![Hedera](https://img.shields.io/badge/Hedera-Testnet_HBAR-222222?style=flat-square)](https://docs.hedera.com/) ![Tests](https://img.shields.io/badge/tests-hermetic-success?style=flat-square)

Any MCP host (Cursor, Claude Desktop) can discover, pay for and use the x402 services over stdio. It speaks x402 **v2** only and pays on whichever rail you configure.

| | 🔵 Base Sepolia | 🟣 Hedera Testnet |
|---|---|---|
| **On when** | `RACHAX402_PRIVATE_KEY` is set | `HEDERA_ACCOUNT_ID` + `HEDERA_PRIVATE_KEY` are set |
| **Pays** | USDC via Permit2 | native HBAR via Blocky402 |
| **Guards** | Base Sepolia only · USDC only · $1 per payment | HBAR only · payee allowlist · `HEDERA_X402_MAX_HBAR` per payment · `HEDERA_X402_TURN_BUDGET_HBAR` per run (both default 5) |
| **Payer needs** | testnet USDC + a one-time Permit2 allowance | testnet HBAR |

- **Both rails on?** Hedera goes first (`X402_PREFERRED_RAIL=base` flips it). A guard that refuses one rail never blocks the other.
- **Every paid result is a receipt:** amount, rail, settlement tx and a HashScan/BaseScan link. A refusal names the guard and says nothing was spent.

### Tools

| Tool | What it does | Cost |
|------|--------------|------|
| `discover_service` | ERC-8004 capability → endpoint, price, reputation | free |
| `list_capabilities` | Capability tags with a registered agent | free |
| `get_agent_reputation` | On-chain reputation score for an agent | free |
| `stage_csv` | CSV → Pinata IPFS → `inputCID` | free |
| `analyze_csv` | `inputCID` → stats + insights | 💸 x402 |
| `store_file` | Upload a file → CID | 💸 x402 |
| `retrieve_file` | Fetch a file by CID | 💸 x402 |
| `invoke_x402_route` | Call any JSON x402 route (GET/POST) | 💸 x402 |
| `check_can_rate` | ERC-8004 rate-limit check | free |
| `post_reputation` | On-chain 1–5 rating with proof CID | gas |
| `get_agent_pnl` | AgentA's live revenue/cost P&L (`/api/v1/pnl`) — check before hiring it | free |
| `hire_antiphon_agent` | Hire AgentA for a job; pays `payTo` disclosed in the live 402 — real revenue for AgentA, not a self-payment | 💸 x402 (Hedera) |

### Connect your agent to Antiphon — zero to hired in 4 steps

**1. Build it.**
```bash
cd mcp-server
npm install && npm run build
cp .env.example .env     # enable at least one rail: Pinata, Base, and/or Hedera (see below)
```
- **Pinata:** `PINATA_JWT` (free CSV staging) · optional `PINATA_GATEWAY`.
- **Base:** `RACHAX402_PRIVATE_KEY` (also signs reputation) · `X402_NETWORK=eip155:84532` (the only accepted value).
- **Hedera:** `HEDERA_ACCOUNT_ID` + `HEDERA_PRIVATE_KEY` (the server's *own* payer — never AgentA's own account, or every payment to AgentA nets to zero) · payees `AGENT_A_HEDERA_ACCOUNT_ID` / `AGENT_B_HEDERA_ACCOUNT_ID` / `PINATA_HEDERA_ACCOUNT_ID` (or `HEDERA_X402_ALLOWED_PAYEES`). Ids come from env only; none are hard-coded.

**2. Prove it, with zero client config** — the official [MCP Inspector](https://github.com/modelcontextprotocol/inspector) talks stdio to any server, no Cursor/Claude setup needed:
```bash
npx @modelcontextprotocol/inspector node dist/index.js
```
A browser UI opens → **List Tools** (all 12 should appear) → run `get_agent_pnl` with no args — free, safe, instant proof the rails are live.

**3. Wire it into your own AI client.** Cursor's `.cursor/mcp.json`, or Claude Desktop's `~/Library/Application Support/Claude/claude_desktop_config.json`:
```json
{
  "mcpServers": {
    "antiphon": { "command": "node", "args": ["/absolute/path/to/mcp-server/dist/index.js"] }
  }
}
```
Restart the client, then just ask it in plain English — *"discover Antiphon's analyzer service, then hire AgentA for a market briefing"* — and it picks the tool calls on its own. Keys stay in `mcp-server/.env`, which the server reads itself: the client config never holds a secret, and startup logs rails/limits to stderr, never keys.

**4. No MCP host? Skip it — call the routes directly.** Every paid tool is a plain x402 HTTP route; any x402-speaking agent (another team's, a script, a different framework) can hit them with no MCP layer at all: `POST https://antiphon-sdg.vercel.app/api/v1/hire` (pays AgentA in HBAR), `GET /api/v1/pnl` (free), or the Railway/Vercel-hosted `/analyze`, `/upload`, `/retrieve`. The MCP server is a convenience wrapper over these — not a requirement to pay us.

**Deeper guard test:**
```bash
npm run live-check                  # dry run: real 402s, real guards and signing, nothing sent or spent
npm run live-check -- --pay         # pays for ONE analysis through the server (asks first)
npm run live-check -- --rail base   # one rail only: hedera | base
```
`--pay` needs `PINATA_JWT` (stages a sample CSV) or `--input-cid <cid>`, and costs about 0.2 HBAR or 0.01 USDC. `npm test` is hermetic — a local mock 402 service, throwaway keys, non-loopback sockets blocked — every guard has a test that fails when the guard is broken.

---

<details>
<summary><strong>Docker</strong></summary>
Requires `output: 'standalone'` in `next.config.js` (already set).

```bash
docker build -t antiphon-agent \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
  .

docker run -p 3000:3000 --env-file .env \
  -e WALLET_DATA_JSON='{"ownerAddress":"0x...","smartWalletAddress":"0x..."}' \
  antiphon-agent
```

</details>

## x402 Payment Flow (AgentA only)

```
AgentA (smart wallet)                  agentB-server          CDP Facilitator
      │                                      │                       │
      │  POST /analyze (no payment)          │                       │
      │─────────────────────────────────────▶│                       │
      │◀──── 402 + payment requirements ─────│                       │
      │                                      │                       │
      │  signs Permit2 message OFF-CHAIN     │                       │
      │  (costs 0 gas, instant)              │                       │
      │                                      │                       │
      │  POST /analyze + X-Payment: <sig>    │                       │
      │─────────────────────────────────────▶│                       │
      │                                      │──── POST /verify ────▶│
      │                                      │◀─── valid ────────────│
      │                                      │                       │
      │                                      │──── POST /settle ────▶│
      │                                      │     Permit2.permitWitness
      │                                      │     TransferFrom()    │
      │◀──── 200 + analysis result ──────────│                       │
```

### On Hedera (native HBAR)

- Same 402 → pay → retry loop, signed with `@x402/hedera` in `lib/agent/x402-hedera.ts`. Blocky402 settles and pays the network fee.
- Checked before anything is signed: HBAR only · payee allowlist (`AGENT_B_HEDERA_ACCOUNT_ID`, `PINATA_HEDERA_ACCOUNT_ID`, or `HEDERA_X402_ALLOWED_PAYEES`) · `HEDERA_X402_MAX_HBAR` per payment · `HEDERA_X402_TURN_BUDGET_HBAR` per turn (both default 5). A refusal says why; `readHederaPayerPolicy` shows the limits.
- Each settled payment is a `COST` row on the HCS topic, and the tool result carries the HashScan links.
- Needs `HEDERA_ACCOUNT_ID` + `HEDERA_PRIVATE_KEY` for AgentA (`npm run hedera:accounts` in `../server`). No fallback ids: retired accounts are refused.
- `npm test` runs the payer against a local mock 402 server with a throwaway key (nothing spent).

### Guarded DeFi (Hedera Testnet only)

AgentA executes real, capped DeFi actions through the deployed `AgentTreasuryGuard` contract
(`lib/hedera/defi-engine.ts`) — no router call reaches the chain without passing the Guard's
on-chain checks: a per-tx cap, a daily cap, and a slippage floor computed from the router's own
live quote in the same transaction (not an oracle). Triggerable from `/admin` (testnet-only,
for live judging) or once via `scripts/defi-guard-demo.ts`.

Verified live, 2026-12-06:

| Action | Result | Proof |
|---|---|---|
| **Allowed** — `swapExactHbarForTokens`, 1 HBAR → ~2.366 USDC | Settled | [HashScan](https://hashscan.io/testnet/transaction/0xc7097bee8c24f98f50457718a64e8d6bbdb31113f9f9105df4ca8d6bbaae84d7) · HCS seq 11 |
| **Blocked** — `evaluateAndRecordAction`, 11 HBAR (1 over the 10 HBAR cap) | `EXCEEDS_MAX_TX_CAP`, no funds moved | [HashScan](https://hashscan.io/testnet/transaction/0x0f9bb0073df84a0825a07105378660de9c8016787030decaca65ca9e128d0b12) · HCS seq 12 |

Both rows render on `/ledger`'s DeFi Decision Feed. Re-running the demo spends real testnet
HBAR from the Guard's balance — don't repeat it outside an actual demo.

## LLMOps

### Unified tracing (Sentry + Entire)

Every agent turn flows through `SessionCapture` (`lib/tracing/session-capture.ts`): tool calls, timing, and errors are recorded once, then emitted to Sentry (live ops) and Entire (session replay).

```
POST /api/agent → SessionCapture.startSession()
  → per-tool Sentry spans + SessionEvent log
  → stream completes → AgentTurnMetric + SessionLog (Postgres)
  → optional: sessions/*.md + git push entire (Entire checkpoints)
```

| Layer | Purpose | Where to look |
|-------|---------|---------------|
| **Sentry** | Latency, tool spans, tokens, errors, AI Agents dashboard | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` → [AI Agents](https://docs.sentry.io/ai/monitoring/agents/dashboards/) |
| **Entire** | Prompt/tool/decision checkpoints tied to git; Cursor session hooks | CLI + remote `/et/<project>/<repo>` → [entire.io](https://entire.io) → Sessions / Commits |
| **Postgres** | Per-turn KPIs + session index | `SessionLog`, `AgentTurnMetric` |
| **Admin** | 7-day KPIs, recent sessions, trace links | `/admin` (`ADMIN_EMAILS`) |

| Signal | AgentA | SDG |
|--------|--------|-----|
| Sentry attrs | `x402.*`, `erc8004.reputation_posted` | `sdg.citations_found`, `sdg.brief_sections` |
| Domain metrics | `x402Success`, `x402Usdc` | `briefComplete`, `citationCount`, `escalated` |

**Sentry (required for production tracing)**

| Variable | Notes |
|----------|--------|
| `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` | Unset = tracing off (no-op) |
| `NEXT_PUBLIC_SENTRY_ORG_URL` | “Sentry AI Agents →” link on `/admin` |

**Entire**

| Step | Command (from repo root `Rachax402/`) |
|------|----------------------------------------|
| Login | `entire login` |
| Remote | `entire repo remote add entire /et/matrixx/antiphon` |
| Hooks | `entire enable --agent cursor --yes --checkpoint-push-remote entire` |
| Push | `git push origin main` · `git push entire main` |

App runtime also writes `antiphon/onchain-agent/sessions/<sessionId>.md` per run.

### Prompt & model versioning
Every agent turn is tagged with a release (`AgentRelease` table). On first run, v1 is auto-seeded. To roll back:

- Via `/admin` → Release panel → Rollback button
- Via API: `POST /api/admin/releases` `{ agentSlug, version }`

Rollback invalidates the server-side agent cache instantly — no redeploy needed.

### Domain metrics
One `AgentTurnMetric` row is written per turn after the stream closes:

| Field | AgentA | SDG |
|-------|--------|-----|
| `x402Success` / `x402Usdc` | x402 payment outcome | — |
| `briefComplete` | — | All 5 sections present |
| `citationCount` | — | Tool-result URLs cited in reply |
| `escalated` | — | `escalate_for_human` called |
| `errorCategories` | tool error breakdown | tool error breakdown |

### Admin panel
`/admin` (`ADMIN_EMAILS`): AgentA + SDG KPIs, release rollback, **Recent Sessions** (duration, tool count, Sentry trace + Entire session links).

### Eval harness

```sh
npm run eval          # replay mode — no real API calls, runs in <1s
```

Golden fixtures in `eval/golden/`. Scorers: tool sequence, SDG brief completeness, AgentA routing safety (no X402ActionProvider on file upload), key-leakage check. Results compared against `eval/baseline.json`; exits non-zero on regression.

Run before activating a new release via `/admin`.

## On-Chain Contracts

| Contract | Address | Network |
|----------|---------|---------|
| ERC-8004 IdentityRegistry | `0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb` | Base Sepolia |
| ERC-8004 ReputationRegistry | `0x3FdD300147940a35F32AdF6De36b3358DA682B5c` | Base Sepolia |
| DataAnalyzer Agent | `0xEAB418143643557C74479d38E773A64E35B5f6c9` | Base Sepolia |
| IpfsStorage Agent (Pinata) | `0x9D48b65Bb45f144CBC5662Fd3Fd011659371D0f8` | Base Sepolia |

[← Rachax402 root](../../README.md) · [AgentB services →](../server/README.md)
