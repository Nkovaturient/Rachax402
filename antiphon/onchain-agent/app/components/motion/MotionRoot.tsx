"use client";

import { LazyMotion, MotionConfig, domAnimation } from "motion/react";
import type { ReactNode } from "react";
import { DUR, EASE_FLOW } from "@/lib/motion/tokens";

/**
 * One motion provider for the whole app.
 * - `LazyMotion` keeps only the DOM animation feature set in the bundle.
 * - `reducedMotion="user"` makes every transform/opacity animation yield to
 *   `prefers-reduced-motion` without each component checking.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: DUR.flow, ease: EASE_FLOW }}
    >
      <LazyMotion features={domAnimation}>{children}</LazyMotion>
    </MotionConfig>
  );
}
