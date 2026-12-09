"use client";

import { useId, useState, type ReactNode } from "react";

type Item = {
  id?: string;
  question: ReactNode;
  answer: ReactNode;
};

type Props = {
  items: Item[];
  defaultOpen?: number | null;
  /** Only one row open at a time. */
  exclusive?: boolean;
  className?: string;
  name?: string;
};

/**
 * FAQ accordion with a real height animation (grid-template-rows) that keeps
 * the content in the DOM for find-in-page and screen readers.
 */
export function Accordion({
  items,
  defaultOpen = 0,
  exclusive = true,
  className = "",
  name,
}: Props) {
  const uid = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(defaultOpen);

  return (
    <div className={`border-t border-[color:var(--rule)] ${className}`.trim()}>
      {items.map((item, index) => {
        const open = openIndex === index;
        const panelId = `${uid}-panel-${index}`;
        const buttonId = `${uid}-button-${index}`;
        return (
          <div key={item.id ?? index} className="border-b border-[color:var(--rule)]">
            <h3>
              <button
                type="button"
                id={buttonId}
                aria-expanded={open}
                aria-controls={panelId}
                data-accordion-name={name}
                onClick={() => setOpenIndex(open ? null : index)}
                className="group flex w-full cursor-pointer items-start gap-4 py-6 text-left sm:gap-6"
              >
                <span className="num mt-1 shrink-0 text-[11px] text-muted">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="flex-1 font-display text-[16px] font-medium leading-snug tracking-tight text-primary transition-colors duration-150 group-hover:text-[color:var(--link-hover)] sm:text-[18px]">
                  {item.question}
                </span>
                <span
                  aria-hidden
                  className={`relative mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-secondary transition-colors duration-150 ${
                    open
                      ? "border-[color:var(--link-hover)]/50 text-[color:var(--link-hover)]"
                      : "border-[color:var(--rule-strong)] group-hover:border-[color:var(--fg-2)]"
                  }`}
                >
                  <span className="absolute h-px w-2.5 bg-current" />
                  <span
                    className={`absolute h-2.5 w-px bg-current transition-transform duration-200 ${
                      open ? "scale-y-0" : ""
                    }`}
                  />
                </span>
              </button>
            </h3>
            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className="grid transition-[grid-template-rows] duration-[260ms] ease-[var(--ease-in-out)]"
              style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
            >
              <div className="overflow-hidden">
                <p className="max-w-[62ch] pb-7 pl-[2.1rem] text-[13.5px] leading-relaxed text-secondary sm:pl-[3rem]">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
