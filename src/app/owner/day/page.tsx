import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { formatPesos } from "@/lib/money";
import { staffDayActivity } from "@/lib/reports";
import { requireReport,requireUser } from "@/lib/session";
import { can } from '@/lib/permissions';
import { addDays, fmtDate, fmtTime, isDay, todayPh } from "@/lib/time";
import { Card, Stat } from "@/components/Card";
import { buttonClass, linkClass } from "@/components/styles";
import { DayPicker } from "../DayPicker";
export const metadata: Metadata = { title: "Staff activity" };
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
function Group({ title, open, children }: {
    title: React.ReactNode;
    open?: boolean;
    children: React.ReactNode;
}) {
    return (<details open={open} className="group border-t border-line">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between font-medium text-ink">
        {title}
        <ChevronRight aria-hidden className="size-5 text-muted transition-transform group-open:rotate-90"/>
      </summary>
      <div className="pb-2">{children}</div>
    </details>);
}
export default async function OwnerDayPage({ searchParams }: {
    searchParams: Search;
}) {
    const actor = await requireUser();
    const today = todayPh();
    const asked = first((await searchParams).date);
    const day = isDay(asked) && asked <= today ? asked : today;
    await requireReport(day);
    const money=(amount:number)=>can(actor,'report_turnover')?formatPesos(amount):'Hidden by your permissions';
    const people = (await staffDayActivity(getDb(), actor, day));
    const total = people.reduce((n, p) => n + p.sales_total, 0);
    const prev = addDays(day, -1), next = addDays(day, 1);
    return (<>
      <h1 className="text-2xl font-bold">{weekday(day)}, {fmtDate(day)}</h1>
      <div className="my-4 flex items-center gap-2">
        {can(actor,'historical_report')&&<a href={`?date=${prev}`} aria-label={`Previous day, ${fmtDate(prev)}`} className={buttonClass("secondary", "px-3")}>
          <ChevronLeft aria-hidden className="size-5"/>
        </a>}
        {can(actor,'historical_report')?<DayPicker day={day} max={can(actor,'daily_report')?today:addDays(today,-1)}/>:<span>{fmtDate(day)}</span>}
        {day < today && (next<today||can(actor,'daily_report'))&&(<a href={`?date=${next}`} aria-label={`Next day, ${fmtDate(next)}`} className={buttonClass("secondary", "px-3")}>
            <ChevronRight aria-hidden className="size-5"/>
          </a>)}
      </div>

      <Card className="mb-4 py-3">
        <Stat label="All sales this day" strong><span className="text-xl">{money(total)}</span></Stat>
      </Card>

      {people.length === 0 && <Card className="text-body">Nobody recorded anything on this day.</Card>}
      <div className="flex flex-col gap-4">
        {people.map((p) => (<Card key={p.name} className="py-3">
            <h2 className="py-2 text-xl font-bold">{p.name}</h2>
            <Stat label="Sales" strong>{p.sales.length} · {money(p.sales_total)}</Stat>
            {p.sales.length > 0 && (<Group title="See each sale">
                {p.sales.map((s) => (<Stat key={s.id} label={<a href={`/sales/${s.id}`} className={linkClass}>#{s.id} at {fmtTime(s.sold_at)}</a>}>
                    {money(s.total_centavos)}
                  </Stat>))}
              </Group>)}
            {p.voided_sales.length > 0 && (<Group title={`Their sales later voided: ${p.voided_sales.length}`} open>
                {p.voided_sales.map((s) => (<Stat key={s.id} label={<a href={`/sales/${s.id}`} className={linkClass}>#{s.id} at {fmtTime(s.sold_at)}</a>}>
                    <span className="text-muted line-through">{money(s.total_centavos)}</span>
                  </Stat>))}
              </Group>)}
            {p.voids_done.length > 0 && (<Group title={`Voided sales: ${p.voids_done.length}`} open>
                {p.voids_done.map((s) => (<Stat key={s.id} label={<a href={`/sales/${s.id}`} className={linkClass}>#{s.id} · {s.void_reason}</a>}>
                    {money(s.total_centavos)}
                  </Stat>))}
              </Group>)}
            {Object.entries(p.stock).filter(([, moves]) => moves.length).map(([group, moves]) => (<Group key={group} title={`${group}: ${moves.length}`} open={moves.length <= 5}>
                {moves.map((m) => (<Stat key={m.id} label={<span>
                      <a href={`/items/${m.item_id}`} className={linkClass}>{m.brand_name} {m.strength_form}</a> · {m.lot_no}
                      <span className="block text-sm text-muted">{fmtTime(m.at)}{m.reason && ` · ${m.reason}`}</span>
                    </span>}>
                    <strong className="text-ink">{signed(m.qty)}</strong>
                  </Stat>))}
              </Group>))}
          </Card>))}
      </div>
    </>);
}
