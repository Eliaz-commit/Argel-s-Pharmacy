import { beforeEach,afterEach,expect,it,vi } from 'vitest';
import { actor,makeOwner,setupDb } from '../helpers';
import { saveStaff } from '@/lib/staff';
import { getUser } from '@/lib/auth';
import { getCurrentUser,requirePermission,signSession,SESSION_COOKIE } from '@/lib/session';
import { saveStaffAction } from '@/lib/actions/users';
import { countAction,correctAction } from '@/lib/actions/stock';
import { GET as avatar } from '@/app/api/staff/[id]/avatar/route';
import { run } from '@/lib/db';
const jar=vi.hoisted(()=>({value:''}));
vi.mock('next/headers',()=>({cookies:async()=>({get:(name:string)=>name==='titopos_session'&&jar.value?{value:jar.value}:undefined}),headers:async()=>new Headers()}));
vi.mock('next/navigation',()=>({forbidden:()=>{throw new Error('403 forbidden');},redirect:()=>{throw new Error('redirect signin');}}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));
const t=setupDb(),key='a'.repeat(64);
beforeEach(()=>{vi.stubEnv('TITOPOS_SESSION_SECRET',key);jar.value='';});afterEach(()=>vi.unstubAllEnvs());
const profile={name:'Boundary staff',login_code:'0020',password:'long-password',role:'cashier' as const,active:true,permissions:{},details:{}};

it('refreshes permissions from PostgreSQL on every protected request',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,profile);jar.value=signSession(id,Date.now(),key);
 await expect(requirePermission('daily_report')).rejects.toThrow('403');
 await saveStaff(t.db,owner,{...profile,id,password:'',permissions:{daily_report:true}});
 expect((await requirePermission('daily_report')).id).toBe(id);
 await saveStaff(t.db,owner,{...profile,id,password:''});
 await expect(requirePermission('daily_report')).rejects.toThrow('403');
});
it('rejects old signed sessions after a reset or deactivation, including after reactivation',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,profile);jar.value=signSession(id,Date.now(),key);
 expect((await getCurrentUser())?.id).toBe(id);
 await saveStaff(t.db,owner,{...profile,id,password:'replacement-password'});expect(await getCurrentUser()).toBeNull();
 jar.value=signSession(id,Date.now(),key,(await getUser(t.db,id))!.session_version);expect((await getCurrentUser())?.id).toBe(id);
 await saveStaff(t.db,owner,{...profile,id,password:'',active:false});expect(await getCurrentUser()).toBeNull();
 await saveStaff(t.db,owner,{...profile,id,password:''});expect(await getCurrentUser()).toBeNull();
});
it('denies forged staff-management and stock actions before reading client values',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,profile);jar.value=signSession(id,Date.now(),key);
 const form=new FormData();form.set('role','owner');form.set('permissions','{"daily_report":true}');
 await expect(saveStaffAction(null,form)).rejects.toThrow('403');
 await expect(countAction(null,form)).rejects.toThrow('403');
 await expect(correctAction(null,form)).rejects.toThrow('403');
 expect((await getUser(t.db,id))!.role).toBe('cashier');
});
it('keeps avatars private to the owner and the staff member themself',async()=>{
 const owner=await actor(t.db,await makeOwner(t.db));const id=await saveStaff(t.db,owner,profile);
 await run(t.db,'UPDATE users SET avatar=? WHERE id=?',Buffer.from([255,216,255,217]),owner.id);
 const request=new Request('http://localhost/api/staff/1/avatar'),params={params:Promise.resolve({id:String(owner.id)})};
 expect((await avatar(request,params)).status).toBe(401);
 jar.value=signSession(id,Date.now(),key);expect((await avatar(request,params)).status).toBe(403);
 jar.value=signSession(owner.id,Date.now(),key);const response=await avatar(request,params);expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');
 expect(SESSION_COOKIE).toBe('titopos_session');
});
