/**
 * Shared motion vocabulary. Every animated surface reads from here so the
 * whole platform keeps one cadence instead of per-file durations.
 */

/** Expo-out. Fast start, long settle — the "calibrated flow" feel. */
export const EASE_FLOW = [0.16, 1, 0.3, 1] as const;
/** Softer in-out for crossfades and colour changes. */
export const EASE_SOFT = [0.22, 1, 0.36, 1] as const;
/** Slight overshoot for chips, dots and anything that "lands". */
export const EASE_SPRING = [0.34, 1.4, 0.64, 1] as const;

export const DUR = {
  micro: 0.16,
  quick: 0.28,
  base: 0.46,
  flow: 0.62,
  slow: 0.86,
} as const;

/** Reveal travel: [distance px, blur px, start scale]. */
export const REVEAL = {
  y: 22,
  blur: 7,
  scale: 0.986,
} as const;

export const VIEWPORT = { once: true, amount: 0.1, margin: "0px 0px -8% 0px" } as const;
