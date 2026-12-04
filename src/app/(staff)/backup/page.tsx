import type { Metadata } from "next";
import { HardDriveDownload, History } from "lucide-react";
import { backupHistory } from "@/lib/backup";
import { backupNowAction } from "@/lib/actions/backup";
import { getDb, getSetting } from "@/lib/db";
import { requireOwner } from "@/lib/session";
import { fmt } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Button, LinkButton } from "@/components/Button";
import { Card, PageHeader } from "@/components/Card";
import { EmptyRow, Table } from "@/components/Table";
import { FolderForm } from "./FolderForm";
export const metadata: Metadata = { title: "Backups" };
const KINDS = { scheduled: "Daily", manual: "Back up now", pre_restore: "Before a restore" };
export default async function BackupPage() {
    await requireOwner();
    const db = getDb();
    const log = (await backupHistory(db));
    return (<>
      <PageHeader title="Backups">
        <form action={backupNowAction}>
          <Button pendingText="Backing up…"><HardDriveDownload aria-hidden className="size-5"/>Back up now</Button>
        </form>
        <LinkButton href="/backup/restore"><History aria-hidden className="size-5"/>Restore a backup…</LinkButton>
      </PageHeader>

      <Card className="mb-8 max-w-3xl">
        <p className="mb-4 text-body">
          Every day the system saves a copy of all sales, stock and items to the folder below. Use a USB drive or a second disk,
          not the same folder as the live data. A copy in a Google Drive or OneDrive folder also keeps it safe off-site.
        </p>
        <FolderForm folder={(await getSetting(db, "backup_dir", ""))} keep={(await getSetting(db, "backup_keep", "30"))}/>
      </Card>

      <h2 className="mb-3 text-xl font-bold">Recent backups</h2>
      <Table>
        <thead><tr><th>When</th><th>Type</th><th>Result</th></tr></thead>
        <tbody>
          {log.map((b) => (<tr key={b.id}>
              <td className="whitespace-nowrap">{fmt(b.finished_at || b.started_at)}</td>
              <td className="whitespace-nowrap">{KINDS[b.kind] ?? b.kind}</td>
              <td>
                {b.ok ? <><Badge tone="ok">Saved</Badge> <span className="break-all text-muted">{b.path}</span></>
                : <><Badge tone="expired">Failed</Badge> {b.error}</>}
              </td>
            </tr>))}
          {log.length === 0 && <EmptyRow cols={3}>No backups yet.</EmptyRow>}
        </tbody>
      </Table>
    </>);
}
