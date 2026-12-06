"use server";
import { redirect } from "next/navigation";
import { setupStoreWithPassword, signInWithCode, type User } from "../auth";
import { getDb } from "../db";
import { safeNext, type FormState } from "../form";
import { endSession, startSession } from "../session";
import { done, failed, text, typed } from "./common";
export async function setupAction(_: FormState, fd: FormData): Promise<FormState> {
    let uid: number;
    try {
        uid = (await setupStoreWithPassword(getDb(), { storeName: text(fd, "store_name"), name: text(fd, "name"), loginCode:text(fd,'login_code'),password:text(fd,'password'),confirm:text(fd,'password2') }));
    }
    catch (e) {
        return failed(e, typed(fd));
    }
    await startSession(uid);
    return (await done("Your owner account is ready. Next: set a backup folder, add your staff and items.", "/"));
}
export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
    let user:User;
    try {
        user=(await signInWithCode(getDb(),text(fd,'login_code').trim(),text(fd,'password')));
    }
    catch (e) {
        return failed(e, { login_code: text(fd,'login_code') });
    }
    await startSession(user.id);
    const next=safeNext(text(fd, "next"));
    // The owner starts on the dashboard, everyone else on Sell, unless sign-in was for another page.
    redirect(next==="/"&&user.role==="owner"?"/dashboard":next);
}
export async function signOutAction() {
    await endSession();
    redirect("/signin");
}
