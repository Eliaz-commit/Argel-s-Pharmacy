import type { Metadata } from "next";
import Link from "next/link";
import { Ban, Banknote, Bell, ChevronRight, Pill, Search, ShoppingBag, TrendingDown, TrendingUp, TriangleAlert, type LucideIcon } from "lucide-react";
import { getDb } from "@/lib/db";
import { label } from "@/lib/items";
import { ownerDashboard } from "@/lib/reports";
import { requireOwner } from "@/lib/session";
import { fmtDate } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Card } from "@/components/Card";
import { Input } from "@/components/Input";
import { linkClass } from "@/components/styles";
export const metadata: Metadata = { title: "Dashboard" };
type Data = Awaited<ReturnType<typeof ownerDashboard>>;
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (day: string) => WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()];
/** Whole pesos for big figures: ₱42,860 */
const pesos = (centavos: number) => `₱${Math.round(centavos / 100).toLocaleString("en-US")}`;
/** Chart labels: ₱500, ₱1.5k, ₱20k */
const short = (centavos: number) => (centavos >= 100000 ? `₱${+(centavos / 100000).toFixed(1)}k` : `₱${Math.round(centavos / 100)}`);
// Categorical order checked for colour-blind separation; the grey is only for the sixth, left-over slot.
const COLORS = ["#0d9488", "#e8a33d", "#5aa9e6", "#2f9e5e", "#7c6fd6", "#94a3b8"];
/** A round gridline step so that four steps reach past `max`. */
function niceStep(max: number) {
    const raw = max / 4, mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
}
function Kpi({ title, value, Icon, tone, children }: {
    title: string;
    value: string;
    Icon: LucideIcon;
    tone: string;
    children: React.ReactNode;
}) {
    return (<Card className="flex min-w-0 flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-sans text-sm font-medium text-body sm:text-base">{title}</h2>
        <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5"/></span>
      </div>
      <p className="font-display text-2xl font-bold text-ink sm:text-3xl">{value}</p>
      <p className="text-sm text-body">{children}</p>
    </Card>);
}
/** "+8.8% vs this time last Sunday": against the same part of the day one week back. */
function Change({ now, then, day, percent }: {
    now: number;
    then: number;
    day: string;
    percent?: boolean;
}) {
    if (!then)
        return <>Nothing by this time last {day}</>;
    const diff = now - then, Icon = diff < 0 ? TrendingDown : TrendingUp;
    return (<>
      <span className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${diff < 0 ? "text-danger" : "text-mint-ink"}`}>
        <Icon aria-hidden className="size-4"/>
        {diff < 0 ? "−" : "+"}{percent ? `${Math.abs((diff / then) * 100).toFixed(1)}%` : Math.abs(diff).toLocaleString("en-US")}
      </span> vs this time last {day}
    </>);
}
function SalesTrend({ d }: {
    d: Data;
}) {
    const cur = d.days.slice(7), prev = d.days.slice(0, 7);
    const step = niceStep(Math.max(...d.days.map((v) => v.total)) * 1.25 || 100000), top = step * 4;
    const pct = (v: number) => (1 - v / top) * 100; // from the top of the plot
    const line = (days: typeof cur) => days.map((v, i) => `${50 + i * 100},${(pct(v.total) * 2).toFixed(1)}`).join(" ");
    const x = (i: number) => `${((i + 0.5) / 7) * 100}%`;
    const best = cur.reduce((b, v, i) => (v.total > cur[b].total ? i : b), 0);
    const change = d.weekBeforeSoFar ? ((d.weekSoFar - d.weekBeforeSoFar) / d.weekBeforeSoFar) * 100 : null;
    const dot = (i: number) => <span className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-mint" style={{ left: x(i), top: `${pct(cur[i].total)}%` }}/>;
    return (<Card className="min-w-0 xl:col-span-3">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div>
          <h2 className="text-lg font-bold">Sales trend</h2>
          <p className="text-sm text-body">Last 7 days vs the 7 days before</p>
        </div>
        <div>
          <p className="font-display text-2xl font-bold text-ink">{pesos(d.weekSoFar)}</p>
          <p className="text-sm text-body">
            {change === null ? "Nothing in the 7 days before" : <>
              <span className={`font-semibold ${change < 0 ? "text-danger" : "text-mint-ink"}`}>{change < 0 ? "−" : "+"}{Math.abs(change).toFixed(1)}%</span> vs {pesos(d.weekBeforeSoFar)}
            </>}
          </p>
        </div>
      </div>
      <div aria-hidden className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-body">
        <span className="inline-flex items-center gap-2"><span className="h-[3px] w-5 rounded-full bg-mint"/>Last 7 days</span>
        <span className="inline-flex items-center gap-2"><span className="w-5 border-t-2 border-dashed border-slate-400"/>The 7 days before</span>
      </div>
      <div aria-hidden className="mt-5 pl-12">
        <div className="relative h-[200px]">
          {[0, 1, 2, 3, 4].map((t) => (<div key={t} className={`absolute inset-x-0 border-t ${t ? "border-line" : "border-slate-300"}`} style={{ top: `${100 - t * 25}%` }}>
              <span className="absolute -top-2.5 -left-12 w-10 text-right text-[13px] leading-5 text-muted">{short(t * step)}</span>
            </div>))}
          <svg viewBox="0 0 700 200" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <polyline points={line(prev)} fill="none" stroke="#94a3b8" strokeWidth="2" strokeDasharray="6 6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
            <polyline points={line(cur)} fill="none" stroke="#0e9384" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
          </svg>
          {dot(6)}
          {cur[best].total > 0 && <>
            {best !== 6 && dot(best)}
            <span className="absolute top-0 text-[13px] leading-5 font-semibold whitespace-nowrap text-ink" style={best === 0 ? { left: 0 } : best === 6 ? { right: 0 } : { left: x(best), transform: "translateX(-50%)" }}>
              Best day · {short(cur[best].total)}
            </span>
          </>}
          <div className="absolute inset-0 grid grid-cols-7">
            {cur.map((v, i) => <div key={v.day} title={`${weekday(v.day)} ${fmtDate(v.day)}: ${pesos(v.total)} · the week before ${pesos(prev[i].total)}`}/>)}
          </div>
        </div>
        <div className="mt-2 grid grid-cols-7 text-center text-[13px] leading-5">
          {cur.map((v, i) => <span key={v.day} className={i === 6 ? "font-bold text-ink" : "text-muted"}>{i === 6 ? "Today" : weekday(v.day).slice(0, 3)}</span>)}
        </div>
      </div>
      {/* sr-only goes on a wrapper: a table ignores its 1px width and widens the page on phones. */}
      <div className="sr-only">
        <table>
          <caption>Sales per day</caption>
          <thead><tr><th scope="col">Day</th><th scope="col">Last 7 days</th><th scope="col">The 7 days before</th></tr></thead>
          <tbody>
            {cur.map((v, i) => <tr key={v.day}><th scope="row">{weekday(v.day)} {fmtDate(v.day)}</th><td>{pesos(v.total)}</td><td>{pesos(prev[i].total)}</td></tr>)}
          </tbody>
        </table>
      </div>
    </Card>);
}
function Inventory({ stock }: {
    stock: Data["stock"];
}) {
    return (<Card className="min-w-0 xl:col-span-2">
      <h2 className="text-lg font-bold">Inventory breakdown</h2>
      <p className="text-sm text-body">Stock on hand at selling price, by category</p>
      {stock.total === 0 ? <p className="mt-4 text-body">No stock on hand yet.</p> : <>
        <p className="mt-4 font-display text-3xl font-bold text-ink">{pesos(stock.total)}</p>
        <div aria-hidden className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full">
          {stock.groups.map((g, i) => <span key={g.name} title={`${g.name}: ${pesos(g.value)}`} className="min-w-1 basis-0" style={{ flexGrow: g.value, background: COLORS[i] }}/>)}
        </div>
        <ul className="mt-5 flex flex-col gap-1">
          {stock.groups.map((g, i) => (<li key={g.name} className="flex min-h-10 items-center gap-3">
              <span aria-hidden className="size-3 shrink-0 rounded" style={{ background: COLORS[i] }}/>
              <span className="min-w-0 flex-1 text-ink">{g.name}</span>
              <span className="font-semibold text-ink tabular-nums">{pesos(g.value)}</span>
              <span className="w-11 text-right text-body tabular-nums">{Math.round((g.value / stock.total) * 100)}%</span>
            </li>))}
        </ul>
      </>}
    </Card>);
}
function LowStock({ low }: {
    low: Data["low"];
}) {
    return (<Card className="min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Low stock alerts</h2>
          <p className="text-sm text-body">Most urgent first</p>
        </div>
        {low.length > 0 && <Link href="/alerts" className={`${linkClass} -mt-2 inline-flex min-h-11 shrink-0 items-center gap-1`}>View all {low.length}<ChevronRight aria-hidden className="size-4"/></Link>}
      </div>
      {low.length === 0 ? <p className="mt-4 text-body">Nothing is running low.</p> : (<ul className="mt-3">
          {low.slice(0, 5).map((r) => (<li key={r.id} className="flex items-center gap-3 border-t border-line py-3">
              <div className="min-w-0 flex-1">
                <Link href={`/items/${r.id}`} className="font-semibold text-ink hover:underline">{label(r)}</Link>
                <p className="text-sm text-body">{r.qty} left · reorder at {r.reorder_level}</p>
              </div>
              {r.qty <= 0
                ? <Badge tone="expired"><Ban aria-hidden className="mr-1 size-3.5"/>Out of stock</Badge>
                : <Badge tone="low"><TriangleAlert aria-hidden className="mr-1 size-3.5"/>Low</Badge>}
            </li>))}
        </ul>)}
    </Card>);
}
function TopSellers({ top }: {
    top: Data["top"];
}) {
    return (<Card className="min-w-0">
      <h2 className="text-lg font-bold">Top selling medicines</h2>
      <p className="text-sm text-body">Units sold in the last 7 days</p>
      {top.length === 0 ? <p className="mt-4 text-body">No sales in the last 7 days.</p> : (<ol className="mt-5 flex flex-col gap-3.5">
          {top.map((t) => (<li key={t.id} title={`${label(t)}: ${t.qty.toLocaleString("en-US")} units`}>
              <div className="flex justify-between gap-3">
                <Link href={`/items/${t.id}`} className="min-w-0 font-medium text-ink hover:underline">{label(t)}</Link>
                <span className="font-semibold text-ink tabular-nums">{t.qty.toLocaleString("en-US")}</span>
              </div>
              <div className="mt-1.5 h-3.5 rounded-r bg-mint" style={{ width: `${(t.qty / top[0].qty) * 100}%` }}/>
            </li>))}
        </ol>)}
    </Card>);
}
export default async function DashboardPage() {
    const user = await requireOwner();
    const d = await ownerDashboard(getDb(), user);
    const today = d.days[13], day = weekday(d.today);
    const out = d.low.filter((r) => r.qty <= 0).length, alerts = d.expired + d.low.length;
    return (<>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold md:text-3xl">Welcome back, {user.name}!</h1>
          <p className="mt-1 text-body">{day}, {fmtDate(d.today)} · Here’s how the store is doing today.</p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-96">
          <form action="/items" role="search" className="relative min-w-0 flex-1">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted"/>
            <Input type="search" name="q" placeholder="Search items" aria-label="Search items" className="pl-11"/>
          </form>
          <Link href="/alerts" title="Alerts" aria-label={alerts ? `Alerts: ${alerts} need attention` : "Alerts"} className="relative grid size-12 shrink-0 place-items-center rounded-xl border border-line bg-card text-ink hover:bg-sunken">
            <Bell aria-hidden className="size-5"/>
            {alerts > 0 && <span aria-hidden className="absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-danger px-1 text-xs font-bold text-white">{alerts}</span>}
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi title="Total Medicines" value={d.items.total.toLocaleString("en-US")} Icon={Pill} tone="bg-mint-soft text-mint-ink">
          {d.items.in_stock.toLocaleString("en-US")} in stock
        </Kpi>
        <Kpi title="Today’s Sales" value={pesos(today.total)} Icon={Banknote} tone="bg-[#e8f5ec] text-[#15803d]">
          <Change now={today.total} then={d.sameTimeLastWeek.total} day={day} percent/>
        </Kpi>
        <Kpi title="Orders" value={today.count.toLocaleString("en-US")} Icon={ShoppingBag} tone="bg-brand-soft text-brand">
          <Change now={today.count} then={d.sameTimeLastWeek.count} day={day}/>
        </Kpi>
        <Kpi title="Low Stock Items" value={String(d.low.length)} Icon={TriangleAlert} tone="bg-warn-soft text-warn">
          {out ? <span className="font-semibold text-danger">{out} out of stock</span> : "None are out of stock"}
        </Kpi>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-5">
        <SalesTrend d={d}/>
        <Inventory stock={d.stock}/>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <LowStock low={d.low}/>
        <TopSellers top={d.top}/>
      </div>
    </>);
}
