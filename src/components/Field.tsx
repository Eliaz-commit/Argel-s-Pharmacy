import { cloneElement, isValidElement } from "react";
type Props = {
    id: string;
    label: React.ReactNode;
    hint?: React.ReactNode;
    error?: string;
    children: React.ReactElement;
    className?: string;
};
/** A label, the control, an optional hint and an error, linked to the control for screen readers. */
export function Field({ id, label, hint, error, children, className = "" }: Props) {
    const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined;
    const control = isValidElement(children)
        ? cloneElement(children as React.ReactElement<Record<string, unknown>>, {
            id, "aria-describedby": described, "aria-invalid": error ? true : undefined,
        })
        : children;
    return (<div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="font-medium text-ink">{label}</label>
      {control}
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      {error && <p id={`${id}-error`} className="text-sm font-medium text-danger">{error}</p>}
    </div>);
}
