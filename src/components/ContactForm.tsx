'use client';
import { useActionState } from 'react';
import { saveContactAction } from '@/lib/actions/business';
import type { Contact,ContactKind } from '@/lib/business';
import { Input } from './Input';import { Button } from './Button';import { Banner } from './Banner';
export function ContactForm({kind,contact}:{kind:ContactKind;contact?:Contact}){
 const [state,action]=useActionState(saveContactAction,null);
 return <form action={action} className="grid gap-3"><input type="hidden" name="kind" value={kind}/>{contact&&<input type="hidden" name="id" value={contact.id}/>}
  <Banner messages={state?.errors}/><div className="grid gap-3 sm:grid-cols-2">
   {(['name','phone','address','note'] as const).map(k=><label key={k} className="grid gap-1 capitalize">{k}<Input name={k} defaultValue={contact?.[k]??''} required={k==='name'} maxLength={k==='name'?120:k==='phone'?100:500}/></label>)}
  </div><label className="flex min-h-12 items-center gap-2"><input name="active" value="1" type="checkbox" defaultChecked={contact?!!contact.active:true}/>Active</label><div><Button pendingText="Saving…">{contact?'Save changes':`Add ${kind}`}</Button></div>
 </form>;
}
