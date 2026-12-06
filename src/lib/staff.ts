import 'server-only';
import sharp from 'sharp';
import { assertOwner, ensureNotLastOwner, hashPassword, type Actor, type Role } from './auth';
import { all, one, run, tx, type Db } from './db';
import { parsePermissions, PERMISSION_KEYS, type Permissions } from './permissions';
import { nowIso } from './time';
export const DETAIL_FIELDS = ['identification_number','title','phone','address','emergency_contact','blood_group'] as const;
export type StaffDetails = Partial<Record<typeof DETAIL_FIELDS[number],string>>;
export type StaffProfile = {id:number;name:string;role:Role;login_code:string;active:number;permissions:Permissions;details:StaffDetails;has_avatar:boolean;has_password:boolean};
export class StaffError extends Error {}
export async function getStaffProfile(db:Db,id:number):Promise<StaffProfile|undefined>{
 const user=await one<StaffProfile & {profile_details:string}>(db,`SELECT id,name,role,login_code,active,permissions,profile_details,
   avatar IS NOT NULL AS has_avatar,password_hash IS NOT NULL AS has_password FROM users WHERE id=?`,id);
 if(!user)return;
 return {id:user.id,name:user.name,role:user.role,login_code:user.login_code,active:user.active,permissions:parsePermissions(user.permissions),details:JSON.parse(user.profile_details),has_avatar:user.has_avatar,has_password:user.has_password};
}
export async function normalizeAvatar(bytes:Buffer):Promise<Buffer>{
 const jpeg=bytes[0]===0xff&&bytes[1]===0xd8;
 const png=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const webp=bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP';
 if(!bytes.length||bytes.length>2*1024*1024||!jpeg&&!png&&!webp)throw new StaffError('Choose a JPEG, PNG or WebP image up to 2 MB.');
 try{return await sharp(bytes,{limitInputPixels:16000000,animated:false}).rotate().resize(256,256,{fit:'cover'}).jpeg({quality:80}).toBuffer();}
 catch{throw new StaffError('That image could not be read. Choose a valid image up to 16 megapixels.');}
}
export type StaffInput={id?:number;name:string;login_code:string;password:string;role:Role;active:boolean;permissions:unknown;details:StaffDetails;avatar?:Buffer|null};
export async function saveStaff(db:Db,actor:Actor,input:StaffInput):Promise<number>{
 assertOwner(actor);
 if(input.id!==undefined&&(!Number.isSafeInteger(input.id)||input.id<=0))throw new StaffError('Choose a valid staff account.');
 const name=input.name.trim(),code=input.login_code.trim();
 if(!name||name.length>120)throw new StaffError('Enter a name up to 120 characters.');
 if(!/^[A-Za-z0-9_-]{1,32}$/.test(code))throw new StaffError('Login Code must contain 1–32 letters, numbers, dashes or underscores.');
 if(!['owner','cashier'].includes(input.role))throw new StaffError('Choose Staff or Owner.');
 const permissions=input.permissions;
 if(!permissions||typeof permissions!=='object'||Array.isArray(permissions)||Object.entries(permissions).some(([k,v])=>!PERMISSION_KEYS.includes(k as typeof PERMISSION_KEYS[number])||typeof v!=='boolean'))throw new StaffError('Invalid permission settings.');
 const details:StaffDetails={};
 for(const field of DETAIL_FIELDS){const v=(input.details[field]??'').trim();if(v.length>(field==='address'||field==='emergency_contact'?500:100))throw new StaffError('Other details are too long.');details[field]=v;}
 if(!['','A+','A-','B+','B-','AB+','AB-','O+','O-'].includes(details.blood_group!))throw new StaffError('Choose a valid blood group or leave it blank.');
 const credentials=input.password?hashPassword(input.password):null;
 if(!input.id&&!credentials)throw new StaffError('A password of at least 5 characters is required.');
 return tx(db,async()=>{
  const current=input.id?await getStaffProfile(db,input.id):undefined;
  if(input.id&&!current)throw new StaffError('That staff account no longer exists.');
  if(current?.role==='owner'&&(input.role!=='owner'||!input.active))await ensureNotLastOwner(db,current.id);
  let id=input.id;
  try{
   if(id){
    await run(db,`UPDATE users SET name=?,login_code=?,role=?,active=?,permissions=?,profile_details=? WHERE id=?`,name,code,input.role,input.active,JSON.stringify(parsePermissions(permissions)),JSON.stringify(details),id);
    if(credentials)await run(db,'UPDATE users SET password_hash=?,password_salt=?,failed_attempts=0,locked_until=NULL WHERE id=?',credentials[0],credentials[1],id);
   }else{
    id=(await run(db,`INSERT INTO users(name,login_code,role,active,permissions,profile_details,pin_hash,pin_salt,password_hash,password_salt,created_at)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,name,code,input.role,input.active,JSON.stringify(parsePermissions(permissions)),JSON.stringify(details),credentials![0],credentials![1],credentials![0],credentials![1],nowIso())).id;
   }
   if(input.avatar!==undefined)await run(db,'UPDATE users SET avatar=? WHERE id=?',input.avatar,id);
   await run(db,'INSERT INTO staff_audit(staff_id,actor_id,changes) VALUES(?,?,?)',id,actor.id,JSON.stringify({created:!current,role:input.role,active:input.active,permissions:parsePermissions(permissions),password_changed:!!credentials,profile_updated:true,avatar_updated:input.avatar!==undefined}));
  }catch(e){if((e as {code?:string}).code==='23505')throw new StaffError('That name or login code is already used. Choose another.');throw e;}
  return id;
 });
}
export async function listStaff(db:Db){return all<{id:number;name:string;role:Role;active:number;login_code:string;has_password:boolean}>(db,'SELECT id,name,role,active,login_code,password_hash IS NOT NULL AS has_password FROM users ORDER BY active DESC,lower(name)');}
