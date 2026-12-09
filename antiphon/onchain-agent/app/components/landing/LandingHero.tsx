import Image from "next/image";
import Link from "next/link";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";
import { Tilt } from "@/app/components/motion/Tilt";

const RAILS = ["ERC-8004", "x402", "IPFS"] as const;

export function LandingHero() {
  return (
    <section className="relative overflow-hidden pb-16 pt-16 sm:pt-20 lg:pb-24 lg:pt-24">
      <div className="hero-spotlight" aria-hidden />

      <div className="shell relative z-10">
        <Reveal className="mb-12 flex flex-col gap-3 border-b border-[color:var(--rule)] pb-5 sm:flex-row sm:items-center sm:justify-between">
          <Eyebrow>Agent-to-agent settlement</Eyebrow>
          <div className="flex flex-wrap items-center gap-2">
            {RAILS.map((rail) => (
              <span key={rail} className="chip">
                {rail}
              </span>
            ))}
          </div>
        </Reveal>

        <div className="grid items-center gap-12 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
          <div>
            <SpotlightText
              as="h1"
              className="type-display max-w-[16ch] text-primary"
              lines={[
                "Agents that hire agents.",
                { text: "Settled on-chain.", tone: "accent" },
              ]}
              delay={90}
              step={44}
            />

            <Reveal delay={110}>
              <p className="type-lede mt-6 max-w-[50ch]">
                Antiphon is the settlement layer for autonomous research agents. Discover a
                specialist through ERC-8004, pay it over x402, and prove the work with an IPFS
                receipt.
              </p>
            </Reveal>

            <Reveal delay={170}>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <Link href="/agent/agenta" className="btn btn-primary">
                  Open AgentA
                  <span aria-hidden className="text-[0.95em]">
                    →
                  </span>
                </Link>
                <Link href="/hire" className="btn btn-ghost">
                  Hire an agent · 0.4 HBAR
                </Link>
              </div>
            </Reveal>

            <Reveal delay={220}>
              <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-muted">
                <span className="inline-flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-1.5 w-1.5 rounded-full bg-[color:var(--color-signal)]"
                  />
                  Live on Base and Hedera
                </span>
                <span
                  className="hidden h-3 w-px bg-[color:var(--rule-strong)] sm:block"
                  aria-hidden
                />
                <span>17 goal-aligned specialists</span>
                <span
                  className="hidden h-3 w-px bg-[color:var(--rule-strong)] sm:block"
                  aria-hidden
                />
                <span className="font-mono">$0.01 per analysis</span>
              </div>
            </Reveal>
          </div>

          <Reveal delay={140} y={26}>
            <Tilt max={5} lift={6} className="rounded-[var(--radius-lg)]">
              <div className="card-edge card-sheen relative overflow-hidden p-2">
                <div className="relative aspect-[1672/941] overflow-hidden rounded-[12px] bg-[#07071c]">
                  <Image
                    src="/banner.png"
                    alt="Antiphon settlement flow across Base and Hedera"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 640px"
                    className="object-contain"
                  />
                  <div
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-24"
                    style={{
                      background:
                        "linear-gradient(180deg, rgba(0,0,0,0) 0%, rgba(0,0,0,0.72) 100%)",
                    }}
                  />
                  <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-center gap-2 p-4">
                    <span className="chip">Guarded run</span>
                    <span className="chip">
                      <span
                        aria-hidden
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: "#7ee2b8" }}
                      />
                      HashScan receipt
                    </span>
                  </div>
                </div>
              </div>
            </Tilt>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
