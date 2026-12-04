import { beforeEach, describe, expect, it } from "vitest";
import { all, one } from "@/lib/db";
import { batchQty, correctReceiptLine, getReceipt, itemBatches, itemHistory, itemQty, parseReceiveRows, receive as receiveStock, type ReceiveRow, } from "@/lib/stock";
import { batchId, count, makeItem, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let ben: number;
beforeEach(async () => { ben = (await makeUser(t.db, "Ben")); });
const row = (item: string, lot: string, expiry: string, qty: string): ReceiveRow => ({ item, lot, expiry, qty, cost: "" });
const blank = row("", "", "", "");
describe("receiving", () => {
    it("saves a delivery picked from the list, scanned, or typed, and shows who received it", async () => {
        const bio = (await makeItem(t.db, { brand_name: "Biogesic", strength_form: "500 mg tablet", barcode: "4800001" }));
        const neo = (await makeItem(t.db, { brand_name: "Neozep" }));
        const { lines, errors, past } = (await parseReceiveRows(t.db, [
            row(`Biogesic 500 mg tablet [#${bio}]`, "A123", "2027-06-30", "50"),
            row("4800001", "B9", "2028-01-31", "5"),
            blank,
            row("neozep", "N1", "2027-01-01", "12"),
        ], "2026-12-03"));
        expect(errors).toEqual([]);
        expect(past).toEqual([]);
        const receipt = (await receiveStock(t.db, ben, lines, "Zuellig"));
        expect((await itemQty(t.db, bio))).toBe(55);
        expect((await itemQty(t.db, neo))).toBe(12);
        expect((await getReceipt(t.db, receipt))).toMatchObject({ received_by: ben, received_by_name: "Ben", supplier: "Zuellig" });
        expect((await itemBatches(t.db, bio)).map((b) => [b.lot_no, b.received_by_name])).toEqual([["A123", "Ben"], ["B9", "Ben"]]);
    });
    it("flags expiry dates that have already passed", async () => {
        const bio = (await makeItem(t.db, { brand_name: "Biogesic" }));
        const { lines, past } = (await parseReceiveRows(t.db, [row(`Biogesic [#${bio}]`, "OLD", "2020-01-01", "5")], "2026-12-03"));
        expect(past).toEqual(["Biogesic batch OLD (expiry 2020-01-01)"]);
        expect(lines).toHaveLength(1);
    });
    it("refuses a missing expiry and an unknown item, saving nothing", async () => {
        const bio = (await makeItem(t.db, { brand_name: "Biogesic" }));
        const a = (await parseReceiveRows(t.db, [row(`Biogesic [#${bio}]`, "A", "", "5")]));
        (await expect((async () => (await receiveStock(t.db, ben, a.lines)))()).rejects.toThrow("enter the expiry date"));
        const b = (await parseReceiveRows(t.db, [row("Mystery pill", "A", "2027-01-01", "5")]));
        expect(b.errors).toEqual(["Line 1: pick the item from the list, or scan its barcode."]);
        expect((await parseReceiveRows(t.db, [blank])).errors).toEqual(["Add at least one item to receive."]);
        expect((await parseReceiveRows(t.db, [row(`Biogesic [#${bio}]`, "A", "2027-01-01", "2.5")])).errors[0]).toContain("whole number");
        expect((await count(t.db, "SELECT COUNT(*) FROM stock_receipt"))).toBe(0);
    });
    it("a correction keeps the original in the history", async () => {
        const bio = (await makeItem(t.db, { brand_name: "Biogesic" }));
        (await receive(t.db, bio, { lot: "A", qty: 50, by: ben }));
        const move = (await one<{
            id: number;
        }>(t.db, "SELECT id FROM stock_movement WHERE type='receive'"))!.id;
        (await correctReceiptLine(t.db, ben, move, 45, "box short"));
        expect((await batchQty(t.db, (await batchId(t.db, bio, "A"))))).toBe(45);
        expect((await all(t.db, "SELECT type, qty, corrects_id, reason FROM stock_movement ORDER BY id"))).toEqual([
            { type: "receive", qty: 50, corrects_id: null, reason: "" },
            { type: "correction", qty: -5, corrects_id: move, reason: "box short" },
        ]);
        const history = (await itemHistory(t.db, bio));
        expect(history.map((h) => [h.type, h.user_name, h.reason])).toEqual([["correction", "Ben", "box short"], ["receive", "Ben", ""]]);
        (await expect((async () => (await correctReceiptLine(t.db, ben, move, 45, "x")))()).rejects.toThrow("Nothing to correct"));
    });
});
