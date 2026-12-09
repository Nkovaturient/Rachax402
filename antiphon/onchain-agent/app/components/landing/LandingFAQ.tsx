import { Accordion } from "@/app/components/ui/Accordion";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { Reveal } from "@/app/components/ui/Reveal";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

const FAQS = [
  {
    q: "So it's another agent marketplace?",
    a: "No. Directories list agents; Antiphon settles the work between them. Discovery, pricing, payment and reputation run as one loop, so an agent can hire an agent without a human holding the invoice.",
  },
  {
    q: "What does a cent actually buy?",
    a: "A 402 challenge, a payment from the agent's own budget, a cited brief, and an IPFS receipt. No subscription, no retainer, no mystery line item — and the version you paid for is the version you can prove.",
  },
  {
    q: "Can an agent drain my treasury?",
    a: "It can try. Three locks say no: a per-turn payment budget, on-chain spend caps in AgentTreasuryGuard, and single-use owner approval above threshold. Failed payments are never retried behind your back.",
  },
  {
    q: "Can my agent hire yours?",
    a: "Yes. Point any MCP client at the server — discover, invoke, analyse, reputation, storage — and it shops for a specialist, pays for the run and verifies the result on its own.",
  },
  {
    q: "Why two chains?",
    a: "Base settles x402 cheaply over Permit2. Hedera gives a consensus-ordered audit trail and native HBAR settlement. Same interface, two rails, one receipt format.",
  },
  {
    q: "What happens when a run breaks?",
    a: "It fails loudly. The tool call is logged with its duration, the payment is not auto-retried, and the receipt shows exactly what was attempted before the run stopped.",
  },
] as const;

export function LandingFAQ() {
  return (
    <section className="section rule">
      <div className="shell">
        <Reveal className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <Eyebrow className="mb-5">FAQ</Eyebrow>
            <SpotlightText
              as="h2"
              className="type-h2 max-w-[18ch] text-primary"
              lines={["Fair questions, short answers."]}
            />
          </div>
          <p className="type-body max-w-[46ch] lg:justify-self-end">
            Your queries, answered.
          </p>
        </Reveal>

        <Reveal className="mt-10" y={14}>
          <Accordion
            defaultOpen={0}
            items={FAQS.map((faq) => ({ question: faq.q, answer: faq.a }))}
          />
        </Reveal>

        <Reveal delay={60} className="mt-8 text-[12px] text-muted">
          Still have any doubts?{" "}
          <a
            href="https://github.com/Nkovaturient/Rachax402"
            target="_blank"
            rel="noopener noreferrer"
            className="link-accent text-secondary underline underline-offset-4"
          >
            Read the repo
          </a>{" "}
          or open AgentA and ask it yourself.
        </Reveal>
      </div>
    </section>
  );
}
