import type { LucideIcon } from "lucide-react";
export function EmptyState({ icon: Icon, children, action }: {
    icon: LucideIcon;
    children: React.ReactNode;
    action?: React.ReactNode;
}) {
    return (<div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-line bg-card px-6 py-10 text-center">
      <Icon aria-hidden className="size-10 text-muted" strokeWidth={1.5}/>
      <p className="max-w-md text-body">{children}</p>
      {action}
    </div>);
}
