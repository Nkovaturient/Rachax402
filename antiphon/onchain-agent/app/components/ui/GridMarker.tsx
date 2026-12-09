const CELLS = 7;

/** Deterministic 7×7 cell pattern — the brand's matrix motif (no randomness on render). */
function isOn(index: number, seed: number) {
  const value = Math.sin((index + 1) * (seed + 1) * 12.9898) * 43758.5453;
  return value - Math.floor(value) > 0.52;
}

type Props = {
  size?: number;
  accent?: string;
  seed?: number;
  /** Cell opacity for the "on" dots. */
  opacity?: number;
  className?: string;
};

/**
 * 7×7 marker grid used as a section mark, icon fallback and 404 graphic.
 * Purely decorative, so it stays out of the accessibility tree.
 */
export function GridMarker({
  size = 40,
  accent = "#dfff00",
  seed = 3,
  opacity = 0.85,
  className = "",
}: Props) {
  const cells = Array.from({ length: CELLS * CELLS }, (_, index) => ({
    index,
    x: index % CELLS,
    y: Math.floor(index / CELLS),
    on: isOn(index, seed),
  }));

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${CELLS} ${CELLS}`}
      className={className}
      aria-hidden
      focusable="false"
    >
      {cells.map((cell) =>
        cell.on ? (
          <rect
            key={cell.index}
            x={cell.x + 0.08}
            y={cell.y + 0.08}
            width={0.84}
            height={0.84}
            rx={0.14}
            fill={accent}
            opacity={opacity}
          />
        ) : null,
      )}
    </svg>
  );
}
