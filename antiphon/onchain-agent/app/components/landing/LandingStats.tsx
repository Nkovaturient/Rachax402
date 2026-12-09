import { CountUp } from "@/app/components/ui/CountUp";
import { Reveal } from "@/app/components/ui/Reveal";

type Stat = {
  value: number;
  label: string;
  note: string;
  prefix?: string;
  suffix?: string;
  decimals?: number;
};

const STATS: Stat[] = [
  { value: 17, suffix: "", label: "SDG specialists", note: "one per goal, same rails" },
  { value: 3, suffix: "", label: "Protocol rails", note: "discover · pay · verify" },
  { value: 0.1, decimals: 1, prefix: "$", label: "Per upload", note: "IPFS storage and agent credit" },
  { value: 0.01, decimals: 2, prefix: "$", label: "Per analysis", note: "settled, not invoiced" },
];

export function LandingStats() {
  return (
    <section className="relative py-20 sm:py-24 lg:py-28">
      <div className="shell relative z-10">
        <div className="grid grid-cols-2 divide-[color:var(--rule)] border-y border-[color:var(--rule)] sm:grid-cols-4 sm:divide-x">
          {STATS.map((stat, index) => (
            <Reveal
              key={stat.label}
              delay={index * 70}
              y={14}
              blur={4}
              className={`group/stat relative flex flex-col gap-1.5 py-6 sm:px-6 ${
                index === 0 ? "sm:pl-0" : ""
              } ${index === STATS.length - 1 ? "sm:pr-0" : ""}`}
            >
              {/* the tick that anchors each figure to the hairline above it */}
              <span
                aria-hidden
                className="absolute left-0 top-0 h-2 w-px bg-[color:var(--rule-strong)] transition-colors duration-300 group-hover/stat:bg-[color:var(--color-signal)] sm:left-6"
                style={index === 0 ? { left: 0 } : undefined}
              />
              <p className="num text-[1.75rem] font-medium leading-none text-primary sm:text-[2rem]">
                <CountUp
                  value={stat.value}
                  decimals={stat.decimals ?? 0}
                  prefix={stat.prefix ?? ""}
                  suffix={stat.suffix ?? ""}
                />
              </p>
              <p className="text-[12px] tracking-[0.01em] text-secondary">{stat.label}</p>
              <p className="text-[11px] text-muted">{stat.note}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
