import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it,vi } from "vitest";
import { runInNewContext } from 'node:vm';
import type { Actor } from "@/lib/auth";
import { ownerStock, staffDayActivity } from "@/lib/reports";
import { completeSale, voidSale } from "@/lib/sales";
import { recordCount } from "@/lib/stock";
import { actor, batchId, makeItem, makeOwner, makeUser, receive, setNow, setupDb } from "../helpers";
const t = setupDb();
let owner: Actor, bio: number;
/** Pretend the clock reads this Philippine time. */
const at = (d: number, hh: number, mm: number) => setNow(new Date(Date.UTC(2026, 11, d, hh, mm) - 8 * 3600000));
beforeEach(async () => {
    owner = (await actor(t.db, (await makeOwner(t.db))));
    const ana = (await makeUser(t.db, "Ana")), ben = (await makeUser(t.db, "Ben"));
    bio = (await makeItem(t.db, { brand_name: "Biogesic", price_centavos: 500 }));
    at(7, 8, 0);
    (await receive(t.db, bio, { lot: "A", qty: 100, expiry: "2028-01-01", by: ben }));
    at(7, 9, 15);
    (await completeSale(t.db, ana, [{ itemId: bio, qty: 2 }], 1000, false));
    at(7, 23, 30);
    const s2 = (await completeSale(t.db, ana, [{ itemId: bio, qty: 1 }], 500, false));
    (await completeSale(t.db, ben, [{ itemId: bio, qty: 4 }], 2000, false));
    at(7, 23, 45);
    (await voidSale(t.db, s2, owner, "wrong item"));
    (await recordCount(t.db, ben, (await batchId(t.db, bio, "A")), 92, "damaged"));
    at(8, 0, 30); // the next day in Manila
    (await completeSale(t.db, ana, [{ itemId: bio, qty: 1 }], 500, false));
});
describe("owner's phone views", () => {
    it("groups a day's work by staff member", async () => {
        const people = Object.fromEntries((await staffDayActivity(t.db, owner, "2026-12-07")).map((p) => [p.name, p]));
        expect(Object.keys(people).sort()).toEqual(["Ana", "Ben", "Tito"]);
        const { Ana: ana, Ben: ben, Tito: tito } = people;
        expect([ana.sales.length, ana.sales_total, ana.voided_sales.length]).toEqual([1, 1000, 1]);
        expect([ben.sales.length, ben.sales_total]).toEqual([1, 2000]);
        expect([ben.stock.Received.length, ben.stock.Counted.length]).toEqual([1, 1]);
        expect(ben.stock.Counted[0].qty).toBe(-2); // 100 - 2 - 1 - 4 + 1 (voided) = 94, counted 92
        expect(tito.voids_done).toHaveLength(1);
        const next = Object.fromEntries((await staffDayActivity(t.db, owner, "2026-12-08")).map((p) => [p.name, p]));
        expect(next.Ana.sales).toHaveLength(1); // the 00:30 sale
    });
    it("shows stock with who received and last counted it", async () => {
        const [row] = (await ownerStock(t.db, owner, "bio"));
        expect(row.batches[0].received_by_name).toBe("Ben");
        expect(row.lastCount?.name).toBe("Ben");
    });
    it("is owner only", async () => {
        const ana = (await actor(t.db, 2));
        (await expect((async () => (await staffDayActivity(t.db, ana, "2026-12-07")))()).rejects.toThrow("permission"));
        (await expect((async () => (await ownerStock(t.db, ana)))()).rejects.toThrow("Only the owner"));
    });
    it("does not cache authenticated reports and clears old report caches", async () => {
        const handlers:Record<string,(event:unknown)=>void>={};
        const remove=vi.fn(async()=>true);
        runInNewContext(readFileSync('public/sw.js','utf8'),{URL,location:{origin:'http://localhost'},self:{addEventListener:(name:string,fn:(e:unknown)=>void)=>{handlers[name]=fn;},skipWaiting:()=>{},clients:{claim:async()=>{}}},caches:{keys:async()=>['owner-pages','owner-static'],delete:remove}});
        const respondWith=vi.fn();handlers.fetch({request:{url:'http://localhost/owner/stock',method:'GET',mode:'navigate'},respondWith});
        expect(respondWith).not.toHaveBeenCalled();let clearing:Promise<unknown>|undefined;
        handlers.activate({waitUntil:(p:Promise<unknown>)=>{clearing=p;}});await clearing;
        expect(remove).toHaveBeenCalledWith('owner-pages');expect(remove).toHaveBeenCalledWith('owner-static');
    });
});
