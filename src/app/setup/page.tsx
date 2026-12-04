import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { userCount } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { SetupForm } from "./SetupForm";
export const metadata: Metadata = { title: "First-time setup" };
export default async function SetupPage() {
    await connection();
    if ((await userCount(getDb())) > 0)
        redirect("/signin");
    return (<main className="grid min-h-dvh place-items-center p-4">
      <SetupForm />
    </main>);
}
