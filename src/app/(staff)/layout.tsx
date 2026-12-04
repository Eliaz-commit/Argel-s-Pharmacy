import { backupStatus } from "@/lib/backup";
import { getDb, getSetting } from "@/lib/db";
import { readFlash } from "@/lib/flash";
import { requireUser } from "@/lib/session";
import { AppShell } from "@/components/AppShell";
import { Toast } from "@/components/Toast";
export default async function StaffLayout({ children }: {
    children: React.ReactNode;
}) {
    const user = await requireUser();
    const db = getDb();
    return (<AppShell user={user} store={(await getSetting(db, "store_name", "Pharmacy"))} banner={(await backupStatus(db))}>
      {children}
      <Toast flash={await readFlash()}/>
    </AppShell>);
}
