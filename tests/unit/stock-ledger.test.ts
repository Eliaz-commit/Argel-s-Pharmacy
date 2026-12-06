import { beforeEach, describe, expect, it } from "vitest";
import { run } from "@/lib/db";
import { addMovement, batchQty, itemBatches, itemQty, type MovementType } from "@/lib/stock";
import { batchId, count, makeItem, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let ben: number, item: number, b: number;
beforeEach(async () => {
    ben = (await makeUser(t.db, "Ben"));
    item = (await makeItem(t.db));
    (await receive(t.db, item, { lot: "A", qty: 10, by: ben }));
    b = (await batchId(t.db, item, "A"));
});
describe("stock ledger", () => {
    it.each<[
        MovementType,
        number
    ]>([["receive", -1], ["sale", 1], ["void", -1], ["write_off", 2], ["adjust", 0], ["correction", 0]])("sign rule: %s %i is refused", async (type, qty) => {
        (await expect((async () => (await addMovement(t.db, { batchId: b, type, qty, userId: ben, reason: "x" })))()).rejects.toThrow());
    });
    it.each<[
        MovementType,
        number
    ]>([["count", -1], ["adjust", 1], ["write_off", -1], ["correction", 1], ["void", 1]])("%s needs a reason", async (type, qty) => {
        (await expect((async () => (await addMovement(t.db, { batchId: b, type, qty, userId: ben })))()).rejects.toThrow("reason"));
    });
    it("a matching count needs no reason", async () => {
        (await addMovement(t.db, { batchId: b, type: "count", qty: 0, countedQty: 10, userId: ben }));
        expect((await batchQty(t.db, b))).toBe(10);
    });
    it("receiving records who and when", async () => {
        const [row] = (await itemBatches(t.db, item));
        expect(row.received_by_name).toBe("Ben");
        expect(row.received_at).toBeTruthy();
        expect(row.qty).toBe(10);
    });
    it("the same lot (any case) adds to the batch", async () => {
        (await receive(t.db, item, { lot: "a", qty: 5, by: ben }));
        expect((await batchQty(t.db, b))).toBe(15);
        expect((await itemBatches(t.db, item))).toHaveLength(1);
    });
    it("the same lot with another expiry is refused", async () => {
        (await expect((async () => (await receive(t.db, item, { lot: "A", qty: 5, expiry: "2030-01-01", by: ben })))()).rejects.toThrow("already recorded"));
    });
    it("items that expire need an expiry date, and nothing is half-saved", async () => {
        (await expect((async () => (await receive(t.db, item, { lot: "B", qty: 5, expiry: null, by: ben })))()).rejects.toThrow("expiry date"));
        expect((await count(t.db, "SELECT COUNT(*) FROM stock_receipt"))).toBe(1);
    });
    it("items without expiry ignore the date", async () => {
        const cotton = (await makeItem(t.db, { brand_name: "Cotton balls", has_expiry: 0 }));
        (await receive(t.db, cotton, { lot: "C1", qty: 3, expiry: "2030-01-01", by: ben }));
        expect((await itemBatches(t.db, cotton))[0].expiry_date).toBeNull();
    });
    it("quantity is the sum of movements", async () => {
        (await addMovement(t.db, { batchId: b, type: "write_off", qty: -3, userId: ben, reason: "broken" }));
        (await addMovement(t.db, { batchId: b, type: "adjust", qty: 1, userId: ben, reason: "found" }));
        expect((await batchQty(t.db, b))).toBe(8);
        expect((await itemQty(t.db, item))).toBe(8);
    });
    it("movements cannot be edited or deleted", async () => {
        (await expect((async () => (await run(t.db, "UPDATE stock_movement SET qty=99")))()).rejects.toThrow());
        (await expect((async () => (await run(t.db, "DELETE FROM stock_movement")))()).rejects.toThrow());
    });
});
