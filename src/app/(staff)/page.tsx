import type { Metadata } from "next";
import Link from "next/link";
import { listUsers } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formatPesos } from "@/lib/money";
import { recentSales } from "@/lib/sales";
import { requireUser } from "@/lib/session";
import { fmtTime,todayPh } from "@/lib/time";
import { can } from '@/lib/permissions';
import { Badge } from "@/components/Badge";
import { SellScreen } from "@/components/sell/SellScreen";
import { linkClass } from "@/components/styles";
import { Table } from "@/components/Table";
export const metadata: Metadata = { title: "Sell" };
export default async function SellPage() {
    const user=await requireUser();
    const db = getDb();
    const owners = (await listUsers(db, true)).filter((u) => u.role === "owner").map((u) => ({ id: u.id, name: u.name }));
    const recent = (await recentSales(db,todayPh(),10,user));
    return (<>
      <h1 className="sr-only">Sell</h1>
      <SellScreen owners={owners} canDiscount={can(user,'sales_discount')}/>
      {recent.length > 0 && (<section className="mt-10">
          <h2 className="mb-3 text-xl font-bold">Today&apos;s latest sales</h2>
          <Table>
            <thead><tr><th>#</th><th>Time</th><th>Cashier</th><th>Items</th><th className="num">Total</th><th><span className="sr-only">Slip</span></th></tr></thead>
            <tbody>
              {recent.map((s) => (<tr key={s.id} className={s.voided_at ? "text-muted line-through decoration-muted/60" : ""}>
                  <td><Link href={`/sales/${s.id}`} className={linkClass}>{s.id}</Link></td>
                  <td className="whitespace-nowrap">{fmtTime(s.sold_at)}</td>
                  <td>{s.cashier}</td>
                  <td className="max-w-xs truncate">{s.items}</td>
                  <td className="num">{formatPesos(s.total_centavos)}</td>
                  <td className="text-right no-underline">
                    {s.voided_at ? <Badge tone="expired">Voided</Badge>
                    : <a href={`/sales/${s.id}/slip`} target="_blank" rel="noopener" className={linkClass}>Slip</a>}
                  </td>
                </tr>))}
            </tbody>
          </Table>
        </section>)}
    </>);
}
