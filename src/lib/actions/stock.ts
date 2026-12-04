"use server";
import { getDb } from "../db";
import type { FormState } from "../form";
import { label } from "../items";
import { requireUser,requirePermission } from "../session";
import { batchInfo, correctReceiptLine, countFromForm, parseReceiveRows, receive, writeOff, type ReceiveRow } from "../stock";
import { done, failed, idOf, text, whole } from "./common";
import { supplierNames } from "../business";
export async function receiveAction(_: FormState, fd: FormData): Promise<FormState> {
    const user = await requirePermission('purchase_create');
    const db = getDb();
    const col = (k: string) => fd.getAll(k).map(String);
    const [lots, expiries, qtys, costs] = [col("lot"), col("expiry"), col("qty"), col("cost")];
    const rows: ReceiveRow[] = col("item").map((item, i) => ({
        item, lot: lots[i] ?? "", expiry: expiries[i] ?? "", qty: qtys[i] ?? "", cost: costs[i] ?? "",
    }));
    const supplier = text(fd, "supplier");
    if (supplier && !(await supplierNames(db)).includes(supplier))
        return { errors: ["Pick the supplier from the list. Add new suppliers on the Suppliers page."], n: Date.now() };
    const { lines, errors, past } = (await parseReceiveRows(db, rows));
    if (errors.length)
        return { errors, n: Date.now() };
    if (past.length && text(fd, "confirm_past") !== "1")
        return {
            warnings: [`These have an expiry date that has already passed: ${past.join("; ")}. Check the dates. If they are right, press Save anyway.`],
            n: Date.now(),
        };
    let receiptId: number;
    try {
        receiptId = (await receive(db, user.id, lines, supplier, text(fd, "note")));
    }
    catch (e) {
        return failed(e);
    }
    return (await done(`Saved delivery #${receiptId}.`, `/receipts/${receiptId}/correct`));
}
export async function correctAction(_: FormState, fd: FormData): Promise<FormState> {
    const user = await requirePermission('purchase_full');
    try {
        (await correctReceiptLine(getDb(), user.id, idOf(fd, "movement_id"), whole(text(fd, "qty")), text(fd, "reason")));
    }
    catch (e) {
        return failed(e);
    }
    return (await done("Corrected. The original quantity stays in the item's history.", `/receipts/${idOf(fd, "receipt_id")}/correct`));
}
export async function countAction(_: FormState, fd: FormData): Promise<FormState> {
    const user = await requirePermission('inventory_count');
    const itemId = idOf(fd, "item");
    let message: string;
    try {
        message = (await countFromForm(getDb(), user.id, {
            itemId, batchId: idOf(fd, "batch"), counted: text(fd, "counted"), reason: text(fd, "reason"), note: text(fd, "note"),
        }));
    }
    catch (e) {
        return failed(e, { counted: text(fd, "counted"), reason: text(fd, "reason"), note: text(fd, "note") });
    }
    return (await done(message, `/count?item=${itemId}`));
}
export async function writeOffAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requireUser();
    const db = getDb();
    const batch = (await batchInfo(db, idOf(fd, "batch")));
    if (!batch)
        return { errors: ["Pick a batch."] };
    const qty = whole(text(fd, "qty"));
    try {
        (await writeOff(db, actor, batch.id, qty, text(fd, "reason")));
    }
    catch (e) {
        return failed(e);
    }
    return (await done(`Wrote off ${qty} of ${label(batch)} batch ${batch.lot_no}.`, "/alerts"));
}
