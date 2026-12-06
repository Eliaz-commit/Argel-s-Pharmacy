import { DatabaseSync } from 'node:sqlite';
export const TABLES = [
  ['user','users'],['item','products'],['stock_receipt','stock_receipt'],['batch','batches'],
  ['sale','sales'],['sale_line','sale_lines'],['stock_movement','stock_movement'],['backup_log','backup_log'],['setting','setting'],
] as const;
export type Snapshot = Record<string, Record<string, unknown>[]>;
export function readSqliteSnapshot(path:string, catalogOnly=false):Snapshot {
  const db=new DatabaseSync(path,{readOnly:true});
  try{
    db.exec('BEGIN');
    if(db.prepare('PRAGMA quick_check').get()?.quick_check!=='ok')throw new Error('SQLite integrity check failed.');
    const negative=db.prepare(`SELECT batch_id FROM (SELECT batch_id,SUM(qty) OVER(PARTITION BY batch_id ORDER BY id) balance FROM stock_movement) WHERE balance<0 LIMIT 1`).get();
    if(negative&&!catalogOnly)throw new Error('Legacy ledger has negative stock history. Use --catalog-only for products and staff, or resolve the history first.');
    const snapshot:Snapshot={};
    for(const [source,target]of TABLES)snapshot[target]=catalogOnly&&!['user','item','setting'].includes(source)?[]:db.prepare(`SELECT * FROM "${source}" ${source==='setting'?'ORDER BY key':'ORDER BY id'}`).all();
    if(catalogOnly)snapshot.setting=snapshot.setting.filter(row=>['store_name','expiry_warn_days','backup_keep'].includes(String(row.key)));
    db.exec('COMMIT');return snapshot;
  }finally{db.close();}
}
