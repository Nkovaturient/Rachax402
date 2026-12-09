import type { ReactNode } from "react";
import { Eyebrow } from "@/app/components/ui/Eyebrow";
import { SpotlightText } from "@/app/components/motion/SpotlightText";

type Props = {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

/**
 * Shared section header: pill eyebrow, display title, optional action.
 *
 * A string title gets the masked line reveal, so every product surface lands
 * its headings with the same cadence as the landing page. Rich titles fall
 * through to the static heading rather than being coerced.
 */
export function SectionHead({ eyebrow, title, description, action, className = "" }: Props) {
  return (
    <header
      className={`flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between ${className}`.trim()}
    >
      <div className="min-w-0">
        {eyebrow ? (
          <Eyebrow className="mb-3" pip={false}>
            {eyebrow}
          </Eyebrow>
        ) : null}
        {typeof title === "string" ? (
          <SpotlightText as="h2" className="type-h2 max-w-[24ch] text-primary" lines={[title]} />
        ) : (
          <h2 className="type-h2 max-w-[24ch] text-primary">{title}</h2>
        )}
        {description ? <p className="type-body mt-3 max-w-[52ch]">{description}</p> : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}
