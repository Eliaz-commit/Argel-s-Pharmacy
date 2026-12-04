import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth";
import { one } from "@/lib/db";
import { expiryLists, lowStock } from "@/lib/reports";
import { batchQty, writeOff } from "@/lib/stock";
import { addDays, todayPh } from "@/lib/time";
import { actor, batchId, makeItem, makeOwner, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let owner: Actor;
beforeEach(async () => { owner = (await actor(t.db, (await makeOwner(t.db)))); });
const days = (n: number) => addDays(todayPh(), n);
describe("alerts", () => {
    it("lists expired, expiring and low stock", async () => {
        const bio = (await makeItem(t.db, { brand_name: "Biogesic", reorder_level: 20 }));
        const amox = (await makeItem(t.db, { brand_name: "Amoxil" }));
        const cotton = (await makeItem(t.db, { brand_name: "Cotton", has_expiry: 0 }));
        (await receive(t.db, bio, { lot: "SOON", qty: 15, expiry: days(30) }));
        (await receive(t.db, amox, { lot: "LATER", qty: 50, expiry: days(200) }));
        (await receive(t.db, amox, { lot: "OLD", qty: 4, expiry: days(-7) }));
        (await receive(t.db, amox, { lot: "GONE", qty: 2, expiry: days(-3) }));
        (await receive(t.db, cotton, { lot: "C", qty: 5 }));
        (await writeOff(t.db, owner, (await batchId(t.db, amox, "GONE")), 2, "expired")); // empty batches are not listed
        const { expired, expiring } = (await expiryLists(t.db));
        expect(expired.map((r) => [r.lot_no, r.days_left])).toEqual([["OLD", -7]]);
        expect(expiring.map((r) => [r.lot_no, r.days_left])).toEqual([["SOON", 30]]);
        expect((await lowStock(t.db)).map((i) => i.brand_name)).toEqual(["Biogesic"]);
    });
    it("leaves out items never received, even at a reorder level of 0", async () => {
        (await makeItem(t.db, { brand_name: "Never stocked", reorder_level: 0 }));
        const sold = (await makeItem(t.db, { brand_name: "Sold out", reorder_level: 0 }));
        (await receive(t.db, sold, { lot: "A", qty: 2 }));
        (await writeOff(t.db, owner, (await batchId(t.db, sold, "A")), 2, "damaged"));
        expect((await lowStock(t.db)).map((i) => i.brand_name)).toEqual(["Sold out"]);
    });
    it("write-off is owner only, needs a reason, and cannot exceed the batch", async () => {
        const amox = (await makeItem(t.db, { brand_name: "Amoxil" }));
        (await receive(t.db, amox, { lot: "OLD", qty: 4, expiry: days(-7) }));
        const b = (await batchId(t.db, amox, "OLD"));
        (await expect((async () => (await writeOff(t.db, (await actor(t.db, (await makeUser(t.db, "Ana")))), b, 4, "expired")))()).rejects.toThrow("Only the owner"));
        (await expect((async () => (await writeOff(t.db, owner, b, 4, "")))()).rejects.toThrow("reason"));
        (await expect((async () => (await writeOff(t.db, owner, b, 9, "expired")))()).rejects.toThrow("only has 4"));
        (await writeOff(t.db, owner, b, 4, "expired"));
        expect((await batchQty(t.db, b))).toBe(0);
        expect((await one(t.db, "SELECT qty, user_id, reason FROM stock_movement WHERE type='write_off'")))
            .toEqual({ qty: -4, user_id: owner.id, reason: "expired" });
    });
});
