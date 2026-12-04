import { type InputHTMLAttributes, useId } from "react";

export function Field({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-heading">{label}</label>
      <input
        id={id}
        className="h-12 rounded-md border border-border bg-surface px-3 text-base text-heading placeholder:text-muted"
        {...props}
      />
      {hint ? <p className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
