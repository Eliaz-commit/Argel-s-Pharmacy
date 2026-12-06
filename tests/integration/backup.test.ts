import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { beforeEach, expect, it, vi } from 'vitest';
import { backupNow, backupStatus, due, explain, listBackups, manualBackup, prune, setBackupFolder } from '@/lib/backup';
import { run, setSetting } from '@/lib/db';
import { actor, makeOwner, makeUser, setupDb } from '../helpers';
const processMock=vi.hoisted(()=>({fail:false as false|Record<string,unknown>}));
vi.mock('node:child_process',()=>({execFile:vi.fn((command:string,args:string[],options:unknown,callback:(e:Error|null,stdout:string,stderr:string)=>void)=>{
  const file=args.indexOf('--file');if(file>=0)writeFileSync(args[file+1],'test dump');
  if(processMock.fail){callback(Object.assign(new Error('secret database connection details'),processMock.fail),'', '');return;}
  callback(null,'archive contents','');
})}));
const t=setupDb();let folder:string;
beforeEach(async()=>{folder=join(t.dir,'backup');mkdirSync(folder);await setSetting(t.db,'backup_dir',folder);vi.stubEnv('DATABASE_URL','postgresql://test:test@localhost/test');processMock.fail=false;});
it('creates pg_dump archives and records successful backups',async()=>{
  const owner=await actor(t.db,await makeOwner(t.db));
  expect((await manualBackup(owner)).ok).toBe(true);
  const call=vi.mocked(execFile).mock.calls.at(-2)!;
  expect(call[1]).toContain('--no-password');
  expect(JSON.stringify(call[1])).not.toContain('postgresql://');
  expect((call[2] as {env:NodeJS.ProcessEnv}).env.PGDATABASE).toBe('test');
  expect(readdirSync(folder)[0]).toMatch(/_manual\.dump$/);
  expect(await backupStatus(t.db)).toBeNull();expect(await due(t.db)).toBe(false);
});
it('logs failures without disclosing subprocess credentials',async()=>{
  processMock.fail={stderr:'connection to server failed: password authentication failed for user secret'};const result=await backupNow();expect(result.ok).toBe(false);
  expect(result.message).toContain('Could not connect');expect(result.message).not.toContain('secret');expect(await backupStatus(t.db)).toContain('failed');
  expect(readdirSync(folder)).toEqual([]); // the half-written file is removed
});
it('warns about stale, missing and legacy SQLite backups',async()=>{
  await backupNow();await run(t.db,"UPDATE backup_log SET finished_at=now()-interval '25 hours'");
  expect(await due(t.db)).toBe(true);expect(await backupStatus(t.db)).toContain('24 hours');
});
it('explains common failures in plain words',()=>{
  expect(explain({code:'ENOENT'})).toContain('PG_DUMP_PATH');
  expect(explain({code:1,stderr:'permission denied for table sales'})).toContain('cannot read every table');
  expect(explain({code:1,stderr:'could not open output file "x.dump": Permission denied'})).toContain('backup folder');
  expect(explain({killed:true})).toContain('5 minutes');
});
it('lists backup files newest first with type and size',async()=>{
  writeFileSync(join(folder,'titopos_100_scheduled.dump'),'a');writeFileSync(join(folder,'titopos_200_manual.dump'),'bb');
  writeFileSync(join(folder,'notes.txt'),'x');
  const files=await listBackups(t.db);
  expect(files.map(f=>[f.name,f.kind,f.bytes])).toEqual([['titopos_200_manual.dump','manual',2],['titopos_100_scheduled.dump','scheduled',1]]);
});
it('prunes scheduled archives while retaining manual backups',()=>{
  for(let n=0;n<5;n++)writeFileSync(join(folder,`titopos_${n}_scheduled.dump`),'archive');
  writeFileSync(join(folder,'titopos_1_manual.dump'),'archive');prune(folder,2);
  expect(readdirSync(folder)).toHaveLength(3);
});
it('allows only owners to back up or change the backup folder',async()=>{
  const cashier=await actor(t.db,await makeUser(t.db));
  await expect(manualBackup(cashier)).rejects.toThrow('Only the owner');
  await expect(setBackupFolder(cashier,folder)).rejects.toThrow('Only the owner');
});
