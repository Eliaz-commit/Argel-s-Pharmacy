// SC-004: after any mix of stock work, the books add up.
import { expect, it } from "vitest";
import { AuthError } from "@/lib/auth";
import { all, one } from "@/lib/db";
import { searchItems } from "@/lib/items";
import { completeSale, SaleError, voidSale } from "@/lib/sales";
import { batchQty, correctReceiptLine, itemBatches, itemQty, recordCount, StockError, writeOff } from "@/lib/stock";
import { actor, makeItem, makeOwner, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
/** Small seeded random generator (mulberry32), so a failure can be replayed. */
function rng(seed: number) {
    return () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
        return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
}
it("a random sequence keeps the books consistent", async () => {
    const r = rng(2026);
    const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
    const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
    const owner = (await actor(t.db, (await makeOwner(t.db))));
    const ana = (await makeUser(t.db, "Ana"));
    const itemIds = (await Promise.all([0, 1, 2, 3].map(async (n) => (await makeItem(t.db, { brand_name: `Item ${n}`, price_centavos: 100 * (n + 1) })))));
    (await Promise.all(itemIds.map(async (id, n) => (await receive(t.db, id, { lot: `L${n}`, qty: 20, expiry: "2030-01-01", by: ana })))));
    (await receive(t.db, itemIds[0], { lot: "OLD", qty: 5, expiry: "2020-01-01", by: ana })); // expired stock
    const saleIds: number[] = [];
    for (let step = 0; step < 400; step++) {
        const op = pick(["receive", "sale", "sale", "override", "void", "count", "correct", "write_off"]);
        const it = pick(itemIds);
        const batches = (await itemBatches(t.db, it)).map((b) => b.id);
        try {
            if (op === "receive")
                (await receive(t.db, it, { lot: `R${step}`, qty: int(1, 15), expiry: "2031-06-30", by: ana }));
            else if (op === "sale" || op === "override") {
                const chosen = [...itemIds].sort(() => r() - 0.5).slice(0, int(1, 3));
                const override = op === "override" ? { ownerId: owner.id, pin: "9999", reason: "approved" } : null;
                saleIds.push((await completeSale(t.db, ana, chosen.map((itemId) => ({ itemId, qty: int(1, 12) })), 1000000, false, override)));
            }
            else if (op === "void" && saleIds.length)
                (await voidSale(t.db, pick(saleIds), owner, "test void"));
            else if (op === "count")
                (await recordCount(t.db, ana, pick(batches), int(0, 25), "recount"));
            else if (op === "correct") {
                const move = (await one<{
                    id: number;
                }>(t.db, "SELECT id FROM stock_movement WHERE type='receive' ORDER BY random() LIMIT 1"))!;
                (await correctReceiptLine(t.db, ana, move.id, int(0, 20), "fix"));
            }
            else if (op === "write_off")
                (await writeOff(t.db, owner, pick(batches), int(1, 5), "damaged"));
        }
        catch (e) {
            // Refused actions must leave nothing behind; checked below.
            if (!(e instanceof SaleError || e instanceof StockError || e instanceof AuthError))
                throw e;
        }
    }
    expect(saleIds.length).toBeGreaterThan(50);
    type S = {
        id: number;
        total_centavos: number;
        change_centavos: number;
        cash_received_centavos: number;
        voided_at: string | null;
    };
    for (const s of (await all<S>(t.db, "SELECT * FROM sales"))) {
        const lines = (await all<{
            id: number;
            qty: number;
            line_total_centavos: number;
        }>(t.db, "SELECT * FROM sale_lines WHERE sale_id=?", s.id));
        expect(s.total_centavos).toBe(lines.reduce((a, l) => a + l.line_total_centavos, 0));
        expect(s.change_centavos).toBe(s.cash_received_centavos - s.total_centavos);
        for (const l of lines) {
            const sum = async (type: string) => (await one<{
                n: number;
            }>(t.db, "SELECT COALESCE(SUM(qty), 0) AS n FROM stock_movement WHERE sale_line_id=? AND type=?", l.id, type))!.n;
            expect((await sum("sale"))).toBe(-l.qty);
            expect((await sum("void"))).toBe(s.voided_at ? l.qty : 0);
        }
    }
    // Only owner-approved sales may take a batch below zero; and the item list agrees with the ledger.
    for (const { id } of (await all<{
        id: number;
    }>(t.db, "SELECT id FROM batches")))
        if ((await batchQty(t.db, id)) < 0)
            expect((await one(t.db, "SELECT 1 AS ok FROM stock_movement WHERE batch_id=? AND override_by IS NOT NULL", id))).toBeTruthy();
    for (const row of (await searchItems(t.db, "", { limit: 100 })))
        expect(row.qty).toBe((await itemQty(t.db, row.id)));
    // Expired stock left the shelf only with an owner's approval.
    const old = (await one<{
        id: number;
    }>(t.db, "SELECT id FROM batches WHERE lot_no='OLD'"))!.id;
    expect((await one(t.db, "SELECT 1 AS ok FROM stock_movement WHERE batch_id=? AND type='sale' AND override_by IS NULL", old))).toBeUndefined();
}, 20000); // each owner-PIN check is a deliberately slow hash
