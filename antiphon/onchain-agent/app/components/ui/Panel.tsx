import type { CSSProperties, ReactNode } from "react";

const VARIANT = {
  flat: "bg-[color:var(--panel)] border border-[color:var(--rule)]",
  raised: "surface-raised",
  glass: "glass",
  quiet: "border border-[color:var(--rule-faint)]",
} as const;

type Props = {
  children: ReactNode;
  variant?: keyof typeof VARIANT;
  /** Adds a 2px accent rule along the top edge. */
  accent?: string;
  interactive?: boolean;
  className?: string;
  style?: CSSProperties;
  as?: "div" | "section" | "aside" | "article";
};

/**
 * The one panel surface. Replaces the four near-identical glass classes with a
 * single radius/elevation contract so blur cost stays predictable.
 */
export function Panel({
  children,
  variant = "flat",
  accent,
  interactive = false,
  className = "",
  style,
  as: Tag = "div",
}: Props) {
  return (
    <Tag
      className={`relative overflow-hidden rounded-[var(--radius-md)] ${VARIANT[variant]} ${
        interactive
          ? "transition-[transform,border-color,background-color] duration-200 ease-[var(--ease-out)] hover:-translate-y-0.5 hover:border-[color:var(--rule-strong)]"
          : ""
      } ${className}`.trim()}
      style={style}
    >
      {accent ? (
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-px opacity-70"
          style={{ background: `linear-gradient(90deg, ${accent}, transparent 72%)` }}
        />
      ) : null}
      {children}
    </Tag>
  );
}
