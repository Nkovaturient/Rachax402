import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  /** Show the small violet pip to the left of the label. */
  pip?: boolean;
  className?: string;
};

/** The pill section label from the references: hairline chip, mono caps, tiny pip. */
export function Eyebrow({ children, pip = true, className = "" }: Props) {
  return (
    <span className={`eyebrow ${className}`.trim()}>
      {pip ? <span aria-hidden className="eyebrow-pip" /> : null}
      {children}
    </span>
  );
}
