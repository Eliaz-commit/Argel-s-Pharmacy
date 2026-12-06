import { beforeEach, describe, expect, it } from "vitest";
import { run } from "@/lib/db";
import { addMovement, allocateFefo } from "@/lib/stock";
import { nowIso } from "@/lib/time";
import { makeItem, makeUser, setupDb } from "../helpers";
const TODAY = "2026-12-03";
const t = setupDb();
let user: number, item: number;
beforeEach(async () => {
    user = (await makeUser(t.db, "Ben"));
    item = (await makeItem(t.db));
});
async function batch(lot: string, expiry: string | null, qty: number) {
    const r = (await run(t.db, "INSERT INTO stock_receipt(received_at, received_by) VALUES (?, ?)", nowIso(), user)).id;
    const b = (await run(t.db, "INSERT INTO batches(item_id, lot_no, expiry_date, receipt_id) VALUES (?, ?, ?, ?)", item, lot, expiry, r)).id;
    (await addMovement(t.db, { batchId: b, type: "receive", qty, userId: user, receiptId: r }));
    return b;
}
const alloc = async (qty: number, override = false) => (await allocateFefo(t.db, item, qty, TODAY, override));
describe("FEFO allocation", () => {
    it("takes the earliest expiry first", async () => {
        (await batch("B", "2027-06-01", 10));
        const march = (await batch("A", "2027-03-01", 3));
        expect((await alloc(2))).toEqual({ allocations: [[march, 2]], problem: null });
    });
    it("splits across batches", async () => {
        const a = (await batch("A", "2027-03-01", 3));
        const b = (await batch("B", "2027-06-01", 10));
        expect((await alloc(5))).toEqual({ allocations: [[a, 3], [b, 2]], problem: null });
    });
    it("uses no-expiry batches last", async () => {
        const none = (await batch("N", null, 5));
        const a = (await batch("A", "2027-03-01", 3));
        expect((await alloc(4))).toEqual({ allocations: [[a, 3], [none, 1]], problem: null });
    });
    it("breaks ties by creation order", async () => {
        const first = (await batch("X1", "2027-03-01", 2));
        const second = (await batch("X2", "2027-03-01", 2));
        expect((await alloc(3))).toEqual({ allocations: [[first, 2], [second, 1]], problem: null });
    });
    it("skips expired batches", async () => {
        (await batch("E", "2026-11-01", 5));
        const a = (await batch("A", "2027-03-01", 3));
        expect((await alloc(2))).toEqual({ allocations: [[a, 2]], problem: null });
    });
    it("still sells stock that expires today", async () => {
        const today = (await batch("T", "2026-12-03", 1));
        expect((await alloc(1))).toEqual({ allocations: [[today, 1]], problem: null });
    });
    it("reports a shortfall", async () => {
        (await batch("A", "2027-03-01", 3));
        const { problem } = (await alloc(5));
        expect(problem).toMatchObject({ available: 3, expired: null, noBatches: false });
    });
    it("names the expired batch when only expired stock is left", async () => {
        const e = (await batch("E", "2026-11-01", 5));
        const { problem } = (await alloc(1));
        expect(problem?.available).toBe(0);
        expect(problem?.expired?.id).toBe(e);
    });
    it("with an override uses good then expired stock, never allocating beyond stock", async () => {
        const e = (await batch("E", "2026-11-01", 2));
        const a = (await batch("A", "2027-03-01", 3));
        const { allocations, problem } = (await alloc(7, true));
        expect(problem).not.toBeNull();
        expect(Object.fromEntries(allocations)).toEqual({ [a]: 3, [e]: 2 });
    });
});
