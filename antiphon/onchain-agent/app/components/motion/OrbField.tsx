"use client";

import { useEffect, useRef } from "react";

type Props = {
  /** Extra class for the wrapper. */
  className?: string;
  /** Dots are clamped between these counts regardless of viewport. */
  points?: [min: number, max: number];
  /** Rotation speed multiplier. */
  speed?: number;
};

type Dot = { x: number; y: number; z: number };

const DEFAULT_POINTS: [number, number] = [70, 150];

/**
 * Dot-matrix sphere with two orbital rings — the volumetric anchor from the
 * reference hero, done in 2D canvas so it costs no WebGL context.
 *
 * Budget guards: DPR capped at 1.5, dot count capped, one rAF loop that stops
 * whenever the orb is off-screen or the tab is hidden, and a single static
 * frame for reduced-motion users.
 */
export function OrbField({ className = "", points = DEFAULT_POINTS, speed = 1 }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let radius = 0;
    let dots: Dot[] = [];

    const buildDots = () => {
      const target = Math.round(
        Math.min(points[1], Math.max(points[0], (width * height) / 5200)),
      );
      const next: Dot[] = [];
      // Fibonacci sphere — even coverage without clustering at the poles.
      const golden = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < target; i += 1) {
        const y = 1 - (i / (target - 1)) * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = golden * i;
        next.push({ x: Math.cos(theta) * r, y, z: Math.sin(theta) * r });
      }
      dots = next;
    };

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      width = rect.width;
      height = rect.height;
      radius = Math.min(width, height) * 0.4;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildDots();
    };

    let rx = -0.32;
    let ry = 0.5;

    const draw = (rotateX: number, rotateY: number) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;
      const focal = radius * 3.1;

      // orbital rings — drawn first, behind the points
      for (const [tilt, squash, tone, weight] of [
        [0.42, 0.28, 0.48, 1.35],
        [-0.55, 0.36, 0.28, 1.1],
        [0.12, 0.22, 0.18, 0.9],
      ] as const) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.beginPath();
        ctx.ellipse(0, 0, radius * 1.38, radius * 1.38 * squash, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(197,190,255,${tone})`;
        ctx.lineWidth = weight;
        ctx.stroke();
        ctx.restore();
      }

      const cosY = Math.cos(rotateY);
      const sinY = Math.sin(rotateY);
      const cosX = Math.cos(rotateX);
      const sinX = Math.sin(rotateX);

      for (const dot of dots) {
        // rotate around Y, then X
        const x1 = dot.x * cosY - dot.z * sinY;
        const z1 = dot.x * sinY + dot.z * cosY;
        const y1 = dot.y * cosX - z1 * sinX;
        const z2 = dot.y * sinX + z1 * cosX;

        const depth = (z2 + 1) / 2; // 0 = far, 1 = near
        const scale = focal / (focal - z2 * radius * 0.55);
        const px = cx + x1 * radius * scale;
        const py = cy + y1 * radius * scale;

        const size = 0.7 + depth * 1.45;
        const alpha = 0.16 + depth * 0.72;
        // near dots run white, far dots settle into violet
        const mix = depth;
        const r = Math.round(120 + mix * 132);
        const g = Math.round(108 + mix * 143);
        const b = 255;
        ctx.fillStyle = `rgba(${r},${g},${b},${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    resize();
    draw(rx, ry);

    if (reduce) return;

    let raf = 0;
    let last = 0;
    let visible = false;

    const tick = (time: number) => {
      const delta = time - last;
      if (delta < 15) {
        raf = requestAnimationFrame(tick);
        return;
      }
      last = time;
      ry += 0.00028 * delta * speed;
      rx = -0.32 + Math.sin(time * 0.00013) * 0.12;
      draw(rx, ry);
      raf = requestAnimationFrame(tick);
    };

    const start = () => {
      if (raf || !visible) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };

    const io = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting ?? false;
        if (visible) start();
        else stop();
      },
      { rootMargin: "120px" },
    );
    io.observe(wrap);

    const onVisibility = () => {
      if (document.hidden) stop();
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const ro = new ResizeObserver(() => {
      resize();
      draw(rx, ry);
    });
    ro.observe(wrap);

    return () => {
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [points, speed]);

  return (
    <div ref={wrapRef} className={`pointer-events-none ${className}`} aria-hidden>
      <div className="orb-glow" />
      <canvas ref={canvasRef} className="relative block h-full w-full" />
    </div>
  );
}
