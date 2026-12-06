import { describe, expect, it } from "vitest";
import { createUser, setupStore, setUserActive, signIn, updateUser, userCount } from "@/lib/auth";
import { getSetting, one } from "@/lib/db";
import { actor, makeOwner, makeUser, setupDb } from "../helpers";
const t = setupDb();
describe("first run and staff", () => {
    it("setup creates the owner and the store name, once", async () => {
        expect((await userCount(t.db))).toBe(0);
        const uid = (await setupStore(t.db, { storeName: "Argel Pharmacy", name: "Tito", pin: "9999", pin2: "9999" }));
        expect((await one(t.db, "SELECT name, role FROM users WHERE id=?", uid))).toEqual({ name: "Tito", role: "owner" });
        expect((await getSetting(t.db, "store_name"))).toBe("Argel Pharmacy");
        (await expect((async () => (await setupStore(t.db, { storeName: "X", name: "Rosa", pin: "1111", pin2: "1111" })))()).rejects.toThrow("already set up"));
    });
    it("setup refuses different PINs and a blank store name", async () => {
        (await expect((async () => (await setupStore(t.db, { storeName: "X", name: "Tito", pin: "9999", pin2: "9998" })))()).rejects.toThrow("different"));
        (await expect((async () => (await setupStore(t.db, { storeName: " ", name: "Tito", pin: "9999", pin2: "9999" })))()).rejects.toThrow("store name"));
        expect((await userCount(t.db))).toBe(0);
    });
    it("signs in with the right PIN only", async () => {
        const owner = (await makeOwner(t.db));
        (await expect((async () => (await signIn(t.db, owner, "1111")))()).rejects.toThrow("Wrong PIN. Please try again."));
        expect((await signIn(t.db, owner, "9999")).name).toBe("Tito");
    });
    it("cashiers cannot manage staff", async () => {
        const ana = (await actor(t.db, (await makeUser(t.db, "Ana"))));
        const ben = (await makeUser(t.db, "Ben"));
        (await expect((async () => (await updateUser(t.db, ana, ben, { name: "Benny", role: "cashier" })))()).rejects.toThrow("Only the owner"));
        (await expect((async () => (await setUserActive(t.db, ana, ben, false)))()).rejects.toThrow("Only the owner"));
    });
    it("the owner adds staff; the last owner is protected", async () => {
        const tito = (await actor(t.db, (await makeOwner(t.db))));
        (await createUser(t.db, "Ana", "cashier", "1234"));
        (await expect((async () => (await createUser(t.db, "ana", "cashier", "1234")))()).rejects.toThrow("already a staff member"));
        (await expect((async () => (await setUserActive(t.db, tito, tito.id, false)))()).rejects.toThrow("only owner"));
        (await expect((async () => (await updateUser(t.db, tito, tito.id, { name: "Tito", role: "cashier" })))()).rejects.toThrow("only owner"));
        expect((await one(t.db, "SELECT role, active FROM users WHERE id=?", tito.id))).toEqual({ role: "owner", active: 1 });
    });
    it("the owner renames, resets a PIN and deactivates staff", async () => {
        const tito = (await actor(t.db, (await makeOwner(t.db))));
        const ana = (await makeUser(t.db, "Ana"));
        (await updateUser(t.db, tito, ana, { name: "Ana Cruz", role: "cashier", pin: "4321" }));
        expect((await signIn(t.db, ana, "4321")).name).toBe("Ana Cruz");
        (await setUserActive(t.db, tito, ana, false));
        (await expect((async () => (await signIn(t.db, ana, "4321")))()).rejects.toThrow("cannot sign in"));
    });
});
