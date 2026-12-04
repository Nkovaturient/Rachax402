const NODES = [
  { cx: 200, cy: 56, fill: "#dfff00", label: "discover" },
  { cx: 344, cy: 200, fill: "#7ee2b8", label: "pay" },
  { cx: 200, cy: 344, fill: "#5eead4", label: "verify" },
  { cx: 56, cy: 200, fill: "#b39dfa", label: "store" },
] as const;

export function CoordinationMesh() {
  return (
    <div
      className="relative hidden items-center justify-center lg:flex"
      aria-hidden
    >
      <div className="absolute inset-0 rounded-2xl border border-white/[0.06]" />
      <div
        className="absolute inset-0 rounded-2xl opacity-[0.5]"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(223,255,0,0.07) 0%, transparent 62%)",
        }}
      />
      <svg viewBox="0 0 400 400" className="relative h-auto w-full max-w-[26rem]" fill="none">
        <defs>
          <filter id="nodeGlow" x="-80%" y="-80%" width="260%" height="260%">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        <circle cx="200" cy="200" r="144" stroke="rgba(246,240,228,0.07)" strokeWidth="1" />
        <circle
          cx="200"
          cy="200"
          r="112"
          stroke="rgba(223,255,0,0.16)"
          strokeWidth="1"
          strokeDasharray="2 9"
          className="mesh-orbit"
          style={{ transformOrigin: "200px 200px" }}
        />
        <circle
          cx="200"
          cy="200"
          r="78"
          stroke="rgba(246,240,228,0.08)"
          strokeWidth="1"
          strokeDasharray="1 7"
          className="mesh-orbit-reverse"
          style={{ transformOrigin: "200px 200px" }}
        />

        {NODES.map((n) => (
          <line
            key={n.label}
            x1="200"
            y1="200"
            x2={n.cx}
            y2={n.cy}
            stroke="rgba(246,240,228,0.1)"
            strokeWidth="1"
          />
        ))}
        {NODES.map((n, i) => (
          <line
            key={`flow-${n.label}`}
            x1="200"
            y1="200"
            x2={n.cx}
            y2={n.cy}
            stroke={n.fill}
            strokeWidth="1"
            strokeOpacity="0.35"
            className="mesh-flow"
            style={{ animationDelay: `${i * 0.45}s` }}
          />
        ))}

        {NODES.map((n) => (
          <g key={n.label} filter="url(#nodeGlow)">
            <circle cx={n.cx} cy={n.cy} r="4.5" fill={n.fill} className="mesh-pulse" />
          </g>
        ))}

        {NODES.map((n) => {
          const below = n.cy > 200;
          return (
            <text
              key={`label-${n.label}`}
              x={n.cx}
              y={n.cy + (below ? 22 : -14)}
              textAnchor="middle"
              fill="rgba(169,162,150,0.85)"
              fontSize="8.5"
              letterSpacing="1.4"
              fontFamily="var(--font-mono)"
            >
              {n.label.toUpperCase()}
            </text>
          );
        })}

        <circle cx="200" cy="200" r="34" fill="#0b0a09" stroke="rgba(246,240,228,0.14)" strokeWidth="1" />
        <text
          x="200"
          y="198"
          textAnchor="middle"
          fill="#f6f1e6"
          fontSize="9"
          letterSpacing="1.2"
          fontFamily="var(--font-mono)"
          fontWeight="600"
        >
          A2A
        </text>
        <text
          x="200"
          y="211"
          textAnchor="middle"
          fill="rgba(117,111,101,0.95)"
          fontSize="7"
          letterSpacing="1.4"
          fontFamily="var(--font-mono)"
        >
          HUB
        </text>
      </svg>
    </div>
  );
}
