import "server-only";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { all, one, run, tx, type Db } from "./db";
import { iso, nowIso, utcNow } from "./time";
import { parsePermissions, type Permissions } from './permissions';
export const LOCK_AFTER = 5;
export const LOCK_MINUTES = 5;
export type Role = "owner" | "cashier";
export type User = {
    id: number;
    name: string;
    role: Role;
    pin_hash: Uint8Array;
    pin_salt: Uint8Array;
    active: number;
    failed_attempts: number;
    locked_until: string | null;
    created_at: string;
    login_code: string;
    password_hash: Uint8Array | null;
    password_salt: Uint8Array | null;
    session_version: number;
    permissions: Permissions;
};
/** What pages and actions pass around: never the PIN hash. */
export type Actor = Pick<User, "id" | "name" | "role"> & { permissions?: Permissions; session_version?: number };
export class AuthError extends Error {
}
export function checkPinFormat(pin: string | null | undefined) {
    if (!/^[0-9]{4,6}$/.test(pin ?? ""))
        throw new AuthError("The PIN must be 4 to 6 digits.");
}
// Same scrypt settings as the Python build, so its databases keep working.
const scrypt = (pin: string, salt: Uint8Array) => scryptSync(pin, salt, 32, { N: 2 ** 14, r: 8, p: 1 });
export function hashPin(pin: string): [
    Buffer,
    Buffer
] {
    checkPinFormat(pin);
    const salt = randomBytes(16);
    return [scrypt(pin, salt), salt];
}
export function verifyPin(pin: string, hash: Uint8Array, salt: Uint8Array): boolean {
    const got = scrypt(pin ?? "", salt);
    return got.length === hash.length && timingSafeEqual(got, hash);
}
export function hashPassword(password: string): [Buffer, Buffer] {
    if (password.length < 5 || password.trim().length < 5 || password.length > 128)
        throw new AuthError('Password must be 5 to 128 characters.');
    const salt=randomBytes(16); return [scrypt(password,salt),salt];
}
export function assertOwner(actor: Actor | null | undefined): asserts actor is Actor {
    if (!actor || actor.role !== "owner")
        throw new AuthError("Only the owner can do this.");
}
const isUnique = (e: unknown) => e instanceof Error && (e as Error & {code?:string}).code === '23505';
function cleanName(name: string | null | undefined) {
    const n = (name ?? "").trim();
    if (!n)
        throw new AuthError("Please enter a name.");
    return n;
}
function checkRole(role: string): asserts role is Role {
    if (role !== "owner" && role !== "cashier")
        throw new AuthError("Pick a role: Owner or Cashier.");
}
export async function createUser(db: Db, name: string, role: string, pin: string): Promise<number> {
    const n = cleanName(name);
    checkRole(role);
    const [hash, salt] = hashPin(pin);
    try {
        const id=(await one<{id:number}>(db,"SELECT nextval(pg_get_serial_sequence('users','id')) AS id"))!.id;
        return (await run(db, "INSERT INTO users(id,name, role, pin_hash, pin_salt, created_at,login_code,permissions) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", id,n, role, hash, salt, nowIso(),String(id).padStart(4,'0'),JSON.stringify(role==='cashier'?{purchase_create:true,inventory_count:true,products_write:true}:{}))).id;
    }
    catch (e) {
        if (isUnique(e))
            throw new AuthError(`There is already a staff member named ${n}.`);
        throw e;
    }
}
export const getUser = async (db: Db, id: number) => {
    const user=await one<User>(db, 'SELECT * FROM users WHERE id=?',id);
    return user ? {...user,permissions:parsePermissions(user.permissions)} : undefined;
};
export const listUsers = async (db: Db, activeOnly = false) => (await all<Omit<User, "pin_hash" | "pin_salt">>(db, `SELECT id, name, role, active, failed_attempts, locked_until, created_at FROM users
     ${activeOnly ? "WHERE active=1" : ""} ORDER BY active DESC, lower(name)`));
export const userCount = async (db: Db) => (await one<{
    n: number;
}>(db, "SELECT COUNT(*) AS n FROM users"))!.n;
/** Returns the user if the PIN is right. Wrong PINs count toward a 5-minute lock. */
async function checkSignIn(db: Db, userId: number, pin: string): Promise<User> {
    const u = (await getUser(db, userId));
    if (!u || !u.active)
        throw new AuthError("That staff member cannot sign in. Ask the owner.");
    const now = utcNow();
    if (u.locked_until) {
        const locked = new Date(u.locked_until);
        if (locked > now) {
            const mins = Math.ceil((locked.getTime() - now.getTime()) / 60000);
            throw new AuthError(`Too many wrong PINs for ${u.name}. Try again in ${mins} minute${mins > 1 ? "s" : ""}.`);
        }
    }
    if (pin.length > 128 || !verifyPin(pin, u.password_hash ?? u.pin_hash, u.password_salt ?? u.pin_salt)) {
        const fails = u.failed_attempts + 1;
        if (fails >= LOCK_AFTER) {
            (await run(db, "UPDATE users SET failed_attempts=0, locked_until=? WHERE id=?", iso(new Date(now.getTime() + LOCK_MINUTES * 60000)), userId));
            throw new AuthError(`Too many wrong PINs for ${u.name}. Try again in ${LOCK_MINUTES} minutes.`);
        }
        (await run(db, "UPDATE users SET failed_attempts=? WHERE id=?", fails, userId));
        throw new AuthError("Wrong PIN. Please try again.");
    }
    (await run(db, "UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=?", userId));
    return u;
}
export async function signInWithCode(db: Db, code: string, password: string): Promise<User> {
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(code) || password.length>128) throw new AuthError('Login code or password is incorrect.');
    const user=await one<{id:number}>(db,'SELECT id FROM users WHERE lower(login_code)=lower(?)',code);
    if (!user) { verifyPin(password, Buffer.alloc(32),Buffer.alloc(16)); throw new AuthError('Login code or password is incorrect.'); }
    try { return await signIn(db,user.id,password); }
    catch(e) { if(e instanceof AuthError && /Wrong PIN|cannot sign in/.test(e.message))throw new AuthError('Login code or password is incorrect.'); throw e; }
}
export async function signIn(db: Db, userId: number, pin: string): Promise<User> {
    const result = await tx(db, async () => {
        try { return {user: await checkSignIn(db, userId, pin), error: null}; }
        catch (e) { if (e instanceof AuthError) return {user: null, error: e}; throw e; }
    });
    if (result.error) throw result.error;
    return result.user!;
}
/** An owner approves an exception on someone else's screen. Call outside a transaction
 *  so a wrong PIN still counts toward the lock. */
export async function checkOwnerOverride(db: Db, ownerId: number, pin: string): Promise<number> {
    const u = (await getUser(db, ownerId));
    if (!u || u.role !== "owner")
        throw new AuthError("Only the owner can approve this.");
    (await signIn(db, ownerId, pin));
    return ownerId;
}
export async function ensureNotLastOwner(db: Db, userId: number) {
    const u = (await getUser(db, userId));
    if (u && u.role === "owner" && u.active) {
        const n = (await one<{
            n: number;
        }>(db, "SELECT COUNT(*) AS n FROM users WHERE role='owner' AND active=1"))!.n;
        if (n <= 1)
            throw new AuthError("This is the only owner left. Add another owner first.");
    }
}
/** First run only: the store name and the first owner. */
export async function setupStore(db: Db, f: {
    storeName: string;
    name: string;
    pin: string;
    pin2: string;
}): Promise<number> {
    if ((await userCount(db)) > 0)
        throw new AuthError("The store is already set up. Please sign in.");
    const storeName = (f.storeName ?? "").trim();
    if (!storeName)
        throw new AuthError("Please enter the store name.");
    if (f.pin !== f.pin2)
        throw new AuthError("The two PINs are different. Please type them again.");
    return (await tx(db, async () => {
        if (await userCount(db) > 0) throw new AuthError('The store is already set up. Please sign in.');
        const uid = (await createUser(db, f.name, "owner", f.pin));
        (await run(db, "INSERT INTO setting(key, value) VALUES('store_name', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", storeName));
        return uid;
    }));
}
export async function setupStoreWithPassword(db:Db,f:{storeName:string;name:string;loginCode:string;password:string;confirm:string}):Promise<number>{
    const name=cleanName(f.name),store=f.storeName.trim(),code=f.loginCode.trim();
    if(!store||store.length>120||name.length>120)throw new AuthError('Enter a store name and owner name up to 120 characters.');
    if(!/^[A-Za-z0-9_-]{1,32}$/.test(code))throw new AuthError('Enter a login code using letters, numbers, dashes or underscores.');
    if(f.password!==f.confirm)throw new AuthError('The passwords do not match.');
    const [hash,salt]=hashPassword(f.password);
    return tx(db,async()=>{
        if(await userCount(db)>0)throw new AuthError('The store is already set up. Please sign in.');
        const id=(await run(db,"INSERT INTO users(name,login_code,role,pin_hash,pin_salt,password_hash,password_salt,created_at) VALUES(?,?,'owner',?,?,?,?,?)",name,code,hash,salt,hash,salt,nowIso())).id;
        await run(db,"INSERT INTO setting(key,value) VALUES('store_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",store);
        return id;
    });
}
/** Owner only: rename, change role, and optionally reset the PIN. */
async function updateUserWithinTransaction(db: Db, actor: Actor, userId: number, f: {
    name: string;
    role: string;
    pin?: string;
}) {
    assertOwner(actor);
    const u = (await getUser(db, userId));
    if (!u)
        throw new AuthError("That staff member no longer exists.");
    const n = cleanName(f.name);
    checkRole(f.role);
    if (u.role === "owner" && f.role !== "owner")
        (await ensureNotLastOwner(db, userId));
    try {
        (await run(db, "UPDATE users SET name=?, role=? WHERE id=?", n, f.role, userId));
    }
    catch (e) {
        if (isUnique(e))
            throw new AuthError(`There is already a staff member named ${n}.`);
        throw e;
    }
    if (f.pin) {
        const [hash, salt] = hashPin(f.pin);
        (await run(db, "UPDATE users SET pin_hash=?, pin_salt=?, failed_attempts=0, locked_until=NULL WHERE id=?", hash, salt, userId));
    }
}
/** Owner only. Deactivated staff cannot sign in; their history keeps their name. */
async function setUserActiveWithinTransaction(db: Db, actor: Actor, userId: number, active: boolean) {
    assertOwner(actor);
    if (!active)
        (await ensureNotLastOwner(db, userId));
    (await run(db, "UPDATE users SET active=? WHERE id=?", active, userId));
}
export async function updateUser(db: Db, actor: Actor, userId: number, f: {name:string;role:string;pin?:string}) {
    return tx(db, () => updateUserWithinTransaction(db,actor,userId,f));
}
export async function setUserActive(db: Db, actor: Actor, userId: number, active: boolean) {
    return tx(db, () => setUserActiveWithinTransaction(db,actor,userId,active));
}
