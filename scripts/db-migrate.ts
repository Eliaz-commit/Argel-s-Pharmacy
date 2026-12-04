import { readFileSync } from 'node:fs';
import pg from 'pg';
async function main() {
  const url=process.env.DATABASE_ADMIN_URL;
  if(!url)throw new Error('Set DATABASE_ADMIN_URL in .env.local to the schema owner connection string.');
  const db=new pg.Client({connectionString:url});await db.connect();
  try{
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(748822)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    for(const name of ['001_schema.sql','002_permissions.sql','003_backup_permissions.sql','004_staff_rbac.sql','005_cash_categories.sql']){
      if((await db.query('SELECT 1 FROM schema_migrations WHERE version=$1',[name])).rowCount)continue;
      await db.query(readFileSync(`database/${name}`,'utf8'));
      await db.query('INSERT INTO schema_migrations(version) VALUES($1)',[name]);
      console.log(`Applied ${name}`);
    }
    await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}finally{await db.end();}
}
main().catch(()=>{console.error('PostgreSQL migration failed. Check the admin connection, privileges and server logs.');process.exitCode=1;});
