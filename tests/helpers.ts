// Shared test setup, mirroring the Python build's tests/conftest.py.
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach } from "vitest";
import { createUser, getUser, type Actor } from "@/lib/auth";
import { closeDb, getDb, one, run, useTestDb, type Db } from "@/lib/db";
import { PGlite } from '@electric-sql/pglite';
import { receive as receiveStock } from "@/lib/stock";
import { nowIso, setNow } from "@/lib/time";
/** A fresh data folder and migrated database for every test: `const t = setupDb(); ... t.db`. */
export function setupDb() {
    const t = { db: undefined as unknown as Db, dir: "" };
    let engine: PGlite;
    beforeEach(async () => {
        t.dir = mkdtempSync(join(tmpdir(), "titopos-test-"));
        process.env.TITOPOS_DATA = t.dir;
        engine = new PGlite();
        await engine.exec(readFileSync('database/001_schema.sql', 'utf8'));
        await engine.exec(readFileSync('database/002_permissions.sql','utf8'));
        await engine.exec(readFileSync('database/004_staff_rbac.sql','utf8'));
        await engine.exec(readFileSync('database/005_cash_categories.sql','utf8'));
        const connection = { query: async (sql: string, params?: unknown[]) => {
                const result = await engine.query<Record<string, unknown>>(sql, params);
                const numeric = new Set(result.fields.filter(f => [20, 1700].includes(f.dataTypeID)).map(f => f.name));
                const rows = result.rows.map(row => Object.fromEntries(Object.entries(row).map(([k, v]) => [k,
                    v instanceof Date ? (k === 'expiry_date' ? v.toISOString().slice(0, 10) : v.toISOString().slice(0, 19) + '+00:00') :
                    ['import_details','profile_details','permissions'].includes(k) && typeof v === 'object' ? JSON.stringify(v) : typeof v === 'bigint' || numeric.has(k) && v !== null ? Number(v) : v])));
                return { ...result, rows };
            }, exec: (sql: string) => engine.exec(sql) };
        useTestDb(connection);
        t.db = getDb();
    });
    afterEach(async () => {
        (await closeDb());
        await engine?.close();
        setNow(null);
        rmSync(t.dir, { recursive: true, force: true });
    });
    return t;
}
export const makeUser = async (db: Db, name = "Ana", role = "cashier", pin = "1234") => (await createUser(db, name, role, pin));
/** The owner "Tito" with PIN 9999. */
export const makeOwner = async (db: Db) => (await makeUser(db, "Tito", "owner", "9999"));
export async function actor(db: Db, id: number): Promise<Actor> {
    const u = (await getUser(db, id))!;
    return { id: u.id, name: u.name, role: u.role,permissions:u.permissions,session_version:u.session_version };
}
export async function makeItem(db: Db, f: Record<string, string | number | null> = {}) {
    const fields: Record<string, string | number | null> = {
        brand_name: "Biogesic", generic_name: "", strength_form: "", unit: "tablet", barcode: null, price_centavos: 500,
        reorder_level: null, rx_required: 0, has_expiry: 1, updated_at: nowIso(), ...f,
    };
    const cols = Object.keys(fields);
    return (await run(db, `INSERT INTO products(${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`, ...Object.values(fields))).id;
}
export async function receive(db: Db, itemId: number, o: {
    lot?: string;
    qty?: number;
    expiry?: string | null;
    by?: number;
    cost?: number | null;
} = {}) {
    const by = o.by ?? (await one<{
        id: number;
    }>(db, "SELECT id FROM users ORDER BY id LIMIT 1"))!.id;
    return (await receiveStock(db, by, [{ itemId, lotNo: o.lot ?? "A", qty: o.qty ?? 10,
            expiryDate: o.expiry === undefined ? "2099-12-31" : o.expiry, unitCostCentavos: o.cost ?? null }]));
}
export const batchId = async (db: Db, itemId: number, lot: string) => (await one<{
    id: number;
}>(db, "SELECT id FROM batches WHERE item_id=? AND lot_no=?", itemId, lot))!.id;
export const count = async (db: Db, sql: string, ...params: (string | number)[]) => Number(Object.values((await one<Record<string, number>>(db, sql, ...params))!)[0]);
export { setNow };
