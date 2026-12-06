import 'server-only';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readdirSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assertOwner, type Actor } from './auth';
import { all, getDb, getSetting, one, run, setSetting, type Db } from './db';
import { fmt, iso, nowIso, utcNow } from './time';
import { postgresToolEnv } from './postgres-tools';

const execute = promisify(execFile);
export class BackupError extends Error {}
export type BackupKind = 'scheduled' | 'manual' | 'pre_restore';
export type BackupLog = { id: number; started_at: string; finished_at: string; kind: BackupKind; path: string; ok: number; error: string };
const isDir = (p: string) => { try { return statSync(p).isDirectory(); } catch { return false; } };
const stale = (b: BackupLog | undefined) => !b || utcNow().getTime() - Date.parse(b.finished_at) > 24 * 3600_000;
const lastOk = (db: Db) => one<BackupLog>(db, "SELECT * FROM backup_log WHERE ok=1 AND path LIKE '%.dump' ORDER BY id DESC LIMIT 1");
export const backupHistory = (db: Db, limit = 20) => all<BackupLog>(db, 'SELECT * FROM backup_log ORDER BY id DESC LIMIT ?', limit);

export async function backupNow(kind: BackupKind = 'manual'): Promise<{ok:boolean;message:string}> {
  const db = getDb(); const started = nowIso();
  const folder = await getSetting(db, 'backup_dir'); let path = ''; let error = '';
  try {
    if (!isDir(folder)) throw new BackupError('Choose an existing backup folder on the Backup page.');
    path = join(folder, `titopos_${Date.now()}_${kind}.dump`);
    if (!process.env.DATABASE_URL) throw new BackupError('DATABASE_URL is not configured.');
    await execute(process.env.PG_DUMP_PATH || 'pg_dump', ['--no-password', '--format=custom', '--no-owner', '--file', path], {
      env: postgresToolEnv(), windowsHide: true, timeout: 300000,
    });
    await execute(process.env.PG_RESTORE_PATH || 'pg_restore', ['--list', path], {windowsHide: true, timeout: 30000});
  } catch (e) {
    error = explain(e);
    if (path) rmSync(path, { force: true }); // never leave a half-written file that looks like a backup
  }
  await run(db, 'INSERT INTO backup_log(started_at,finished_at,kind,path,ok,error) VALUES (?,?,?,?,?,?)', started, nowIso(), kind, path, error ? 0 : 1, error);
  if (error) return {ok:false,message:error};
  if (kind === 'scheduled') prune(folder, Number(await getSetting(db,'backup_keep','30')));
  return {ok:true,message:`Backed up to ${path}.`};
}
/** A plain reason for a failed backup. Raw subprocess output can contain connection details, so it is never shown. */
export function explain(e: unknown): string {
  if (e instanceof BackupError) return e.message;
  const err = e as { code?: string | number; killed?: boolean; stderr?: string; path?: string };
  const detail = String(err.stderr ?? '');
  if (err.code === 'ENOENT') return 'pg_dump or pg_restore was not found. Set PG_DUMP_PATH and PG_RESTORE_PATH in .env.local to the PostgreSQL bin folder, then restart the POS.';
  if (err.killed) return 'The backup took longer than 5 minutes and was stopped. Check the database server and try again.';
  if (/permission denied for/i.test(detail)) return 'The POS database login cannot read every table. Run pnpm db:migrate with the admin login, then try again.';
  if (/password authentication|could not connect|connection to server|Connection refused|timeout expired/i.test(detail)) return 'Could not connect to PostgreSQL. Check that the database service is running and DATABASE_URL is correct.';
  if (/No space left|could not open output file/i.test(detail)) return 'Could not write the backup file. Check that the backup folder exists, is writable and has free space.';
  return 'PostgreSQL backup failed. Check pg_dump/pg_restore installation, database access and disk space.';
}
export async function manualBackup(actor: Actor) { assertOwner(actor); return backupNow(); }
export function prune(folder: string, keep: number) {
  const files = readdirSync(folder).filter(n=>/^titopos_\d+_scheduled\.dump$/.test(n)).sort();
  if (keep>0) for(const old of files.slice(0,-keep)) unlinkSync(join(folder,old));
}
/** Backup files in the folder, newest first. */
export async function listBackups(db: Db) {
  const folder = await getSetting(db,'backup_dir');
  if(!isDir(folder)) return [];
  return readdirSync(folder).filter(n=>/^titopos_\d+_\w+\.dump$/.test(n)).sort().reverse().map(name=>{
    const path=join(folder,name),stat=statSync(path);
    return {name,path,bytes:stat.size,madeAt:iso(stat.mtime),kind:/_(scheduled|manual|pre_restore)\.dump$/.exec(name)?.[1] as BackupKind|undefined};
  });
}
export async function lastGoodBackup(db: Db) { return lastOk(db); }
export async function backupStatus(db: Db): Promise<string|null> {
  if(!await getSetting(db,'backup_dir')) return 'PostgreSQL backups are not set up yet. The owner must choose a backup folder.';
  const last = await one<BackupLog>(db,'SELECT * FROM backup_log ORDER BY id DESC LIMIT 1');
  if(last&&!last.ok) return `The last backup failed: ${last.error}`;
  const good = await lastOk(db);
  return stale(good) ? `No backup in the last 24 hours (last one: ${good?fmt(good.finished_at):'never'}). The owner should back up now.` : null;
}
export async function due(db: Db) { return Boolean(await getSetting(db,'backup_dir'))&&stale(await lastOk(db)); }
export async function setBackupFolder(actor: Actor, text: string) {
  assertOwner(actor); const folder=text.trim();
  if(!isDir(folder)) throw new BackupError('Choose an existing backup folder.');
  const probe=join(folder,`.titopos_write_${Date.now()}`);
  try { writeFileSync(probe,'ok'); unlinkSync(probe); } catch { throw new BackupError('Cannot write to that backup folder.'); }
  await setSetting(getDb(),'backup_dir',folder); return backupNow();
}
export function startScheduler(everyMs=3600_000) {
  const g=globalThis as unknown as {__titoposBackupTimer?:NodeJS.Timeout};
  if(g.__titoposBackupTimer)return;
  const check=async()=>{try{if(await due(getDb()))await backupNow('scheduled');}catch{console.error('PostgreSQL backup check failed. Check database configuration.');}};
  void check(); g.__titoposBackupTimer=setInterval(check,everyMs);g.__titoposBackupTimer.unref?.();
}
