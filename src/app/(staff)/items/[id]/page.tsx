import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardCheck, PackagePlus, Pencil } from "lucide-react";
import { activateItemAction, deactivateItemAction } from "@/lib/actions/items";
import { getDb, getSetting } from "@/lib/db";
import { getItem, label } from "@/lib/items";
import { formatPesos } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { itemBatches, itemHistory, lastCounted, TYPE_LABELS } from "@/lib/stock";
import { fmt, todayPh } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Button, LinkButton } from "@/components/Button";
import { Card, PageHeader, Stat } from "@/components/Card";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Expiry } from "@/components/Expiry";
import { linkClass } from "@/components/styles";
import { EmptyRow, Table } from "@/components/Table";
import { can } from '@/lib/permissions';
export const metadata = { title: "Item" };
export default async function ItemPage({ params }: {
    params: Promise<{
        id: string;
    }>;
}) {
    const user = await requireUser();
    const db = getDb();
    const item = (await getItem(db, Number((await params).id)));
    if (!item)
        notFound();
    const owner = user.role === "owner";
    const batches = (await itemBatches(db, item.id));
    const total = batches.reduce((n, b) => n + b.qty, 0);
    const history = (await itemHistory(db, item.id));
    const counted = (await lastCounted(db, item.id));
    const today = todayPh();
    const warnDays = Number((await getSetting(db, "expiry_warn_days", "90")));
    const name = label(item);
    return (<>
      <PageHeader title={<>{name} {item.rx_required ? <Badge tone="rx">Rx</Badge> : null} {!item.active && <Badge tone="neutral">Not sold</Badge>}</>} sub={<>{item.generic_name && `${item.generic_name} · `}{formatPesos(item.price_centavos)} per {item.unit || "unit"}{item.barcode && ` · Barcode ${item.barcode}`}</>}>
        {can(user,'inventory_count')&&<LinkButton href={`/count?item=${item.id}`}><ClipboardCheck aria-hidden className="size-5"/>Count this item</LinkButton>}
        {can(user,'purchase_create')&&<LinkButton href="/receive"><PackagePlus aria-hidden className="size-5"/>Receive</LinkButton>}
        {can(user,'products_write') && <LinkButton href={`/items/${item.id}/edit`}><Pencil aria-hidden className="size-5"/>Edit item</LinkButton>}
      </PageHeader>

      <Card className="mb-8 max-w-xl">
        <Stat label="In stock" strong>
          <span className="inline-flex items-center gap-2">
            {total} {item.unit}
            {item.reorder_level !== null && total <= item.reorder_level && <Badge tone="low">Low</Badge>}
          </span>
        </Stat>
        {item.reorder_level !== null && <Stat label="Reorder at">{item.reorder_level}</Stat>}
        <Stat label="Last counted">
          {counted ? <><strong className="text-ink">{counted.name}</strong>, {fmt(counted.at)}</>
            : <span className="text-muted">Not counted yet.</span>}
        </Stat>
      </Card>

      <h2 className="mb-3 text-xl font-bold">Batches</h2>
      <Table className="mb-8">
        <thead>
          <tr><th>Batch</th><th>Expiry</th><th className="num">Qty</th><th>Received by</th><th>Received</th>{owner && <th><span className="sr-only">Write off</span></th>}</tr>
        </thead>
        <tbody>
          {batches.map((b) => (<tr key={b.id} className={b.qty === 0 ? "text-muted" : ""}>
              <td className="font-medium">{b.lot_no}</td>
              <td><Expiry date={b.expiry_date} today={today} warnDays={warnDays}/></td>
              <td className="num">{b.qty}</td>
              <td><strong className="text-ink">{b.received_by_name}</strong></td>
              <td className="whitespace-nowrap">{fmt(b.received_at)}</td>
              {owner && <td className="text-right">{b.qty > 0 && <Link href={`/write-off?batch=${b.id}`} aria-label={`Write off batch ${b.lot_no}`} className={linkClass}>Write off</Link>}</td>}
            </tr>))}
          {batches.length === 0 && (<EmptyRow cols={owner ? 6 : 5}>No stock received yet. <Link href="/receive" className={linkClass}>Receive a delivery</Link>.</EmptyRow>)}
        </tbody>
      </Table>

      <h2 className="mb-3 text-xl font-bold">Stock history</h2>
      <Table tall className="mb-8">
        <thead>
          <tr><th>When</th><th>What</th><th>Batch</th><th className="num">Change</th><th>By</th><th>Reason / details</th></tr>
        </thead>
        <tbody>
          {history.map((m) => (<tr key={m.id}>
              <td className="whitespace-nowrap">{fmt(m.at)}</td>
              <td>{TYPE_LABELS[m.type]}</td>
              <td>{m.lot_no}</td>
              <td className={`num font-semibold ${m.qty > 0 ? "text-mint-ink" : m.qty < 0 ? "text-ink" : "text-muted"}`}>
                {m.qty > 0 ? `+${m.qty}` : m.qty}
              </td>
              <td><strong className="text-ink">{m.user_name}</strong></td>
              <td>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  {m.reason}
                  {m.counted_qty !== null && <span className="text-muted">counted {m.counted_qty}</span>}
                  {m.override_name && <Badge tone="expiring">Approved by {m.override_name}</Badge>}
                  {m.sale_id && <Link href={`/sales/${m.sale_id}`} className={linkClass}>Sale #{m.sale_id}</Link>}
                  {m.receipt_id && <Link href={`/receipts/${m.receipt_id}/correct`} className={linkClass}>Delivery #{m.receipt_id}</Link>}
                </div>
              </td>
            </tr>))}
          {history.length === 0 && <EmptyRow cols={6}>No stock changes yet.</EmptyRow>}
        </tbody>
      </Table>

      {can(user,'products_delete') && (item.active ? (<ConfirmDialog action={deactivateItemAction} hidden={{ id: item.id }} triggerLabel="Stop selling this item" title={`Stop selling ${name}?`} confirmLabel="Stop selling it" message="It will no longer appear on the sell screen. Its stock and sales history stay, and you can reactivate it later."/>) : (<form action={activateItemAction}>
          <input type="hidden" name="id" value={item.id}/>
          <Button kind="secondary">Sell this item again</Button>
        </form>))}
    </>);
}
