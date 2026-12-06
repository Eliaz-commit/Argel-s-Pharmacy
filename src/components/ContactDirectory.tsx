import { requirePermission } from '@/lib/session';import { getDb } from '@/lib/db';import { contacts,type ContactKind } from '@/lib/business';
import { ContactForm } from './ContactForm';import { Card,PageHeader } from './Card';import { Input } from './Input';import { Button } from './Button';
import { first,type Search } from '@/lib/form';
export async function ContactDirectory({kind,searchParams}:{kind:ContactKind;searchParams:Search}){
 const actor=await requirePermission('suppliers');const q=first((await searchParams).q).trim();
 const rows=await contacts(getDb(),actor,kind,q);
 return <><PageHeader title="Suppliers" sub="Suppliers listed here can be picked on the Receive page."/><Card className="mb-6"><h2 className="mb-3 text-xl font-bold">New {kind}</h2><ContactForm kind={kind}/></Card>
  <form className="mb-4 flex gap-2"><Input name="q" aria-label="Search contacts" defaultValue={q} placeholder="Search by name"/><Button>Search</Button></form>
  <div className="grid gap-3">{rows.map(row=><Card key={row.id}><details><summary className="min-h-12 cursor-pointer font-bold">{row.name}{!row.active?' · Inactive':''}<span className="ml-3 text-sm font-normal text-muted">{row.phone} · Edit details</span></summary><ContactForm kind={kind} contact={row}/></details></Card>)}{!rows.length&&<p>No contacts found.</p>}</div>
  {rows.length>=200&&<p>Showing the first 200 contacts. Search to narrow the list.</p>}
 </>;
}
