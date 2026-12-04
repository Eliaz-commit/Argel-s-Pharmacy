import { beforeEach, describe, expect, it } from "vitest";
import { all, one } from "@/lib/db";
import { lookupItems } from "@/lib/items";
import { completeSale, getSale, SaleError, saleLines, voidSale } from "@/lib/sales";
import { batchQty, itemQty } from "@/lib/stock";
import { actor, batchId, count, makeItem, makeOwner, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let owner: number, ana: number, bio: number;
beforeEach(async () => {
    owner = (await makeOwner(t.db));
    ana = (await makeUser(t.db, "Ana"));
    bio = (await makeItem(t.db, { brand_name: "Biogesic", price_centavos: 500, barcode: "4800001", strength_form: "500 mg tablet" }));
    (await receive(t.db, bio, { lot: "A", qty: 30, expiry: "2027-03-01", by: ana }));
    (await receive(t.db, bio, { lot: "B", qty: 50, expiry: "2027-12-01", by: ana }));
});
const sell = async (qty: number, cash: number, more: {
    rx?: boolean;
    override?: {
        ownerId: number;
        pin: string;
        reason: string;
    };
} = {}) => (await completeSale(t.db, ana, [{ itemId: bio, qty }], cash, more.rx ?? false, more.override, "2026-12-03"));
async function errorsOf(fn: () => unknown) {
    try {
        await fn();
    }
    catch (e) {
        if (e instanceof SaleError)
            return e;
        throw e;
    }
    throw new Error("expected a SaleError");
}
describe("selling", () => {
    it("takes the earliest batch and records the price charged", async () => {
        const id = (await sell(35, 20000));
        const sale = (await getSale(t.db, id))!;
        expect([sale.total_centavos, sale.cash_received_centavos, sale.change_centavos]).toEqual([17500, 20000, 2500]);
        const [line] = (await saleLines(t.db, id));
        expect([line.qty, line.unit_price_centavos, line.line_total_centavos]).toEqual([35, 500, 17500]);
        expect(line.batches.map((b) => `${b.lot_no}: ${b.qty}`)).toEqual(["A: 30", "B: 5"]);
        expect((await batchQty(t.db, (await batchId(t.db, bio, "A"))))).toBe(0);
        expect((await batchQty(t.db, (await batchId(t.db, bio, "B"))))).toBe(45);
    });
    it("refuses short cash with a plain message", async () => {
        expect((await errorsOf(async () => (await sell(4, 0)))).messages).toEqual(["Cash is ₱20.00 short."]);
        expect((await count(t.db, "SELECT COUNT(*) FROM sales"))).toBe(0);
    });
    it("needs the prescription check for Rx items", async () => {
        const amox = (await makeItem(t.db, { brand_name: "Amoxil", price_centavos: 1200, rx_required: 1 }));
        (await receive(t.db, amox, { lot: "L1", qty: 10, by: ana }));
        const go = async (rx: boolean) => (await completeSale(t.db, ana, [{ itemId: amox, qty: 1 }], 2000, rx));
        expect((await errorsOf(async () => (await go(false)))).messages).toEqual(["Please confirm you checked the prescription."]);
        const id = (await go(true));
        expect((await getSale(t.db, id))!.rx_confirmed).toBe(1);
    });
    it("overselling is refused even with an owner's PIN", async () => {
        const e = (await errorsOf(async () => (await sell(81, 100000))));
        expect(e.needsOverride).toBe(false);
        expect(e.messages[0]).toContain("Only 80 left of Biogesic 500 mg tablet");
        await expect(sell(81, 100000, { override: { ownerId: owner, pin: "9999", reason: "count is off" } })).rejects.toThrow('enough stock');
        const moves = (await all<{
            override_by: number;
            reason: string;
        }>(t.db, "SELECT * FROM stock_movement WHERE type='sale' AND override_by IS NOT NULL"));
        expect(moves.length).toBe(0);
        expect(moves.every((m) => m.override_by === owner && m.reason === "count is off")).toBe(true);
        expect((await batchQty(t.db, (await batchId(t.db, bio, "A"))))).toBe(30);
    });
    it("a wrong override PIN counts toward the owner's lock", async () => {
        const e = (await errorsOf(async () => (await sell(81, 100000, { override: { ownerId: owner, pin: "0000", reason: "x" } }))));
        expect(e.messages[0]).toContain("Wrong PIN");
        expect((await count(t.db, "SELECT failed_attempts FROM users WHERE id=?", owner))).toBe(1);
    });
    it("blocks expired stock, naming the batch and date", async () => {
        const old = (await makeItem(t.db, { brand_name: "Amoxil", price_centavos: 1200 }));
        (await receive(t.db, old, { lot: "L22", qty: 5, expiry: "2026-01-01", by: ana }));
        const e = (await errorsOf(async () => (await completeSale(t.db, ana, [{ itemId: old, qty: 1 }], 2000, false, null, "2026-12-03"))));
        expect(e.messages[0]).toContain("batch L22 expired on 1 Jan 2026");
    });
    it("is all or nothing", async () => {
        const neo = (await makeItem(t.db, { brand_name: "Neozep", price_centavos: 700 }));
        (await receive(t.db, neo, { lot: "N1", qty: 5, by: ana }));
        // Simulate a power cut while writing the second line's stock movement.
        (await t.db.exec(`CREATE FUNCTION power_cut() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
          IF NEW.type='sale' AND (SELECT COUNT(*) FROM stock_movement WHERE type='sale')>=1 THEN
            RAISE EXCEPTION 'power cut'; END IF; RETURN NEW; END $$;
          CREATE TRIGGER cut BEFORE INSERT ON stock_movement FOR EACH ROW EXECUTE FUNCTION power_cut()`));
        (await expect((async () => (await completeSale(t.db, ana, [{ itemId: bio, qty: 1 }, { itemId: neo, qty: 1 }], 5000, false)))()).rejects.toThrow("power cut"));
        expect((await count(t.db, "SELECT COUNT(*) FROM sales"))).toBe(0);
        expect((await count(t.db, "SELECT COUNT(*) FROM sale_lines"))).toBe(0);
        expect((await count(t.db, "SELECT COUNT(*) FROM stock_movement WHERE type='sale'"))).toBe(0);
    });
    it("a void puts stock back on the same batches, once, by the owner only", async () => {
        const id = (await sell(35, 20000));
        const tito = (await actor(t.db, owner));
        (await expect((async () => (await voidSale(t.db, id, (await actor(t.db, ana)), "x")))()).rejects.toThrow("Only the owner"));
        (await expect((async () => (await voidSale(t.db, id, tito, " ")))()).rejects.toThrow("Please give a reason for the void."));
        (await voidSale(t.db, id, tito, "wrong item"));
        expect((await batchQty(t.db, (await batchId(t.db, bio, "A"))))).toBe(30);
        expect((await batchQty(t.db, (await batchId(t.db, bio, "B"))))).toBe(50);
        const sale = (await getSale(t.db, id))!;
        expect([sale.voided_by, sale.void_reason, Boolean(sale.voided_at), sale.voided_by_name]).toEqual([owner, "wrong item", true, "Tito"]);
        (await expect((async () => (await voidSale(t.db, id, tito, "again")))()).rejects.toThrow("already voided"));
    });
    it("the ledger matches after a sequence (SC-004)", async () => {
        const ids = (await Promise.all([3, 30, 7].map(async (n) => (await sell(n, 100000)))));
        (await voidSale(t.db, ids[1], (await actor(t.db, owner)), "mistake"));
        for (const { id } of (await all<{
            id: number;
        }>(t.db, "SELECT id FROM batches")))
            expect((await batchQty(t.db, id))).toBe((await one<{
                n: number;
            }>(t.db, "SELECT SUM(qty) AS n FROM stock_movement WHERE batch_id=?", id))!.n);
        expect((await itemQty(t.db, bio))).toBe(80 - 3 - 7);
    });
    it("the lookup puts an exact barcode first", async () => {
        const [first] = (await lookupItems(t.db, "4800001"));
        expect(first).toMatchObject({ id: bio, barcode_match: true, available: 80, price: "₱5.00" });
        expect((await lookupItems(t.db, "  "))).toEqual([]);
    });
});
