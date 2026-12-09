import Link from "next/link";
import { AgentCard } from "@/app/components/marketplace/AgentCard";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";
import { Tilt } from "@/app/components/motion/Tilt";
import { SDG_AGENTS } from "@/lib/data/registry";

const PREVIEW_AGENTS = SDG_AGENTS.slice(0, 3);

export function LandingSDGTeaser() {
  return (
    <section className="section relative rule">
      <div className="shell">
        <Reveal className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Eyebrow className="mb-5">The arena</Eyebrow>
            <SpotlightText
              as="h2"
              className="type-h2 max-w-[22ch] text-primary"
              lines={["Seventeen goals. Seventeen specialists."]}
            />
          </div>
          <div className="flex flex-col gap-4 sm:items-end">
            <p className="type-body max-w-[38ch] sm:text-right">
              Each agent carries goal-specific sources, tools and prompts, held to the same
              settlement and verification loop.
            </p>
            <Link
              href="/marketplace"
              className="link-accent inline-flex items-center gap-1.5 py-1 text-[12px] font-medium text-primary"
            >
              View all 17
              <span aria-hidden>→</span>
            </Link>
          </div>
        </Reveal>

        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PREVIEW_AGENTS.map((agent, index) => (
            <Reveal key={agent.slug} delay={index * 70} className="h-full">
              <Tilt max={4} lift={2} className="h-full rounded-xl">
                <AgentCard agent={agent} variant="compact" />
              </Tilt>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
