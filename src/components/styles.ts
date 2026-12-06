// Class strings shared by server and client components.
const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-5 font-semibold whitespace-nowrap " +
    "transition-colors select-none disabled:cursor-not-allowed disabled:opacity-60";
const kinds = {
    primary: "bg-brand text-white hover:bg-brand-hover",
    secondary: "border border-line bg-card text-ink hover:bg-sunken",
    danger: "bg-danger text-white hover:bg-danger-hover",
    ghost: "text-brand hover:bg-brand-soft",
};
export type ButtonKind = keyof typeof kinds;
export const buttonClass = (kind: ButtonKind = "primary", extra = "") => `${button} ${kinds[kind]} ${extra}`;
export const inputClass = "min-h-12 w-full rounded-xl border border-line bg-card px-3.5 text-ink placeholder:text-muted " +
    "focus:border-brand aria-[invalid=true]:border-danger disabled:bg-sunken";
export const linkClass = "font-medium text-brand underline-offset-2 hover:underline";
