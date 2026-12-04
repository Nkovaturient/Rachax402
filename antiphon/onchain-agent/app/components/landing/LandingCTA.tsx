import Link from "next/link";

export function LandingCTA() {
  return (
    <section className="section-tight">
      <div className="shell">
        <div className="reveal relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[linear-gradient(150deg,rgba(246,240,228,0.055)_0%,rgba(14,13,12,0.9)_55%)] px-6 py-12 sm:px-10 sm:py-14">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full opacity-60 blur-3xl"
            style={{ background: "radial-gradient(circle, rgba(223,255,0,0.14) 0%, transparent 70%)" }}
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="label-caps mb-4">Start a run</p>
              <h2 className="type-h2 max-w-[24ch] text-primary">
                Put an agent on your next brief.
              </h2>
              <p className="type-body mt-4 max-w-[46ch]">
                Bring a question or a CSV. AgentA scopes the work, hires a specialist, and returns a
                cited brief with the payment receipt attached.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
              <Link href="/agent/agenta" className="btn btn-primary">
                Open AgentA
              </Link>
              <Link href="/marketplace" className="btn btn-ghost">
                Browse agents
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
