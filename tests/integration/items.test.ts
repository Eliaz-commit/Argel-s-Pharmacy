import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth";
import { one, run } from "@/lib/db";
import { createItem, getItem, searchItems, setItemActive, updateItem } from "@/lib/items";
import { nowIso } from "@/lib/time";
import { actor, makeItem, makeOwner, makeUser, setupDb } from "../helpers";
const NEW = { brand_name: "Biogesic", generic_name: "Paracetamol", strength_form: "500 mg tablet", unit: "tablet",
    price: "5.00", reorder_level: "20", barcode: "4800001", has_expiry: true };
const t = setupDb();
let owner: Actor;
beforeEach(async () => { owner = (await actor(t.db, (await makeOwner(t.db)))); });
describe("items", () => {
    it("adds an item and finds it by name, generic, barcode and strength", async () => {
        (await createItem(t.db, owner, NEW));
        for (const q of ["parac", "BIOG", "4800001", "500 mg"])
            expect((await searchItems(t.db, q)).map((h) => h.brand_name), q).toEqual(["Biogesic"]);
    });
    it("puts an exact barcode first", async () => {
        (await makeItem(t.db, { brand_name: "Alaxan 4800001 pack" }));
        (await makeItem(t.db, { brand_name: "Biogesic", barcode: "4800001" }));
        expect((await searchItems(t.db, "4800001"))[0].brand_name).toBe("Biogesic");
    });
    it("a duplicate barcode names the other item", async () => {
        (await makeItem(t.db, { brand_name: "Neozep", strength_form: "tablet", barcode: "4800001" }));
        (await expect((async () => (await createItem(t.db, owner, NEW)))()).rejects.toThrow("already used by Neozep tablet"));
    });
    it.each(["0", "-5", "abc", "1.234"])("refuses the price %j", async (price) => {
        (await expect((async () => (await createItem(t.db, owner, { ...NEW, price })))()).rejects.toThrow());
    });
    it("a price change keeps the old sale price", async () => {
        const item = (await makeItem(t.db, { price_centavos: 500 }));
        const sale = (await run(t.db, `INSERT INTO sales(sold_at, cashier_id, total_centavos, cash_received_centavos, change_centavos)
                            VALUES (?, ?, 500, 500, 0)`, nowIso(), owner.id)).id;
        (await run(t.db, `INSERT INTO sale_lines(sale_id, item_id, qty, unit_price_centavos, line_total_centavos)
               VALUES (?, ?, 1, 500, 500)`, sale, item));
        (await updateItem(t.db, owner, item, { ...NEW, price: "6.00", version: 1 }));
        expect((await getItem(t.db, item))!.price_centavos).toBe(600);
        expect((await one<{
            p: number;
        }>(t.db, "SELECT unit_price_centavos AS p FROM sale_lines"))!.p).toBe(500);
    });
    it("refuses a stale edit", async () => {
        const item = (await makeItem(t.db));
        (await updateItem(t.db, owner, item, { ...NEW, price: "6.00", version: 1 }));
        (await expect((async () => (await updateItem(t.db, owner, item, { ...NEW, price: "7.00", version: 1 })))()).rejects.toThrow("Someone else changed this item"));
        expect((await getItem(t.db, item))!.price_centavos).toBe(600);
    });
    it("a deactivated item is hidden from selling but kept", async () => {
        const item = (await makeItem(t.db));
        (await setItemActive(t.db, owner, item, false));
        expect((await searchItems(t.db, "Biogesic"))).toEqual([]);
        expect((await searchItems(t.db, "Biogesic", { activeOnly: false }))).toHaveLength(1);
    });
    it("staff without product permissions cannot add, edit or deactivate items", async () => {
        const ana = {...(await actor(t.db, (await makeUser(t.db, "Ana")))),permissions:{}};
        const item = (await makeItem(t.db));
        (await expect((async () => (await createItem(t.db, ana, NEW)))()).rejects.toThrow("permission"));
        (await expect((async () => (await updateItem(t.db, ana, item, { ...NEW, version: 1 })))()).rejects.toThrow("permission"));
        (await expect((async () => (await setItemActive(t.db, ana, item, false)))()).rejects.toThrow("permission"));
    });
});
