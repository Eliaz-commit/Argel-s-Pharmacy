import type { Metadata } from "next";
import Link from "next/link";
import { Download } from "lucide-react";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { formatPesos } from "@/lib/money";
import { salesSummary } from "@/lib/reports";
import { requireReport,requireUser } from "@/lib/session";
import { can } from '@/lib/permissions';
import { fmt, fmtDate, isDay, todayPh,addDays } from "@/lib/time";
import { Button } from "@/components/Button";
import { PageHeader } from "@/components/Card";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
import { buttonClass, linkClass } from "@/components/styles";
import { EmptyRow, Table } from "@/components/Table";
export const metadata: Metadata = { title: "Sales summary" };
function StatCard({ label, value, tone = "text-ink" }: {
    label: string;
    value: React.ReactNode;
    tone?: string;
}) {
    return (<div className="rounded-2xl border border-line bg-card p-5 shadow-card">
      <p className="text-body">{label}</p>
      <p className={`mt-1 font-display text-3xl font-bold tabular-nums ${tone}`}>{value}</p>
    </div>);
}
export default async function SummaryPage({ searchParams }: {
    searchParams: Search;
}) {
    const actor = await requireUser();
    const sp = await searchParams;
    const today = todayPh();
    const from = isDay(first(sp.from)) ? first(sp.from) : can(actor,'daily_report')?today:addDays(today,-1);
    const to = isDay(first(sp.to)) && first(sp.to) >= from ? first(sp.to) : from;
    await requireReport(from,to);
    const money=(amount:number)=>can(actor,'report_turnover')?formatPesos(amount):'Hidden';
    const s = (await salesSummary(getDb(), actor, from, to));
    const range = new URLSearchParams({ from, to }).toString();
    return (<>
      <PageHeader title="Sales summary" sub={from === to ? fmtDate(from) : `${fmtDate(from)} to ${fmtDate(to)}`}/>
      <form className="mb-6 flex flex-wrap items-end gap-3">
        <Field id="from" label="From"><Input type="date" name="from" defaultValue={from} min={can(actor,'historical_report')?undefined:today} max={can(actor,'daily_report')?today:addDays(today,-1)}/></Field>
        <Field id="to" label="To"><Input type="date" name="to" defaultValue={to} min={can(actor,'historical_report')?undefined:today} max={can(actor,'daily_report')?today:addDays(today,-1)}/></Field>
        <Button kind="secondary">Show</Button>
      </form>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Completed sales" value={s.count}/>
        <StatCard label="Total sales" value={money(s.total)}/>
        <StatCard label="Cash that should be in the drawer" value={money(s.expectedCash)} tone="text-mint-ink"/>
        <StatCard label="Voided sales (not counted above)" value={s.voids.length} tone={s.voids.length ? "text-danger" : "text-ink"}/>
      </div>

      {s.voids.length > 0 && (<>
          <h2 className="mb-3 text-xl font-bold">Voided sales</h2>
          <Table className="mb-8">
            <thead><tr><th>#</th><th>Sold</th><th>Cashier</th><th className="num">Amount</th><th>Voided by</th><th>Reason</th></tr></thead>
            <tbody>
              {s.voids.map((v) => (<tr key={v.id}>
                  <td><Link href={`/sales/${v.id}`} className={linkClass}>{v.id}</Link></td>
                  <td className="whitespace-nowrap">{fmt(v.sold_at)}</td>
                  <td>{v.cashier}</td>
                  <td className="num">{money(v.total_centavos)}</td>
                  <td>{v.voided_by_name}</td>
                  <td>{v.void_reason}</td>
                </tr>))}
            </tbody>
          </Table>
        </>)}

      <h2 className="mb-3 text-xl font-bold">Top items</h2>
      <Table className="mb-8">
        <thead><tr><th>Item</th><th className="num">Qty sold</th><th className="num">Gross amount</th></tr></thead>
        <tbody>
          {s.top.map((t) => (<tr key={t.id}>
              <td><Link href={`/items/${t.id}`} className={linkClass}>{t.brand_name} {t.strength_form}</Link></td>
              <td className="num">{t.qty}</td>
              <td className="num">{money(t.amount)}</td>
            </tr>))}
          {s.top.length === 0 && <EmptyRow cols={3}>No sales in this period.</EmptyRow>}
        </tbody>
      </Table>

      <h2 className="mb-3 text-xl font-bold">Download for Excel</h2>
      <div className="flex flex-wrap gap-3">
        {can(actor,'report_turnover')&&<a href={`/export/sales.csv?${range}`} className={buttonClass("secondary")}><Download aria-hidden className="size-5"/>Sales in this period</a>}
        {actor.role==='owner'&&<><a href="/export/stock.csv" className={buttonClass("secondary")}><Download aria-hidden className="size-5"/>Current stock</a>
        <a href="/export/expiry.csv" className={buttonClass("secondary")}><Download aria-hidden className="size-5"/>Expired and expiring</a></>}
      </div>
    </>);
}
