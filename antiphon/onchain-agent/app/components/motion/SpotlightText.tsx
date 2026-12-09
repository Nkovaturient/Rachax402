"use client";

import { m, useReducedMotion } from "motion/react";
import { EASE_FLOW, VIEWPORT } from "@/lib/motion/tokens";

type Tone = "plain" | "accent" | "muted";

export type SpotlightLine = string | { text: string; tone?: Tone };

type Props = {
  lines: SpotlightLine[];
  /** Milliseconds between line landings. */
  step?: number;
  /** Delay for the first line. */
  delay?: number;
  className?: string;
  as?: "h1" | "h2" | "h3" | "p";
};

const COMPONENTS = { h1: m.h1, h2: m.h2, h3: m.h3, p: m.p } as const;

/**
 * The band lives on the line, never on a child: `background-clip: text` stops
 * painting the moment a descendant carries its own transform, so the gradient
 * element and the animating element have to be the same node. One gradient per
 * line therefore also means the dim slice travels the full width of the
 * headline instead of restarting on every word.
 */
const TONE_CLASS: Record<Tone, string> = {
  plain: "spotlight-grad",
  accent: "spotlight-grad-accent",
  muted: "text-muted",
};

/**
 * Section headline that rises out of a mask line by line, then gets crossed by
 * a slow light band — the dimmed-fragment state from the reference hero.
 *
 * Cost: one gradient layer per line, no per-letter JS, and the sweep runs as a
 * background-position animation on already-composited text.
 */
export function SpotlightText({
  lines,
  step = 104,
  delay = 70,
  className = "",
  as = "h2",
}: Props) {
  const Tag = COMPONENTS[as];
  const reduce = useReducedMotion();

  return (
    <Tag className={className}>
      {lines.map((line, index) => {
        const text = typeof line === "string" ? line : line.text;
        const tone: Tone = typeof line === "string" ? "plain" : (line.tone ?? "plain");

        return (
          <m.span
            key={`${text}-${index}`}
            className="block overflow-hidden pb-[0.16em] -mb-[0.16em]"
            initial={reduce ? undefined : "hidden"}
            whileInView={reduce ? undefined : "shown"}
            viewport={VIEWPORT}
          >
            {/*
             * The observer must sit on the clipping wrapper: a descendant that
             * starts translated out of an `overflow: hidden` box has no visible
             * area, so `whileInView` on it would never fire.
             */}
            <m.span
              className={`block ${TONE_CLASS[tone]} ${reduce ? "spotlight-static" : ""}`.trim()}
              variants={
                reduce
                  ? undefined
                  : {
                      hidden: { y: "108%", opacity: 0 },
                      shown: { y: "0%", opacity: 1 },
                    }
              }
              transition={{
                duration: 0.9,
                ease: EASE_FLOW,
                delay: (delay + index * step) / 1000,
              }}
            >
              {text}
            </m.span>
          </m.span>
        );
      })}
    </Tag>
  );
}
