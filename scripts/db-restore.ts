// Restore a backup file over the POS database, keeping the current database under another name for undo.
// Run with the POS stopped:  pnpm db:restore "E:\TitoBackups\titopos_1764800000000_manual.dump"
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { promisify } from 'node:util';
import pg from 'pg';
import { postgresToolEnv } from '../src/lib/postgres-tools';
const execute = promisify(execFile);
const fail = (message: string): never => { throw Object.assign(new Error(message), { plain: true }); };
async function main() {
  const file = process.argv[2];
  if (!file || !existsSync(file)) fail('Give the full path of a backup file, in quotes. The Backup page shows it.');
  if (!process.env.DATABASE_URL || !process.env.DATABASE_ADMIN_URL) fail('DATABASE_URL and DATABASE_ADMIN_URL must be set in .env.local.');
  const target = decodeURIComponent(new URL(process.env.DATABASE_URL!).pathname.slice(1));
  const restoreTool = process.env.PG_RESTORE_PATH || 'pg_restore';
  await execute(restoreTool, ['--list', file], { windowsHide: true }).catch(() => fail('That file is not a readable PostgreSQL backup.'));

  const maintenance = new URL(process.env.DATABASE_ADMIN_URL!); maintenance.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: maintenance.toString() }); await admin.connect();
  const name = (s: string) => admin.escapeIdentifier(s);
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const kept = `${target}_before_restore_${stamp}`;
  try {
    const open = (await admin.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=$1', [target])).rows[0].n;
    if (open) fail(`The POS is still connected (${open} connection${open > 1 ? 's' : ''}). Stop the POS on this PC, then run this again.`);
    await admin.query(`ALTER DATABASE ${name(target)} RENAME TO ${name(kept)}`);
    try {
      await admin.query(`CREATE DATABASE ${name(target)}`);
      await execute(restoreTool, ['--no-password', '--no-owner', '--exit-on-error', '--dbname', target, file],
        { env: { ...postgresToolEnv(process.env.DATABASE_ADMIN_URL), PGDATABASE: target }, windowsHide: true, timeout: 600000 });
      await admin.query(`GRANT CONNECT ON DATABASE ${name(target)} TO titopos_runtime`);
    } catch (e) {
      // Put everything back exactly as it was.
      await admin.query(`DROP DATABASE IF EXISTS ${name(target)}`);
      await admin.query(`ALTER DATABASE ${name(kept)} RENAME TO ${name(target)}`);
      if ((e as { plain?: boolean }).plain) throw e;
      fail('The backup could not be restored. Nothing was changed.');
    }
  } finally { await admin.end(); }

  const app = new pg.Client({ connectionString: process.env.DATABASE_URL }); await app.connect();
  try {
    const c = (await app.query(`SELECT (SELECT count(*) FROM products)::int AS products, (SELECT count(*) FROM sales)::int AS sales,
      (SELECT count(*) FROM users)::int AS staff, (SELECT max(sold_at)::text FROM sales) AS last_sale`)).rows[0];
    console.log(`Restored ${file}`);
    console.log(`Products: ${c.products}, staff: ${c.staff}, sales: ${c.sales}, last sale: ${c.last_sale ?? 'none'}`);
    console.log(`The data from before the restore is kept as database "${kept}". To undo, stop the POS and ask your support person to rename it back.`);
    console.log('Start the POS again and check a few items and recent sales.');
  } finally { await app.end(); }
}
main().catch(e => { console.error(e?.plain ? e.message : 'Restore failed. Check that PostgreSQL is running and the admin login in .env.local is correct.'); process.exitCode = 1; });
