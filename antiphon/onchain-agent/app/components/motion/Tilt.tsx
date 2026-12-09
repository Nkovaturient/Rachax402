"use client";

import {
  m,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from "motion/react";
import { useRef, type ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Maximum rotation in degrees. 4–7 reads as depth; above that it reads as a toy. */
  max?: number;
  /** Lift on hover. */
  lift?: number;
  /** Soft light that follows the pointer across the surface. */
  glare?: boolean;
  className?: string;
};

/**
 * Pointer-driven 3D tilt. Springs run on motion values, so a tilt costs two
 * compositor transforms per frame and no React renders.
 *
 * Skipped entirely for touch pointers and reduced-motion users — the card simply
 * stays flat there, which is the correct mobile behaviour anyway.
 */
export function Tilt({ children, max = 5.5, lift = 4, glare = true, className = "" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const rx = useSpring(0, { stiffness: 240, damping: 26, mass: 0.6 });
  const ry = useSpring(0, { stiffness: 240, damping: 26, mass: 0.6 });
  const scale = useSpring(1, { stiffness: 240, damping: 26, mass: 0.6 });

  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useSpring(0, { stiffness: 180, damping: 30 });
  const glareBg = useMotionTemplate`radial-gradient(440px circle at ${glareX}% ${glareY}%, rgba(162,148,255,0.16), rgba(162,148,255,0.05) 34%, transparent 62%)`;

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || event.pointerType !== "mouse") return;
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    ry.set((px - 0.5) * max * 2);
    rx.set(-(py - 0.5) * max * 2);
    glareX.set(px * 100);
    glareY.set(py * 100);
  };

  const onPointerEnter = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || event.pointerType !== "mouse") return;
    scale.set(1 + lift / 100);
    if (glare) glareOpacity.set(1);
  };

  const onPointerLeave = () => {
    rx.set(0);
    ry.set(0);
    scale.set(1);
    glareOpacity.set(0);
  };

  return (
    <m.div
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      className={`relative [transform-style:preserve-3d] ${className}`}
      style={{ rotateX: rx, rotateY: ry, scale, transformPerspective: 1000 }}
    >
      {children}
      {glare ? (
        <m.span
          aria-hidden
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{ background: glareBg, opacity: glareOpacity }}
        />
      ) : null}
    </m.div>
  );
}
