type Props = {
  className?: string;
  /** Lines of body copy to reserve. */
  lines?: number;
  /** Render a title bar skeleton above the lines. */
  title?: boolean;
};

/** Static shimmer placeholder; animation is disabled under reduced motion. */
export function Skeleton({ className = "", lines = 3, title = false }: Props) {
  return (
    <div className={`space-y-2 ${className}`.trim()} aria-hidden>
      {title ? <div className="skeleton h-4 w-2/5" /> : null}
      {Array.from({ length: lines }).map((_, index) => (
        <div
          key={index}
          className="skeleton h-3"
          style={{ width: `${100 - index * 12}%` }}
        />
      ))}
    </div>
  );
}
