import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth";
import { expiryCsv, salesCsv, salesSummary, stockCsv } from "@/lib/reports";
import { completeSale, voidSale } from "@/lib/sales";
import { recordCount } from "@/lib/stock";
import { addDays, todayPh } from "@/lib/time";
import { actor, batchId, makeItem, makeOwner, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let owner: Actor, today: string;
/** Simple reader: these files have no quoted fields. */
function readCsv(body: string) {
    expect(body.startsWith("﻿")).toBe(true);
    return body.slice(1).trimEnd().split("\r\n").map((l) => l.split(","));
}
beforeEach(async () => {
    today = todayPh();
    owner = (await actor(t.db, (await makeOwner(t.db))));
    const ana = (await makeUser(t.db, "Ana"));
    const bio = (await makeItem(t.db, { brand_name: "Biogesic", price_centavos: 500, strength_form: "500 mg tablet", generic_name: "Paracetamol" }));
    const neo = (await makeItem(t.db, { brand_name: "Neozep", price_centavos: 1250 }));
    (await receive(t.db, bio, { lot: "A123", qty: 3, expiry: "2030-01-01", by: ana }));
    (await receive(t.db, bio, { lot: "B456", qty: 10, expiry: "2031-01-01", by: ana }));
    (await receive(t.db, neo, { lot: "N1", qty: 10, expiry: addDays(today, 10), by: ana }));
    (await completeSale(t.db, ana, [{ itemId: bio, qty: 4 }], 2000, false));
    (await completeSale(t.db, ana, [{ itemId: neo, qty: 1 }], 1250, false));
    const s3 = (await completeSale(t.db, ana, [{ itemId: neo, qty: 2 }], 2500, false));
    (await voidSale(t.db, s3, owner, "wrong item"));
    (await recordCount(t.db, ana, (await batchId(t.db, neo, "N1")), 9));
});
describe("summary and exports", () => {
    it("the summary leaves out voids", async () => {
        const s = (await salesSummary(t.db, owner, today, today));
        expect([s.count, s.total, s.expectedCash]).toEqual([2, 3250, 3250]);
        expect(s.voids.map((v) => v.void_reason)).toEqual(["wrong item"]);
        expect(s.top.map((x) => [x.brand_name, x.qty])).toEqual([["Biogesic", 4], ["Neozep", 1]]);
    });
    it("sales.csv", async () => {
        const rows = readCsv((await salesCsv(t.db, owner, today, today)));
        expect(rows[0]).toEqual(["sale_id", "sold_at", "cashier", "item", "generic", "qty", "unit_price", "line_total",
            "batches", "status", "voided_by", "void_reason","sale_discount_total","sale_net_total"]);
        expect(rows[1].slice(2, 10)).toEqual(["Ana", "Biogesic 500 mg tablet", "Paracetamol", "4", "5.00", "20.00",
            "A123:3; B456:1", "completed"]);
        expect(rows[3].slice(9,12)).toEqual(["voided", "Tito", "wrong item"]);
        expect(rows[3].slice(12)).toEqual(['0.00','25.00']);
        expect(rows[1][1]).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    });
    it("stock.csv and expiry.csv", async () => {
        const rows = readCsv((await stockCsv(t.db, owner)));
        expect(rows[0]).toEqual(["item", "generic", "barcode", "lot_no", "expiry_date", "qty_on_hand", "received_by",
            "received_at", "last_counted_by", "last_counted_at", "price"]);
        const byLot = Object.fromEntries(rows.slice(1).map((r) => [r[3], r]));
        expect(byLot.A123).toBeUndefined(); // sold out
        expect([byLot.B456[5], byLot.B456[6], byLot.B456[10]]).toEqual(["9", "Ana", "5.00"]);
        expect([byLot.N1[8], byLot.N1[10]]).toEqual(["Ana", "12.50"]);
        const exp = readCsv((await expiryCsv(t.db, owner)));
        expect(exp[0]).toEqual(["item", "lot_no", "expiry_date", "days_left", "qty_on_hand", "status"]);
        expect([exp[1][1], exp[1][3], exp[1][5]]).toEqual(["N1", "10", "expiring"]);
    });
    it("is owner only", async () => {
        const rosa = (await actor(t.db, (await makeUser(t.db, "Rosa"))));
        (await expect((async () => (await salesSummary(t.db, rosa, today, today)))()).rejects.toThrow("permission"));
        (await expect((async () => (await stockCsv(t.db, rosa)))()).rejects.toThrow("Only the owner"));
        (await expect((async () => (await salesCsv(t.db, rosa, today, today)))()).rejects.toThrow("permission"));
        (await expect((async () => (await expiryCsv(t.db, rosa)))()).rejects.toThrow("Only the owner"));
    });
});
