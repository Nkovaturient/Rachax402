"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

export type SelectOption = {
  value: string;
  label: string;
  hint?: string;
  dot?: string;
  disabled?: boolean;
};

type Placement = "bottom" | "top";

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  /** Accessible name for the trigger. */
  label: string;
  id?: string;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
  /** Hide the selected option's hint inside the trigger (the menu still shows it). */
  compactTrigger?: boolean;
};

const TYPEAHEAD_RESET_MS = 600;

/**
 * Accessible listbox that replaces native <select>: themed popup, full keyboard
 * support with real focus retention, and a flip when there is no room below.
 * Focus never leaves the trigger; the active option is announced through
 * aria-activedescendant.
 */
export function Select({
  value,
  onChange,
  options,
  label,
  id,
  size = "md",
  disabled = false,
  className = "",
  compactTrigger = false,
}: Props) {
  const reactId = useId();
  const triggerId = id ?? `select-${reactId}`;
  const listId = `${triggerId}-listbox`;

  const [open, setOpen] = useState(false);
  const [placement, setPlacement] = useState<Placement>("bottom");
  const [activeIndex, setActiveIndex] = useState(0);
  const [typeahead, setTypeahead] = useState("");
  const typeaheadTimer = useRef<number | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selectedIndex = useMemo(
    () => options.findIndex((option) => option.value === value),
    [options, value],
  );
  const selected = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const step = useCallback(
    (from: number, direction: 1 | -1) => {
      if (options.length === 0) return -1;
      let index = from;
      for (let i = 0; i < options.length; i += 1) {
        index = (index + direction + options.length) % options.length;
        if (!options[index]?.disabled) return index;
      }
      return from;
    },
    [options],
  );

  const openMenu = useCallback(
    (direction: 1 | -1 = 1) => {
      if (disabled || options.length === 0) return;
      const start =
        selectedIndex >= 0 && !options[selectedIndex]?.disabled
          ? selectedIndex
          : step(direction === 1 ? -1 : 0, direction);
      setActiveIndex(Math.max(0, start));
      setOpen(true);
    },
    [disabled, options, selectedIndex, step],
  );

  const closeMenu = useCallback((returnFocus = true) => {
    setOpen(false);
    setTypeahead("");
    if (returnFocus) triggerRef.current?.focus();
  }, []);

  const commit = useCallback(
    (option: SelectOption | undefined) => {
      if (!option || option.disabled) return;
      onChange(option.value);
      closeMenu();
    },
    [closeMenu, onChange],
  );

  /* Open upward when the viewport runs out of room below the trigger. */
  useEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    setPlacement(spaceBelow < 280 && spaceAbove > spaceBelow ? "top" : "bottom");
  }, [open]);

  /* Close on outside pointer down and when the viewport changes. */
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onResize = () => setOpen(false);
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  /* Keep the active option inside the menu's own scroll area. */
  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const node = list?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    if (!list || !node) return;
    const top = node.offsetTop;
    const bottom = top + node.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (bottom > list.scrollTop + list.clientHeight) {
      list.scrollTop = bottom - list.clientHeight + 4;
    }
  }, [open, activeIndex]);

  useEffect(() => {
    return () => {
      if (typeaheadTimer.current) window.clearTimeout(typeaheadTimer.current);
    };
  }, []);

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        openMenu(event.key === "ArrowUp" ? -1 : 1);
        return;
      }
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((index) => step(index, 1));
        return;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((index) => step(index, -1));
        return;
      case "Home":
        event.preventDefault();
        setActiveIndex(step(-1, 1));
        return;
      case "End":
        event.preventDefault();
        setActiveIndex(step(options.length, -1));
        return;
      case "Enter":
      case " ":
        event.preventDefault();
        commit(options[activeIndex]);
        return;
      case "Escape":
        event.preventDefault();
        closeMenu();
        return;
      case "Tab":
        setOpen(false);
        return;
      default: {
        if (event.key.length !== 1 || !/\S/.test(event.key)) return;
        const nextQuery = `${typeahead}${event.key}`.toLowerCase();
        setTypeahead(nextQuery);
        if (typeaheadTimer.current) window.clearTimeout(typeaheadTimer.current);
        typeaheadTimer.current = window.setTimeout(() => setTypeahead(""), TYPEAHEAD_RESET_MS);
        const match = options.findIndex(
          (option) => !option.disabled && option.label.toLowerCase().startsWith(nextQuery),
        );
        if (match >= 0) setActiveIndex(match);
      }
    }
  };

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        aria-activedescendant={open ? `${listId}-${activeIndex}` : undefined}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onTriggerKeyDown}
        className={`select-trigger ${size === "sm" ? "select-trigger--sm" : "select-trigger--md"}`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {selected?.dot ? (
            <span
              aria-hidden
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: selected.dot }}
            />
          ) : null}
          <span className="truncate">{selected?.label ?? "Select…"}</span>
          {selected?.hint && !compactTrigger ? (
            <span className="hidden truncate text-muted sm:inline">· {selected.hint}</span>
          ) : null}
        </span>
        <svg
          aria-hidden
          width="10"
          height="6"
          viewBox="0 0 10 6"
          fill="none"
          className={`shrink-0 text-muted transition-transform duration-150 ${open ? "rotate-180" : ""}`}
        >
          <path
            d="M1 1l4 4 4-4"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {open ? (
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={triggerId}
          tabIndex={-1}
          data-placement={placement}
          className="select-menu"
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              id={`${listId}-${index}`}
              data-index={index}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled || undefined}
              data-active={index === activeIndex}
              className="select-option"
              onMouseEnter={() => !option.disabled && setActiveIndex(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(option)}
            >
              {option.dot ? (
                <span
                  aria-hidden
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: option.dot }}
                />
              ) : null}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.hint ? (
                <span className="shrink-0 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                  {option.hint}
                </span>
              ) : null}
              {option.value === value ? (
                <svg
                  aria-hidden
                  width="11"
                  height="9"
                  viewBox="0 0 11 9"
                  fill="none"
                  className="shrink-0"
                >
                  <path
                    d="M1 4.5L4 7.5L10 1.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
