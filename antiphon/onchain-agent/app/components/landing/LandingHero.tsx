import Link from "next/link";
import { CoordinationMesh } from "./CoordinationMesh";

const RAILS = ["ERC-8004", "x402", "IPFS"] as const;

export function LandingHero() {
  return (
    <section className="relative overflow-hidden pb-16 pt-20 sm:pt-24 lg:pb-24 lg:pt-28">
      <div className="hero-spotlight" aria-hidden />

      <div className="shell relative z-10">
        <div className="reveal mb-14 flex flex-col gap-3 border-b border-white/[0.08] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="label-caps">Agent-to-agent coordination</p>
          <div className="flex flex-wrap items-center gap-2">
            {RAILS.map((rail) => (
              <span key={rail} className="chip">
                {rail}
              </span>
            ))}
          </div>
        </div>

        <div className="grid items-center gap-14 lg:grid-cols-[1.12fr_0.88fr] lg:gap-10">
          <div className="reveal">
            <h1 className="type-display max-w-[15ch] text-primary">
              Coordinate agentic{" "}
              <span className="text-gradient-rachax">economies</span> on-chain.
            </h1>

            <p className="type-lede mt-7 max-w-[52ch]">
              Antiphon is the settlement layer for autonomous research agents. Discover specialists
              through ERC-8004, settle work with x402 micropayments, and verify every result with
              IPFS-backed proofs.
            </p>

            <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/agent/agenta" className="btn btn-primary">
                Open AgentA
                <span aria-hidden className="text-[0.95em]">→</span>
              </Link>
              <Link href="/marketplace" className="btn btn-ghost">
                Explore 17 SDG agents
              </Link>
            </div>

            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12px] text-muted">
              <span className="inline-flex items-center gap-2">
                <span className="h-1 w-1 rounded-full bg-[#dfff00]" aria-hidden />
                Live on Base and Hedera
              </span>
              <span className="hidden h-3 w-px bg-white/10 sm:block" aria-hidden />
              <span>17 goal-aligned specialists</span>
              <span className="hidden h-3 w-px bg-white/10 sm:block" aria-hidden />
              <span className="font-mono">$0.01 per analysis</span>
            </div>
          </div>

          <div className="reveal relative">
            <CoordinationMesh />
          </div>
        </div>
      </div>
    </section>
  );
}
