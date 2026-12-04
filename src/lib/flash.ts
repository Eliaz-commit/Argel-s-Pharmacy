import "server-only";
import { cookies } from "next/headers";
/** One-time messages after a change ("Saved Biogesic."), shown by <Toast>, which then deletes the cookie. */
export const FLASH_COOKIE = "titopos_flash";
export type Flash = {
    id: string;
    tone: "ok" | "error";
    message: string;
};
export async function setFlash(message: string, tone: Flash["tone"] = "ok") {
    const value = Buffer.from(JSON.stringify({ id: String(Date.now()), tone, message })).toString("base64url");
    (await cookies()).set(FLASH_COOKIE, value, { path: "/", maxAge: 60, sameSite: "lax" });
}
export async function readFlash(): Promise<Flash | null> {
    const value = (await cookies()).get(FLASH_COOKIE)?.value;
    if (!value)
        return null;
    try {
        const f = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
        return typeof f?.message === "string" ? { id: String(f.id), tone: f.tone === "error" ? "error" : "ok", message: f.message } : null;
    }
    catch {
        return null;
    }
}
