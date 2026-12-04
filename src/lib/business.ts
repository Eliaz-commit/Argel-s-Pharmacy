import 'server-only';
import type { Actor } from './auth';
import { assertPermission } from './permissions';
import { all, run, type Db } from './db';
import { parsePesos } from './money';
import { addDays, daysBetween, isDay, phDayBounds, phDayOf, todayPh } from './time';
// Only suppliers are kept; old customer rows stay in the table but are no longer shown.
export type ContactKind='supplier';
export type Contact={id:number;name:string;phone:string;address:string;note:string;active:number};
export class BusinessError extends Error {}
export function contactPermission(kind:string){if(kind!=='supplier')throw new BusinessError('Only suppliers can be saved.');return 'suppliers' as const;}
export async function contacts(db:Db,actor:Actor,kind:ContactKind,q=''){
 assertPermission(actor,contactPermission(kind));
 return all<Contact>(db,'SELECT id,name,phone,address,note,active FROM contacts WHERE kind=? AND name ILIKE ? ORDER BY active DESC,lower(name) LIMIT 200',kind,`%${q}%`);
}
/** Active supplier names for the Receive page. Names only, so no Suppliers permission is needed. */
export async function supplierNames(db:Db){return (await all<{name:string}>(db,"SELECT name FROM contacts WHERE kind='supplier' AND active=1 ORDER BY lower(name)")).map(r=>r.name);}
export async function saveContact(db:Db,actor:Actor,kind:ContactKind,input:{id?:number;name:string;phone:string;address:string;note:string;active:boolean}){
 assertPermission(actor,contactPermission(kind));
 const name=input.name.trim();
 if(!name||name.length>120||input.phone.length>100||input.address.length>500||input.note.length>500)throw new BusinessError('Enter a name up to 120 characters; keep phone under 100 and address / notes under 500.');
 if(input.id){const result=await run(db,'UPDATE contacts SET name=?,phone=?,address=?,note=?,active=?,updated_at=now(),updated_by=? WHERE id=? AND kind=?',name,input.phone.trim(),input.address.trim(),input.note.trim(),input.active,actor.id,input.id,kind);if(!result.changes)throw new BusinessError('That contact no longer exists.');return input.id;}
 return (await run(db,'INSERT INTO contacts(kind,name,phone,address,note,active,updated_by) VALUES(?,?,?,?,?,?,?)',kind,name,input.phone.trim(),input.address.trim(),input.note.trim(),input.active,actor.id)).id;
}
export const CASH_CATEGORIES={
 income:['Services','Owner cash-in','Refund received','Other'],
 expense:['Stock purchases','Rent','Utilities','Salaries','Transport','Supplies','Repairs','Taxes & fees','Other'],
} as const;
export type CashEntry={id:number;kind:'income'|'expense';category:string;amount_centavos:number;note:string;at:string;name:string};
export async function createCashEntry(db:Db,actor:Actor,kind:string,amount:string,note:string,category='Other'){
 assertPermission(actor,'income_expense');
 if(kind!=='income'&&kind!=='expense')throw new BusinessError('Choose Income or Expense.');
 if(!(CASH_CATEGORIES[kind] as readonly string[]).includes(category))throw new BusinessError('Choose a category from the list.');
 const cents=parsePesos(amount);if(cents<=0||!note.trim()||note.length>500)throw new BusinessError('Enter a positive amount and a description up to 500 characters.');
 return (await run(db,'INSERT INTO cash_entries(kind,category,amount_centavos,note,user_id) VALUES(?,?,?,?,?)',kind,category,cents,note.trim(),actor.id)).id;
}
export const MAX_RANGE_DAYS=366;
/** Entries from one Philippine day to another, with totals per kind, per category and per day. */
export async function cashAnalytics(db:Db,actor:Actor,from:string,to:string){
 assertPermission(actor,'income_expense');
 const today=todayPh();
 if(!isDay(from)||!isDay(to)||from>to||to>today)throw new BusinessError('Choose a valid date range up to today.');
 if(daysBetween(from,to)>=MAX_RANGE_DAYS)throw new BusinessError(`Choose a range of at most ${MAX_RANGE_DAYS} days.`);
 if(from<today)assertPermission(actor,'historical_report');
 const entries=await all<CashEntry>(db,`SELECT e.*,u.name FROM cash_entries e JOIN users u ON u.id=e.user_id WHERE e.at>=? AND e.at<? ORDER BY e.id DESC`,phDayBounds(from)[0],phDayBounds(to)[1]);
 const totals={income:0,expense:0};
 const categories=new Map<string,{kind:'income'|'expense';category:string;amount:number;count:number}>();
 const days=new Map<string,{income:number;expense:number}>();
 for(let d=from;d<=to;d=addDays(d,1))days.set(d,{income:0,expense:0});
 for(const e of entries){
  totals[e.kind]+=e.amount_centavos;
  const key=`${e.kind}:${e.category}`,c=categories.get(key)??{kind:e.kind,category:e.category,amount:0,count:0};
  c.amount+=e.amount_centavos;c.count++;categories.set(key,c);
  days.get(phDayOf(e.at))![e.kind]+=e.amount_centavos;
 }
 return {entries,totals,net:totals.income-totals.expense,
  categories:[...categories.values()].sort((a,b)=>b.amount-a.amount),
  days:[...days].map(([day,v])=>({day,...v}))};
}
