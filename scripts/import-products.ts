import { readFileSync } from 'node:fs';
import { readProducts, importProducts } from '../src/lib/product-transfer';
import { getDb, closeDb, one } from '../src/lib/db';
import { backupNow } from '../src/lib/backup';
import type { Actor } from '../src/lib/auth';
async function main(){
  const [file,id,flag]=process.argv.slice(2);
  if(!file||!/^\d+$/.test(id??'')||flag&&flag!=='--apply')throw new Error('Usage: pnpm db:import-products <file.xlsx|csv> <owner-id> [--apply]');
  try{
    const actor=await one<Actor>(getDb(),"SELECT id,name,role FROM users WHERE id=? AND active=1 AND role='owner'",Number(id));
    if(!actor)throw new Error('Choose an active owner ID.');
    const rows=await readProducts(readFileSync(file),file);
    if(flag==='--apply'){
      const backup=await backupNow();if(!backup.ok)throw new Error(backup.message);
    }
    console.log(JSON.stringify(await importProducts(getDb(),actor,rows,'catalog',flag!=='--apply'),null,2));
  }finally{await closeDb();}
}
main().catch(()=>{console.error('Product import failed. Check the file, owner ID, database and backup configuration.');process.exitCode=1;});
