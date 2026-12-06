"use client";
import Link from "next/link";
import { useFormStatus } from "react-dom";
import { buttonClass, type ButtonKind } from "./styles";
type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    kind?: ButtonKind;
    pendingText?: string;
};
/** A submit button is disabled while its form is being sent, so a sale cannot be saved twice. */
export function Button({ kind = "primary", pendingText, className = "", children, type = "submit", disabled, ...props }: Props) {
    const { pending } = useFormStatus();
    const busy = type === "submit" && pending;
    return (<button type={type} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(kind, className)} {...props}>
      {busy && pendingText ? pendingText : children}
    </button>);
}
export function LinkButton({ kind = "secondary", className = "", ...props }: React.ComponentProps<typeof Link> & {
    kind?: ButtonKind;
}) {
    return <Link className={buttonClass(kind, className)} {...props}/>;
}
