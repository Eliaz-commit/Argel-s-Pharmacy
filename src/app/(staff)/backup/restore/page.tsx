import type { Metadata } from "next";
import Link from "next/link";
import { listBackups } from "@/lib/backup";
import { getDb } from "@/lib/db";
import { requireOwner } from "@/lib/session";
import { fmt } from "@/lib/time";
import { Banner } from "@/components/Banner";
import { Card, PageHeader } from "@/components/Card";
import { linkClass } from "@/components/styles";
export const metadata: Metadata = { title: "Restore a backup" };
export default async function RestorePage() {
    await requireOwner();
    const files = (await listBackups(getDb())).map((f) => ({ name: f.name, time: fmt(f.madeAt) }));
    return (<div className="max-w-2xl">
      <PageHeader title="Restore a backup"/>
      <Banner tone="warn" className="mb-6">
        Restoring PostgreSQL requires a maintenance window with the POS stopped.
        Ask your support person to restore a verified backup into a recovery database, check the records, then reconnect the POS.
      </Banner>
      {files.length ? <Card><h2 className="mb-3 font-bold">Available PostgreSQL backups</h2><ul>{files.map(f => <li key={f.name} className="mb-3 break-all">{f.name} · {f.time}</li>)}</ul></Card> : (<Card>No PostgreSQL backups found in the backup folder. <Link href="/backup" className={linkClass}>Check the backup folder</Link>.</Card>)}
    </div>);
}
