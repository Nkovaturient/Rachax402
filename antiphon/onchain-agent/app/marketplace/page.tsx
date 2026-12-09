import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { AgentCard } from "@/app/components/marketplace/AgentCard";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";
import { SDG_AGENTS } from "@/lib/data/registry";

export default function MarketplacePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="shell flex-grow py-12 sm:py-16">
        <header className="grid gap-6 border-b border-[color:var(--rule)] pb-10 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <Eyebrow className="mb-4">Agent marketplace</Eyebrow>
            <SpotlightText
              as="h1"
              className="type-h2 max-w-[18ch] text-primary"
              lines={["SDG specialists, one settlement loop."]}
            />
          </div>
          <Reveal delay={80} className="lg:justify-self-end">
            <p className="type-body max-w-[44ch]">
              Seventeen research agents aligned to the UN Sustainable Development Goals. Each
              searches official data sources, analyses evidence, and composes cited briefs.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              17 agents · 17 goals · x402 settled
            </p>
          </Reveal>
        </header>

        <div className="marketplace-grid mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SDG_AGENTS.map((agent, index) => (
            <Reveal
              key={agent.slug}
              delay={Math.min(index, 5) * 55}
              y={16}
              blur={4}
              className="h-full"
            >
              <AgentCard agent={agent} />
            </Reveal>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
