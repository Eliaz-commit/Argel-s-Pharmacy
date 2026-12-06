/** A card-styled table. Use className "num" on amount and quantity cells. `tall` limits the height so the
 *  header stays in view while scrolling a long list. */
export function Table({ children, tall, className = "" }: {
    children: React.ReactNode;
    tall?: boolean;
    className?: string;
}) {
    return (<div className={`overflow-auto rounded-2xl border border-line bg-card shadow-card ${tall ? "max-h-[70vh]" : ""} ${className}`}>
      <table className={"w-full border-collapse text-left " +
            "[&_th]:sticky [&_th]:top-0 [&_th]:z-[1] [&_th]:bg-sunken [&_th]:px-4 [&_th]:py-2.5 [&_th]:text-sm [&_th]:font-semibold [&_th]:whitespace-nowrap [&_th]:text-body " +
            "[&_td]:border-t [&_td]:border-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-top " +
            "[&_.num]:text-right [&_.num]:tabular-nums [&_.num]:whitespace-nowrap"}>
        {children}
      </table>
    </div>);
}
/** A full-width row for "None." inside a table. */
export function EmptyRow({ cols, children }: {
    cols: number;
    children: React.ReactNode;
}) {
    return (<tr>
      <td colSpan={cols} className="text-muted">{children}</td>
    </tr>);
}
