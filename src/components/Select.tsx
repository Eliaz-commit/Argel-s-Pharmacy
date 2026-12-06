import { ChevronDown } from "lucide-react";
import { inputClass } from "./styles";
export function Select({ className = "", children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
    return (<div className="relative">
      <select className={`${inputClass} appearance-none pr-10 ${className}`} {...props}>{children}</select>
      <ChevronDown aria-hidden className="pointer-events-none absolute inset-y-0 right-3 my-auto size-5 text-body"/>
    </div>);
}
