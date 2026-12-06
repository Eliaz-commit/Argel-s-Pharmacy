import "server-only";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { AuthError } from "../auth";
import { BackupError } from "../backup";
import { setFlash, type Flash } from "../flash";
import type { FormState } from "../form";
import { ItemError } from "../items";
import { MoneyError } from "../money";
import { SaleError } from "../sales";
import { StockError } from "../stock";
import { PermissionError } from '../permissions';
/** Errors meant for staff: their message is shown as is. Anything else is a bug and goes to the error page. */
const USER_ERRORS = [AuthError, BackupError, ItemError, MoneyError, SaleError, StockError, PermissionError];
export const isUserError = (e: unknown): e is Error => USER_ERRORS.some((C) => e instanceof C);
export function failed(e: unknown, values?: Record<string, string>): FormState {
    if (e instanceof SaleError)
        return { errors: e.messages, values, n: Date.now() };
    if (isUserError(e))
        return { errors: [e.message], values, n: Date.now() };
    throw e;
}
/** After a change: show the message on the next page and go there. Call outside any try/catch. */
export async function done(message: string, to: string, tone: Flash["tone"] = "ok"): Promise<never> {
    await setFlash(message, tone);
    revalidatePath("/", "layout");
    redirect(to);
}
export const text = (fd: FormData, key: string) => {
    const v = fd.get(key);
    return typeof v === "string" ? v : "";
};
/** A whole number typed by staff, or NaN (so "" is not taken as 0). */
export const whole = (s: string) => (/^\s*\d+\s*$/.test(s) ? Number(s) : NaN);
/** An id from a hidden field. */
export const idOf = (fd: FormData, key = "id") => whole(text(fd, key));
/** The typed values to put back into a form after an error. PINs are never sent back. */
export const typed = (fd: FormData) => Object.fromEntries([...fd.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$") && !/^(pin|password)/.test(k))) as Record<string, string>;
