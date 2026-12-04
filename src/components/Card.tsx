export function Card({ className = "", ...props }: React.HTMLAttributes<HTMLElement>) {
    return <section className={`rounded-2xl border border-line bg-card p-5 shadow-card ${className}`} {...props}/>;
}
/** Page title with optional actions on the right. */
export function PageHeader({ title, children, sub }: {
    title: React.ReactNode;
    sub?: React.ReactNode;
    children?: React.ReactNode;
}) {
    return (<div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold md:text-3xl">{title}</h1>
        {sub && <div className="mt-1 text-body">{sub}</div>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>);
}
/** A label and a value on one line, for totals and facts. */
export function Stat({ label, children, strong }: {
    label: React.ReactNode;
    children: React.ReactNode;
    strong?: boolean;
}) {
    return (<div className="flex items-baseline justify-between gap-4 border-t border-line py-2.5 first:border-t-0">
      <span className="text-body">{label}</span>
      <span className={`text-right tabular-nums ${strong ? "font-bold text-ink" : ""}`}>{children}</span>
    </div>);
}
