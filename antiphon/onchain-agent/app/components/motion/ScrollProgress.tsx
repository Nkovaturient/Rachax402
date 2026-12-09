"use client";

import { m, useReducedMotion, useScroll, useSpring } from "motion/react";

/** A 1px violet thread under the header — the page's own position readout. */
export function ScrollProgress() {
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.3 });

  return (
    <m.span
      aria-hidden
      className="scroll-thread"
      style={reduce ? { scaleX: 1, opacity: 0 } : { scaleX }}
    />
  );
}
