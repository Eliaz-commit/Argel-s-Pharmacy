import { all, one, run, tx, type Db, type Param } from '../../src/lib/db';
import { TABLES, type Snapshot } from './sqlite-source';
/** Fixed table list, parameterized values, preserved identities, one all-or-nothing transaction. */
export async function loadSnapshot(db:Db,snapshot:Snapshot){
 return tx(db,async()=>{
  for(const [,table]of TABLES){
    const n=await one<{n:number}>(db,`SELECT count(*) n FROM "${table}"`);
    if(table!=='setting'&&n!.n>0)throw new Error(`Target ${table} is not empty. Use a new database.`);
  }
  const counts:Record<string,number>={};
  for(const [,table]of TABLES){
    const columns=new Set((await all<{column_name:string}>(db,'SELECT column_name FROM information_schema.columns WHERE table_schema=? AND table_name=?','public',table)).map(c=>c.column_name));
    for(const row of snapshot[table]){
      if(table==='users'&&!row.login_code){row.login_code=String(row.id).padStart(4,'0');row.permissions=JSON.stringify(row.role==='cashier'?{purchase_create:true,inventory_count:true,products_write:true}:{});}
      const keys=Object.keys(row).filter(k=>columns.has(k)&&k!=='on_hand');
      const values=keys.map(k=>row[k] instanceof Uint8Array?Buffer.from(row[k] as Uint8Array):row[k]) as Param[];
      const suffix=table==='setting'?' ON CONFLICT(key) DO UPDATE SET value=excluded.value':'';
      await run(db,`INSERT INTO "${table}" (${keys.map(k=>`"${k}"`).join(',')}) VALUES (${keys.map(()=>'?').join(',')})${suffix}`,...values);
    }
    counts[table]=(await one<{n:number}>(db,`SELECT count(*) n FROM "${table}"`))!.n;
    if(table!=='setting'&&counts[table]!==snapshot[table].length)throw new Error(`Row count mismatch: ${table}`);
    if(table!=='setting')await db.exec(`SELECT setval(pg_get_serial_sequence('public.${table}','id'),COALESCE(MAX(id),1),MAX(id) IS NOT NULL) FROM "${table}"`);
  }
  for(const p of await all<{id:number;import_details:string}>(db,'SELECT id,import_details FROM products')){
    const name=JSON.parse(p.import_details)['Product Group'];
    if(name){const category=(await run(db,'INSERT INTO categories(name) VALUES (?) ON CONFLICT(name) DO UPDATE SET name=excluded.name',name)).id;
      await run(db,'UPDATE products SET category_id=? WHERE id=?',category,p.id);}
  }
  const mismatch=await one(db,`SELECT b.id FROM batches b LEFT JOIN stock_movement m ON m.batch_id=b.id GROUP BY b.id HAVING b.on_hand<>COALESCE(SUM(m.qty),0) LIMIT 1`);
  if(mismatch)throw new Error('Ledger reconciliation failed.');
  return counts;
 });
}
