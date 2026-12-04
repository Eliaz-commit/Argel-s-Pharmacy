"use client";
import { useActionState } from "react";
import { setupAction } from "@/lib/actions/auth";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
export function SetupForm() {
    const [state, action] = useActionState(setupAction, null);
    const v = state?.values ?? {};
    return (<form action={action} className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-line bg-card p-6 shadow-card sm:p-8">
      <div>
        <h1 className="text-2xl font-bold">Welcome! Let&apos;s set up the store</h1>
        <p className="mt-1 text-muted">This is done once. You will be the owner, with access to everything.</p>
      </div>
      <Banner messages={state?.errors}/>
      <Field id="store_name" label="Store name" hint="Printed on sales slips">
        <Input name="store_name" defaultValue={v.store_name} required autoFocus/>
      </Field>
      <Field id="name" label="Your name">
        <Input name="name" defaultValue={v.name} required autoComplete="off"/>
      </Field>
      <Field id="login_code" label="Login code"><Input id="login_code" name="login_code" defaultValue={v.login_code??'0001'} maxLength={32} pattern="[A-Za-z0-9_\-]{1,32}" required/></Field>
      <Field id="password" label="Choose a password" hint="At least 5 characters">
        <Input id="password" name="password" type="password" minLength={5} maxLength={128} required autoComplete="new-password"/>
      </Field>
      <Field id="password2" label="Type the password again">
        <Input id="password2" name="password2" type="password" minLength={5} maxLength={128} required autoComplete="new-password"/>
      </Field>
      <Button className="mt-2 min-h-14 text-lg" pendingText="Creating…">Create owner account</Button>
    </form>);
}
