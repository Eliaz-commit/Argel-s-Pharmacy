import pg from 'pg';
import { execFileSync } from 'node:child_process';
async function main(){
 const admin=process.env.DATABASE_ADMIN_URL,app=process.env.DATABASE_URL;
 if(!admin||!app)throw new Error('Configure both PostgreSQL URLs first.');
 const adminUrl=new URL(admin),appUrl=new URL(app);
 if(!['127.0.0.1','localhost'].includes(adminUrl.hostname)||appUrl.pathname!=='/titopos'||appUrl.username!=='titopos_app')
  throw new Error('This provisioning command only supports local titopos/titopos_app.');
 adminUrl.pathname='/postgres';
 const db=new pg.Client({connectionString:adminUrl.toString(),connectionTimeoutMillis:5000});await db.connect();
 try{
  if(!(await db.query("SELECT 1 FROM pg_roles WHERE rolname='titopos_app'")).rowCount){
   const sql=await db.query("SELECT format('CREATE ROLE titopos_app LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS PASSWORD %L', $1::text) AS sql",[decodeURIComponent(appUrl.password)]);
   await db.query(sql.rows[0].sql);
  }
  if(!(await db.query("SELECT 1 FROM pg_database WHERE datname='titopos'")).rowCount)await db.query('CREATE DATABASE titopos');
 }finally{await db.end();}
 execFileSync(process.execPath,['--env-file-if-exists=.env.local','--conditions=react-server','--import','tsx','scripts/db-migrate.ts'],{stdio:'inherit',windowsHide:true});
 const target=new pg.Client({connectionString:admin,connectionTimeoutMillis:5000});await target.connect();
 try{
  await target.query('GRANT titopos_runtime TO titopos_app');
  await target.query('REVOKE CONNECT ON DATABASE titopos FROM PUBLIC');
  await target.query('GRANT CONNECT ON DATABASE titopos TO titopos_runtime');
 }finally{await target.end();}
 const runtime=new pg.Client({connectionString:app,connectionTimeoutMillis:5000});await runtime.connect();
 try{await runtime.query('SELECT count(*) FROM products');}finally{await runtime.end();}
 console.log('Local PostgreSQL schema and restricted runtime login are ready.');
}
main().catch(()=>{console.error('Local PostgreSQL provisioning failed. Check the Windows service and private connection settings.');process.exitCode=1;});
