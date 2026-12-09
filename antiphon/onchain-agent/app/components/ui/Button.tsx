import type { ButtonHTMLAttributes, ReactNode } from "react";

const VARIANT = {
  primary: "btn-primary",
  ghost: "btn-ghost",
  quiet: "btn-quiet",
  danger: "btn-danger",
} as const;

const SIZE = {
  sm: "btn-sm",
  md: "",
  lg: "btn-lg",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof VARIANT;
  size?: keyof typeof SIZE;
  block?: boolean;
  loading?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
};

function Spinner() {
  return (
    <span
      aria-hidden
      className="inline-block h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-current/25 border-t-current"
    />
  );
}

/** Single button surface: consistent heights, variants, and a real loading state. */
export function Button({
  variant = "primary",
  size = "md",
  block = false,
  loading = false,
  iconLeft,
  iconRight,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`btn ${VARIANT[variant]} ${SIZE[size]} ${block ? "btn-block" : ""} ${className}`.trim()}
      {...rest}
    >
      {loading ? <Spinner /> : iconLeft}
      {children}
      {loading ? null : iconRight}
    </button>
  );
}
