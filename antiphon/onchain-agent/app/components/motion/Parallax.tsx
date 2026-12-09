"use client";

import { m, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { useRef, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Vertical travel in pixels across the element's full scroll pass. Negative drifts up. */
  distance?: number;
  /** Optional scale drift, e.g. 0.04 to breathe in as it enters. */
  scaleBy?: number;
  className?: string;
};

/**
 * Scroll-linked depth. Uses `useScroll` + a spring so the movement trails the
 * scrollbar slightly and never snaps, which is what makes it read as parallax
 * rather than a transform.
 */
export function Parallax({ children, distance = 44, scaleBy = 0, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });

  const smooth = useSpring(scrollYProgress, { stiffness: 90, damping: 26, mass: 0.4 });
  const y = useTransform(smooth, [0, 1], [distance, -distance]);
  const scale = useTransform(smooth, [0, 1], [1, 1 + scaleBy]);

  return (
    <m.div
      ref={ref}
      className={className}
      style={reduce ? undefined : { y, scale: scaleBy ? scale : 1 }}
    >
      {children}
    </m.div>
  );
}
