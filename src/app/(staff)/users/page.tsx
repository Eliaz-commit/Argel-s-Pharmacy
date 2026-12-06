import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { listStaff } from "@/lib/staff";
import { getDb } from "@/lib/db";
import { requireOwner } from "@/lib/session";
import { Badge } from "@/components/Badge";
import { LinkButton } from "@/components/Button";
import { PageHeader } from "@/components/Card";
import { linkClass } from "@/components/styles";
import { Table } from "@/components/Table";
export const metadata: Metadata = { title: "Staff" };
export default async function UsersPage() {
    await requireOwner();
    const users = await listStaff(getDb());
    return (<>
      <PageHeader title="Staff">
        <LinkButton href="/users/new" kind="primary"><UserPlus aria-hidden className="size-5"/>Add staff member</LinkButton>
      </PageHeader>
      <Table>
        <thead><tr><th>Name</th><th>Login code</th><th>Role</th><th>Status</th><th><span className="sr-only">Edit</span></th></tr></thead>
        <tbody>
          {users.map((u) => (<tr key={u.id}>
              <td className="font-medium text-ink">{u.name}</td>
              <td className="tabular-nums">{u.login_code}{!u.has_password&&<span className="block text-sm text-muted">Uses existing PIN</span>}</td>
              <td>{u.role === "owner" ? "Owner" : "Staff"}</td>
              <td>{u.active ? <Badge tone="ok">Active</Badge> : <Badge tone="neutral">Inactive</Badge>}</td>
              <td className="text-right"><Link href={`/users/${u.id}/edit`} className={linkClass}>Edit</Link></td>
            </tr>))}
        </tbody>
      </Table>
    </>);
}
