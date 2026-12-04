"use server";
import { getDb } from "../db";
import type { FormState } from "../form";
import { createItem, getItem, itemValues, label, setItemActive, StaleItemError, updateItem, type ItemForm } from "../items";
import { requirePermission } from "../session";
import { done, failed, idOf, text, typed } from "./common";
const formOf = (fd: FormData): ItemForm => ({
    brand_name: text(fd, "brand_name"), generic_name: text(fd, "generic_name"), strength_form: text(fd, "strength_form"),
    unit: text(fd, "unit"), barcode: text(fd, "barcode"), price: text(fd, "price"), reorder_level: text(fd, "reorder_level"),
    rx_required: fd.has("rx_required"), has_expiry: fd.has("has_expiry"), version: text(fd, "version"),
});
export async function saveItemAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requirePermission('products_write');
    const db = getDb();
    const id = idOf(fd);
    let saved = id;
    try {
        if (Number.isNaN(id))
            saved = (await createItem(db, actor, formOf(fd)));
        else
            (await updateItem(db, actor, id, formOf(fd)));
    }
    catch (e) {
        const latest = e instanceof StaleItemError && (await getItem(db, id));
        if (latest)
            return { errors: [(e as Error).message], values: itemValues(latest), n: Date.now() };
        return failed(e, typed(fd));
    }
    const brand = text(fd, "brand_name").trim();
    return (await done(Number.isNaN(id) ? `Added ${brand}.` : `Saved ${brand}.`, `/items/${saved}`));
}
export async function deactivateItemAction(_: FormState, fd: FormData): Promise<FormState> {
    const actor = await requirePermission('products_delete');
    const item = (await getItem(getDb(), idOf(fd)));
    if (!item)
        return { errors: ["That item no longer exists."] };
    (await setItemActive(getDb(), actor, item.id, false));
    return (await done(`${label(item)} is no longer sold.`, `/items/${item.id}`));
}
export async function activateItemAction(fd: FormData) {
    const actor = await requirePermission('products_delete');
    const item = (await getItem(getDb(), idOf(fd)));
    if (!item)
        return;
    (await setItemActive(getDb(), actor, item.id, true));
    await done(`${label(item)} can be sold again.`, `/items/${item.id}`);
}
