import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
if(existsSync('.env.local'))throw new Error('.env.local already exists; refusing to replace credentials.');
const secret=()=>randomBytes(32).toString('hex');
const admin=secret(),app=secret();
mkdirSync('.local-postgres',{recursive:true});
writeFileSync('.local-postgres/install.options',[
 'mode=unattended','unattendedmodeui=none','serverport=5432',
 `superpassword=${admin}`,`servicepassword=${secret()}`,
 'enable-components=server,commandlinetools','disable-components=pgAdmin,stackbuilder',
].join('\n')+'\n',{flag:'wx'});
writeFileSync('.env.local',[
 `DATABASE_URL=postgresql://titopos_app:${app}@127.0.0.1:5432/titopos`,
 `DATABASE_ADMIN_URL=postgresql://postgres:${admin}@127.0.0.1:5432/titopos`,
 `TITOPOS_SESSION_SECRET=${secret()}`,
 'PG_DUMP_PATH="C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe"',
 'PG_RESTORE_PATH="C:\\Program Files\\PostgreSQL\\18\\bin\\pg_restore.exe"',
].join('\n')+'\n',{flag:'wx'});
console.log('Prepared private .env.local and installer options. Credentials were not printed.');
