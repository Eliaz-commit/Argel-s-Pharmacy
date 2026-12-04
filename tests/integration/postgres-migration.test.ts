import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { hashPin, signIn } from '@/lib/auth';
import { one, run } from '@/lib/db';
import { makeItem, setupDb } from '../helpers';
import { readSqliteSnapshot } from '../../scripts/migration/sqlite-source';
import { loadSnapshot } from '../../scripts/migration/load-snapshot';
const t=setupDb();
function source(negative=false){
 const path=join(t.dir,'legacy.db');const db=new DatabaseSync(path);
 try{
  db.exec(readFileSync('src/lib/migrations/001_init.sql','utf8'));
  db.exec(readFileSync('src/lib/migrations/002_product_import.sql','utf8'));
  const [hash,salt]=hashPin('1234');
  db.prepare("INSERT INTO user(id,name,role,pin_hash,pin_salt,created_at) VALUES(7,'Owner','owner',?,?,?)").run(hash,salt,'2026-12-04T00:00:00+00:00');
  db.prepare("INSERT INTO item(id,brand_name,barcode,price_centavos,updated_at,updated_by,import_details) VALUES(42,'Product','00001',1200,?,7,?)").run('2026-12-04T00:00:00+00:00','{"Product Group":"Medicines"}');
  if(negative)db.exec(`INSERT INTO stock_receipt(id,received_at,received_by) VALUES(1,'2026-12-04',7);
    INSERT INTO batch(id,item_id,lot_no,expiry_date,receipt_id) VALUES(1,42,'A','2099-01-01',1);
    INSERT INTO stock_movement(batch_id,type,qty,at,user_id) VALUES(1,'sale',-1,'2026-12-04',7);`);
 }finally{db.close();}return path;
}
it('migrates catalog/staff identities, PINs and categories without demo stock',async()=>{
 const path=source(true);
 expect(()=>readSqliteSnapshot(path)).toThrow('negative stock');
 const snapshot=readSqliteSnapshot(path,true);
 const counts=await loadSnapshot(t.db,snapshot);
 expect(counts.products).toBe(1);expect(counts.users).toBe(1);expect(counts.stock_movement).toBe(0);
 expect((await signIn(t.db,7,'1234')).name).toBe('Owner');
 expect(await one(t.db,'SELECT p.barcode,c.name FROM products p JOIN categories c ON c.id=p.category_id')).toEqual({barcode:'00001',name:'Medicines'});
 expect(await makeItem(t.db)).toBeGreaterThan(42);
});
it('refuses a nonempty target without changing existing rows',async()=>{
 const snapshot=readSqliteSnapshot(source(),true);await makeItem(t.db);
 await expect(loadSnapshot(t.db,snapshot)).rejects.toThrow('not empty');
 expect(await one(t.db,'SELECT count(*) n FROM users')).toEqual({n:0});
});
it('the database itself rejects negative stock and direct app-role cache edits',async()=>{
 const snapshot=readSqliteSnapshot(source(),true);await loadSnapshot(t.db,snapshot);
 const receipt=(await run(t.db,'INSERT INTO stock_receipt(received_at,received_by) VALUES(now(),7)')).id;
 const batch=(await run(t.db,"INSERT INTO batches(item_id,lot_no,expiry_date,receipt_id) VALUES(42,'A','2099-01-01',?)",receipt)).id;
 await expect(run(t.db,"INSERT INTO stock_movement(batch_id,type,qty,at,user_id) VALUES(?,'sale',-1,now(),7)",batch)).rejects.toThrow('on_hand');
 await t.db.exec(readFileSync('database/002_permissions.sql','utf8'));
 await t.db.exec('SET ROLE titopos_runtime');
 try{
  expect(await one(t.db,'SELECT count(*) n FROM products')).toEqual({n:1});
  await expect(run(t.db,'UPDATE batches SET on_hand=100 WHERE id=?',batch)).rejects.toThrow('permission denied');
  await expect(run(t.db,'DELETE FROM products')).rejects.toThrow('permission denied');
  await run(t.db,"INSERT INTO stock_movement(batch_id,type,qty,at,user_id) VALUES(?,'receive',5,now(),7)",batch);
  expect(await one(t.db,'SELECT on_hand FROM batches WHERE id=?',batch)).toEqual({on_hand:5});
 }finally{await t.db.exec('RESET ROLE');}
});
