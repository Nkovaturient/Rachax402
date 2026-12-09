"use client";

import { m } from "motion/react";
import type { ReactNode } from "react";
import { DUR, EASE_FLOW, REVEAL, VIEWPORT } from "@/lib/motion/tokens";

type Tag = "div" | "li" | "span" | "section" | "p" | "ul" | "figure";

type Props = {
  children: ReactNode;
  /** Stagger in milliseconds. */
  delay?: number;
  /** Travel distance in pixels. */
  y?: number;
  /** Starting blur in pixels — the "focus-pull" that makes type feel like it lands. */
  blur?: number;
  /** Starting scale, clamped just under 1 so the settle reads as depth, not zoom. */
  scale?: number;
  className?: string;
  as?: Tag;
};

const COMPONENTS = {
  div: m.div,
  li: m.li,
  span: m.span,
  section: m.section,
  p: m.p,
  ul: m.ul,
  figure: m.figure,
} as const;

/**
 * Appear-in on scroll, once. Opacity, lift, focus-pull and a hair of scale —
 * all compositor-only properties, so a page with forty of these still scrolls
 * at frame rate. Reduced motion is handled by MotionConfig at the root.
 */
export function Reveal({
  children,
  delay = 0,
  y = REVEAL.y,
  blur = REVEAL.blur,
  scale = REVEAL.scale,
  className = "",
  as = "div",
}: Props) {
  const Tag = COMPONENTS[as];

  return (
    <Tag
      className={`js-reveal ${className}`.trim()}
      initial={{ opacity: 0, y, scale, filter: `blur(${blur}px)` }}
      whileInView={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      viewport={VIEWPORT}
      transition={{ duration: DUR.flow, ease: EASE_FLOW, delay: delay / 1000 }}
    >
      {children}
    </Tag>
  );
}
