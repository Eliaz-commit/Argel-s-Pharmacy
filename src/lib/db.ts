import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

export type Param = string | number | boolean | Uint8Array | null | undefined;
export type QueryResult = { rows: Record<string, unknown>[]; rowCount?: number | null; affectedRows?: number };
export interface Db {
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  exec(sql: string): Promise<unknown>;
}
const integer = (s: string) => { const n = Number(s); if (!Number.isSafeInteger(n)) throw new Error('Database integer exceeds safe range.'); return n; };
pg.types.setTypeParser(20, integer);
pg.types.setTypeParser(1700, integer);
pg.types.setTypeParser(1082, s => s);
pg.types.setTypeParser(1184, s => new Date(s).toISOString().slice(0, 19) + '+00:00');
pg.types.setTypeParser(3802, s => s);
const context = new AsyncLocalStorage<{ db: Db }>();
let testTransactions = Promise.resolve();
const globalDb = globalThis as unknown as { posPool?: pg.Pool; posDb?: Db; posTestDb?: Db };

/** Only session keys and backups are stored locally. Inventory lives in PostgreSQL. */
export function dataDir(): string {
  const dir = process.env.TITOPOS_DATA || join(process.env.LOCALAPPDATA || homedir(), 'TitoPOS');
  mkdirSync(dir, { recursive: true });
  return dir;
}
export function getDb(): Db {
  if (globalDb.posTestDb) return globalDb.posTestDb;
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Configure .env.local and run pnpm db:migrate.');
  if (!globalDb.posPool) {
    globalDb.posPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10,
      connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
      application_name: 'TitoPOS', options: '-c search_path=public -c statement_timeout=30000' });
    globalDb.posPool.on('error', error => console.error('PostgreSQL pool error', error.message));
    globalDb.posDb = {
      query: async (sql, params) => context.getStore()?.db.query(sql, params) ?? globalDb.posPool!.query(sql, params),
      exec: async sql => { await getDb().query(sql); },
    };
  }
  return globalDb.posDb!;
}
export async function closeDb() {
  if (globalDb.posPool) await globalDb.posPool.end();
  globalDb.posPool = undefined; globalDb.posDb = undefined; globalDb.posTestDb = undefined;
}
export function useTestDb(db: Db) {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test database injection is test-only.');
  globalDb.posTestDb = db;
}
// Convert positional markers without touching quoted SQL literals.
export function parameterize(sql: string): string {
  let index = 0;
  return sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|\?/g, token => token === '?' ? `$${++index}` : token);
}
const clean = (params: Param[]) => params.map(p => p === undefined ? null : typeof p === 'boolean' ? Number(p) : p);
export async function one<T>(db: Db, sql: string, ...params: Param[]): Promise<T | undefined> {
  return (await all<T>(db, sql, ...params))[0];
}
export async function all<T>(db: Db, sql: string, ...params: Param[]): Promise<T[]> {
  return (await db.query(parameterize(sql), clean(params))).rows as T[];
}
export async function run(db: Db, sql: string, ...params: Param[]) {
  const returnsId = /^\s*INSERT\s+INTO\s+"?(users|products|categories|batches|stock_receipt|sales|sale_lines|stock_movement|backup_log|staff_audit|contacts|cash_entries)\b/i.test(sql);
  const result = await db.query(parameterize(sql) + (returnsId && !/\bRETURNING\b/i.test(sql) ? ' RETURNING id' : ''), clean(params));
  return { changes: result.rowCount ?? result.affectedRows ?? 0, id: Number(result.rows[0]?.id ?? 0) };
}
/** Nested calls use the same checked-out connection. */
export async function tx<T>(db: Db, fn: () => T | Promise<T>): Promise<T> {
  if (context.getStore()) return fn();
  let releaseTest: (()=>void) | undefined;
  if (globalDb.posTestDb) {
    const previous = testTransactions;
    testTransactions = new Promise<void>(resolve => { releaseTest=resolve; });
    await previous;
  }
  let client: pg.PoolClient | undefined;
  const connection: Db = globalDb.posTestDb ? db : await (async () => {
    getDb(); client = await globalDb.posPool!.connect();
    return { query: (s: string, p?: unknown[]) => client!.query(s, p), exec: (s: string) => client!.query(s) };
  })();
  try {
    await connection.exec('BEGIN');
    if (!globalDb.posTestDb) await connection.query('SELECT pg_advisory_xact_lock(748821)');
    const value = await context.run({ db: connection }, fn);
    await connection.exec('COMMIT');
    return value;
  } catch (e) { await connection.exec('ROLLBACK'); throw e; }
  finally { client?.release(); releaseTest?.(); }
}
export async function getSetting(db: Db, key: string, fallback?: string): Promise<string> {
  return (await one<{ value: string }>(db, 'SELECT value FROM setting WHERE key=?', key))?.value ?? fallback ?? '';
}
export async function setSetting(db: Db, key: string, value: string | number) {
  await run(db, 'INSERT INTO setting(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, String(value));
}
