import { beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/auth";
import { run } from "@/lib/db";
import { ownerDashboard } from "@/lib/reports";
import { completeSale, voidSale } from "@/lib/sales";
import { actor, makeItem, makeOwner, makeUser, receive, setNow, setupDb } from "../helpers";
const t = setupDb();
/** Pretend the clock reads this Philippine time in December 2026. */
const at = (d: number, hh: number, mm = 0) => setNow(new Date(Date.UTC(2026, 11, d, hh, mm) - 8 * 3600000));
let owner: Actor;
beforeEach(async () => {
    owner = (await actor(t.db, (await makeOwner(t.db))));
    const ana = (await makeUser(t.db, "Ana"));
    const pain = (await run(t.db, "INSERT INTO categories(name) VALUES (?)", "Pain relief")).id;
    const bio = (await makeItem(t.db, { brand_name: "Biogesic", price_centavos: 500, category_id: pain }));
    const zinc = (await makeItem(t.db, { brand_name: "Zinc", price_centavos: 1000, reorder_level: 10 }));
    const cet = (await makeItem(t.db, { brand_name: "Cetirizine", price_centavos: 300, reorder_level: 20 }));
    at(1, 8);
    for (const [id, qty] of [[bio, 100], [zinc, 5], [cet, 15]])
        (await receive(t.db, id, { qty }));
    at(6, 9);
    (await completeSale(t.db, ana, [{ itemId: bio, qty: 2 }], 1000, false)); // last Sunday, earlier in the day than now
    at(6, 18);
    (await completeSale(t.db, ana, [{ itemId: bio, qty: 4 }], 2000, false)); // last Sunday, later in the day
    at(13, 0, 30);
    (await completeSale(t.db, ana, [{ itemId: zinc, qty: 5 }], 5000, false)); // still 12 December in UTC
    at(13, 10);
    const voided = (await completeSale(t.db, ana, [{ itemId: bio, qty: 6 }], 3000, false));
    (await voidSale(t.db, voided, owner, "wrong item"));
    at(13, 12); // now: Sunday 13 December, noon
});
describe("owner dashboard", () => {
    it("buckets sales by Philippine day and compares today with the same part of last week's day", async () => {
        const d = (await ownerDashboard(t.db, owner));
        expect(d.today).toBe("2026-12-13");
        expect([d.days[0].day, d.days[13].day]).toEqual(["2026-11-30", "2026-12-13"]);
        expect(d.days[13]).toMatchObject({ total: 5000, count: 1 }); // the voided sale is left out
        expect(d.days[6]).toMatchObject({ total: 3000, count: 2 });
        expect(d.sameTimeLastWeek).toEqual({ total: 1000, count: 1 });
        expect([d.weekSoFar, d.weekBeforeSoFar]).toEqual([5000, 1000]);
    });
    it("values stock by category and lists the most urgent low stock first", async () => {
        const d = (await ownerDashboard(t.db, owner));
        expect(d.items).toEqual({ total: 3, in_stock: 2 });
        expect(d.stock).toEqual({ total: 51500, groups: [{ name: "Pain relief", value: 47000 }, { name: "No category", value: 4500 }] });
        expect(d.low.map((r) => r.brand_name)).toEqual(["Zinc", "Cetirizine"]);
        expect(d.top.map((r) => [r.brand_name, r.qty])).toEqual([["Zinc", 5]]);
    });
    it("names up to six categories and folds the rest into Other categories", async () => {
        const add = async (name: string, price: number) => {
            const cat = (await run(t.db, "INSERT INTO categories(name) VALUES (?)", name)).id;
            (await receive(t.db, (await makeItem(t.db, { brand_name: name, price_centavos: price, category_id: cat })), { qty: 1 }));
        };
        for (const [name, price] of [["A", 900], ["B", 800], ["C", 700], ["D", 600]] as const)
            (await add(name, price));
        expect((await ownerDashboard(t.db, owner)).stock.groups.at(-1)).toEqual({ name: "D", value: 600 });
        (await add("E", 100));
        const groups = (await ownerDashboard(t.db, owner)).stock.groups;
        expect([groups.length, groups.at(-1)]).toEqual([6, { name: "Other categories", value: 700 }]);
    });
    it("is owner only", async () => {
        (await expect(ownerDashboard(t.db, (await actor(t.db, 2)))).rejects.toThrow("Only the owner"));
    });
});
