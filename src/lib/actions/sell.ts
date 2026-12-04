"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "../db";
import type { FormState } from "../form";
import { formatPesos, parsePesos } from "../money";
import { completeSale, getSale, SaleError, voidSale } from "../sales";
import { requireUser } from "../session";
import { done, failed, idOf, text } from "./common";
const SaleInput = z.object({
    lines: z.array(z.object({ itemId: z.number().int(), qty: z.number().int() })).max(500),
    cash: z.string().max(30),
    rxConfirmed: z.boolean(),
    override: z.object({ ownerId: z.number().int(), pin: z.string().max(128), reason: z.string().max(500) }).nullable(),
    discount:z.string().max(30).optional().default('0'),
});
export type SaleResult = {
    ok: true;
    saleId: number;
    change: string;
} | {
    ok: false;
    errors: string[];
    needsOverride: boolean;
};
const no = (errors: string[], needsOverride = false): SaleResult => ({ ok: false, errors, needsOverride });
/** Saves the whole sale in one transaction, or returns plain errors and whether the owner's approval would allow it. */
export async function completeSaleAction(input: z.input<typeof SaleInput>): Promise<SaleResult> {
    const user = await requireUser();
    const parsed = SaleInput.safeParse(input);
    if (!parsed.success)
        return no(["Something went wrong. Reload the page and try again."]);
    const { lines, cash, rxConfirmed, override,discount } = parsed.data;
    let cashCentavos: number;
    let discountCentavos:number;
    try {
        cashCentavos = parsePesos(cash);
    }
    catch (e) {
        return no([`Cash received: ${(e as Error).message}`], Boolean(override));
    }
    try{discountCentavos=parsePesos(discount||'0');}
    catch(e){return no([`Discount: ${(e as Error).message}`],Boolean(override));}
    const db = getDb();
    try {
        const saleId = (await completeSale(db, user.id, lines, cashCentavos, rxConfirmed, override,undefined,discountCentavos));
        revalidatePath("/");
        return { ok: true, saleId, change: formatPesos((await getSale(db, saleId))!.change_centavos) };
    }
    catch (e) {
        if (e instanceof SaleError)
            return no(e.messages, e.needsOverride);
        throw e;
    }
}
export async function voidSaleAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requireUser();
    const id = idOf(fd);
    try {
        (await voidSale(getDb(), id, actor, text(fd, "reason")));
    }
    catch (e) {
        return failed(e);
    }
    return (await done(`Sale #${id} is voided and its stock is back.`, `/sales/${id}`));
}
