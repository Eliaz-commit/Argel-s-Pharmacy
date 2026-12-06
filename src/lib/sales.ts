import "server-only";
import { assertOwner, AuthError, checkOwnerOverride,getUser, type Actor } from "./auth";
import { can,canReport } from './permissions';
import { all, one, run, tx, type Db } from "./db";
import { label, type Item } from "./items";
import { formatPesos } from "./money";
import { addMovement, allocateFefo, type Movement } from "./stock";
import { fmtDate, nowIso, phDayBounds, todayPh,phDayOf } from "./time";
/** Completing and voiding sales. Each runs in one transaction: saved completely or not at all. */
export class SaleError extends Error {
    constructor(public messages: string[], public needsOverride = false) {
        super(messages.join(" "));
    }
}
export type SaleLineInput = {
    itemId: number;
    qty: number;
};
export type Override = {
    ownerId: number;
    pin: string;
    reason: string;
};
function merge(lines: SaleLineInput[]) {
    const qty = new Map<number, number>();
    for (const line of lines ?? []) {
        const itemId = Number(line?.itemId), n = Number(line?.qty);
        if (!Number.isInteger(itemId) || !Number.isInteger(n))
            throw new SaleError(["One of the lines is not valid. Remove it and add the item again."]);
        if (n <= 0)
            throw new SaleError(["Quantities must be 1 or more."]);
        qty.set(itemId, (qty.get(itemId) ?? 0) + n);
    }
    return qty;
}
/** An owner may approve expired stock. Quantities may never exceed stock on hand. */
export async function completeSale(db: Db, cashierId: number, lines: SaleLineInput[], cashReceivedCentavos: number, rxConfirmed: boolean, override?: Override | null, today?: string,discountCentavos=0): Promise<number> {
    const qty = merge(lines);
    if (!qty.size)
        throw new SaleError(["Add at least one item to the sale."]);
    const day = today ?? todayPh();
    if(!Number.isSafeInteger(discountCentavos)||discountCentavos<0)throw new SaleError(['Enter a valid discount amount.']);
    let ownerId: number | null = null;
    let reason = "";
    if (override) {
        reason = (override.reason ?? "").trim();
        if (!reason)
            throw new SaleError(["Please give a reason for the owner's approval."], true);
        try {
            // Checked before the transaction so a wrong PIN still counts toward the owner's lock.
            ownerId = (await checkOwnerOverride(db, Number(override.ownerId) || 0, override.pin ?? ""));
        }
        catch (e) {
            if (e instanceof AuthError)
                throw new SaleError([e.message], true);
            throw e;
        }
    }
    return (await tx(db, async () => {
        const errors: string[] = [];
        let needsOverride = false;
        const rows: {
            item: Item;
            n: number;
            allocations: [
                number,
                number
            ][];
            overridden: boolean;
        }[] = [];
        for (const [itemId, n] of qty) {
            const item = (await one<Item>(db, "SELECT * FROM products WHERE id=?", itemId));
            if (!item || !item.active) {
                errors.push("One of the items is no longer sold. Remove it from the sale.");
                continue;
            }
            const { allocations, problem } = (await allocateFefo(db, itemId, n, day, ownerId !== null));
            if (problem && !problem.noBatches && problem.totalOnHand < n) {
                errors.push(`Only ${problem.totalOnHand} left of ${label(item)}; there is not enough stock. Receive or count stock before selling.`);
                continue;
            }
            if (problem && (ownerId === null || problem.noBatches)) {
                needsOverride = needsOverride || !problem.noBatches;
                if (problem.noBatches)
                    errors.push(`${label(item)} has no stock recorded. Receive it first.`);
                else if (problem.expired && problem.available === 0)
                    errors.push(`${label(item)} batch ${problem.expired.lot_no} expired on ${fmtDate(problem.expired.expiry_date)}. ` +
                        "Ask the owner to approve, or remove it.");
                else
                    errors.push(`Only ${problem.available} non-expired units left of ${label(item)}. Ask the owner to approve expired stock, or reduce the quantity.`);
                continue;
            }
            rows.push({ item, n, allocations, overridden: problem !== null });
        }
        const subtotal = rows.reduce((sum, r) => sum + r.item.price_centavos * r.n, 0);
        if(!Number.isSafeInteger(subtotal))throw new SaleError(['The sale amount is too large.']);
        if(discountCentavos){
            const user=await getUser(db,cashierId);
            if(!user?.active||!can(user,'sales_discount'))throw new SaleError(['You do not have permission to apply a sales discount.']);
            if(discountCentavos>=subtotal)throw new SaleError(['Discount must be less than the sale subtotal.']);
        }
        const total=subtotal-discountCentavos;
        if (rows.some((r) => r.item.rx_required) && !rxConfirmed)
            errors.push("Please confirm you checked the prescription.");
        const cash = Math.trunc(Number(cashReceivedCentavos) || 0);
        if (!errors.length && cash < total)
            errors.push(`Cash is ${formatPesos(total - cash)} short.`);
        if (errors.length)
            throw new SaleError(errors, needsOverride);
        const saleId = (await run(db, `INSERT INTO sales(sold_at, cashier_id, total_centavos, cash_received_centavos, change_centavos, rx_confirmed,discount_centavos)
       VALUES (?, ?, ?, ?, ?, ?, ?)`, nowIso(), cashierId, total, cash, cash - total, Boolean(rxConfirmed),discountCentavos)).id;
        for (const { item, n, allocations, overridden } of rows) {
            const lineId = (await run(db, "INSERT INTO sale_lines(sale_id, item_id, qty, unit_price_centavos, line_total_centavos) VALUES (?, ?, ?, ?, ?)", saleId, item.id, n, item.price_centavos, n * item.price_centavos)).id;
            for (const [batchId, q] of allocations)
                (await addMovement(db, { batchId, type: "sale", qty: -q, userId: cashierId, saleLineId: lineId,
                    overrideBy: overridden ? ownerId : null, reason: overridden ? reason : "" }));
        }
        return saleId;
    }));
}
/** Owner only. The sale stays in history, marked void; its stock goes back to the same batches. */
export async function voidSale(db: Db, saleId: number, actor: Actor, reasonText: string) {
    assertOwner(actor);
    const reason = (reasonText ?? "").trim();
    if (!reason)
        throw new SaleError(["Please give a reason for the void."]);
    (await tx(db, async () => {
        const sale = (await one<{
            voided_at: string | null;
        }>(db, "SELECT voided_at FROM sales WHERE id=?", saleId));
        if (!sale)
            throw new SaleError(["That sale does not exist."]);
        if (sale.voided_at)
            throw new SaleError(["This sale was already voided."]);
        (await run(db, "UPDATE sales SET voided_at=?, voided_by=?, void_reason=? WHERE id=?", nowIso(), actor.id, reason, saleId));
        const moves = (await all<Movement>(db, `SELECT m.* FROM stock_movement m JOIN sale_lines l ON l.id = m.sale_line_id
       WHERE l.sale_id=? AND m.type='sale' ORDER BY m.id`, saleId));
        for (const m of moves)
            (await addMovement(db, { batchId: m.batch_id, type: "void", qty: -m.qty, userId: actor.id, reason, saleLineId: m.sale_line_id }));
    }));
}
export type Sale = {
    discount_centavos: number;
    id: number;
    sold_at: string;
    cashier_id: number;
    cashier: string;
    total_centavos: number;
    cash_received_centavos: number;
    change_centavos: number;
    rx_confirmed: number;
    voided_at: string | null;
    voided_by: number | null;
    voided_by_name: string | null;
    void_reason: string | null;
};
const SALE_SQL = `SELECT s.*, c.name AS cashier, v.name AS voided_by_name FROM sales s
                  JOIN users c ON c.id = s.cashier_id LEFT JOIN users v ON v.id = s.voided_by`;
export const getSale = async (db: Db, saleId: number) => (await one<Sale>(db, `${SALE_SQL} WHERE s.id=?`, saleId));
export function canViewSale(actor:Actor,sale:Sale){
    const day=phDayOf(sale.sold_at),today=todayPh();
    return actor.role==='owner'||sale.cashier_id===actor.id&&day===today||can(actor,'report_turnover')&&canReport(actor,day,day,today);
}
export async function recentSales(db: Db, day = todayPh(), limit = 10,actor?:Actor) {
    const [start, end] = phDayBounds(day);
    return (await all<Sale & {
        items: string;
    }>(db, `SELECT x.*, (SELECT string_agg(i.brand_name, ', ') FROM sale_lines l JOIN products i ON i.id = l.item_id
                  WHERE l.sale_id = x.id) AS items
     FROM (${SALE_SQL} WHERE s.sold_at >= ? AND s.sold_at < ? AND (?::integer IS NULL OR s.cashier_id=?) ORDER BY s.id DESC LIMIT ?) x`, start, end,
      !actor||actor.role==='owner'||canReport(actor,day,day,todayPh())&&can(actor,'report_turnover')?null:actor.id,
      actor?.id??null,limit));
}
export type SaleLine = {
    id: number;
    item_id: number;
    qty: number;
    unit_price_centavos: number;
    line_total_centavos: number;
    brand_name: string;
    strength_form: string;
    generic_name: string;
    unit: string;
    batches: {
        lot_no: string;
        expiry_date: string | null;
        qty: number;
        override_name: string | null;
        reason: string;
    }[];
};
/** Lines of a sale, each with the batches it drew from. */
export async function saleLines(db: Db, saleId: number): Promise<SaleLine[]> {
    const lines = (await all<Omit<SaleLine, "batches">>(db, `SELECT l.*, i.brand_name, i.strength_form, i.generic_name, i.unit FROM sale_lines l
     JOIN products i ON i.id = l.item_id WHERE l.sale_id=? ORDER BY l.id`, saleId));
    return (await Promise.all(lines.map(async (line) => ({
        ...line,
        batches: (await all<SaleLine["batches"][number]>(db, `SELECT b.lot_no, b.expiry_date, -m.qty AS qty, o.name AS override_name, m.reason
       FROM stock_movement m JOIN batches b ON b.id = m.batch_id LEFT JOIN users o ON o.id = m.override_by
       WHERE m.sale_line_id=? AND m.type='sale' ORDER BY m.id`, line.id)),
    }))));
}
