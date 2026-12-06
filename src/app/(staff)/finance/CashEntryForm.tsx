'use client';
import { useActionState, useState } from 'react';import { createCashEntryAction } from '@/lib/actions/business';
import { Input } from '@/components/Input';import { Select } from '@/components/Select';import { Banner } from '@/components/Banner';import { Button } from '@/components/Button';
export function CashEntryForm({categories}:{categories:{income:readonly string[];expense:readonly string[]}}){
 const [state,action]=useActionState(createCashEntryAction,null);const [kind,setKind]=useState<'income'|'expense'>('expense');
 return <form action={action} className="grid gap-3"><Banner messages={state?.errors}/>
 <div className="grid gap-3 sm:grid-cols-4">
  <label className="grid gap-1">Type<Select name="kind" value={kind} onChange={e=>setKind(e.target.value as 'income'|'expense')}><option value="expense">Expense</option><option value="income">Income</option></Select></label>
  <label className="grid gap-1">Category<Select key={kind} name="category">{categories[kind].map(c=><option key={c}>{c}</option>)}</Select></label>
  <label className="grid gap-1">Amount<Input name="amount" peso required/></label>
  <label className="grid gap-1">Description<Input name="note" required maxLength={500}/></label>
 </div><div><Button pendingText="Recording…">Record entry</Button></div>
 <p className="text-sm text-muted">Entries cannot be edited or deleted. Correct a mistake with an opposite entry and a clear description.</p></form>;}
