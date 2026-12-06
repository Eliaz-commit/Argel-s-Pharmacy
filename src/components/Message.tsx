import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import { buttonClass } from "./styles";
/** A full-page plain message (forbidden, not found, error), with a way back. */
export function MessagePage({ icon: Icon, title, children }: {
    icon: LucideIcon;
    title: string;
    children: React.ReactNode;
}) {
    return (<main className="grid min-h-dvh place-items-center p-4">
      <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-line bg-card p-8 text-center shadow-card">
        <Icon aria-hidden className="size-12 text-brand" strokeWidth={1.5}/>
        <h1 className="text-2xl font-bold">{title}</h1>
        <div className="text-body">{children}</div>
        <Link href="/" className={buttonClass("primary")}>Go to the sell screen</Link>
      </div>
    </main>);
}
