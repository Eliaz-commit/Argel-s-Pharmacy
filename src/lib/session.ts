import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { getUser, type Actor } from "./auth";
import { getDb } from "./db";
import { getSecret } from "./secret";
import { can,canReport, type Permission } from './permissions';
import { todayPh } from './time';
export const SESSION_COOKIE = "titopos_session";
export const SESSION_HOURS = 12;
const mac = (body: string, key: string) => createHmac("sha256", key).update(body).digest("base64url");
/** "<userId>.<issuedMs>.<hmac>" */
export function signSession(userId: number, issuedMs: number, key: string, version=0): string {
    const body = `${userId}.${issuedMs}.${version}`;
    return `${body}.${mac(body, key)}`;
}
/** The user id if the value is genuine and not older than 12 hours, otherwise null. */
export function verifySession(value: string | undefined, key: string, nowMs = Date.now()): number | null {
    const m = /^(\d+)\.(\d+)\.(?:(\d+)\.)?([\w-]+)$/.exec(value ?? "");
    if (!m)
        return null;
    const want = Buffer.from(mac(`${m[1]}.${m[2]}${m[3]===undefined?'':'.'+m[3]}`, key));
    const got = Buffer.from(m[4]);
    if (want.length !== got.length || !timingSafeEqual(want, got))
        return null;
    const age = nowMs - Number(m[2]);
    if (age < 0 || age > SESSION_HOURS * 3600000)
        return null;
    return Number(m[1]);
}
/** The signed-in user, looked up on every request so a deactivated user is signed out at once. */
export async function getCurrentUser(): Promise<Actor | null> {
    const value=(await cookies()).get(SESSION_COOKIE)?.value;
    const uid = verifySession(value, getSecret());
    if (uid === null)
        return null;
    const u = (await getUser(getDb(), uid));
    const version=value?.split('.').length===4?Number(value.split('.')[2]):0;
    return u && u.active && u.session_version===version ? { id: u.id, name: u.name, role: u.role,permissions:u.permissions,session_version:u.session_version } : null;
}
export async function requireUser(): Promise<Actor> {
    const u = await getCurrentUser();
    if (!u)
        redirect("/signin");
    return u;
}
/** Cashiers see "Only the owner can open this page." (src/app/forbidden.tsx). */
export async function requireOwner(): Promise<Actor> {
    const u = await requireUser();
    if (u.role !== "owner")
        forbidden();
    return u;
}
export async function requirePermission(permission: Permission): Promise<Actor> {
    const actor=await requireUser(); if(!can(actor,permission))forbidden(); return actor;
}
export async function requireReport(from:string,to=from):Promise<Actor>{
    const actor=await requireUser();if(!canReport(actor,from,to,todayPh()))forbidden();return actor;
}
export async function startSession(userId: number) {
    const https = (await headers()).get("x-forwarded-proto") === "https";
    const user=await getUser(getDb(),userId);
    (await cookies()).set(SESSION_COOKIE, signSession(userId, Date.now(), getSecret(),user?.session_version??0), {
        httpOnly: true, sameSite: "lax", secure: https, path: "/", maxAge: SESSION_HOURS * 3600,
    });
}
export async function endSession() {
    (await cookies()).delete(SESSION_COOKIE);
}
