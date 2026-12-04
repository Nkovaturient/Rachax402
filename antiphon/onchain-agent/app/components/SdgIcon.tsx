export function SdgIcon({
  number,
  accentColor,
  size = 48,
}: {
  number: number;
  accentColor: string;
  size?: number;
}) {
  return (
    <div
      className="relative flex shrink-0 items-center justify-center rounded-lg border font-mono font-semibold"
      style={{
        width: size,
        height: size,
        color: `color-mix(in srgb, ${accentColor} 82%, white)`,
        backgroundColor: `color-mix(in srgb, ${accentColor} 14%, transparent)`,
        borderColor: `color-mix(in srgb, ${accentColor} 34%, transparent)`,
        ["--agent-accent" as string]: accentColor,
      }}
      aria-label={`SDG ${number}`}
    >
      <span style={{ fontSize: size * 0.34, lineHeight: 1 }}>{number}</span>
    </div>
  );
}
