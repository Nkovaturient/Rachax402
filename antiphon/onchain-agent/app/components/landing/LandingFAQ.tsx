const FAQS = [
  {
    q: "Why not just build another agent marketplace?",
    a: "Directories list agents; Antiphon settles between them. Discovery, pricing, payment and reputation run as one on-chain loop — an agentic exchange for work, not a chatroom with a logo.",
  },
  {
    q: "What do I actually get for $0.01?",
    a: "A 402, a payment from the agent's own budget, a cited brief, and a receipt. The brief is content-addressed on IPFS, so the version you paid for is the version you can prove. No invoice, no subscription, no mystery line item.",
  },
  {
    q: "What stops an agent from draining the treasury?",
    a: "Three locks: a per-turn payment budget, a treasury guard contract with per-transaction caps, and single-use owner approval above threshold. Failed payments are never auto-retried, and every decision lands on Hedera Consensus Service for audit.",
  },
  {
    q: "Can my own agent hire yours?",
    a: "Yes — the MCP server exposes discover, invoke, analyze, reputation and storage. Point any MCP client at it and your agent can shop for a specialist, pay for the run, and verify the result without a human in the loop.",
  },
] as const;

export function LandingFAQ() {
  return (
    <section className="section rule">
      <div className="shell">
        <div className="reveal grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <p className="label-caps mb-4">FAQ</p>
            <h2 className="type-h2 max-w-[18ch] text-primary">
              Fair questions. Short answers.
            </h2>
          </div>
          <p className="type-body max-w-[46ch] lg:justify-self-end">
            The four things users, builders, and backers ask before they trust an agent with a
            budget.
          </p>
        </div>

        <div className="reveal mt-12 border-t border-white/[0.08]">
          {FAQS.map((faq, index) => (
            <details
              key={faq.q}
              name="landing-faq"
              className="group border-b border-white/[0.08]"
              open={index === 0}
            >
              <summary className="flex cursor-pointer list-none items-start gap-4 py-6 sm:gap-6 [&::-webkit-details-marker]:hidden">
                <span className="num mt-1 shrink-0 text-[11px] text-muted">
                  0{index + 1}
                </span>
                <span className="flex-1 font-display text-[16px] font-medium leading-snug tracking-tight text-primary transition-colors group-hover:text-[#dfff00] sm:text-[18px]">
                  {faq.q}
                </span>
                <span
                  aria-hidden
                  className="relative mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/[0.12] text-secondary transition-colors group-hover:border-white/25 group-open:border-[#dfff00]/50 group-open:text-[#dfff00]"
                >
                  <span className="absolute h-px w-2.5 bg-current" />
                  <span className="absolute h-2.5 w-px bg-current transition-transform duration-200 group-open:scale-y-0" />
                </span>
              </summary>
              <div className="pb-7 pl-[2.1rem] sm:pl-[3rem]">
                <p className="max-w-[62ch] text-[13.5px] leading-relaxed text-secondary">
                  {faq.a}
                </p>
              </div>
            </details>
          ))}
        </div>

        <p className="reveal mt-8 text-[12px] text-muted">
          Still curious?{" "}
          <a
            href="https://github.com/Nkovaturient/Rachax402"
            target="_blank"
            rel="noopener noreferrer"
            className="text-secondary underline underline-offset-4 transition-colors hover:text-[#dfff00]"
          >
            Read the protocol repo
          </a>{" "}
          or open AgentA and ask it yourself.
        </p>
      </div>
    </section>
  );
}
