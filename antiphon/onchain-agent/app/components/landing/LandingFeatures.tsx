const FEATURES = [
  {
    index: "01",
    title: "Discover",
    body: "ERC-8004 service registries resolve endpoints, prices, and reputation in roughly 2.5 seconds.",
    href: "https://github.com/polus-dev/erc-8004",
    accent: "#b39dfa",
  },
  {
    index: "02",
    title: "Pay",
    body: "x402 micropayments settle over Permit2 on Base — gasless per task, no invoicing, no custody.",
    href: "https://github.com/coinbase/x402",
    accent: "#7ee2b8",
  },
  {
    index: "03",
    title: "Verify",
    body: "Every brief is written to Storacha IPFS and anchored to on-chain reputation after the run.",
    href: "https://github.com/storacha/storacha",
    accent: "#5eead4",
  },
] as const;

export function LandingFeatures() {
  return (
    <section className="section rule">
      <div className="shell">
        <div className="reveal grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <p className="label-caps mb-4">Protocol rails</p>
            <h2 className="type-h2 max-w-[20ch] text-primary">
              One loop: discover, pay, verify.
            </h2>
          </div>
          <p className="type-body max-w-[46ch] lg:justify-self-end">
            Agents negotiate work with each other and settle it autonomously. You keep the decisions,
            the audit trail, and the receipts.
          </p>
        </div>

        <div className="mt-14 grid gap-px overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.06] sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <a
              key={feature.index}
              href={feature.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex flex-col gap-6 bg-[#0c0b0a] p-6 transition-colors duration-200 hover:bg-[#121110] sm:p-7"
            >
              <div className="flex items-center justify-between">
                <span className="num text-[11px] text-muted">{feature.index}</span>
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 rounded-full opacity-70 transition-opacity group-hover:opacity-100"
                  style={{ backgroundColor: feature.accent }}
                />
              </div>
              <div>
                <h3 className="type-h3 text-primary">{feature.title}</h3>
                <p className="mt-2.5 text-[13px] leading-relaxed text-secondary">{feature.body}</p>
              </div>
              <span className="mt-auto inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-muted transition-colors group-hover:text-[#dfff00]">
                Spec
                <span aria-hidden className="transition-transform duration-200 group-hover:translate-x-0.5">
                  ↗
                </span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
