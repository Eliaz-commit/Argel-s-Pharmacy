import 'server-only';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { existsSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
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
    // Subprocess error strings can contain connection details. Keep those out of UI and logs.
    error = e instanceof BackupError ? e.message : 'PostgreSQL backup failed. Check pg_dump/pg_restore installation, database access and disk space.';
  }
  await run(db, 'INSERT INTO backup_log(started_at,finished_at,kind,path,ok,error) VALUES (?,?,?,?,?,?)', started, nowIso(), kind, path, error ? 0 : 1, error);
  if (error) return {ok:false,message:error};
  if (kind === 'scheduled') prune(folder, Number(await getSetting(db,'backup_keep','30')));
  return {ok:true,message:`Backed up to ${path}.`};
}
export async function manualBackup(actor: Actor) { assertOwner(actor); return backupNow(); }
export function prune(folder: string, keep: number) {
  const files = readdirSync(folder).filter(n=>/^titopos_\d+_scheduled\.dump$/.test(n)).sort();
  if (keep>0) for(const old of files.slice(0,-keep)) unlinkSync(join(folder,old));
}
export async function listBackups(db: Db) {
  const folder = await getSetting(db,'backup_dir');
  if(!isDir(folder)) return [];
  return readdirSync(folder).filter(n=>/^titopos_.*\.dump$/.test(n)).sort().reverse()
    .map(name=>({name,path:join(folder,name),madeAt:iso(statSync(join(folder,name)).mtime)}));
}
export async function findBackup(db: Db, name: string) { return (await listBackups(db)).find(b=>b.name===name); }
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
export async function restore(actor: Actor, path: string) {
  assertOwner(actor);
  if(!existsSync(path)) throw new BackupError('That backup is missing.');
  throw new BackupError('PostgreSQL restores require stopping the POS first. Follow docs/postgresql.md to restore into a separate database and verify it before switching DATABASE_URL.');
}
export function startScheduler(everyMs=3600_000) {
  const g=globalThis as unknown as {__titoposBackupTimer?:NodeJS.Timeout};
  if(g.__titoposBackupTimer)return;
  const check=async()=>{try{if(await due(getDb()))await backupNow('scheduled');}catch{console.error('PostgreSQL backup check failed. Check database configuration.');}};
  void check(); g.__titoposBackupTimer=setInterval(check,everyMs);g.__titoposBackupTimer.unref?.();
}
