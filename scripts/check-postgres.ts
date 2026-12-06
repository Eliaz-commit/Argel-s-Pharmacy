import pg from 'pg';
import { getDb, closeDb, one } from '../src/lib/db';
import { postgresToolEnv } from '../src/lib/postgres-tools';
async function main(){
 try{
  const db=getDb();
  const connection=await one(db,`SELECT current_user AS login, current_setting('server_version') AS version,
    current_setting('listen_addresses') AS listen_addresses,
    has_table_privilege(current_user,'products','DELETE') AS can_delete_products,
    has_column_privilege(current_user,'batches','on_hand','UPDATE') AS can_edit_stock_cache`);
  const counts=await one(db,`SELECT (SELECT count(*) FROM products) AS products,(SELECT count(*) FROM users) AS staff,
    (SELECT count(*) FROM categories) AS categories,(SELECT count(*) FROM sales) AS sales,(SELECT count(*) FROM batches) AS batches`);
  console.log(JSON.stringify({connection,counts},null,2));
  if(process.argv.includes('--verify-backup')){
    const {execFile}=await import('node:child_process');const {promisify}=await import('node:util');
    const {resolve}=await import('node:path');const execute=promisify(execFile);
    const path=resolve('.local-postgres','verification.dump');
    await execute(process.env.PG_DUMP_PATH||'pg_dump',['--no-password','--format=custom','--no-owner','--file',path],{env:postgresToolEnv(),windowsHide:true,timeout:30000});
    await execute(process.env.PG_RESTORE_PATH||'pg_restore',['--list',path],{windowsHide:true});
    console.log('pg_dump and pg_restore archive validation succeeded.');
  }
  if(process.argv.includes('--restrict-localhost')){
    if(!process.env.DATABASE_ADMIN_URL)throw new Error('Admin connection required.');
    const admin=new pg.Client({connectionString:process.env.DATABASE_ADMIN_URL});await admin.connect();
    try{await admin.query("ALTER SYSTEM SET listen_addresses='localhost'");console.log('PostgreSQL configured for localhost; restart its service to apply.');}
    finally{await admin.end();}
  }
 }finally{await closeDb();}
}
main().catch(e=>{console.error('PostgreSQL verification failed:',e instanceof Error&&'code'in e?String(e.code):'check server and backup tools');process.exitCode=1;});
