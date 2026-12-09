"use client";

import { m, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef } from "react";

type Props = {
  className?: string;
  /** Tint stops for the thread itself. */
  from?: string;
  to?: string;
};

/**
 * A vertical rule that draws itself as the list scrolls past — the connector in
 * a timeline, filled by how far you have read.
 *
 * Scroll-linked rather than time-based, so it tracks the reader instead of
 * guessing; spring-smoothed so it never stutters against wheel events.
 */
export function RailThread({
  className = "",
  from = "rgba(162,148,255,0.75)",
  to = "rgba(162,148,255,0.12)",
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 82%", "end 58%"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 110, damping: 28, mass: 0.4 });
  const scaleY = useTransform(smooth, [0, 1], [0, 1]);

  return (
    <div ref={ref} aria-hidden className={`rail-thread ${className}`.trim()}>
      <div className="absolute inset-0" style={{ background: "rgba(255,255,255,0.06)" }} />
      <m.div
        className="absolute inset-0 origin-top"
        style={{
          background: `linear-gradient(180deg, ${from} 0%, ${to} 100%)`,
          scaleY: reduce ? 1 : scaleY,
        }}
      />
    </div>
  );
}
