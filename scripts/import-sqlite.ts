import { readSqliteSnapshot } from './migration/sqlite-source';
import { loadSnapshot } from './migration/load-snapshot';
import { closeDb, getDb } from '../src/lib/db';
async function main(){
 const [path,...flags]=process.argv.slice(2);
 if(!path||flags.some(f=>!['--apply','--catalog-only'].includes(f)))throw new Error('Usage: pnpm db:import-sqlite <existing-titopos.db> [--catalog-only] [--apply]');
 const snapshot=readSqliteSnapshot(path,flags.includes('--catalog-only'));
 const counts=Object.fromEntries(Object.entries(snapshot).map(([name,rows])=>[name,rows.length]));
 if(!flags.includes('--apply')){console.log(JSON.stringify({preview:true,counts},null,2));return;}
 if(!process.env.DATABASE_ADMIN_URL)throw new Error('Configure DATABASE_ADMIN_URL for the empty target database.');
 process.env.DATABASE_URL=process.env.DATABASE_ADMIN_URL;
 try{console.log(JSON.stringify({migrated:true,counts:await loadSnapshot(getDb(),snapshot)},null,2));}
 finally{await closeDb();}
}
main().catch(e=>{console.error(e instanceof Error && !('code'in e)?e.message:'Migration failed; target transaction was rolled back. Check PostgreSQL logs.');process.exitCode=1;});
