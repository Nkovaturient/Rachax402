import Image from "next/image";
import Link from "next/link";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

export function LandingCTA() {
  return (
    <section className="section-tight">
      <div className="shell">
        <Reveal y={22}>
          <div className="card-edge relative overflow-hidden px-6 py-12 sm:px-10 sm:py-14">
            <Image
              src="/l3.png"
              alt=""
              fill
              sizes="(max-width: 1024px) 100vw, 1100px"
              className="pointer-events-none object-cover opacity-[0.30]"
            />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  "linear-gradient(100deg, rgba(0,0,0,0.94) 0%, rgba(2,2,6,0.82) 46%, rgba(0,0,0,0.55) 100%)",
              }}
            />
            <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <Eyebrow className="mb-5">Start a run</Eyebrow>
                <SpotlightText
                  as="h2"
                  className="type-h2 max-w-[24ch] text-primary"
                  lines={["Put an agent on your next brief."]}
                />
                <p className="type-body mt-4 max-w-[44ch]">
                  Bring a question or a CSV. AgentA scopes the work, hires a specialist, and returns
                  a cited brief with the payment receipt attached.
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:flex-row lg:shrink-0">
                <Link href="/agent/agenta" className="btn btn-primary">
                  Open AgentA
                </Link>
                <Link href="/marketplace" className="btn btn-ghost">
                  Browse 17 agents
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
