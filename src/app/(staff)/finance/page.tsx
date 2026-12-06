import Link from 'next/link';
import { requirePermission } from '@/lib/session';import { can, canReport, PermissionError } from '@/lib/permissions';import { cashAnalytics, CASH_CATEGORIES, BusinessError } from '@/lib/business';import { getDb } from '@/lib/db';
import { salesSummary } from '@/lib/reports';
import { first,type Search } from '@/lib/form';import { addDays,isDay,todayPh,fmt,fmtDate } from '@/lib/time';import { formatPesos } from '@/lib/money';
import { Card,PageHeader } from '@/components/Card';import { Input } from '@/components/Input';import { Button } from '@/components/Button';import { Banner } from '@/components/Banner';
import { EmptyRow, Table } from '@/components/Table';import { buttonClass } from '@/components/styles';
import { CashEntryForm } from './CashEntryForm';
export const metadata={title:'Income / expense'};
const pct=(part:number,whole:number)=>whole?Math.round(part*100/whole):0;
/** A bar whose width is its share of the largest value; the number is always printed beside it. */
const Bar=({value,max,tone}:{value:number;max:number;tone:'mint'|'danger'})=>
 <div className="h-3 rounded bg-sunken" aria-hidden><div className={`h-3 rounded ${tone==='mint'?'bg-mint':'bg-danger'}`} style={{width:`${pct(value,max)}%`}}/></div>;
export default async function FinancePage({searchParams}:{searchParams:Search}){
 const actor=await requirePermission('income_expense');const sp=await searchParams;const today=todayPh();
 const history=can(actor,'historical_report');
 let from=isDay(first(sp.from))&&history?first(sp.from):today,to=isDay(first(sp.to))&&history?first(sp.to):from;
 if(to<from)[from,to]=[to,from];
 const db=getDb();let data;let error='';
 try{data=await cashAnalytics(db,actor,from,to);}
 catch(e){if(!(e instanceof BusinessError||e instanceof PermissionError))throw e;error=e.message;from=to=today;data=await cashAnalytics(db,actor,today,today);}
 const sales=can(actor,'report_turnover')&&canReport(actor,from,to,today)?(await salesSummary(db,actor,from,to)).total:null;
 // Long ranges read better by month than as hundreds of daily rows.
 const monthly=data.days.length>62;
 const periods=monthly?[...data.days.reduce((m,d)=>{const k=d.day.slice(0,7),v=m.get(k)??{income:0,expense:0};v.income+=d.income;v.expense+=d.expense;return m.set(k,v);},new Map<string,{income:number;expense:number}>())].map(([day,v])=>({day,...v})):data.days;
 const peak=Math.max(1,...periods.flatMap(p=>[p.income,p.expense]));
 const presets:[string,string,string][]=[['Today',today,today],['Last 7 days',addDays(today,-6),today],['This month',today.slice(0,8)+'01',today],['Last 30 days',addDays(today,-29),today],['Last 12 months',addDays(today,-364),today]];
 const label=from===to?fmtDate(from):`${fmtDate(from)} – ${fmtDate(to)}`;
 return <><PageHeader title="Income / expense" sub="Cash that comes in or goes out outside the till, such as rent, utilities or an owner cash-in."/>
  <Card className="mb-8"><h2 className="mb-3 text-xl font-bold">Record an entry</h2><CashEntryForm categories={CASH_CATEGORIES}/></Card>
  <h2 className="mb-3 text-xl font-bold">Analytics · {label}</h2>
  <Banner messages={error?[error]:undefined} className="mb-4"/>
  {history&&<div className="mb-6 flex flex-wrap items-end gap-3">
   <nav aria-label="Quick ranges" className="flex flex-wrap gap-2">{presets.map(([name,f,t])=><Link key={name} href={`?from=${f}&to=${t}`} aria-current={f===from&&t===to?'page':undefined} className={buttonClass(f===from&&t===to?'primary':'secondary')}>{name}</Link>)}</nav>
   <form className="flex flex-wrap items-end gap-2"><label className="grid gap-1 text-sm">From<Input type="date" name="from" max={today} defaultValue={from}/></label><label className="grid gap-1 text-sm">To<Input type="date" name="to" max={today} defaultValue={to}/></label><Button kind="secondary">Show</Button></form>
  </div>}
  <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
   {([['Income',data.totals.income,'text-mint-ink'],['Expenses',data.totals.expense,'text-danger'],['Net (income − expenses)',data.net,data.net<0?'text-danger':'text-ink']] as const).map(([name,value,color])=><Card key={name}><p className="text-body">{name}</p><p className={`text-2xl font-bold tabular-nums ${color}`}>{formatPesos(value)}</p></Card>)}
   {sales!==null&&<Card><p className="text-body">Till sales (not voided)</p><p className="text-2xl font-bold tabular-nums">{formatPesos(sales)}</p><p className="text-sm text-muted">Shown for context; not included in net.</p></Card>}
  </div>
  {periods.length>1&&<section className="mb-8"><h3 className="mb-3 text-lg font-bold">Trend by {monthly?'month':'day'}</h3>
   <Table><thead><tr><th>{monthly?'Month':'Day'}</th><th className="num">Income</th><th className="w-1/4"><span className="sr-only">Income bar</span></th><th className="num">Expenses</th><th className="w-1/4"><span className="sr-only">Expense bar</span></th><th className="num">Net</th></tr></thead>
   <tbody>{periods.map(p=><tr key={p.day}><td className="whitespace-nowrap">{monthly?p.day:fmtDate(p.day)}</td><td className="num">{formatPesos(p.income)}</td><td><Bar value={p.income} max={peak} tone="mint"/></td><td className="num">{formatPesos(p.expense)}</td><td><Bar value={p.expense} max={peak} tone="danger"/></td><td className="num">{formatPesos(p.income-p.expense)}</td></tr>)}</tbody></Table></section>}
  <section className="mb-8"><h3 className="mb-3 text-lg font-bold">By category</h3>
   <Table><thead><tr><th>Type</th><th>Category</th><th className="num">Entries</th><th className="num">Amount</th><th className="num">Share of type</th></tr></thead>
   <tbody>{data.categories.map(c=><tr key={c.kind+c.category}><td>{c.kind==='income'?'Income':'Expense'}</td><td>{c.category}</td><td className="num">{c.count}</td><td className="num">{formatPesos(c.amount)}</td><td className="num">{pct(c.amount,data.totals[c.kind])}%</td></tr>)}
   {!data.categories.length&&<EmptyRow cols={5}>No entries in this period.</EmptyRow>}</tbody></Table></section>
  <section><h3 className="mb-3 text-lg font-bold">Entries</h3>
   <Table><thead><tr><th>When</th><th>Type</th><th>Category</th><th>Description</th><th>By</th><th className="num">Amount</th></tr></thead>
   <tbody>{data.entries.map(r=><tr key={r.id}><td className="whitespace-nowrap">{fmt(r.at)}</td><td>{r.kind==='income'?'Income':'Expense'}</td><td>{r.category}</td><td>{r.note}</td><td>{r.name}</td><td className={`num ${r.kind==='expense'?'text-danger':''}`}>{r.kind==='expense'?'−':''}{formatPesos(r.amount_centavos)}</td></tr>)}
   {!data.entries.length&&<EmptyRow cols={6}>No entries in this period.</EmptyRow>}</tbody></Table></section>
 </>;
}
