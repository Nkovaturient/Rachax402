import type { ReactNode } from "react";

/**
 * Route-level enter transition. The wrapper keeps flex sizing intact so pages
 * that rely on `flex-grow` still fill the viewport, and the animation is
 * disabled automatically under `prefers-reduced-motion`.
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="route-enter flex min-h-0 flex-1 flex-col">{children}</div>;
}
