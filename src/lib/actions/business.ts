'use server';
import { getDb } from '../db';
import { requirePermission } from '../session';
import { contactPermission,saveContact,createCashEntry,BusinessError,type ContactKind } from '../business';
import { done,failed,text } from './common';
import type { FormState } from '../form';
export async function saveContactAction(_:FormState,fd:FormData):Promise<FormState>{
 const kind=text(fd,'kind');
 if(kind!=='customer'&&kind!=='supplier')return {errors:['Choose Customer or Supplier.']};
 const actor=await requirePermission(contactPermission(kind));
 try{await saveContact(getDb(),actor,kind as ContactKind,{id:Number(fd.get('id'))||undefined,name:text(fd,'name'),phone:text(fd,'phone'),address:text(fd,'address'),note:text(fd,'note'),active:fd.get('active')==='1'});}
 catch(e){if(e instanceof BusinessError)return {errors:[e.message]};return failed(e);}
 return done('Contact saved.',kind==='customer'?'/customers':'/suppliers');
}
export async function createCashEntryAction(_:FormState,fd:FormData):Promise<FormState>{
 const actor=await requirePermission('income_expense');
 try{await createCashEntry(getDb(),actor,text(fd,'kind'),text(fd,'amount'),text(fd,'note'));}
 catch(e){if(e instanceof BusinessError)return {errors:[e.message]};return failed(e);}
 return done('Cash entry recorded.','/finance');
}
