import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/session';
import { getDb, one } from '@/lib/db';
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){
 const actor=await getCurrentUser();if(!actor)return new NextResponse('Sign in',{status:401});
 const id=Number((await params).id);
 if(actor.role!=='owner'&&actor.id!==id)return new NextResponse('Not allowed',{status:403});
 const row=await one<{avatar:Buffer|null}>(getDb(),'SELECT avatar FROM users WHERE id=?',id);
 if(!row?.avatar)return new NextResponse('No avatar',{status:404});
 return new NextResponse(new Uint8Array(row.avatar),{headers:{'Content-Type':'image/jpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
