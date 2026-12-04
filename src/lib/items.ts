import "server-only";
import { type Actor } from "./auth";
import { all, one, run, tx, type Db } from "./db";
import { formatPesos, parsePesos, toCsv } from "./money";
import { nowIso, todayPh } from "./time";
import { assertPermission } from './permissions';
/** Items and prices: search and validation shared by the items pages and the sell screen. */
export class ItemError extends Error {
}
export class StaleItemError extends ItemError {
}
export type Item = {
    id: number;
    brand_name: string;
    generic_name: string;
    strength_form: string;
    unit: string;
    barcode: string | null;
    price_centavos: number;
    reorder_level: number | null;
    rx_required: number;
    has_expiry: number;
    active: number;
    version: number;
    updated_at: string;
    updated_by: number | null;
};
export type ItemWithStock = Item & {
    qty: number;
    available: number;
};
export type ItemForm = {
    brand_name?: string;
    generic_name?: string;
    strength_form?: string;
    unit?: string;
    barcode?: string;
    price?: string;
    reorder_level?: string;
    rx_required?: boolean;
    has_expiry?: boolean;
    version?: string | number;
};
export const label = (item: {
    brand_name: string;
    strength_form?: string | null;
}) => [item.brand_name, item.strength_form].filter(Boolean).join(" ");
const like = (q: string) => "%" + q.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_") + "%";
/** Exact barcode match first, then brand/generic name contains q. Each row has qty (all stock)
 *  and available (stock in batches that have not expired). */
export async function searchItems(db: Db, q = "", opts: {
    activeOnly?: boolean;
    limit?: number;
    today?: string;
} = {}) {
    const query = q.trim();
    return (await all<ItemWithStock>(db, String.raw `
    WITH hits AS (
      SELECT id FROM products
      WHERE (? = 0 OR active = 1)
        AND (? = '' OR barcode = ? OR brand_name ILIKE ? ESCAPE '\'
             OR generic_name ILIKE ? ESCAPE '\' OR strength_form ILIKE ? ESCAPE '\')
      ORDER BY (barcode IS NOT DISTINCT FROM ?) DESC, lower(brand_name), strength_form
      LIMIT ?)
    SELECT i.*,
      COALESCE((SELECT SUM(m.qty) FROM stock_movement m JOIN batches b ON b.id = m.batch_id
                WHERE b.item_id = i.id), 0) AS qty,
      COALESCE((SELECT SUM(m.qty) FROM stock_movement m JOIN batches b ON b.id = m.batch_id
                WHERE b.item_id = i.id AND (b.expiry_date IS NULL OR b.expiry_date >= ?)), 0) AS available
    FROM hits JOIN products i ON i.id = hits.id
    ORDER BY (i.barcode IS NOT DISTINCT FROM ?) DESC, lower(i.brand_name), i.strength_form`, opts.activeOnly === false ? 0 : 1, query, query, like(query), like(query), like(query), query, opts.limit ?? 30, opts.today ?? todayPh(), query));
}
export const getItem = async (db: Db, id: number) => (await one<Item>(db, "SELECT * FROM products WHERE id=?", id));
/** An item as the edit form's text values. */
export const itemValues = (item: Item): Record<string, string> => ({
    brand_name: item.brand_name, generic_name: item.generic_name, strength_form: item.strength_form, unit: item.unit,
    barcode: item.barcode ?? "", price: toCsv(item.price_centavos), reorder_level: item.reorder_level?.toString() ?? "",
    rx_required: item.rx_required ? "1" : "", has_expiry: item.has_expiry ? "1" : "", version: String(item.version),
});
export type LookupRow = {
    id: number;
    name: string;
    generic: string;
    unit: string;
    price_centavos: number;
    price: string;
    available: number;
    rx: boolean;
    barcode_match: boolean;
};
/** What the sell screen's search box gets back. */
export async function lookupItems(db: Db, q: string): Promise<LookupRow[]> {
    const query = (q ?? "").trim();
    if (!query)
        return [];
    return (await searchItems(db, query)).map((r) => ({
        id: r.id, name: label(r), generic: r.generic_name, unit: r.unit, price_centavos: r.price_centavos,
        price: formatPesos(r.price_centavos), available: r.available, rx: Boolean(r.rx_required),
        barcode_match: Boolean(r.barcode) && r.barcode === query,
    }));
}
export const itemChoices = async (db: Db) => (await all<Item>(db, "SELECT * FROM products WHERE active=1 ORDER BY lower(brand_name), strength_form"));
/** How an item appears in the receive form's pick list: "Biogesic 500 mg tablet [#12]". */
export const choiceText = (item: Item) => `${label(item)} [#${item.id}]`;
/** An item from a picked list entry ("Name [#12]"), a scanned barcode, or an exact name. */
export async function findItem(db: Db, text: string): Promise<Item | undefined> {
    const t = (text ?? "").trim();
    const m = /\[#(\d+)\]$/.exec(t);
    if (m)
        return (await getItem(db, Number(m[1])));
    const byBarcode = t ? (await one<Item>(db, "SELECT * FROM products WHERE barcode=?", t)) : undefined;
    if (byBarcode)
        return byBarcode;
    const matches = (await itemChoices(db)).filter((i) => label(i).toLowerCase() === t.toLowerCase());
    return matches.length === 1 ? matches[0] : undefined;
}
function validate(form: ItemForm) {
    const v = {
        brand_name: (form.brand_name ?? "").trim(),
        generic_name: (form.generic_name ?? "").trim(),
        strength_form: (form.strength_form ?? "").trim(),
        unit: (form.unit ?? "").trim(),
        barcode: (form.barcode ?? "").trim() || null,
        rx_required: form.rx_required ? 1 : 0,
        has_expiry: form.has_expiry ? 1 : 0,
        price_centavos: 0,
        reorder_level: null as number | null,
    };
    if (!v.brand_name)
        throw new ItemError("Please enter the item name.");
    try {
        v.price_centavos = parsePesos(form.price);
    }
    catch (e) {
        throw new ItemError(`Price: ${(e as Error).message}`);
    }
    if (v.price_centavos <= 0)
        throw new ItemError("The price must be more than ₱0.00.");
    const level = (form.reorder_level ?? "").trim();
    if (level && !/^\d+$/.test(level))
        throw new ItemError("Reorder level must be a whole number, like 20, or left blank.");
    v.reorder_level = level ? Number(level) : null;
    return v;
}
async function checkBarcode(db: Db, barcode: string | null, itemId: number | null = null) {
    if (!barcode)
        return;
    const other = (await one<Item>(db, "SELECT * FROM products WHERE barcode=? AND id IS DISTINCT FROM ?", barcode, itemId));
    if (other)
        throw new ItemError(`Barcode ${barcode} is already used by ${label(other)}.`);
}
export async function createItem(db: Db, actor: Actor, form: ItemForm): Promise<number> {
    assertPermission(actor,'products_write');
    const v = validate(form);
    return (await tx(db, async () => {
        (await checkBarcode(db, v.barcode));
        return (await run(db, `INSERT INTO products(brand_name, generic_name, strength_form, unit, barcode, rx_required, has_expiry,
                        price_centavos, reorder_level, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, v.brand_name, v.generic_name, v.strength_form, v.unit, v.barcode, v.rx_required, v.has_expiry, v.price_centavos, v.reorder_level, nowIso(), actor.id)).id;
    }));
}
export async function updateItem(db: Db, actor: Actor, itemId: number, form: ItemForm) {
    assertPermission(actor,'products_write');
    const v = validate(form);
    (await tx(db, async () => {
        const current = (await getItem(db, itemId));
        if (!current)
            throw new ItemError("That item no longer exists.");
        if (String(current.version) !== String(form.version))
            throw new StaleItemError("Someone else changed this item while you were editing. The latest details are " +
                "shown below. Please make your change again.");
        (await checkBarcode(db, v.barcode, itemId));
        (await run(db, `UPDATE products SET brand_name=?, generic_name=?, strength_form=?, unit=?, barcode=?, rx_required=?, has_expiry=?,
                       price_centavos=?, reorder_level=?, updated_at=?, updated_by=?, version=version+1 WHERE id=?`, v.brand_name, v.generic_name, v.strength_form, v.unit, v.barcode, v.rx_required, v.has_expiry, v.price_centavos, v.reorder_level, nowIso(), actor.id, itemId));
    }));
}
export async function setItemActive(db: Db, actor: Actor, itemId: number, active: boolean) {
    assertPermission(actor,'products_delete');
    (await run(db, "UPDATE products SET active=?, updated_at=?, updated_by=?, version=version+1 WHERE id=?", active, nowIso(), actor.id, itemId));
}
