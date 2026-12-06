"use server";
import { getUser, setUserActive } from "../auth";
import { getDb } from "../db";
import type { FormState } from "../form";
import { requireOwner } from "../session";
import { done, failed, idOf, text } from "./common";
import { normalizeAvatar, saveStaff, StaffError } from '../staff';
export async function saveStaffAction(_: FormState,fd:FormData):Promise<FormState>{
    const actor=await requireOwner();
    try{
        const id=Number(fd.get('id'))||undefined;
        let permissions:unknown;
        try{permissions=JSON.parse(text(fd,'permissions'));}catch{throw new StaffError('Invalid permission settings.');}
        const file=fd.get('avatar');let avatar:Buffer|null|undefined;
        if(file instanceof File&&file.size){if(file.size>2*1024*1024)throw new StaffError('Avatar must be up to 2 MB.');avatar=await normalizeAvatar(Buffer.from(await file.arrayBuffer()));}
        else if(fd.get('remove_avatar')==='1')avatar=null;
        await saveStaff(getDb(),actor,{id,name:text(fd,'name'),login_code:text(fd,'login_code'),password:text(fd,'password'),role:text(fd,'role') as 'owner'|'cashier',active:fd.get('active')==='1',permissions,
            details:{identification_number:text(fd,'identification_number'),title:text(fd,'title'),phone:text(fd,'phone'),address:text(fd,'address'),emergency_contact:text(fd,'emergency_contact'),blood_group:text(fd,'blood_group')},avatar});
    }catch(e){if(e instanceof StaffError)return {errors:[e.message]};return failed(e);}
    return done('Staff profile and permissions saved.','/users');
}
export async function deactivateUserAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requireOwner();
    const user = (await getUser(getDb(), idOf(fd)));
    if (!user)
        return { errors: ["That staff member no longer exists."] };
    try {
        (await setUserActive(getDb(), actor, user.id, false));
    }
    catch (e) {
        return failed(e);
    }
    return (await done(`${user.name} is deactivated.`, "/users"));
}
export async function activateUserAction(fd: FormData) {
    const actor = await requireOwner();
    const user = (await getUser(getDb(), idOf(fd)));
    if (!user)
        return;
    (await setUserActive(getDb(), actor, user.id, true));
    await done(`${user.name} can sign in again.`, "/users");
}
