import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PackageOpen } from "lucide-react";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { getItem, label, searchItems } from "@/lib/items";
import { requireOwner } from "@/lib/session";
import { batchInfo, itemBatches } from "@/lib/stock";
import { fmtDate } from "@/lib/time";
import { PageHeader } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { ItemSearch } from "@/components/ItemSearch";
import { buttonClass } from "@/components/styles";
import { WriteOffForm } from "./WriteOffForm";
export const metadata: Metadata = { title: "Write off stock" };
export default async function WriteOffPage({ searchParams }: {
    searchParams: Search;
}) {
    await requireOwner();
    const db = getDb();
    const sp = await searchParams;
    const batchId = first(sp.batch);
    if (batchId) {
        const b = (await batchInfo(db, Number(batchId)));
        if (!b)
            notFound();
        return (<div className="max-w-xl">
        <PageHeader title="Write off stock"/>
        <WriteOffForm batch={{ id: b.id, label: label(b), lot: b.lot_no, qty: b.qty, expiry: b.expiry_date && fmtDate(b.expiry_date) }}/>
      </div>);
    }
    const itemId = first(sp.item);
    if (itemId) {
        const item = (await getItem(db, Number(itemId)));
        if (!item)
            notFound();
        const batches = (await itemBatches(db, item.id)).filter((b) => b.qty > 0);
        return (<div className="max-w-2xl">
        <PageHeader title="Write off stock" sub={`${label(item)}: pick the batch`}/>
        {batches.length === 0 ? <EmptyState icon={PackageOpen}>This item has no stock to write off.</EmptyState> : (<ul className="flex flex-col gap-2">
            {batches.map((b) => (<li key={b.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card">
                <span>
                  <strong className="text-ink">Batch {b.lot_no}</strong>
                  {b.expiry_date && <span className="text-body"> · exp. {fmtDate(b.expiry_date)}</span>}
                  <span className="text-body tabular-nums"> · {b.qty} in stock</span>
                </span>
                <Link href={`/write-off?batch=${b.id}`} aria-label={`Write off batch ${b.lot_no}`} className={buttonClass("secondary")}>Write off</Link>
              </li>))}
          </ul>)}
      </div>);
    }
    const q = first(sp.q).trim();
    return (<>
      <PageHeader title="Write off stock" sub="Expired, damaged or recalled stock. Find the item first."/>
      <ItemSearch base="/write-off" q={q} results={q ? (await searchItems(db, q)) : []} placeholder="Scan or type the item to write off"/>
    </>);
}
