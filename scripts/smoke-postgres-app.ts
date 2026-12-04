// Read-only HTTP verification against this local POS. Cookies and credentials are never printed.
import { listUsers,getUser } from '../src/lib/auth';
import { can,type Permission } from '../src/lib/permissions';
import { getDb, closeDb } from '../src/lib/db';
import { createHmac } from 'node:crypto';
import { getSecret } from '../src/lib/secret';
async function main(){
 try{
  const users=await listUsers(getDb(),true);
  for(const role of ['owner','cashier']){
   const user=users.find(u=>u.role===role);if(!user)throw new Error(`No active ${role} to verify.`);
   const account=(await getUser(getDb(),user.id))!;
   const body=`${user.id}.${Date.now()}.${account.session_version}`;
   const cookie=`titopos_session=${body}.${createHmac('sha256',getSecret()).update(body).digest('base64url')}`;
   for(const path of ['/','/alerts','/backup','/items','/items/transfer','/api/products/export?format=csv','/api/products/export?format=xlsx','/users','/users/new','/suppliers','/finance','/items/new','/count','/receive','/export/sales.csv']){
    const response=await fetch(`http://127.0.0.1:8000${path}`,{headers:{cookie},redirect:'manual',signal:AbortSignal.timeout(10000)});
    const gates:Record<string,Permission>={'/api/products/export?format=csv':'products_write','/api/products/export?format=xlsx':'products_write','/suppliers':'suppliers','/finance':'income_expense','/items/new':'products_write','/count':'inventory_count','/receive':'purchase_create'};
    const permission=gates[path];
    const restricted=role==='cashier'&&(['/users','/users/new','/backup'].includes(path)||!!permission&&!can(account,permission)||path==='/export/sales.csv'&&(!can(account,'daily_report')||!can(account,'report_turnover')));
    if(response.status!==(restricted?403:200))throw new Error(`${role} ${path}: unexpected status ${response.status}`);
    if(path.includes('format=')){
     const bytes=Buffer.from(await response.arrayBuffer());
     if(path.endsWith('xlsx')&&bytes.subarray(0,2).toString()!=='PK')throw new Error('Invalid Excel download.');
     if(path.endsWith('csv')&&!bytes.toString('utf8').includes('Product Name'))throw new Error('Invalid CSV download.');
    }else{
      const text=await response.text();
      if(path==='/users/new'&&!restricted&&!text.includes('Other details'))throw new Error('Staff profile form missing.');
    }
    console.log(`${role}: ${path} -> ${response.status}`);
   }
  }
  const anonymous=await fetch('http://127.0.0.1:8000/items',{redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(![302,303,307,308,401].includes(anonymous.status))throw new Error('Anonymous access was not refused.');
  console.log('Anonymous inventory access refused.');
 }finally{await closeDb();}
}
main().catch(e=>{console.error(e instanceof Error?e.message:'HTTP verification failed');process.exitCode=1;});
