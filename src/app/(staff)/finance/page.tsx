import { requirePermission } from '@/lib/session';import { can } from '@/lib/permissions';import { cashEntries } from '@/lib/business';import { getDb } from '@/lib/db';
import { first,type Search } from '@/lib/form';import { isDay,todayPh,fmt } from '@/lib/time';import { formatPesos } from '@/lib/money';
import { Card,PageHeader } from '@/components/Card';import { Input } from '@/components/Input';import { Button } from '@/components/Button';import { CashEntryForm } from './CashEntryForm';
export const metadata={title:'Income / expense'};
export default async function FinancePage({searchParams}:{searchParams:Search}){
 const actor=await requirePermission('income_expense');const asked=first((await searchParams).date);const day=isDay(asked)&&asked<=todayPh()?asked:todayPh();
 if(day!==todayPh())await requirePermission('historical_report');const rows=await cashEntries(getDb(),actor,day);
 const income=rows.filter(r=>r.kind==='income').reduce((n,r)=>n+r.amount_centavos,0),expense=rows.filter(r=>r.kind==='expense').reduce((n,r)=>n+r.amount_centavos,0);
 return <><PageHeader title="Income / expense" sub="Manual cash entries. POS sales are recorded separately in sales reports."/><Card className="mb-6"><CashEntryForm/></Card>
  {can(actor,'historical_report')&&<form className="mb-4 flex gap-3"><Input type="date" name="date" aria-label="Entry date" max={todayPh()} defaultValue={day}/><Button>Show</Button></form>}
  <div className="mb-4 grid gap-3 sm:grid-cols-3">{[['Income',income],['Expense',expense],['Balance',income-expense]].map(([label,value])=><Card key={label}><h2>{label}</h2><strong>{formatPesos(Number(value))}</strong></Card>)}</div>
  <div className="grid gap-3">{rows.map(r=><Card key={r.id}><div className="flex flex-wrap justify-between gap-2"><strong>{r.kind==='income'?'Income':'Expense'} · {formatPesos(r.amount_centavos)}</strong><span>{fmt(r.at)} · {r.name}</span></div><p>{r.note}</p></Card>)}{!rows.length&&<p>No entries for {day}.</p>}</div>
 </>;
}
