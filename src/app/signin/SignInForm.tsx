'use client';
import { Cross } from 'lucide-react';
import { useActionState } from 'react';
import { signInAction } from '@/lib/actions/auth';
import { Banner } from '@/components/Banner';
import { Button } from '@/components/Button';
import { Field } from '@/components/Field';
import { Input } from '@/components/Input';
export function SignInForm({store,next}:{store:string;next:string}){
 const [state,action]=useActionState(signInAction,null);
 return <div className="w-full max-w-md rounded-3xl border border-line bg-card p-6 shadow-card sm:p-8">
  <div className="mb-6 flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-brand text-white"><Cross aria-hidden className="size-6" fill="currentColor"/></span><div><h1 className="text-2xl font-bold">{store}</h1><p className="text-muted">Sign in with your login code</p></div></div>
  <form action={action} className="grid gap-4"><input type="hidden" name="next" value={next}/><Banner messages={state?.errors}/>
   <Field id="login_code" label="Login code"><Input id="login_code" name="login_code" defaultValue={state?.values?.login_code??''} required maxLength={32} autoComplete="username" autoFocus placeholder="e.g. 0001"/></Field>
   <Field id="password" label="Password" hint="Existing accounts can use their current PIN until the owner sets a password."><Input id="password" name="password" type="password" maxLength={128} autoComplete="current-password" required/></Field>
   <Button className="min-h-14 text-lg" pendingText="Signing in…">Sign in</Button>
  </form>
 </div>;
}
