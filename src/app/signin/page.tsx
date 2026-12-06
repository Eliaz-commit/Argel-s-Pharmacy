import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { userCount } from "@/lib/auth";
import { getDb, getSetting } from "@/lib/db";
import { readFlash } from "@/lib/flash";
import { first, safeNext, type Search } from "@/lib/form";
import { ClearOwnerCache } from "@/components/OwnerCache";
import { Toast } from "@/components/Toast";
import { SignInForm } from "./SignInForm";
export const metadata: Metadata = { title: "Sign in" };
export default async function SignInPage({ searchParams }: {
    searchParams: Search;
}) {
    await connection();
    const db = getDb();
    if ((await userCount(db)) === 0)
        redirect("/setup");
    const next = safeNext(first((await searchParams).next));
    return (<main className="grid min-h-dvh place-items-center p-4">
      <SignInForm store={(await getSetting(db, "store_name", "Pharmacy"))} next={next}/>
      <Toast flash={await readFlash()}/>
      <ClearOwnerCache />
    </main>);
}
