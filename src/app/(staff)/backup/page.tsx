import type { Metadata } from "next";
import { HardDriveDownload } from "lucide-react";
import { backupHistory, backupStatus, lastGoodBackup, listBackups } from "@/lib/backup";
import { backupNowAction } from "@/lib/actions/backup";
import { getDb, getSetting } from "@/lib/db";
import { requireOwner } from "@/lib/session";
import { fmt } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Card, PageHeader, Stat } from "@/components/Card";
import { EmptyRow, Table } from "@/components/Table";
import { FolderForm } from "./FolderForm";
export const metadata: Metadata = { title: "Backups" };
const KINDS: Record<string, string> = { scheduled: "Daily (automatic)", manual: "Made by hand", pre_restore: "Before a restore" };
const size = (bytes: number) => bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
export default async function BackupPage() {
    await requireOwner();
    const db = getDb();
    const [folder, keep, problem, last, files, log] = await Promise.all([getSetting(db, "backup_dir", ""), getSetting(db, "backup_keep", "30"),
        backupStatus(db), lastGoodBackup(db), listBackups(db), backupHistory(db)]);
    return (<>
      <PageHeader title="Backups" sub="A backup is a copy of all items, stock, sales and staff. Keep it on a USB drive or a second disk.">
        <form action={backupNowAction}>
          <Button pendingText="Backing up…" disabled={!folder}><HardDriveDownload aria-hidden className="size-5"/>Back up now</Button>
        </form>
      </PageHeader>

      <div className="mb-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-2 text-xl font-bold">Status</h2>
          {problem ? <Banner tone="danger" className="mb-3">{problem}</Banner> : <Banner tone="ok" className="mb-3">Backups are up to date.</Banner>}
          <Stat label="Last good backup">{last ? fmt(last.finished_at) : "Never"}</Stat>
          <Stat label="Automatic backup">{folder ? `Once a day; the newest ${keep} daily copies are kept` : "Off until a folder is chosen"}</Stat>
          <Stat label="Backups in the folder">{files.length}</Stat>
        </Card>
        <Card>
          <h2 className="mb-2 text-xl font-bold">1. Choose where backups go</h2>
          <FolderForm folder={folder} keep={keep}/>
        </Card>
      </div>

      <h2 className="mb-1 text-xl font-bold">2. Your backups</h2>
      <p className="mb-3 text-body">Newest first. Each file is in the backup folder{folder ? <> <code className="break-all">{folder}</code></> : null}. Open a row to see how to restore it.</p>
      <div className="mb-8 grid gap-3">
        {files.map((f, i) => (<Card key={f.name} className="p-0">
            <details>
              <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                <strong className="tabular-nums">{fmt(f.madeAt)}</strong>
                <span>{KINDS[f.kind ?? ""] ?? "Backup"}</span>
                <span className="text-muted tabular-nums">{size(f.bytes)}</span>
                {i === 0 && <Badge tone="ok">Newest</Badge>}
                <span className="ml-auto text-brand underline underline-offset-2">How to restore</span>
              </summary>
              <div className="border-t border-line px-5 py-4">
                <p className="mb-2 break-all text-sm text-muted">File: {f.path}</p>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>Close the POS on every phone and tablet, then stop it on this PC (close the window running it, or restart the PC without signing in to the POS).</li>
                  <li>Open PowerShell in the POS folder on this PC and run:
                    <pre className="mt-2 overflow-x-auto rounded-xl bg-sunken p-3 text-sm select-all">pnpm db:restore &quot;{f.path}&quot;</pre>
                  </li>
                  <li>Start the POS again and check a few items and recent sales.</li>
                </ol>
                <p className="mt-3 text-sm text-body">Anything recorded after {fmt(f.madeAt)} will no longer show. The current data is kept as a separate copy, so a restore can be undone.</p>
              </div>
            </details>
          </Card>))}
        {!files.length && <Card>{folder ? "No backups in the folder yet. Press Back up now." : "Choose a backup folder first."}</Card>}
      </div>

      <h2 className="mb-3 text-xl font-bold">Backup history</h2>
      <Table>
        <thead><tr><th>When</th><th>Type</th><th>Result</th></tr></thead>
        <tbody>
          {log.map((b) => (<tr key={b.id}>
              <td className="whitespace-nowrap">{fmt(b.finished_at || b.started_at)}</td>
              <td className="whitespace-nowrap">{KINDS[b.kind] ?? b.kind}</td>
              <td>{b.ok ? <Badge tone="ok">Saved</Badge> : <><Badge tone="expired">Failed</Badge> {b.error}</>}</td>
            </tr>))}
          {log.length === 0 && <EmptyRow cols={3}>No backups yet.</EmptyRow>}
        </tbody>
      </Table>
    </>);
}
