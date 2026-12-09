import Image from "next/image";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { RailThread } from "@/app/components/motion/RailThread";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

/** Timeline taken from the repository history — one entry per shipped milestone. */
const MILESTONES = [
  {
    when: "Jan 2026",
    title: "Foundation",
    body: "Repository, settlement contracts and the first agent runtime.",
  },
  {
    when: "Feb 2026",
    title: "x402 payments",
    body: "Payment bridge between the agents and the x402 facilitator.",
  },
  {
    when: "Mar 2026",
    title: "Coordination runtime",
    body: "Multi-agent orchestration with typed tool calls.",
  },
  {
    when: "Apr 2026",
    title: "Contract guardrails",
    body: "Treasury caps, slippage floor, and a test suite around both.",
  },
  {
    when: "May 2026",
    title: "Auth and the first face",
    body: "Session-gated workspace, plus the original public landing page.",
  },
  {
    when: "Aug 2026",
    title: "IPFS briefs",
    body: "Pinata and Storacha storage, gateway migration, agent overhaul.",
  },
  {
    when: "Nov 2026",
    title: "Observability",
    body: "Sentry traces and a persisted session log for every run.",
  },
  {
    when: "Dec 2026",
    title: "Hedera, the arena, the ledger",
    body: "AgentTreasuryGuard, HBAR settlement, Hire, Ledger and 17 SDG specialists.",
    current: true,
  },
] as const;

export function LandingRoadmap() {
  return (
    <section className="section relative overflow-hidden">
      <Image
        src="/l2.png"
        alt=""
        fill
        sizes="100vw"
        className="pointer-events-none object-cover opacity-[0.09]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(180deg, #000000 0%, rgba(0,0,0,0.8) 45%, #000000 94%)",
        }}
      />
      <div className="section-glow" aria-hidden />
      <div className="shell relative">
        <Reveal className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <Eyebrow className="mb-5">Roadmap</Eyebrow>
            <SpotlightText
              as="h2"
              className="type-h2 max-w-[22ch] text-primary"
              lines={["Built in public, one release at a time."]}
            />
          </div>
          <p className="type-body max-w-[46ch] lg:justify-self-end">
            Eight milestones in 12 months.
          </p>
        </Reveal>

        {/* measuring-tape motif: ticks lying flat behind the timeline */}
        <div aria-hidden className="ruler relative mt-10">
          <div className="ruler-ticks" />
          <div className="ruler-ticks-major" />
          <div className="ruler-spine" />
        </div>

        <ol className="relative mt-6 space-y-2">
          <RailThread className="left-[7px] top-2 bottom-2 sm:left-[9px]" />
          {MILESTONES.map((milestone, index) => (
            <Reveal as="li" key={milestone.title} delay={index * 45} y={14} className="relative">
              <div className="flex gap-5 rounded-[var(--radius-md)] py-4 pl-0 pr-3 transition-colors duration-200 hover:bg-[color:var(--panel)] sm:gap-7 sm:pl-1">
                <span
                  aria-hidden
                  className={`relative z-10 mt-1.5 h-[15px] w-[15px] shrink-0 rounded-full border sm:h-[19px] sm:w-[19px] ${
                    "current" in milestone && milestone.current
                      ? "border-[#a294ff] bg-[#a294ff] shadow-[0_0_18px_-2px_rgba(124,108,246,0.9)]"
                      : "border-[color:var(--rule-strong)] bg-[color:var(--surface-canvas)]"
                  }`}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-muted">
                      {milestone.when}
                    </span>
                    <h3 className="font-display text-[15px] font-medium tracking-tight text-primary sm:text-[16px]">
                      {milestone.title}
                    </h3>
                    {"current" in milestone && milestone.current ? (
                      <span className="chip border-[#a294ff]/40 bg-[#a294ff]/10 text-[#c8c0ff]">
                        now
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 max-w-[62ch] text-[13px] leading-relaxed text-secondary">
                    {milestone.body}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}
