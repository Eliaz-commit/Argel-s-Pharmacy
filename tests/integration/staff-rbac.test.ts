import { expect,it } from 'vitest';
import sharp from 'sharp';
import { actor,makeOwner,makeUser,makeItem,receive,setupDb,setNow } from '../helpers';
import { getUser,signInWithCode,signIn,setupStoreWithPassword } from '@/lib/auth';
import { saveStaff,getStaffProfile,normalizeAvatar,type StaffInput } from '@/lib/staff';
import { can,PERMISSION_KEYS,canReport } from '@/lib/permissions';
import { one,run } from '@/lib/db';
import { createItem,setItemActive } from '@/lib/items';
import { completeSale,getSale,canViewSale } from '@/lib/sales';
import { salesSummary,salesCsv,staffDayActivity } from '@/lib/reports';
import { contacts,saveContact,createCashEntry,cashAnalytics,supplierNames } from '@/lib/business';
import { todayPh,addDays } from '@/lib/time';
const t=setupDb();
const input=(more:Partial<StaffInput>={}):StaffInput=>({name:'New staff',login_code:'0010',password:'secure-password',role:'cashier',active:true,permissions:{},details:{title:'Pharmacist',phone:'09000000000',blood_group:'O+'},...more});

it('first-time setup creates a password account and cannot create a second initial owner',async()=>{
 const form={storeName:'Test pharmacy',name:'First owner',loginCode:'0001',password:'owner-password',confirm:'owner-password'};
 const id=await setupStoreWithPassword(t.db,form);
 expect((await signInWithCode(t.db,'0001','owner-password')).id).toBe(id);
 await expect(setupStoreWithPassword(t.db,form)).rejects.toThrow('already set up');
});

it('creates profiles with hashed passwords, leading-zero codes and private details',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,input());
 const stored=await getUser(t.db,id);expect(stored?.password_hash).toBeTruthy();expect(Buffer.from(stored!.password_hash!).toString()).not.toContain('secure-password');
 expect((await signInWithCode(t.db,'0010','secure-password')).id).toBe(id);
 expect(await getStaffProfile(t.db,id)).toMatchObject({login_code:'0010',details:{title:'Pharmacist',blood_group:'O+'}});
 expect(JSON.stringify(await getStaffProfile(t.db,id))).not.toContain('password_hash');
 await expect(saveStaff(t.db,owner,input({name:'Other',login_code:'0011',password:'1234'}))).rejects.toThrow('5 to 128');
 await expect(saveStaff(t.db,owner,input({name:'Other'}))).rejects.toThrow('already used');
});

it('enforces all permission flags and reserves staff management for owners',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));
 for(const key of PERMISSION_KEYS)expect(can(owner,key)).toBe(true);
 const id=await saveStaff(t.db,owner,input({permissions:{products_write:true}}));let staff=await actor(t.db,id);
 expect(can(staff,'products_write')).toBe(true);expect(can(staff,'products_delete')).toBe(false);
 await expect(saveStaff(t.db,staff,input({name:'Attacker',login_code:'0099',role:'owner'}))).rejects.toThrow('Only the owner');
 const item=await createItem(t.db,staff,{brand_name:'Allowed',price:'10'});
 await expect(setItemActive(t.db,staff,item,false)).rejects.toThrow('permission');
 await saveStaff(t.db,owner,input({id,password:'',permissions:{products_delete:true}}));staff=await actor(t.db,id);
 await expect(createItem(t.db,staff,{brand_name:'Denied',price:'10'})).rejects.toThrow('permission');
 await setItemActive(t.db,staff,item,false);
 expect((await one<{active:number}>(t.db,'SELECT active FROM products WHERE id=?',item))!.active).toBe(0);
 await expect(saveStaff(t.db,owner,input({id,password:'',permissions:{superuser:true}}))).rejects.toThrow('Invalid permission');
 await expect(run(t.db,'UPDATE users SET permissions=? WHERE id=?','{"superuser":true}',id)).rejects.toThrow('users_permission_flags');
});

it('password reset and deactivation revoke sessions; blank edit passwords retain credentials',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,input());
 const before=(await getUser(t.db,id))!.session_version;
 await saveStaff(t.db,owner,input({id,password:''}));expect((await getUser(t.db,id))!.session_version).toBe(before);
 await saveStaff(t.db,owner,input({id,password:'replacement-password'}));expect((await getUser(t.db,id))!.session_version).toBeGreaterThan(before);
 await expect(signInWithCode(t.db,'0010','secure-password')).rejects.toThrow('incorrect');
 expect((await signInWithCode(t.db,'0010','replacement-password')).id).toBe(id);
 await saveStaff(t.db,owner,input({id,password:'',active:false}));await expect(signInWithCode(t.db,'0010','replacement-password')).rejects.toThrow('incorrect');
 await expect(saveStaff(t.db,owner,input({id:owner.id,name:owner.name,login_code:'0001',role:'cashier',password:''}))).rejects.toThrow('only owner');
});

it('retains legacy PIN login until a real password is assigned',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await makeUser(t.db,'Legacy');const old=(await getUser(t.db,id))!;
 expect((await signInWithCode(t.db,old.login_code,'1234')).id).toBe(id);
 await saveStaff(t.db,owner,input({id,name:'Legacy',login_code:old.login_code,password:'new-password'}));
 await expect(signIn(t.db,id,'1234')).rejects.toThrow();expect((await signInWithCode(t.db,old.login_code,'new-password')).id).toBe(id);
});

it('normalizes avatars and rejects executable, malformed and oversized uploads',async()=>{
 const image=await sharp({create:{width:400,height:300,channels:3,background:'white'}}).png().toBuffer();
 const jpeg=await normalizeAvatar(image);const meta=await sharp(jpeg).metadata();expect([meta.format,meta.width,meta.height]).toEqual(['jpeg',256,256]);
 await expect(normalizeAvatar(Buffer.from('<svg><script/></svg>'))).rejects.toThrow('JPEG');
 await expect(normalizeAvatar(Buffer.alloc(3*1024*1024))).rejects.toThrow('2 MB');
});

it('separates report access from turnover and protects individual sale links',async()=>{
 setNow('2026-12-04T04:00:00Z');const owner=await actor(t.db,await makeOwner(t.db));const staffId=await saveStaff(t.db,owner,input({permissions:{daily_report:true}}));
 const staff=await actor(t.db,staffId),item=await makeItem(t.db,{price_centavos:1200});await receive(t.db,item,{qty:5,by:owner.id});
 const sale=await completeSale(t.db,owner.id,[{itemId:item,qty:1}],2000,false);
 expect(canViewSale(staff,(await getSale(t.db,sale))!)).toBe(false);
 const summary=await salesSummary(t.db,staff,todayPh(),todayPh());expect(summary.count).toBe(1);expect(summary.total).toBe(0);expect(summary.top[0].amount).toBe(0);
 expect((await staffDayActivity(t.db,staff,todayPh()))[0].sales[0].total_centavos).toBe(0);
 await expect(salesCsv(t.db,staff,todayPh(),todayPh())).rejects.toThrow('permission');
 expect(canReport(staff,addDays(todayPh(),-1),todayPh(),todayPh())).toBe(false);
 await saveStaff(t.db,owner,input({id:staffId,password:'',permissions:{daily_report:true,report_turnover:true}}));
 const allowed=await actor(t.db,staffId);expect((await salesSummary(t.db,allowed,todayPh(),todayPh())).total).toBe(1200);expect(canViewSale(allowed,(await getSale(t.db,sale))!)).toBe(true);
});

it('only permits discounts when granted and stores a recomputed net total',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const staff=await saveStaff(t.db,owner,input());const item=await makeItem(t.db,{price_centavos:1000});await receive(t.db,item,{qty:5,by:owner.id});
 await expect(completeSale(t.db,staff,[{itemId:item,qty:1}],1000,false,null,undefined,100)).rejects.toThrow('discount');
 await saveStaff(t.db,owner,input({id:staff,password:'',permissions:{sales_discount:true}}));
 const sale=await completeSale(t.db,staff,[{itemId:item,qty:1}],1000,false,null,undefined,100);
 expect(await getSale(t.db,sale)).toMatchObject({total_centavos:900,discount_centavos:100,change_centavos:100});
 await expect(completeSale(t.db,staff,[{itemId:item,qty:1}],1000,false,null,undefined,1000)).rejects.toThrow('less than');
});

it('protects supplier and income/expense operations independently',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,input({permissions:{suppliers:true}}));let staff=await actor(t.db,id);
 const contact={name:'Supplier',phone:'123',address:'Address',note:'',active:true};
 await saveContact(t.db,staff,'supplier',contact);expect(await contacts(t.db,staff,'supplier')).toHaveLength(1);
 await saveContact(t.db,staff,'supplier',{...contact,name:'Gone',active:false});expect(await supplierNames(t.db)).toEqual(['Supplier']);
 await expect(saveContact(t.db,staff,'customer' as 'supplier',contact)).rejects.toThrow('Only suppliers');
 await expect(createCashEntry(t.db,staff,'income','100','Reason')).rejects.toThrow('permission');
 await saveStaff(t.db,owner,input({id,password:'',permissions:{income_expense:true}}));staff=await actor(t.db,id);
 await createCashEntry(t.db,staff,'expense','50','Supplies');expect((await cashAnalytics(t.db,staff,todayPh(),todayPh())).entries[0].amount_centavos).toBe(5000);
 await expect(cashAnalytics(t.db,staff,addDays(todayPh(),-1),todayPh())).rejects.toThrow('permission');
});
