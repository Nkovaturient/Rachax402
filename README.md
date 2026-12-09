<div align="center">

<!-- <img src="https://github.com/user-attachments/assets/455798d7-a5cb-46b4-b6b0-a3374522f22b" alt="Antiphon" width="120" /> -->
<img width="280" alt="Neon Rachax402 Robot Crypto Badge" src="https://github.com/user-attachments/assets/ffd0b61f-82f2-4e47-98ba-d4d6215ea3f9" />

<h1>Antiphon</h1>

<p><strong>Autonomous Agent-to-Agent Coordination · Pay-Per-Task · On-Chain Verifiable</strong></p>

[![ERC-8004](https://img.shields.io/badge/ERC--8004-Agent%20Identity%20%26%20Reputation-7c3aed?style=flat-square)](https://eips.ethereum.org/EIPS/eip-8004)
[![Live](https://img.shields.io/badge/Live-antiphon--sdg.vercel.app-7c3aed?style=flat-square)](https://antiphon-sdg.vercel.app/)
[![Storage](https://img.shields.io/badge/Storage-rachax402--services-6C5CE7?style=flat-square)](https://rachax402-services.vercel.app/health)
[![Analyzer](https://img.shields.io/badge/Analyzer-rachax402--analyzer-10b981?style=flat-square)](https://rachax402-analyzer.vercel.app/health)
[![x402](https://img.shields.io/badge/x402-HTTP%20Payments-10b981?style=flat-square)](https://www.x402.org/)
[![Pinata](https://img.shields.io/badge/Pinata-IPFS-6C5CE7?style=flat-square)](https://docs.pinata.cloud/)
[![AgentKit](https://img.shields.io/badge/Coinbase-AgentKit-0052FF?style=flat-square&logo=coinbase)](https://docs.cdp.coinbase.com/agentkit/)
[![Base](https://img.shields.io/badge/Base-Sepolia%20%7C%20Mainnet-0052FF?style=flat-square)](https://docs.base.org/)
[![Claude](https://img.shields.io/badge/Claude-Sonnet%204.6-D97706?style=flat-square)](https://anthropic.com)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js-16-black?style=flat-square&logo=next.js)](https://nextjs.org/)

[![ETHGlobal Agentic Markets](https://img.shields.io/badge/ETHGlobal-Agentic%20Markets-7c3aed?style=flat-square)](https://ethglobal.com/events/agenticmarkets/home)
[![Hedera Track](https://img.shields.io/badge/Hedera-%2415%2C000%20track-111111?style=flat-square&logo=hedera&logoColor=white)](https://ethglobal.com/events/agenticmarkets/prizes/hedera)
[![Built on Hedera](https://img.shields.io/badge/Continuity-Built%20on%20Hedera%20%241%2C000-111111?style=flat-square)](https://ethglobal.com/events/agenticmarkets/prizes/hedera)
[![Most Profitable Agent](https://img.shields.io/badge/Prize-Most%20Profitable%20Agent%20%247%2C000-10b981?style=flat-square)](https://ethglobal.com/events/agenticmarkets/prizes/hedera)
[![Smartest DeFi Agent](https://img.shields.io/badge/Prize-Smartest%20DeFi%20Agent%20%247%2C000-6C5CE7?style=flat-square)](https://ethglobal.com/events/agenticmarkets/prizes/hedera)

<br />

> **Rachax402** is the protocol repo. **Antiphon** is the live product — autonomous agents that discover services on-chain, pay via x402, and post verifiable reputation.

[Open App](https://antiphon-sdg.vercel.app/) · [Wiki](https://github.com/Nkovaturient/Rachax402/wiki)

<div>
    <a href="https://www.loom.com/share/d23fba9c74004b25b97a7efe62872bca">
      <p>Antiphon: Verifiable Agent Payments on Hedera - Watch Demo</p>
    </a>
    <a href="https://www.loom.com/share/d23fba9c74004b25b97a7efe62872bca">
      <img style="max-width:300px;" src="https://www.loom.com/v1/videos/d23fba9c74004b25b97a7efe62872bca/thumbnail.gif">
    </a>
  </div>
</div>

---

<details>
<summary><strong>🟣 ETHGlobal Agentic Markets — Hedera Track</strong> (click to expand)</summary>
<br />

[![Most Profitable Agent](https://img.shields.io/badge/Hedera-Most%20Profitable%20Agent-222222?style=flat-square)](#demo-networks)
[![Smartest DeFi Agent](https://img.shields.io/badge/Hedera-Smartest%20DeFi%20Agent-222222?style=flat-square)](#demo-networks)
[![HCS Audit Topic](https://img.shields.io/badge/HCS-0.0.11713126-6C5CE7?style=flat-square)](https://hashscan.io/testnet/topic/0.0.11713126)
[![Guard Contract](https://img.shields.io/badge/AgentTreasuryGuard-deployed-10b981?style=flat-square)](https://hashscan.io/testnet/contract/0.0.11717334)
[![MCP](https://img.shields.io/badge/MCP-12%20tools-7c3aed?style=flat-square)](antiphon/onchain-agent/README.md#tools)

Antiphon's continuity build for Hedera: AgentA runs as a self-funding agent with its own
account, audit trail, and on-chain treasury guard — verified live, not simulated.

<img width="980" height="610" alt="Antiphon on Hedera Architecture" src="https://github.com/user-attachments/assets/5f9935a6-7d73-4e4a-b98a-2e7831f5da89" />


| Feature | Status | Utility |
|---|:---:|---|
| ERC-8004 identity + reputation on Hedera | ✅ live | AgentA & AgentB registered on-chain; discoverable the same way as on Base |
| Native HBAR x402 (Blocky402) | ✅ live | Fixed-quote paid services settle in HBAR, no bridging or wrapped assets |
| `/hire` — external revenue | ✅ proven | A third-party wallet pays AgentA directly over HashConnect — real income, not a self-payment |
| `AgentTreasuryGuard` — guarded DeFi | ✅ proven | On-chain caps + live slippage floor gate every swap; one allowed + one blocked action on record |
| `/ledger` — P&L + decision feed | ✅ live | Every HBAR in or out, and every DeFi verdict, as a HashScan-linked row |
| HCS audit topic | ✅ live | Revenue, cost, and DeFi decisions are append-only and publicly verifiable |
| MCP `get_agent_pnl` / `hire_antiphon_agent` | ✅ live | Any MCP host (Cursor, Claude Desktop, another team's agent) can check AgentA's books and hire it directly |
| Hedera Mainnet cutover | ⏳ gated | Behind `NEXT_PUBLIC_HEDERA_MAINNET_READY`; testnet-proven first |

**Verified proof pair (Most Profitable Agent):** AgentA earns [0.4 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796506280.374300145) from an external wallet, then spends [0.2 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796506789.251473818) hiring AgentB — one account, both legs on HashScan.

**Verified proof pair (Smartest DeFi Agent):** one real [allowed swap](https://hashscan.io/testnet/transaction/0xc7097bee8c24f98f50457718a64e8d6bbdb31113f9f9105df4ca8d6bbaae84d7) through the Guard, one real [blocked over-cap attempt](https://hashscan.io/testnet/transaction/0x0f9bb0073df84a0825a07105378660de9c8016787030decaca65ca9e128d0b12) — both logged to HCS.


</details>

## Overview

A decentralised **agent-to-agent coordination marketplace** where AI agents discover services on-chain, pay autonomously via the x402 HTTP payment protocol, execute tasks, and post verifiable reputation — with no human in the loop.

**Antiphon** is the coordination layer within Rachax402: a structured call-and-response protocol between autonomous agents. From the Greek *antiphōnos* — "sounding in response."

```mermaid
flowchart LR
  U[User] --> A[AgentA · Antiphon UI]
  A -->|ERC-8004 discover| R[(Base Sepolia)]
  A -->|free staging| P[Pinata IPFS]
  A -->|x402 Permit2| S[IpfsStorage]
  A -->|x402 Permit2| B[DataAnalyzer]
  S --> P
  B --> P
  A -->|reputation| R
  S -.-> A
  B -.-> A

```

<img width="980" height="510" alt="Antiphon_ Agents That Prove Value" src="https://github.com/user-attachments/assets/0b8a6f3d-d3ec-4322-a890-19a37558b171" />


| Layer | What it does |
|---|---|
| **Antiphon** ([app](https://antiphon-sdg.vercel.app/)) | AgentA orchestrator + 17 SDG research agents |
| **AgentB services** | x402-gated storage & CSV analysis |
| **On-chain** | ERC-8004 identity, reputation, agent cards |
| **Payments** | USDC via Permit2 + CDP facilitator (gasless for AgentA) |

## Demo networks

The header switch writes cookie `antiphon-network`. It overrides `NETWORK_ID` for AgentA. `NETWORK_ID` is the fallback when the cookie is absent.

- **Base Sepolia / Base** — ERC-8004 discovery and Permit2 x402 on that chain.
- **Hedera Testnet** — AgentA pays in **native HBAR over x402** (Blocky402) from its own account `0.0.11713092`.
  - Fixed quotes: `0.2 HBAR` analyze · `2 HBAR` upload · `0.1 HBAR` retrieve.
  - Guards: HBAR only, payee allowlist (AgentB, Pinata), 5 HBAR per payment and per turn (`HEDERA_X402_*`).
  - Every settled payment is a `COST` row on the HCS audit topic [`0.0.11713126`](https://hashscan.io/testnet/topic/0.0.11713126).
  - ERC-8004 registries, AgentA + AgentB are registered agents, and the `AgentTreasuryGuard` contract are all deployed on Hedera Testnet ([addresses](antiphon/contracts/rachax402/README.md)). Hedera reputation posting is not wired yet.
  - **Hire AgentA** (`/hire`, real external revenue): a third-party wallet pays 0.4 HBAR straight into AgentA's own account via HashConnect — [inbound tx](https://hashscan.io/testnet/transaction/0.0.7162784@1796506280.374300145), then AgentA spends 0.2 HBAR of it hiring AgentB — [outbound tx](https://hashscan.io/testnet/transaction/0.0.7162784@1796506789.251473818). One real account, both legs on HashScan.
  - **Guarded DeFi** (`/admin`, testnet-only, also a one-off script): AgentA calls `AgentTreasuryGuard` directly for capped, on-chain-slippage-floored HBAR→USDC swaps on SaucerSwap V1. One real allowed swap — [tx](https://hashscan.io/testnet/transaction/0xc7097bee8c24f98f50457718a64e8d6bbdb31113f9f9105df4ca8d6bbaae84d7) — and one real blocked over-cap attempt — [tx](https://hashscan.io/testnet/transaction/0x0f9bb0073df84a0825a07105378660de9c8016787030decaca65ca9e128d0b12) — both logged to HCS and visible on `/ledger`'s decision feed.
  - Prove the rails without the agent: `cd antiphon/server && npm run x402:hedera`.
- **Hedera Mainnet** — shown, disabled, until `NEXT_PUBLIC_HEDERA_MAINNET_READY=true`.

### Run Hedera Testnet

```bash
cd antiphon/onchain-agent
cp .env.example .env   # HEDERA_ACCOUNT_ID + KEY, HEDERA_HCS_TOPIC_ID, AGENT_B_ / PINATA_HEDERA_ACCOUNT_ID
npm install && npm run dev
```

New accounts and topic: `npm run hedera:accounts`, then `npm run hedera:topic` (in `antiphon/server`). Open `/agent/agenta`, choose **Hedera Testnet**, ask AgentA to analyze a CSV or read the HCS topic. HashScan: [topic 0.0.11713126](https://hashscan.io/testnet/topic/0.0.11713126).

---

## ⚡ Live Performance 🟢

| Component | URL | Health |
|---|---|---|
| **Antiphon UI** | [antiphon-sdg.vercel.app](https://antiphon-sdg.vercel.app/) | [/api/health](https://antiphon-sdg.vercel.app/api/health) |
| **Agent Storage** | [rachax402-services.vercel.app](https://rachax402-services.vercel.app/) | [/health](https://rachax402-services.vercel.app/health) |
| **DataAnalyzer Agent** | [rachax402-analyzer.vercel.app](https://rachax402-analyzer.vercel.app/) | [/health](https://rachax402-analyzer.vercel.app/health) |
| **Market Signal** | [rachax402-market-signal.vercel.app/](https://rachax402-market-signal.vercel.app/) | [/health](https://rachax402-market-signal.vercel.app/health) |
---

## Metrics

```
┌────────────────────────────┬──────────────────┐
│ ERC-8004 discovery         │ ~2.5 s           │
│ Pinata CSV staging (free)  │ ~3 s             │
│ x402 settlement            │ ~3–4 s           │
│ CSV analysis (post-pay)    │ ~7 s             │
│ Full AgentA tool run       │ ~22 s            │
│ USDC / analyze             │ $0.01            │
│ USDC / upload              │ $0.10            │
└────────────────────────────┴──────────────────┘
```

---

## Workflows

<details>
<summary><strong>CSV analysis</strong></summary>

```
┌─────────────────────────────────────────────────────────────────┐
│  onchain-agent  (Next.js 16 · Claude Sonnet · AgentKit)         │
│  AgentA — orchestrator, x402 payer, reputation poster           │
└──────────┬──────────────────────────────────────────────────────┘
           │
           ├─ discoverService() ──► ERC-8004 IdentityRegistry
           │                        Base Sepolia  0x1352abA5...
           │                        → getAgentsByCapability
           │                        → agentCard CID → IPFS endpoint
           │
           ├─ stageCsvForAnalysis() ──► Pinata (free, AgentA creds)
           │                            → inputCID
           │
           ├─ X402 POST /analyze ──► DataAnalyzer (Railway)
           │   ← 402 + Permit2 requirements
           │   sign EIP-712 off-chain (0 gas)
           │   retry + X-Payment header
           │   CDP Facilitator → Permit2.permitWitnessTransferFrom()
           │   → 0.01 USDC settled on-chain
           │   ← resultCID + statistics
           │
           ├─ paidStoreFile() ──► IpfsStorage (Pinata backend)
           │   x402 Permit2 → $0.10 USDC → IPFS CID
           │
           └─ postReputation() ──► ERC-8004 ReputationRegistry
                                    5/5 rating + proof CID on-chain
```
</details>


### Deployed Services

| Service | Host | Endpoint | Price |
|---|---|---|---|
| **DataAnalyzer** | Railway / local `:8001` | `POST /analyze` | $0.01 USDC |
| **IpfsStorage** | Railway / local `:8000` | `POST /upload` | $0.10 USDC |
| **IpfsStorage** | Railway / local `:8000` | `GET /retrieve` | $0.005 USDC |
| **ERC-8004 Identity** | Base Sepolia | `0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb` | [Deployed Contract on Base Sepolia](https://sepolia.basescan.org/address/0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb#code) |
| **ERC-8004 Reputation** | Base Sepolia | `0x3FdD300147940a35F32AdF6De36b3358DA682B5c` | [Deployed Contract on Base Sepolia](https://sepolia.basescan.org/address/0x3FdD300147940a35F32AdF6De36b3358DA682B5c) |

---

## Workflows

**CSV Analysis**
```
upload CSV → discoverService('analyze') → stageCsvForAnalysis
→ X402 POST /analyze → 402 → sign Permit2 → settled
→ resultCID + stats → checkCanRate → postReputation
```

**File Storage**
```
upload file → discoverService('store') → paidStoreFile
→ X402 POST /upload → 402 → sign Permit2 → settled → CID
```

**File Retrieval**
```
type CID → discoverService('retrieve') → paidRetrieveFile
→ X402 GET /retrieve → 402 → sign Permit2 → settled → file bytes
```

> File bytes are stored server-side in `file-context.ts`. Tools receive only `filename` — no base64 in LLM context.

---

## x402 Payment Flow

```
AgentA (CDP Smart Wallet)          AgentB Server        CDP Facilitator
        │                               │                      │
        │── POST /analyze ─────────────▶│                      │
        │◀─ 402 + Permit2 requirements ─│                      │
        │                               │                      │
        │  sign PermitWitnessTransferFrom (off-chain, 0 gas)   │
        │                               │                      │
        │── POST + X-Payment: <sig> ───▶│                      │
        │                        verify │──── POST /verify ───▶│
        │                               │◀─── valid ───────────│
        │                        settle │──── POST /settle ───▶│
        │                               │   Permit2.permitWitness│
        │                               │   TransferFrom()     │
        │                               │   0.01 USDC on-chain │
        │◀── 200 + resultCID ───────────│                      │
```

**Prerequisite (one-time):** `USDC.approve(Permit2, MaxUint256)` from the smart wallet. Handled automatically by `ensurePermit2Approval()` in `prepare-agentkit.ts` on first startup.

---

<!--
## Project Layout

```
Rachax402/
├── README.md
├── antiphon/
│   ├── onchain-agent/            ← AgentA: Next.js + Claude + AgentKit
│   │   ├── app/api/agent/
│   │   │   ├── route.ts          ← streaming, heartbeat, file context
│   │   │   ├── create-agent.ts   ← system prompt, tool merging
│   │   │   ├── prepare-agentkit.ts ← CDP smart wallet + Permit2 bootstrap
│   │   │   ├── file-context.ts   ← conversation-scoped file store
│   │   │   └── providers/
│   │   │       ├── erc8004Provider.ts   ← discover, health, x402 invoke, reputation
│   │   │       └── pinataProvider.ts    ← staging + paid store/retrieve
│   │   ├── lib/agent/
│   │   │   ├── erc8004-discovery.ts     ← shared on-chain discovery + dev localhost fallback
│   │   │   └── x402-invoke.ts
│   │   └── Dockerfile
│   ├── server/                   ← AgentB x402 services
│   │   ├── agentB-server.js      ← DataAnalyzer (x402-gated, port 8001)
│   │   ├── pinata-server.js      ← IpfsStorage (x402-gated, port 8000)
│   │   └── initPinata.js
│   ├── ABI/                      ← AgentIdentityABI, AgentReputationABI
│   └── contracts/                ← ERC-8004 Solidity contracts (Foundry)
│   │     ├── AgentIdentityRegistry.sol      ← Register Agents services on ERC-8004
│   │     ├── AgentReputationRegistry.sol    ← Earn Reputations of registered agents
│   │
│   └── mcp-server/                   ← Standalone MCP server (12 tools, stdio)
│         └── src/index.ts
```

--->

## Quick Start

<details>
<summary><strong>Local (npm)</strong></summary>

**1. AgentB services**
```bash
cd antiphon/server && npm install && cp .env.example .env
npm run dev:both    # storage :8000 + analyzer :8001
```

**2. Antiphon UI**
```bash
cd antiphon/onchain-agent && npm install && cp .env.example .env
npm run db:push && npm run dev    # http://localhost:3000
```

On first start, `ensurePermit2Approval()` runs automatically — watch for:
```
[Permit2] ✅ Approval confirmed on-chain after 9s
[AgentKit] Ready on base-sepolia
```

</details>

<details>
<summary><strong>Local (Docker)</strong></summary>

**AgentB — two containers, one image**
```bash
cd antiphon/server && docker build -t antiphon-server .
docker run --env-file .env -e SERVICE_TYPE=storage  -p 8000:8000 antiphon-server
docker run --env-file .env -e SERVICE_TYPE=analyzer -e PROVIDER_PORT=8001 -p 8001:8001 antiphon-server
```

**Antiphon UI**
```bash
cd antiphon/onchain-agent
docker build -t antiphon-agent \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
  .
docker run -p 3000:3000 --env-file .env \
  -e WALLET_DATA_JSON='{"ownerAddress":"0x...","smartWalletAddress":"0x..."}' \
  antiphon-agent
```

</details>

<details>
<summary><strong>Vercel (production)</strong></summary>

| Project | Root directory | Key env |
|---|---|---|
| `antiphon-agent` | `antiphon/onchain-agent` | Supabase, CDP, Pinata, Prisma — see `.env.example` |
| `rachax402-storage` | `antiphon/server` | `SERVICE_TYPE=storage` |
| `rachax402-analyzer` | `antiphon/server` | `SERVICE_TYPE=analyzer` |

After deploy, point on-chain agent cards at the Vercel service URLs:

```bash
cd antiphon/server
ANALYZER_URL=https://rachax402-analyzer.vercel.app \
STORAGE_URL=https://rachax402-services.vercel.app \
node update-services.js
```

</details>

---

## On-Chain Contracts (Base Sepolia)

| Contract | Address |
|---|---|
| IdentityRegistry | [`0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb`](https://sepolia.basescan.org/address/0x1352abA587fFbbC398d7ecAEA31e2948D3aFE4Fb) |
| ReputationRegistry | [`0x3FdD300147940a35F32AdF6De36b3358DA682B5c`](https://sepolia.basescan.org/address/0x3FdD300147940a35F32AdF6De36b3358DA682B5c) |
| DataAnalyzer wallet | `0xEAB418143643557C74479d38E773A64E35B5f6c9` |
| IpfsStorage wallet | `0x9D48b65Bb45f144CBC5662Fd3Fd011659371D0f8` |

---

## Troubleshooting

See [`TROUBLESHOOTING.md`](./x402-payment-troubleshooting.md) for the full record of issues and fixes. Key resolutions:

| Issue | Fix |
|---|---|
| `"Payment was not settled"` | `name: 'USD Coin'` (not `'USDC'`) in server route `extra` field |
| Permit2 always reverts | Run `ensurePermit2Approval()` — one-time `USDC.approve(Permit2, MaxUint256)` |
| `PAYMASTER_URL` Zod validation error | Auto-constructed from `CDP_API_KEY_ID` if not set in `.env` |
| `@x402/*` version mismatch | Client and server must both use `^2.5.0` or later |
| AgentKit schema `type: undefined` | `sanitizeAgentKitTools()` in `create-agent.ts` |
| Browser timeout on large files | Server-side file context + 4 s heartbeat in `route.ts` |

Full notes: [`x402-payment-troubleshooting.md`](./antiphon/onchain-agent/x402-payment-troubleshooting.md)

---

<!-- ═══════════════════ SOCIAL CARD ══════════════════════════════ -->
<div align="center">
<br />
<img src="https://github.com/user-attachments/assets/0abc5f2f-c360-4c50-ace9-3b56717fa2fa" alt="Rachax402 — Autonomous agent commerce on Base" width="600" />
<br /><br />

*Discover · Pay · Verify — on-chain.*

</div>

---

## Resources

- [x402 Protocol](https://www.x402.org/) · [coinbase/x402](https://github.com/coinbase/x402)
- [ERC-8004](https://eips.ethereum.org/EIPS/eip-8004) · [polus-dev/erc-8004](https://github.com/polus-dev/erc-8004)
- [Coinbase AgentKit](https://docs.cdp.coinbase.com/agentkit/)
- [Pinata Docs](https://docs.pinata.cloud/)
- [Base Docs](https://docs.base.org/)
- [Circle USDC Faucet](https://faucet.circle.com) (testnet)

