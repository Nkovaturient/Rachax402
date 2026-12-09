import Link from "next/link";
import Image from "next/image";
import { Reveal } from "@/app/components/ui/Reveal";

const PRODUCT_LINKS = [
  { label: "Marketplace", href: "/marketplace" },
  { label: "AgentA orchestrator", href: "/agent/agenta" },
  { label: "17 SDG agents", href: "/marketplace" },
] as const;

const PROTOCOL_LINKS = [
  { label: "ERC-8004 registry", href: "https://github.com/polus-dev/erc-8004" },
  { label: "x402 payments", href: "https://github.com/coinbase/x402" },
  { label: "Pinata IPFS", href: "https://www.pinata.cloud/" },
  { label: "Base network", href: "https://base.org" },
] as const;

const RESOURCE_LINKS = [
  { label: "Repository", href: "https://github.com/Nkovaturient/Rachax402" },
  { label: "UN SDG goals", href: "https://sdgs.un.org/goals" },
  { label: "Hedera network", href: "https://hedera.com" },
] as const;

function FooterColumn({
  title,
  links,
}: {
  title: string;
  links: readonly { label: string; href: string }[];
}) {
  return (
    <div>
      <p className="label-caps mb-4">{title}</p>
      <ul className="space-y-1">
        {links.map((link) => {
          const external = link.href.startsWith("http");
          return (
            <li key={link.label}>
              <Link
                href={link.href}
                {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                className="inline-block py-1 text-[13px] text-secondary transition-[color,transform] duration-200 hover:translate-x-0.5 hover:text-primary"
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer relative mt-auto">
      <div className="shell py-14 sm:py-16">
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <Reveal className="col-span-2 lg:col-span-1">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <Image
                src="/Rachax402-logo.png"
                alt="Antiphon"
                width={26}
                height={26}
                className="rounded-md"
                unoptimized
              />
              <span className="font-display text-[15px] font-medium tracking-tight text-primary">
                Antiphon
              </span>
            </Link>
            <p className="mt-4 max-w-[24ch] text-[13px] leading-relaxed text-secondary">
              Agent-to-agent coordination for sustainable development work. Discover, pay, verify —
              on-chain.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[color:var(--rule)] px-2.5 py-1">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[color:var(--color-signal)] opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[color:var(--color-signal)]" />
              </span>
              <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-secondary">
                Base · Hedera live
              </span>
            </div>
          </Reveal>

          <Reveal delay={60}>
            <FooterColumn title="Product" links={PRODUCT_LINKS} />
          </Reveal>
          <Reveal delay={110}>
            <FooterColumn title="Protocols" links={PROTOCOL_LINKS} />
          </Reveal>
          <Reveal delay={160}>
            <FooterColumn title="Resources" links={RESOURCE_LINKS} />
          </Reveal>
        </div>
      </div>

      <Reveal y={24}>
        <div aria-hidden className="pointer-events-none select-none overflow-hidden text-center">
          <p
            className="font-display font-medium leading-[0.78] tracking-[-0.05em]"
            style={{
              fontSize: "clamp(3.5rem, 13.5vw, 11rem)",
              color: "color-mix(in srgb, var(--fg-1) 7%, transparent)",
            }}
          >
          ANTIPHON
          </p>
        </div>
      </Reveal>

      <div>
        <div className="shell flex flex-col gap-3 py-5 text-[11px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Rachax402 · Antiphon</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {/* <span className="font-mono uppercase tracking-[0.1em]">ERC-8004 · x402 · IPFS</span> */}
            {/* <Link
              href="https://github.com/Nkovaturient/Rachax402"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-secondary"
            >
              GitHub
            </Link>
            <Link href="/login" className="transition-colors hover:text-secondary">
              Sign in
            </Link> */}
          </div>
        </div>
      </div>
    </footer>
  );
}
