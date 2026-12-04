import 'server-only';
import type { Actor } from './auth';
import { assertPermission } from './permissions';
import { all, run, type Db } from './db';
import { parsePesos } from './money';
import { phDayBounds, todayPh } from './time';
export type ContactKind='customer'|'supplier';
export type Contact={id:number;name:string;phone:string;address:string;note:string;active:number};
export class BusinessError extends Error {}
export function contactPermission(kind:string){if(kind!=='customer'&&kind!=='supplier')throw new BusinessError('Choose Customer or Supplier.');return kind==='customer'?'customers':'suppliers';}
export async function contacts(db:Db,actor:Actor,kind:ContactKind,q=''){
 assertPermission(actor,contactPermission(kind));
 return all<Contact>(db,'SELECT id,name,phone,address,note,active FROM contacts WHERE kind=? AND name ILIKE ? ORDER BY active DESC,lower(name) LIMIT 200',kind,`%${q}%`);
}
export async function saveContact(db:Db,actor:Actor,kind:ContactKind,input:{id?:number;name:string;phone:string;address:string;note:string;active:boolean}){
 assertPermission(actor,contactPermission(kind));
 const name=input.name.trim();
 if(!name||name.length>120||input.phone.length>100||input.address.length>500||input.note.length>500)throw new BusinessError('Enter a name up to 120 characters; keep phone under 100 and address / notes under 500.');
 if(input.id){const result=await run(db,'UPDATE contacts SET name=?,phone=?,address=?,note=?,active=?,updated_at=now(),updated_by=? WHERE id=? AND kind=?',name,input.phone.trim(),input.address.trim(),input.note.trim(),input.active,actor.id,input.id,kind);if(!result.changes)throw new BusinessError('That contact no longer exists.');return input.id;}
 return (await run(db,'INSERT INTO contacts(kind,name,phone,address,note,active,updated_by) VALUES(?,?,?,?,?,?,?)',kind,name,input.phone.trim(),input.address.trim(),input.note.trim(),input.active,actor.id)).id;
}
export async function createCashEntry(db:Db,actor:Actor,kind:string,amount:string,note:string){
 assertPermission(actor,'income_expense');
 if(!['income','expense'].includes(kind))throw new BusinessError('Choose Income or Expense.');
 const cents=parsePesos(amount);if(cents<=0||!note.trim()||note.length>500)throw new BusinessError('Enter a positive amount and a description up to 500 characters.');
 return (await run(db,'INSERT INTO cash_entries(kind,amount_centavos,note,user_id) VALUES(?,?,?,?)',kind,cents,note.trim(),actor.id)).id;
}
export async function cashEntries(db:Db,actor:Actor,day:string){
 assertPermission(actor,'income_expense');if(day!==todayPh())assertPermission(actor,'historical_report');
 const [start,end]=phDayBounds(day);
 return all<{id:number;kind:'income'|'expense';amount_centavos:number;note:string;at:string;name:string}>(db,`SELECT e.*,u.name FROM cash_entries e JOIN users u ON u.id=e.user_id WHERE e.at>=? AND e.at<? ORDER BY e.id DESC`,start,end);
}
