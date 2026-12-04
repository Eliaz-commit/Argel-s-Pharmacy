import { beforeEach, describe, expect, it } from "vitest";
import { one } from "@/lib/db";
import { ownerStock } from "@/lib/reports";
import { batchQty, countFromForm, itemQty, lastCounted } from "@/lib/stock";
import { actor, batchId, makeItem, makeOwner, makeUser, receive, setupDb } from "../helpers";
const t = setupDb();
let owner: number, bio: number, b: number;
beforeEach(async () => {
    owner = (await makeOwner(t.db));
    bio = (await makeItem(t.db, { brand_name: "Biogesic" }));
    (await receive(t.db, bio, { lot: "B", qty: 30, by: owner }));
    b = (await batchId(t.db, bio, "B"));
});
describe("stock counts", () => {
    it("records the difference, reason and name", async () => {
        const ana = (await makeUser(t.db, "Ana"));
        (await expect((async () => (await countFromForm(t.db, ana, { itemId: bio, batchId: b, counted: "28" })))()).rejects.toThrow("Please give a reason"));
        const msg = (await countFromForm(t.db, ana, { itemId: bio, batchId: b, counted: "28", reason: "Damaged", note: "wet box" }));
        expect(msg).toBe("Counted batch B: 28. The system had 30, so stock changed by -2.");
        expect((await batchQty(t.db, b))).toBe(28);
        expect((await one(t.db, "SELECT qty, counted_qty, reason, user_id FROM stock_movement WHERE type='count'")))
            .toEqual({ qty: -2, counted_qty: 28, reason: "Damaged wet box", user_id: ana });
        expect((await lastCounted(t.db, bio))?.name).toBe("Ana");
    });
    it("a matching count still records who counted", async () => {
        const ben = (await makeUser(t.db, "Ben"));
        expect((await countFromForm(t.db, ben, { itemId: bio, batchId: b, counted: "30" }))).toContain("Matches the system.");
        expect((await lastCounted(t.db, bio))?.name).toBe("Ben");
        expect((await itemQty(t.db, bio))).toBe(30);
        expect((await ownerStock(t.db, (await actor(t.db, owner)), "Biogesic"))[0].lastCount?.name).toBe("Ben");
    });
    it.each(["", "-1", "2.5", "abc"])("refuses the count %j", async (bad) => {
        (await expect((async () => (await countFromForm(t.db, owner, { itemId: bio, batchId: b, counted: bad, reason: "Lost" })))()).rejects.toThrow());
        expect((await itemQty(t.db, bio))).toBe(30);
    });
    it("refuses a batch of another item", async () => {
        const other = (await makeItem(t.db, { brand_name: "Neozep" }));
        (await expect((async () => (await countFromForm(t.db, owner, { itemId: other, batchId: b, counted: "1" })))()).rejects.toThrow("Pick a batch."));
    });
});
