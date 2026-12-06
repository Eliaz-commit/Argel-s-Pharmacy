import type { Viewport } from "next";
import { Cross } from "lucide-react";
import { backupStatus } from "@/lib/backup";
import { getDb, getSetting } from "@/lib/db";
import { readFlash } from "@/lib/flash";
import { requireUser } from "@/lib/session";
import { fmt, nowIso } from "@/lib/time";
import { RegisterServiceWorker } from "@/components/OwnerCache";
import { Toast } from "@/components/Toast";
import { OwnerTabs } from "./OwnerTabs";
export const viewport: Viewport = { themeColor: "#0f6cbd", viewportFit: "cover" };
/** The owner's phone pages: one column, an "As of" time, and a bottom tab bar. */
export default async function OwnerLayout({ children }: {
    children: React.ReactNode;
}) {
    const actor=await requireUser();
    const db = getDb();
    const banner = (await backupStatus(db));
    return (<div className="mx-auto min-h-dvh max-w-xl pb-28">
      <header className="flex items-center gap-2 border-b border-line bg-card px-4 py-3">
        <span className="grid size-8 place-items-center rounded-lg bg-brand text-white">
          <Cross aria-hidden className="size-4" fill="currentColor"/>
        </span>
        <span className="font-display font-bold text-ink">{(await getSetting(db, "store_name", "Pharmacy"))}</span>
      </header>
      {banner && (<div role="alert" className="bg-danger px-4 py-3 font-medium text-white">
          {banner} {actor.role==='owner'&&<a href="/backup" className="font-bold underline underline-offset-2">Fix backups</a>}
        </div>)}
      <p className="px-4 pt-3 text-sm text-body">
        As of {fmt(nowIso())}. Reports require a connection to the store PC so current access can be checked.
      </p>
      <main className="px-4 py-4">{children}</main>
      <OwnerTabs user={actor}/>
      <RegisterServiceWorker />
      <Toast flash={await readFlash()}/>
    </div>);
}
