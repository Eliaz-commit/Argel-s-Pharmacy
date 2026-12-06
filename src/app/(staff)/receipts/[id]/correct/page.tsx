import Link from "next/link";
import { notFound } from "next/navigation";
import { PackagePlus } from "lucide-react";
import { getDb } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { getReceipt, receiptLines } from "@/lib/stock";
import { fmt, fmtDate } from "@/lib/time";
import { LinkButton } from "@/components/Button";
import { PageHeader } from "@/components/Card";
import { linkClass } from "@/components/styles";
import { Table } from "@/components/Table";
import { CorrectForm } from "./CorrectForm";
import { can } from '@/lib/permissions';
import { forbidden } from 'next/navigation';
export const generateMetadata = async ({ params }: {
    params: Promise<{
        id: string;
    }>;
}) => ({ title: `Delivery #${(await params).id}` });
export default async function CorrectReceiptPage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    const user=await requireUser();
    if(!can(user,'purchase_create'))forbidden();
    const db = getDb();
    const receipt = (await getReceipt(db, Number((await params).id)));
    if (!receipt)
        notFound();
    if(user.role!=='owner'&&!can(user,'purchase_full')&&receipt.received_by!==user.id)forbidden();
    const lines = (await receiptLines(db, receipt.id));
    return (<>
      <PageHeader title={`Delivery #${receipt.id}`} sub={<>Received by <strong className="text-ink">{receipt.received_by_name}</strong> on {fmt(receipt.received_at)}
          {receipt.supplier && ` · Supplier: ${receipt.supplier}`}{receipt.note && ` · ${receipt.note}`}</>}>
        <LinkButton href="/receive" kind="primary"><PackagePlus aria-hidden className="size-5"/>Receive another delivery</LinkButton>
      </PageHeader>
      <Table>
        <thead>
          <tr><th>Item</th><th>Batch</th><th>Expiry</th><th className="num">Received</th><th className="num">Now counts as</th><th>Correct the quantity</th></tr>
        </thead>
        <tbody>
          {lines.map((l) => (<tr key={l.id}>
              <td><Link href={`/items/${l.item_id}`} className={linkClass}>{l.brand_name} {l.strength_form}</Link></td>
              <td>{l.lot_no}</td>
              <td className="whitespace-nowrap">{l.expiry_date ? fmtDate(l.expiry_date) : ""}</td>
              <td className="num">{l.received_qty}</td>
              <td className="num font-semibold text-ink">{l.current_qty}</td>
              <td>{can(user,'purchase_full')?<CorrectForm receiptId={receipt.id} movementId={l.id} name={`${l.brand_name} batch ${l.lot_no}`}/>:<span className="text-muted">Full purchase authority required to correct</span>}</td>
            </tr>))}
        </tbody>
      </Table>
    </>);
}
