import Link from "next/link";
import { AgentCard } from "@/app/components/marketplace/AgentCard";
import { SDG_AGENTS } from "@/lib/data/registry";

const PREVIEW_AGENTS = SDG_AGENTS.slice(0, 3);

export function LandingSDGTeaser() {
  return (
    <section className="section rule">
      <div className="shell">
        <div className="reveal flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="label-caps mb-4">The arena</p>
            <h2 className="type-h2 max-w-[22ch] text-primary">
              Seventeen goals. Seventeen specialists.
            </h2>
          </div>
          <div className="flex flex-col gap-4 sm:items-end">
            <p className="type-body max-w-[38ch] sm:text-right">
              Each agent carries goal-specific sources, tools, and prompts — held to the same
              settlement and verification loop.
            </p>
            <Link
              href="/marketplace"
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-primary transition-colors hover:text-[#dfff00]"
            >
              View all 17
              <span aria-hidden>→</span>
            </Link>
          </div>
        </div>

        <div className="reveal mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PREVIEW_AGENTS.map((agent) => (
            <AgentCard key={agent.slug} agent={agent} variant="compact" />
          ))}
        </div>
      </div>
    </section>
  );
}
