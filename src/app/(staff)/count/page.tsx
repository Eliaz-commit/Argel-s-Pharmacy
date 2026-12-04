import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { getItem, label, searchItems } from "@/lib/items";
import { requirePermission } from "@/lib/session";
import { COUNT_REASONS, itemBatches, lastCounted } from "@/lib/stock";
import { fmt, fmtDate } from "@/lib/time";
import { Card, PageHeader } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { ItemSearch } from "@/components/ItemSearch";
import { linkClass } from "@/components/styles";
import { PackageOpen } from "lucide-react";
import { CountForm } from "./CountForm";
export const metadata: Metadata = { title: "Count stock" };
export default async function CountPage({ searchParams }: {
    searchParams: Search;
}) {
    await requirePermission('inventory_count');
    const db = getDb();
    const sp = await searchParams;
    const itemId = first(sp.item);
    if (!itemId) {
        const q = first(sp.q).trim();
        return (<>
        <PageHeader title="Count stock"/>
        <ItemSearch base="/count" q={q} results={q ? (await searchItems(db, q)) : []} placeholder="Scan or type the item to count"/>
      </>);
    }
    const item = (await getItem(db, Number(itemId)));
    if (!item)
        notFound();
    const counted = (await lastCounted(db, item.id));
    const batches = (await itemBatches(db, item.id));
    return (<div className="max-w-3xl">
      <PageHeader title="Count stock"/>
      <Card className="mb-6">
        <h2 className="text-xl font-bold">{label(item)}</h2>
        <p className="mt-1 text-body">
          {counted ? <>Last counted by <strong className="text-ink">{counted.name}</strong>, {fmt(counted.at)}</>
            : <span className="text-muted">Not counted yet.</span>}
          {" · "}<Link href="/count" className={linkClass}>Count another item</Link>
        </p>
      </Card>
      <p className="mb-4 text-body">
        Count what is on the shelf for each batch and enter the number. If it is different from the system, pick a reason.
      </p>
      {batches.length === 0 ? (<EmptyState icon={PackageOpen}>No batches received for this item yet.</EmptyState>) : (<div className="flex flex-col gap-4">
          {batches.map((b) => (<CountForm key={b.id} itemId={item.id} batchId={b.id} reasons={COUNT_REASONS} heading={<>Batch {b.lot_no}{b.expiry_date && <span className="font-normal text-body"> · exp. {fmtDate(b.expiry_date)}</span>}</>} system={b.qty} receivedBy={b.received_by_name}/>))}
        </div>)}
    </div>);
}
