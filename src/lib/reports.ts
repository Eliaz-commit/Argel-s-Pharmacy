import "server-only";
import { assertOwner, type Actor } from "./auth";
import { csvFile } from "./csv";
import { all, getSetting, one, type Db } from "./db";
import { label, searchItems } from "./items";
import { toCsv } from "./money";
import { itemBatches, lastCounted, type Movement } from "./stock";
import { addDays, csvTime, daysBetween, iso, phDayBounds, phDayOf, todayPh, utcNow } from "./time";
import type { Sale } from "./sales";
import { can,canReport,PermissionError,assertPermission } from './permissions';
export function assertReportAccess(actor:Actor,from:string,to=from){if(!canReport(actor,from,to,todayPh()))throw new PermissionError();}
const redactedSale=(s:Sale):Sale=>({...s,total_centavos:0,cash_received_centavos:0,change_centavos:0,discount_centavos:0});
/** Read-only views of the records: alerts, staff activity, summaries and CSV exports. */
export type ExpiryRow = {
    id: number;
    lot_no: string;
    expiry_date: string;
    item_id: number;
    brand_name: string;
    strength_form: string;
    unit: string;
    qty: number;
    days_left: number;
};
/** Expired and expiring-soon batches that still have stock, each with days_left. */
export async function expiryLists(db: Db, today = todayPh()) {
    const warnDays = Number((await getSetting(db, "expiry_warn_days", "90")));
    const rows = (await all<Omit<ExpiryRow, "days_left">>(db, `SELECT b.id, b.lot_no, b.expiry_date, i.id AS item_id, i.brand_name, i.strength_form, i.unit, SUM(m.qty) AS qty
     FROM batches b JOIN products i ON i.id = b.item_id JOIN stock_movement m ON m.batch_id = b.id
     WHERE b.expiry_date IS NOT NULL AND b.expiry_date <= ?
     GROUP BY b.id, i.id HAVING SUM(m.qty) > 0
     ORDER BY b.expiry_date, lower(i.brand_name)`, addDays(today, warnDays)));
    const expired: ExpiryRow[] = [], expiring: ExpiryRow[] = [];
    for (const r of rows) {
        const row = { ...r, days_left: daysBetween(today, r.expiry_date) };
        (row.days_left < 0 ? expired : expiring).push(row);
    }
    return { expired, expiring };
}
/** Active items at or below their reorder level. */
export const lowStock = async (db: Db) => (await all<{
    id: number;
    brand_name: string;
    strength_form: string;
    unit: string;
    reorder_level: number;
    qty: number;
}>(db, `SELECT i.*, COALESCE(SUM(m.qty), 0) AS qty
     FROM products i JOIN batches b ON b.item_id = i.id LEFT JOIN stock_movement m ON m.batch_id = b.id
     WHERE i.active = 1 AND i.reorder_level IS NOT NULL
     GROUP BY i.id HAVING COALESCE(SUM(m.qty), 0) <= i.reorder_level
     ORDER BY lower(i.brand_name)`));
export const GROUPS = { receive: "Received", correction: "Received", count: "Counted", adjust: "Adjusted", write_off: "Written off" } as const;
export type Group = (typeof GROUPS)[keyof typeof GROUPS];
export type ActivityMovement = Movement & {
    user_name: string;
    lot_no: string;
    item_id: number;
    brand_name: string;
    strength_form: string;
};
export type Person = {
    name: string;
    sales: Sale[];
    sales_total: number;
    voided_sales: Sale[];
    voids_done: Sale[];
    stock: Record<Group, ActivityMovement[]>;
};
/** Owner only: what each staff member did on one Philippine day: sales, voids and stock work. */
export async function staffDayActivity(db: Db, actor: Actor, day: string): Promise<Person[]> {
    assertReportAccess(actor,day);
    const [start, end] = phDayBounds(day);
    const people = new Map<string, Person>();
    const person = (name: string) => {
        let p = people.get(name);
        if (!p) {
            p = { name, sales: [], sales_total: 0, voided_sales: [], voids_done: [],
                stock: { Received: [], Counted: [], Adjusted: [], "Written off": [] } };
            people.set(name, p);
        }
        return p;
    };
    for (const s of (await all<Sale>(db, `SELECT s.*, u.name AS cashier FROM sales s JOIN users u ON u.id = s.cashier_id
                                 WHERE s.sold_at >= ? AND s.sold_at < ? ORDER BY s.sold_at`, start, end))) {
        const p = person(s.cashier);
        if (s.voided_at)
            p.voided_sales.push(s);
        else {
            p.sales.push(s);
            p.sales_total += s.total_centavos;
        }
    }
    for (const s of (await all<Sale & {
        voider: string;
    }>(db, `SELECT s.*, u.name AS voider FROM sales s JOIN users u ON u.id = s.voided_by
     WHERE s.voided_at >= ? AND s.voided_at < ? ORDER BY s.voided_at`, start, end)))
        person(s.voider).voids_done.push(s);
    for (const m of (await all<ActivityMovement>(db, `SELECT m.*, u.name AS user_name, b.lot_no, i.id AS item_id, i.brand_name, i.strength_form
     FROM stock_movement m JOIN users u ON u.id = m.user_id JOIN batches b ON b.id = m.batch_id JOIN products i ON i.id = b.item_id
     WHERE m.at >= ? AND m.at < ? AND m.type NOT IN ('sale', 'void') ORDER BY m.at`, start, end)))
        person(m.user_name).stock[GROUPS[m.type as keyof typeof GROUPS]].push(m);
    const result=[...people.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
    return can(actor,'report_turnover')?result:result.map(p=>({...p,sales_total:0,sales:p.sales.map(redactedSale),voided_sales:p.voided_sales.map(redactedSale),voids_done:p.voids_done.map(redactedSale)}));
}
/** Owner only: items with their batches in stock and who last counted them. */
export async function ownerStock(db: Db, actor: Actor, q = "") {
    assertOwner(actor);
    return (await Promise.all((await searchItems(db, q, { limit: 100 })).map(async (item) => ({
        item,
        batches: (await itemBatches(db, item.id)).filter((b) => b.qty),
        lastCount: (await lastCounted(db, item.id)) ?? null,
    }))));
}
const range = (from: string, to: string) => [phDayBounds(from)[0], phDayBounds(to)[1]] as const;
/** Owner only. Cash sales only, so the drawer should hold exactly the completed totals. */
export async function salesSummary(db: Db, actor: Actor, from: string, to: string) {
    assertReportAccess(actor,from,to);
    const [start, end] = range(from, to);
    const done = (await one<{
        n: number;
        total: number;
    }>(db, `SELECT COUNT(*) AS n, COALESCE(SUM(total_centavos), 0) AS total FROM sales
     WHERE sold_at >= ? AND sold_at < ? AND voided_at IS NULL`, start, end))!;
    const voids = (await all<Sale>(db, `SELECT s.*, c.name AS cashier, v.name AS voided_by_name FROM sales s
     JOIN users c ON c.id = s.cashier_id JOIN users v ON v.id = s.voided_by
     WHERE s.sold_at >= ? AND s.sold_at < ? AND s.voided_at IS NOT NULL ORDER BY s.sold_at`, start, end));
    const top = (await all<{
        id: number;
        brand_name: string;
        strength_form: string;
        qty: number;
        amount: number;
    }>(db, `SELECT i.id, i.brand_name, i.strength_form, SUM(l.qty) AS qty, SUM(l.line_total_centavos) AS amount
     FROM sale_lines l JOIN sales s ON s.id = l.sale_id JOIN products i ON i.id = l.item_id
     WHERE s.sold_at >= ? AND s.sold_at < ? AND s.voided_at IS NULL
     GROUP BY i.id ORDER BY qty DESC, amount DESC LIMIT 10`, start, end));
    const money=can(actor,'report_turnover');
    return { count: done.n, total: money?done.total:0, expectedCash: money?done.total:0, voids:money?voids:voids.map(redactedSale), top:money?top:top.map(t=>({...t,amount:0})) };
}
/** Owner only: the dashboard's figures. Sales cover the 14 Philippine days up to today. The "so far"
 *  figures stop at this time of day one week back, so a day still in progress is compared fairly. */
export async function ownerDashboard(db: Db, actor: Actor) {
    assertOwner(actor);
    const today = todayPh(), from = addDays(today, -13);
    const weekAgo = iso(new Date(utcNow().getTime() - 7 * 86400000));
    const days = Array.from({ length: 14 }, (_, i) => ({ day: addDays(from, i), total: 0, count: 0 }));
    const byDay = new Map(days.map((d) => [d.day, d]));
    const sameTimeLastWeek = { total: 0, count: 0 };
    let weekBeforeSoFar = 0;
    for (const s of (await all<{
        sold_at: string;
        total_centavos: number;
    }>(db, `SELECT sold_at, total_centavos FROM sales WHERE sold_at >= ? AND sold_at < ? AND voided_at IS NULL`,
        phDayBounds(from)[0], phDayBounds(today)[1]))) {
        const d = byDay.get(phDayOf(s.sold_at))!;
        d.total += s.total_centavos;
        d.count++;
        if (s.sold_at < weekAgo) {
            weekBeforeSoFar += s.total_centavos;
            if (d === days[6]) {
                sameTimeLastWeek.total += s.total_centavos;
                sameTimeLastWeek.count++;
            }
        }
    }
    const items = (await one<{
        total: number;
        in_stock: number;
    }>(db, `SELECT COUNT(*) AS total, COUNT(*) FILTER (WHERE qty > 0) AS in_stock FROM (SELECT i.id, COALESCE(SUM(b.on_hand), 0) AS qty
     FROM products i LEFT JOIN batches b ON b.item_id = i.id WHERE i.active = 1 GROUP BY i.id) t`))!;
    // Valued at selling price: purchase cost is optional when receiving, so it is often missing.
    const categories = (await all<{
        name: string;
        value: number;
    }>(db, `SELECT COALESCE(c.name, 'No category') AS name, SUM(b.on_hand * i.price_centavos) AS value
     FROM batches b JOIN products i ON i.id = b.item_id LEFT JOIN categories c ON c.id = i.category_id
     WHERE b.on_hand > 0 GROUP BY 1 ORDER BY value DESC, name`));
    // Five colours, then grey: a sixth category keeps its own name, more than six fold into "Other categories".
    const rest = categories.slice(5).reduce((n, c) => n + c.value, 0);
    const urgency = (r: { qty: number; reorder_level: number }) => r.qty / Math.max(r.reorder_level, 1);
    return {
        today, days, sameTimeLastWeek, weekBeforeSoFar,
        weekSoFar: days.slice(7).reduce((n, d) => n + d.total, 0),
        items,
        stock: { total: categories.reduce((n, c) => n + c.value, 0),
            groups: categories.length > 6 ? [...categories.slice(0, 5), { name: "Other categories", value: rest }] : categories },
        low: (await lowStock(db)).sort((a, b) => urgency(a) - urgency(b)),
        expired: (await expiryLists(db, today)).expired.length,
        top: (await salesSummary(db, actor, addDays(today, -6), today)).top.slice(0, 6),
    };
}
type SalesCsvRow = {
    sale_discount_total: number;
    sale_net_total: number;
    id: number;
    sold_at: string;
    cashier: string;
    brand_name: string;
    strength_form: string;
    generic_name: string;
    qty: number;
    unit_price_centavos: number;
    line_total_centavos: number;
    voided_at: string | null;
    voided_by: string | null;
    void_reason: string | null;
    batches: string | null;
};
export async function salesCsv(db: Db, actor: Actor, from: string, to: string) {
    assertReportAccess(actor,from,to);
    assertPermission(actor,'report_turnover');
    const [start, end] = range(from, to);
    const rows = (await all<SalesCsvRow>(db, `SELECT s.id, s.sold_at,s.discount_centavos AS sale_discount_total,s.total_centavos AS sale_net_total, c.name AS cashier, i.brand_name, i.strength_form, i.generic_name, l.qty,
            l.unit_price_centavos, l.line_total_centavos, s.voided_at, v.name AS voided_by, s.void_reason,
            (SELECT string_agg(x, '; ') FROM (SELECT b.lot_no || ':' || (-m.qty) AS x FROM stock_movement m
               JOIN batches b ON b.id = m.batch_id WHERE m.sale_line_id = l.id AND m.type = 'sale' ORDER BY m.id) AS batch_names) AS batches
     FROM sale_lines l JOIN sales s ON s.id = l.sale_id JOIN users c ON c.id = s.cashier_id
     JOIN products i ON i.id = l.item_id LEFT JOIN users v ON v.id = s.voided_by
     WHERE s.sold_at >= ? AND s.sold_at < ? ORDER BY s.sold_at, l.id`, start, end));
    return csvFile(["sale_id", "sold_at", "cashier", "item", "generic", "qty", "unit_price", "line_total", "batches", "status",
        "voided_by", "void_reason","sale_discount_total","sale_net_total"], rows.map((r) => [r.id, csvTime(r.sold_at), r.cashier, label(r), r.generic_name, r.qty, toCsv(r.unit_price_centavos),
        toCsv(r.line_total_centavos), r.batches ?? "", r.voided_at ? "voided" : "completed", r.voided_by ?? "",
        r.void_reason ?? "",toCsv(r.sale_discount_total),toCsv(r.sale_net_total)]));
}
type StockCsvRow = {
    brand_name: string;
    strength_form: string;
    generic_name: string;
    barcode: string | null;
    price_centavos: number;
    lot_no: string;
    expiry_date: string | null;
    qty: number;
    received_at: string;
    received_by: string;
    counted_by: string | null;
    counted_at: string | null;
};
export async function stockCsv(db: Db, actor: Actor) {
    assertOwner(actor);
    const rows = (await all<StockCsvRow>(db, `SELECT i.brand_name, i.strength_form, i.generic_name, i.barcode, i.price_centavos, b.lot_no, b.expiry_date,
            SUM(m.qty) AS qty, r.received_at, ru.name AS received_by,
            (SELECT u.name FROM stock_movement c JOIN users u ON u.id = c.user_id
             WHERE c.batch_id = b.id AND c.type = 'count' ORDER BY c.id DESC LIMIT 1) AS counted_by,
            (SELECT c.at FROM stock_movement c WHERE c.batch_id = b.id AND c.type = 'count'
             ORDER BY c.id DESC LIMIT 1) AS counted_at
     FROM batches b JOIN products i ON i.id = b.item_id JOIN stock_movement m ON m.batch_id = b.id
     JOIN stock_receipt r ON r.id = b.receipt_id JOIN users ru ON ru.id = r.received_by
     GROUP BY b.id, i.id, r.id, ru.id HAVING SUM(m.qty) <> 0
     ORDER BY lower(i.brand_name), i.strength_form, b.expiry_date`));
    return csvFile(["item", "generic", "barcode", "lot_no", "expiry_date", "qty_on_hand", "received_by", "received_at",
        "last_counted_by", "last_counted_at", "price"], rows.map((r) => [label(r), r.generic_name, r.barcode ?? "", r.lot_no, r.expiry_date ?? "", r.qty, r.received_by,
        csvTime(r.received_at), r.counted_by ?? "", csvTime(r.counted_at), toCsv(r.price_centavos)]));
}
export async function expiryCsv(db: Db, actor: Actor, today = todayPh()) {
    assertOwner(actor);
    const { expired, expiring } = (await expiryLists(db, today));
    return csvFile(["item", "lot_no", "expiry_date", "days_left", "qty_on_hand", "status"], [...expired, ...expiring].map((r) => [label(r), r.lot_no, r.expiry_date, r.days_left, r.qty,
        r.days_left < 0 ? "expired" : "expiring"]));
}
