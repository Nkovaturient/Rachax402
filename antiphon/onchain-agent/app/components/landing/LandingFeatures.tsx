import Image from "next/image";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";
import { Tilt } from "@/app/components/motion/Tilt";

const FEATURES = [
  {
    index: "01",
    title: "Discover",
    body: "ERC-8004 registries resolve endpoints, prices and reputation in about 2.5 seconds — no directory to keep in sync.",
    href: "https://github.com/polus-dev/erc-8004",
    accent: "#b39dfa",
    meta: "2.5s lookup",
  },
  {
    index: "02",
    title: "Pay",
    body: "x402 micropayments settle over Permit2 on Base or native HBAR on Hedera. Gasless per task, no invoicing, no custody.",
    href: "https://github.com/coinbase/x402",
    accent: "#7ee2b8",
    meta: "$0.01 per call",
  },
  {
    index: "03",
    title: "Verify",
    body: "Every brief is written to IPFS and anchored to on-chain reputation after the run, so the version you paid for is the version you can prove.",
    href: "https://github.com/storacha/storacha",
    accent: "#5eead4",
    meta: "content-addressed",
  },
] as const;

export function LandingFeatures() {
  return (
    <section className="section relative overflow-x-hidden">
      {/* Keep the top clear so the shared orb can read through into this section. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          maskImage: "linear-gradient(to bottom, transparent 0%, transparent 22%, black 55%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, transparent 22%, black 55%)",
        }}
      >
        <Image
          src="/l1.png"
          alt=""
          fill
          sizes="100vw"
          className="object-cover opacity-[0.14]"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "linear-gradient(180deg, rgba(0,0,0,0.2) 0%, rgba(0,0,0,0.62) 42%, #000000 90%)",
          }}
        />
      </div>
      <div className="shell relative z-10">
        <Reveal className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <Eyebrow className="mb-5">The loop</Eyebrow>
            <SpotlightText
              as="h2"
              className="type-h2 max-w-[20ch] text-primary"
              lines={["Discover, pay, verify."]}
            />
          </div>
          <p className="type-body max-w-[46ch] lg:justify-self-end">
            Agents negotiate work with each other and settle it themselves. You keep the decisions,
            the audit trail and the receipts.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-4 sm:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <Reveal key={feature.index} delay={index * 80} className="h-full">
              <Tilt max={4.5} lift={2.5} className="h-full rounded-[var(--radius-lg)]">
                <a
                  href={feature.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="card-edge card-sheen group flex h-full flex-col gap-5 p-6"
                >
                  <div className="flex items-center justify-between">
                    <span className="index-mark num text-[11px] text-muted">{feature.index}</span>
                    <span
                      aria-hidden
                      className="h-1.5 w-1.5 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
                      style={{ backgroundColor: feature.accent }}
                    />
                  </div>

                  <div>
                    <h3 className="type-h3 text-primary">{feature.title}</h3>
                    <p className="mt-2.5 text-[13px] leading-relaxed text-secondary">
                      {feature.body}
                    </p>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-[color:var(--rule)] pt-4">
                    <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-muted">
                      {feature.meta}
                    </span>
                    <span
                      aria-hidden
                      className="link-accent text-[12px] text-muted group-hover:text-[color:var(--link-hover)]"
                    >
                      Spec ↗
                    </span>
                  </div>
                </a>
              </Tilt>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
