import type { Metadata } from "next";
import Link from "next/link";
import { getDb, getSetting } from "@/lib/db";
import { expiryLists, lowStock, type ExpiryRow } from "@/lib/reports";
import { requireUser } from "@/lib/session";
import { fmtDate } from "@/lib/time";
import { Badge, type Tone } from "@/components/Badge";
import { PageHeader } from "@/components/Card";
import { linkClass } from "@/components/styles";
import { EmptyRow, Table } from "@/components/Table";
export const metadata: Metadata = { title: "Alerts" };
function Heading({ children, count, tone }: {
    children: React.ReactNode;
    count: number;
    tone: Tone;
}) {
    return <h2 className="mt-8 mb-3 flex items-center gap-2 text-xl font-bold first:mt-0">{children} <Badge tone={count ? tone : "ok"}>{count}</Badge></h2>;
}
function BatchTable({ rows, expired, owner }: {
    rows: ExpiryRow[];
    expired: boolean;
    owner: boolean;
}) {
    return (<Table>
      <thead>
        <tr><th>Item</th><th>Batch</th><th>Expiry</th><th className="num">{expired ? "Days ago" : "Days left"}</th><th className="num">Qty</th>{owner && <th><span className="sr-only">Write off</span></th>}</tr>
      </thead>
      <tbody>
        {rows.map((r) => (<tr key={r.id}>
            <td><Link href={`/items/${r.item_id}`} className={linkClass}>{r.brand_name} {r.strength_form}</Link></td>
            <td>{r.lot_no}</td>
            <td className="whitespace-nowrap">{fmtDate(r.expiry_date)}</td>
            <td className="num">{expired ? -r.days_left : r.days_left}</td>
            <td className="num">{r.qty}</td>
            {owner && <td className="text-right"><Link href={`/write-off?batch=${r.id}`} aria-label={`Write off ${r.brand_name} batch ${r.lot_no}`} className={linkClass}>Write off</Link></td>}
          </tr>))}
        {rows.length === 0 && <EmptyRow cols={owner ? 6 : 5}>None.</EmptyRow>}
      </tbody>
    </Table>);
}
export default async function AlertsPage() {
    const user = await requireUser();
    const db = getDb();
    const owner = user.role === "owner";
    const { expired, expiring } = (await expiryLists(db));
    const low = (await lowStock(db));
    return (<>
      <PageHeader title="Alerts"/>
      <Heading count={expired.length} tone="expired">Expired: do not sell</Heading>
      <BatchTable rows={expired} expired owner={owner}/>
      <Heading count={expiring.length} tone="expiring">Expiring within {(await getSetting(db, "expiry_warn_days", "90"))} days</Heading>
      <BatchTable rows={expiring} expired={false} owner={owner}/>
      <Heading count={low.length} tone="low">Low stock</Heading>
      <p className="-mt-1 mb-3 text-body">Items you have received before whose stock is at or below their reorder level. Items never received are not listed.</p>
      <Table>
        <thead><tr><th>Item</th><th className="num">In stock</th><th className="num">Reorder at</th></tr></thead>
        <tbody>
          {low.map((i) => (<tr key={i.id}>
              <td><Link href={`/items/${i.id}`} className={linkClass}>{i.brand_name} {i.strength_form}</Link></td>
              <td className="num">{i.qty}</td>
              <td className="num">{i.reorder_level}</td>
            </tr>))}
          {low.length === 0 && <EmptyRow cols={3}>None.</EmptyRow>}
        </tbody>
      </Table>
    </>);
}
