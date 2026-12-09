import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

type Shared = {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  wrapperClassName?: string;
};

type FieldProps = Shared & InputHTMLAttributes<HTMLInputElement>;

/** Text input with optional label, hint and error, all token-driven. */
export function Field({
  label,
  hint,
  error,
  wrapperClassName = "",
  className = "",
  id,
  ...rest
}: FieldProps) {
  const fieldId = id ?? rest.name;
  return (
    <div className={wrapperClassName}>
      {label ? (
        <label
          htmlFor={fieldId}
          className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted"
        >
          {label}
        </label>
      ) : null}
      <input
        id={fieldId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${fieldId}-help` : undefined}
        className={`field ${error ? "!border-red-400/50" : ""} ${className}`.trim()}
        {...rest}
      />
      {error || hint ? (
        <p
          id={`${fieldId}-help`}
          className={`mt-1.5 text-[11.5px] leading-relaxed ${error ? "text-red-300" : "text-muted"}`}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

type TextAreaProps = Shared & TextareaHTMLAttributes<HTMLTextAreaElement>;

export function TextArea({
  label,
  hint,
  error,
  wrapperClassName = "",
  className = "",
  id,
  rows = 4,
  ...rest
}: TextAreaProps) {
  const fieldId = id ?? rest.name;
  return (
    <div className={wrapperClassName}>
      {label ? (
        <label
          htmlFor={fieldId}
          className="mb-1.5 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted"
        >
          {label}
        </label>
      ) : null}
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${fieldId}-help` : undefined}
        className={`field resize-y ${error ? "!border-red-400/50" : ""} ${className}`.trim()}
        {...rest}
      />
      {error || hint ? (
        <p
          id={`${fieldId}-help`}
          className={`mt-1.5 text-[11.5px] leading-relaxed ${error ? "text-red-300" : "text-muted"}`}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
