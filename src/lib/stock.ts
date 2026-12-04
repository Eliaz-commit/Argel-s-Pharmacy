import "server-only";
import { assertOwner, type Actor } from "./auth";
import { all, one, run, tx, type Db } from "./db";
import { findItem, label } from "./items";
import { parsePesos } from "./money";
import { isDay, nowIso, todayPh } from "./time";
/** Stock is never stored: a batch's quantity is the sum of its movements (constitution I). */
export const TYPES = ["receive", "sale", "void", "count", "adjust", "write_off", "correction"] as const;
export type MovementType = (typeof TYPES)[number];
export const TYPE_LABELS: Record<MovementType, string> = {
    receive: "Received", sale: "Sold", void: "Sale voided (put back)", count: "Counted",
    adjust: "Adjusted", write_off: "Written off", correction: "Delivery corrected",
};
const SIGN: Partial<Record<MovementType, 1 | -1>> = { receive: 1, sale: -1, void: 1, write_off: -1 };
const NEEDS_REASON: MovementType[] = ["count", "adjust", "write_off", "correction", "void"];
export class StockError extends Error {
}
export type Batch = {
    id: number;
    item_id: number;
    lot_no: string;
    expiry_date: string | null;
    receipt_id: number;
    unit_cost_centavos: number | null;
    qty: number;
    received_at: string;
    received_by_name: string;
};
export type Movement = {
    id: number;
    batch_id: number;
    type: MovementType;
    qty: number;
    at: string;
    user_id: number;
    reason: string;
    receipt_id: number | null;
    sale_line_id: number | null;
    corrects_id: number | null;
    override_by: number | null;
    counted_qty: number | null;
};
export async function addMovement(db: Db, m: {
    batchId: number;
    type: MovementType;
    qty: number;
    userId: number;
    reason?: string;
    receiptId?: number | null;
    saleLineId?: number | null;
    correctsId?: number | null;
    overrideBy?: number | null;
    countedQty?: number | null;
}): Promise<number> {
    const reason = (m.reason ?? "").trim();
    if (!TYPES.includes(m.type))
        throw new StockError(`Unknown stock change type: ${m.type}.`);
    if (!m.batchId)
        throw new StockError("Pick a batch.");
    const sign = SIGN[m.type];
    if (sign && m.qty * sign <= 0)
        throw new StockError(`A ${m.type.replace("_", "-")} must ${sign > 0 ? "add" : "remove"} stock.`);
    if ((m.type === "adjust" || m.type === "correction") && m.qty === 0)
        throw new StockError("The change cannot be zero.");
    if (NEEDS_REASON.includes(m.type) && !reason && !(m.type === "count" && m.qty === 0))
        throw new StockError("Please give a reason.");
    if (m.overrideBy && !reason)
        throw new StockError("Please give a reason for the owner's approval.");
    return (await run(db, `INSERT INTO stock_movement(batch_id, type, qty, at, user_id, reason, receipt_id, sale_line_id,
                                corrects_id, override_by, counted_qty) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, m.batchId, m.type, m.qty, nowIso(), m.userId, reason, m.receiptId, m.saleLineId, m.correctsId, m.overrideBy, m.countedQty)).id;
}
export const batchQty = async (db: Db, batchId: number) => (await one<{
    n: number;
}>(db, "SELECT COALESCE(SUM(qty), 0) AS n FROM stock_movement WHERE batch_id=?", batchId))!.n;
export const itemQty = async (db: Db, itemId: number) => (await one<{
    n: number;
}>(db, `SELECT COALESCE(SUM(m.qty), 0) AS n FROM stock_movement m JOIN batches b ON b.id=m.batch_id
                          WHERE b.item_id=?`, itemId))!.n;
/** Batches with quantity and who received them, earliest expiry first (no-expiry last). */
export const itemBatches = async (db: Db, itemId: number) => (await all<Batch>(db, `SELECT b.*, COALESCE((SELECT SUM(qty) FROM stock_movement m WHERE m.batch_id=b.id), 0) AS qty,
            r.received_at, u.name AS received_by_name
     FROM batches b JOIN stock_receipt r ON r.id=b.receipt_id JOIN users u ON u.id=r.received_by
     WHERE b.item_id=? ORDER BY b.expiry_date IS NULL, b.expiry_date, b.id`, itemId));
/** One batch with its item's name and current quantity. */
export const batchInfo = async (db: Db, batchId: number) => (await one<{
    id: number;
    item_id: number;
    lot_no: string;
    expiry_date: string | null;
    brand_name: string;
    strength_form: string;
    qty: number;
}>(db, `SELECT b.id, b.item_id, b.lot_no, b.expiry_date, i.brand_name, i.strength_form,
            COALESCE((SELECT SUM(qty) FROM stock_movement m WHERE m.batch_id = b.id), 0) AS qty
     FROM batches b JOIN products i ON i.id = b.item_id WHERE b.id=?`, batchId));
export type HistoryRow = Movement & {
    user_name: string;
    lot_no: string;
    sale_id: number | null;
    override_name: string | null;
};
/** Every stock change for an item, newest first, with who made it. */
export const itemHistory = async (db: Db, itemId: number, limit = 200) => (await all<HistoryRow>(db, `SELECT m.*, u.name AS user_name, b.lot_no, l.sale_id, o.name AS override_name
     FROM stock_movement m JOIN batches b ON b.id = m.batch_id JOIN users u ON u.id = m.user_id
     LEFT JOIN sale_lines l ON l.id = m.sale_line_id LEFT JOIN users o ON o.id = m.override_by
     WHERE b.item_id=? ORDER BY m.id DESC LIMIT ?`, itemId, limit));
/** Name and time of the latest stock count of any batch of the item. */
export const lastCounted = async (db: Db, itemId: number) => (await one<{
    name: string;
    at: string;
}>(db, `SELECT u.name, m.at FROM stock_movement m JOIN batches b ON b.id = m.batch_id JOIN users u ON u.id = m.user_id
     WHERE b.item_id=? AND m.type='count' ORDER BY m.id DESC LIMIT 1`, itemId));
const wholeAtLeast = (n: unknown, min: number): n is number => Number.isInteger(n) && (n as number) >= min;
/** Staff counted the shelf: record the difference (may be 0) so stock matches the count. */
export async function recordCount(db: Db, userId: number, batchId: number, countedQty: number, reason = ""): Promise<number> {
    if (!wholeAtLeast(countedQty, 0))
        throw new StockError("The counted quantity must be a whole number, 0 or more.");
    return (await tx(db, async () => {
        const diff = countedQty - (await batchQty(db, batchId));
        if (diff && !reason.trim())
            throw new StockError(`You counted ${Math.abs(diff)} ${diff > 0 ? "more" : "fewer"} than the system says. Please give a reason.`);
        return (await addMovement(db, { batchId, type: "count", qty: diff, userId, reason, countedQty }));
    }));
}
/** Owner only: remove stock that cannot be sold (expired, damaged), with a reason. */
export async function writeOff(db: Db, actor: Actor, batchId: number, qty: number, reason: string): Promise<number> {
    assertOwner(actor);
    if (!wholeAtLeast(qty, 1))
        throw new StockError("The quantity to write off must be a whole number above 0.");
    return (await tx(db, async () => {
        const have = (await batchQty(db, batchId));
        if (qty > have)
            throw new StockError(`This batch only has ${have}. You cannot write off more than that.`);
        return (await addMovement(db, { batchId, type: "write_off", qty: -qty, userId: actor.id, reason }));
    }));
}
export type ReceiptLine = {
    id: number;
    received_qty: number;
    lot_no: string;
    expiry_date: string | null;
    brand_name: string;
    strength_form: string;
    item_id: number;
    current_qty: number;
};
/** The lines of one delivery, each with its current quantity after corrections. */
export const receiptLines = async (db: Db, receiptId: number) => (await all<ReceiptLine>(db, `SELECT m.id, m.qty AS received_qty, b.lot_no, b.expiry_date, i.brand_name, i.strength_form, i.id AS item_id,
            m.qty + COALESCE((SELECT SUM(c.qty) FROM stock_movement c WHERE c.corrects_id = m.id), 0) AS current_qty
     FROM stock_movement m JOIN batches b ON b.id = m.batch_id JOIN products i ON i.id = b.item_id
     WHERE m.receipt_id=? AND m.type='receive' ORDER BY m.id`, receiptId));
export const getReceipt = async (db: Db, receiptId: number) => (await one<{
    id: number;
    received_at: string;
    received_by: number;
    received_by_name: string;
    supplier: string;
    note: string;
}>(db, `SELECT r.*, u.name AS received_by_name FROM stock_receipt r JOIN users u ON u.id = r.received_by WHERE r.id=?`, receiptId));
/** Fix a delivery line's quantity with a new correction row; the original stays in the history. */
export async function correctReceiptLine(db: Db, userId: number, movementId: number, newQty: number, reason: string): Promise<number> {
    if (!wholeAtLeast(newQty, 0))
        throw new StockError("The correct quantity must be a whole number, 0 or more.");
    return (await tx(db, async () => {
        const m = (await one<Movement>(db, "SELECT * FROM stock_movement WHERE id=? AND type='receive'", movementId));
        if (!m)
            throw new StockError("That delivery line does not exist.");
        const current = m.qty + (await one<{
            n: number;
        }>(db, "SELECT COALESCE(SUM(qty), 0) AS n FROM stock_movement WHERE corrects_id=?", movementId))!.n;
        const diff = newQty - current;
        if (diff === 0)
            throw new StockError(`The quantity is already ${current}. Nothing to correct.`);
        if ((await batchQty(db, m.batch_id)) + diff < 0)
            throw new StockError("Some of this batch has already been sold, so the quantity cannot go that low. " +
                "Do a stock count instead.");
        return (await addMovement(db, { batchId: m.batch_id, type: "correction", qty: diff, userId, reason,
            receiptId: m.receipt_id, correctsId: movementId }));
    }));
}
export type AllocationProblem = {
    available: number;
    expired: Batch | null;
    noBatches: boolean;
    totalOnHand: number;
};
/** Split qty across batches, earliest expiry first (FEFO). `problem` is set when the non-expired stock
 *  cannot cover qty. With allowOverride, expired batches may be used next, up to their quantity. */
export async function allocateFefo(db: Db, itemId: number, qty: number, today: string, allowOverride = false) {
    const batches = (await itemBatches(db, itemId));
    const good = batches.filter((b) => b.expiry_date === null || b.expiry_date >= today);
    const expired = batches.filter((b) => b.expiry_date !== null && b.expiry_date < today);
    const alloc = new Map<number, number>();
    let remaining = qty;
    const take = (pool: Batch[]) => {
        for (const b of pool) {
            const n = Math.min(remaining, Math.max(b.qty, 0));
            if (n > 0) {
                alloc.set(b.id, (alloc.get(b.id) ?? 0) + n);
                remaining -= n;
            }
        }
    };
    take(good);
    let problem: AllocationProblem | null = null;
    if (remaining) {
        problem = { available: qty - remaining, expired: expired.find((b) => b.qty > 0) ?? null, noBatches: !batches.length,
            totalOnHand: batches.reduce((sum,b) => sum + Math.max(0,b.qty),0) };
        if (allowOverride && batches.length) {
            take(expired);
        }
    }
    return { allocations: [...alloc.entries()] as [
            batchId: number,
            qty: number
        ][], problem };
}
export type ReceiveRow = {
    item: string;
    lot: string;
    expiry: string;
    qty: string;
    cost: string;
};
/** Turn the receive form's rows into lines for receive(), with plain errors per line, and the
 *  lines whose expiry has already passed (staff must confirm those). Blank rows are skipped. */
export async function parseReceiveRows(db: Db, rows: ReceiveRow[], today = todayPh()) {
    const lines: ReceiveLine[] = [], errors: string[] = [], past: string[] = [];
    await Promise.all(rows.map(async (r, i) => {
        const n = i + 1;
        if (![r.item, r.lot, r.expiry, r.qty, r.cost].some((x) => (x ?? "").trim()))
            return;
        const item = (await findItem(db, r.item));
        if (!item)
            return void errors.push(`Line ${n}: pick the item from the list, or scan its barcode.`);
        const qty = (r.qty ?? "").trim();
        if (!/^\d+$/.test(qty) || Number(qty) <= 0)
            return void errors.push(`Line ${n} (${label(item)}): the quantity must be a whole number above 0.`);
        let cost: number | null = null;
        try {
            cost = (r.cost ?? "").trim() ? parsePesos(r.cost) : null;
        }
        catch (e) {
            return void errors.push(`Line ${n} (${label(item)}): cost: ${(e as Error).message}`);
        }
        const expiry = (r.expiry ?? "").trim();
        if (item.has_expiry && expiry && expiry < today)
            past.push(`${label(item)} batch ${r.lot} (expiry ${expiry})`);
        lines.push({ itemId: item.id, lotNo: r.lot, expiryDate: expiry || null, qty: Number(qty), unitCostCentavos: cost });
    }));
    if (!lines.length && !errors.length)
        errors.push("Add at least one item to receive.");
    return { lines, errors, past };
}
export const COUNT_REASONS = ["Count correction", "Damaged", "Lost", "Other"];
/** The count form: checks the batch belongs to the item and the number is whole, then records it. */
export async function countFromForm(db: Db, userId: number, f: {
    itemId: number;
    batchId: number;
    counted: string;
    reason?: string;
    note?: string;
}) {
    const batch = (await one<{
        id: number;
        lot_no: string;
    }>(db, "SELECT id, lot_no FROM batches WHERE id=? AND item_id=?", f.batchId, f.itemId));
    if (!batch)
        throw new StockError("Pick a batch.");
    const counted = (f.counted ?? "").trim();
    if (!/^\d+$/.test(counted))
        throw new StockError("Enter how many you counted, as a whole number (0 if none).");
    const reason = [(f.reason ?? "").trim(), (f.note ?? "").trim()].filter(Boolean).join(" ");
    const before = (await batchQty(db, batch.id));
    (await recordCount(db, userId, batch.id, Number(counted), reason));
    const diff = Number(counted) - before;
    return `Counted batch ${batch.lot_no}: ${counted}. ` +
        (diff ? `The system had ${before}, so stock changed by ${diff > 0 ? "+" : ""}${diff}.` : "Matches the system.");
}
export type ReceiveLine = {
    itemId: number;
    lotNo: string;
    expiryDate?: string | null;
    qty: number;
    unitCostCentavos?: number | null;
};
/** Record one delivery. Lots are matched without regard to case. */
export async function receive(db: Db, userId: number, lines: ReceiveLine[], supplier = "", note = ""): Promise<number> {
    if (!lines.length)
        throw new StockError("Add at least one item to receive.");
    return (await tx(db, async () => {
        const receiptId = (await run(db, "INSERT INTO stock_receipt(received_at, received_by, supplier, note) VALUES (?, ?, ?, ?)", nowIso(), userId, supplier.trim(), note.trim())).id;
        for (const line of lines) {
            const item = (await one<{
                id: number;
                brand_name: string;
                has_expiry: number;
            }>(db, "SELECT id, brand_name, has_expiry FROM products WHERE id=?", line.itemId));
            if (!item)
                throw new StockError("Pick an item for every line.");
            const label = item.brand_name;
            const lot = (line.lotNo ?? "").trim();
            if (!lot)
                throw new StockError(`${label}: enter the batch/lot number.`);
            if (!wholeAtLeast(line.qty, 1))
                throw new StockError(`${label}: the quantity must be a whole number above 0.`);
            let expiry: string | null = null;
            if (item.has_expiry) {
                if (!line.expiryDate)
                    throw new StockError(`${label}: enter the expiry date.`);
                expiry = line.expiryDate.trim();
                if (!isDay(expiry))
                    throw new StockError(`${label}: the expiry date is not a valid date.`);
            }
            const existing = (await one<{
                id: number;
                expiry_date: string | null;
            }>(db, "SELECT id, expiry_date FROM batches WHERE item_id=? AND lower(lot_no)=lower(?)", item.id, lot));
            let batchId: number;
            if (existing) {
                if (existing.expiry_date !== expiry)
                    throw new StockError(`${label}: batch ${lot} is already recorded with expiry ` +
                        `${existing.expiry_date || "none"}. Check the lot number or the date.`);
                batchId = existing.id;
            }
            else {
                batchId = (await run(db, "INSERT INTO batches(item_id, lot_no, expiry_date, receipt_id, unit_cost_centavos) VALUES (?, ?, ?, ?, ?)", item.id, lot, expiry, receiptId, line.unitCostCentavos)).id;
            }
            (await addMovement(db, { batchId, type: "receive", qty: line.qty, userId, receiptId }));
        }
        return receiptId;
    }));
}
