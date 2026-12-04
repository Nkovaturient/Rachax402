const STATS = [
  { value: "~22s", label: "Agent tool execution" },
  { value: "$0.01", label: "USDC per CSV analysis" },
  { value: "~2.5s", label: "ERC-8004 on-chain discovery" },
] as const;

export function LandingStats() {
  return (
    <section className="section-tight">
      <div className="shell">
        <div className="reveal grid grid-cols-1 divide-y divide-white/[0.08] border-y border-white/[0.08] sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {STATS.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-1.5 py-6 sm:px-7 sm:first:pl-0 sm:last:pr-0">
              <p className="num text-[1.75rem] font-medium leading-none text-primary sm:text-[2rem]">
                {stat.value}
              </p>
              <p className="text-[12px] tracking-[0.01em] text-muted">{stat.label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
