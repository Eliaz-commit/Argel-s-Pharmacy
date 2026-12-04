import { daysBetween, fmtDate } from "@/lib/time";
import { Badge } from "./Badge";
/** An expiry date with an Expired / Expiring badge (warnDays from the expiry_warn_days setting). */
export function Expiry({ date, today, warnDays }: {
    date: string | null;
    today: string;
    warnDays: number;
}) {
    if (!date)
        return <span className="text-muted">No expiry</span>;
    const left = daysBetween(today, date);
    return (<span className="inline-flex flex-wrap items-center gap-2 whitespace-nowrap">
      {fmtDate(date)}
      {left < 0 ? <Badge tone="expired">Expired</Badge> : left <= warnDays ? <Badge tone="expiring">{left} days left</Badge> : null}
    </span>);
}
