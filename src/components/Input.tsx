import { inputClass } from "./styles";
type Props = React.InputHTMLAttributes<HTMLInputElement> & {
    peso?: boolean;
};
/** A text box; `peso` adds a ₱ in front and a number keyboard on phones. */
export function Input({ peso, className = "", ...props }: Props) {
    if (!peso)
        return <input className={`${inputClass} ${className}`} {...props}/>;
    return (<div className="relative">
      <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-body">₱</span>
      <input inputMode="decimal" autoComplete="off" className={`${inputClass} pl-8 tabular-nums ${className}`} {...props}/>
    </div>);
}
export function Checkbox({ label, className = "", ...props }: React.InputHTMLAttributes<HTMLInputElement> & {
    label: React.ReactNode;
}) {
    return (<label className={`flex min-h-12 cursor-pointer items-center gap-3 ${className}`}>
      <input type="checkbox" className="size-5 accent-brand" {...props}/>
      <span className="text-ink">{label}</span>
    </label>);
}
