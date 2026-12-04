'use client';
import Image from 'next/image';
import { useActionState, useState } from 'react';
import { saveStaffAction } from '@/lib/actions/users';
import type { StaffProfile } from '@/lib/staff';
import { PERMISSION_GROUPS, type Permissions } from '@/lib/permissions';
import { Banner } from '@/components/Banner';
import { Button, LinkButton } from '@/components/Button';
import { Field } from '@/components/Field';
import { Input } from '@/components/Input';
import { Select } from '@/components/Select';
export function UserForm({user}:{user?:StaffProfile}){
 const [state,action]=useActionState(saveStaffAction,null);
 const [name,setName]=useState(user?.name??''),[code,setCode]=useState(user?.login_code??'');
 const [role,setRole]=useState(user?.role??'cashier'),[active,setActive]=useState(user?!!user.active:true);
 const [flags,setFlags]=useState<Permissions>(user?.permissions??{});
 const [details,setDetails]=useState(user?.details??{});
 const fields=[['identification_number','Identification number'],['title','Title'],['phone','Phone number'],['address','Address'],['emergency_contact','Emergency contact / person to call']] as const;
 return <form action={action} className="grid gap-6">
  {user&&<input type="hidden" name="id" value={user.id}/>}
  <input type="hidden" name="permissions" value={JSON.stringify(flags)}/>
  <Banner messages={state?.errors}/>
  <fieldset className="grid gap-4"><legend className="mb-4 text-xl font-bold">Staff profile & login</legend>
   <div className="grid gap-4 sm:grid-cols-2">
    <Field id="name" label="Name"><Input id="name" name="name" value={name} onChange={e=>setName(e.target.value)} maxLength={120} required autoComplete="name"/></Field>
    <Field id="login_code" label="Login code" hint="Letters or numbers; leading zeros are kept, e.g. 0001."><Input id="login_code" name="login_code" value={code} onChange={e=>setCode(e.target.value)} maxLength={32} pattern="[A-Za-z0-9_\-]{1,32}" required autoComplete="off"/></Field>
    <Field id="password" label={user?'New password':'Password'} hint={user?'At least 5 characters. Leave blank to keep the current password or PIN.':'At least 5 characters.'}><Input id="password" type="password" name="password" minLength={5} maxLength={128} required={!user} autoComplete="new-password"/></Field>
    <Field id="role" label="Account type"><Select id="role" name="role" value={role} onChange={e=>setRole(e.target.value as 'owner'|'cashier')}><option value="cashier">Staff — assigned permissions</option><option value="owner">Owner — full access</option></Select></Field>
   </div>
   <div className="flex flex-wrap items-center gap-4">
    {user?.has_avatar&&<Image unoptimized src={`/api/staff/${user.id}/avatar`} width={64} height={64} alt={`${user.name}'s current avatar`} className="rounded-full"/>}
    <Field id="avatar" label="Profile avatar" hint="JPEG, PNG or WebP, up to 2 MB. Re-select the file if saving fails."><Input id="avatar" name="avatar" type="file" accept="image/jpeg,image/png,image/webp"/></Field>
    {user?.has_avatar&&<label className="flex min-h-12 items-center gap-2"><input type="checkbox" name="remove_avatar" value="1"/>Remove current avatar</label>}
   </div>
  </fieldset>
  <fieldset className="rounded-2xl border border-line p-4 sm:p-5"><legend className="px-2 text-xl font-bold">Account & access</legend>
   <label className="flex min-h-12 items-center gap-3 font-semibold"><input className="size-5 accent-brand" name="active" value="1" type="checkbox" checked={active} onChange={e=>setActive(e.target.checked)}/>Active — enable login</label>
   <p className="text-sm text-muted">Disabling an account signs it out. Permissions are checked again on each request.</p>
  </fieldset>
  <section aria-labelledby="permissions-title"><h2 id="permissions-title" className="mb-2 text-xl font-bold">Permissions</h2>
   <p className="mb-4 text-body">{role==='owner'?'Owners have full access. The final active owner cannot be disabled or demoted.':'Check the pages and actions this staff member can use. Full purchase authority includes creation and delivery corrections. Turnover is a separate financial permission.'}</p>
   <div className="grid items-start gap-4 lg:grid-cols-3">{PERMISSION_GROUPS.map(group=><fieldset key={group.label} className="rounded-2xl border border-line p-4"><legend className="px-2 font-bold">{group.label}</legend>
    {group.items.map(([key,label])=><label key={key} className="flex min-h-12 items-center gap-3 py-2"><input className="size-5 shrink-0 accent-brand" type="checkbox" checked={role==='owner'||flags[key]===true} disabled={role==='owner'} onChange={e=>setFlags({...flags,[key]:e.target.checked})}/><span>{label}</span></label>)}
   </fieldset>)}</div>
  </section>
  <fieldset className="grid gap-4 rounded-2xl border border-line p-4 sm:p-5"><legend className="px-2 text-xl font-bold">Other details</legend>
   <div className="grid gap-4 sm:grid-cols-2">{fields.map(([key,label])=><Field key={key} id={key} label={label}><Input id={key} name={key} value={details[key]??''} onChange={e=>setDetails({...details,[key]:e.target.value})} maxLength={key==='address'||key==='emergency_contact'?500:100}/></Field>)}
    <Field id="blood_group" label="Blood group"><Select id="blood_group" name="blood_group" value={details.blood_group??''} onChange={e=>setDetails({...details,blood_group:e.target.value})}><option value="">Not provided</option>{['A+','A-','B+','B-','AB+','AB-','O+','O-'].map(v=><option key={v}>{v}</option>)}</Select></Field>
   </div>
  </fieldset>
  <div className="flex flex-wrap gap-3"><Button pendingText="Saving staff…">Save staff member</Button><LinkButton href="/users">Cancel</LinkButton></div>
 </form>;
}
