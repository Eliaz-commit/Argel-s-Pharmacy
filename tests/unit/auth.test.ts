import { describe, expect, it } from "vitest";
import { assertOwner, checkOwnerOverride, ensureNotLastOwner, hashPin, signIn, verifyPin } from "@/lib/auth";
import { run } from "@/lib/db";
import { signSession, verifySession } from "@/lib/session";
import { actor, count, makeOwner, makeUser, setNow, setupDb } from "../helpers";
const t = setupDb();
describe("PINs", () => {
    it("hashes and verifies", () => {
        const [h, salt] = hashPin("1234");
        expect(verifyPin("1234", h, salt)).toBe(true);
        expect(verifyPin("1235", h, salt)).toBe(false);
    });
    it.each(["123", "1234567", "12a4", "", "１２３４"])("refuses PIN %j", (pin) => {
        expect(() => hashPin(pin)).toThrow("The PIN must be 4 to 6 digits.");
    });
});
describe("sign-in", () => {
    it("locks after five wrong PINs for five minutes", async () => {
        const uid = (await makeUser(t.db, "Ana", "cashier", "1234"));
        for (let i = 0; i < 4; i++)
            (await expect((async () => (await signIn(t.db, uid, "0000")))()).rejects.toThrow("Wrong PIN"));
        (await expect((async () => (await signIn(t.db, uid, "0000")))()).rejects.toThrow("Try again in 5 minutes"));
        (await expect((async () => (await signIn(t.db, uid, "1234")))()).rejects.toThrow("Too many wrong PINs")); // right PIN, still locked
        setNow(new Date(Date.now() + 6 * 60000));
        expect((await signIn(t.db, uid, "1234")).id).toBe(uid);
    });
    it("refuses an inactive user", async () => {
        const uid = (await makeUser(t.db, "Ben"));
        (await run(t.db, "UPDATE users SET active=0 WHERE id=?", uid));
        (await expect((async () => (await signIn(t.db, uid, "1234")))()).rejects.toThrow("cannot sign in"));
    });
    it("checks the owner override, counting a wrong PIN", async () => {
        const owner = (await makeOwner(t.db));
        const cashier = (await makeUser(t.db, "Ana"));
        expect((await checkOwnerOverride(t.db, owner, "9999"))).toBe(owner);
        (await expect((async () => (await checkOwnerOverride(t.db, cashier, "1234")))()).rejects.toThrow("Only the owner"));
        (await expect((async () => (await checkOwnerOverride(t.db, owner, "1111")))()).rejects.toThrow("Wrong PIN"));
        expect((await count(t.db, "SELECT failed_attempts FROM users WHERE id=?", owner))).toBe(1);
    });
    it("keeps at least one owner", async () => {
        const owner = (await makeOwner(t.db));
        (await expect((async () => (await ensureNotLastOwner(t.db, owner)))()).rejects.toThrow("only owner"));
        (await makeUser(t.db, "Rosa", "owner"));
        await expect(ensureNotLastOwner(t.db, owner)).resolves.toBeUndefined();
    });
    it("refuses a duplicate name, ignoring case", async () => {
        (await makeUser(t.db, "Ana"));
        (await expect((async () => (await makeUser(t.db, "ana")))()).rejects.toThrow("already a staff member"));
    });
    it("assertOwner refuses cashiers", async () => {
        (await expect((async () => assertOwner((await actor(t.db, (await makeUser(t.db, "Ana"))))))()).rejects.toThrow("Only the owner can do this."));
        assertOwner(await actor(t.db, await makeOwner(t.db)));
    });
});
describe("session cookie", () => {
    const key = "k".repeat(64);
    it("accepts its own signature for 12 hours", () => {
        const now = Date.now();
        const v = signSession(7, now, key);
        expect(verifySession(v, key, now + 1000)).toBe(7);
        expect(verifySession(v, key, now + 13 * 3600000)).toBeNull();
    });
    it("refuses tampered or foreign cookies", () => {
        const now = Date.now();
        const v = signSession(7, now, key);
        expect(verifySession(v.replace(/^7/, "8"), key, now)).toBeNull();
        expect(verifySession(v, "other-key", now)).toBeNull();
        expect(verifySession("garbage", key, now)).toBeNull();
        expect(verifySession(undefined, key, now)).toBeNull();
    });
});
