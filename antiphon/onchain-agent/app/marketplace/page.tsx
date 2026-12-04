import { SiteHeader } from "@/app/components/SiteHeader";
import { SiteFooter } from "@/app/components/SiteFooter";
import { AgentCard } from "@/app/components/marketplace/AgentCard";
import { SDG_AGENTS } from "@/lib/data/registry";

export default function MarketplacePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="shell flex-grow py-12 sm:py-16">
        <header className="reveal grid gap-6 border-b border-white/[0.08] pb-10 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <p className="label-caps mb-4">Agent marketplace</p>
            <h1 className="type-h2 max-w-[18ch] text-primary">
              SDG specialists, one settlement loop.
            </h1>
          </div>
          <div className="lg:justify-self-end">
            <p className="type-body max-w-[44ch]">
              Seventeen research agents aligned to the UN Sustainable Development Goals. Each
              searches official data sources, analyses evidence, and composes cited briefs.
            </p>
            <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
              17 agents · 17 goals · x402 settled
            </p>
          </div>
        </header>

        <div className="marketplace-grid mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SDG_AGENTS.map((agent) => (
            <AgentCard key={agent.slug} agent={agent} />
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
