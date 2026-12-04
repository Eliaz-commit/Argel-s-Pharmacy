import type { Metadata } from "next";
import { Search as SearchIcon } from "lucide-react";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { ownerStock } from "@/lib/reports";
import { requireOwner } from "@/lib/session";
import { fmt, fmtDate, todayPh } from "@/lib/time";
import { Badge } from "@/components/Badge";
import { Card, Stat } from "@/components/Card";
import { Input } from "@/components/Input";
import { buttonClass, linkClass } from "@/components/styles";
export const metadata: Metadata = { title: "Stock" };
export default async function OwnerStockPage({ searchParams }: {
    searchParams: Search;
}) {
    const actor = await requireOwner();
    const q = first((await searchParams).q).trim();
    const rows = (await ownerStock(getDb(), actor, q));
    const today = todayPh();
    return (<>
      <h1 className="text-2xl font-bold">Stock</h1>
      <form className="my-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search items" aria-label="Search items"/>
        <button className={buttonClass("secondary", "px-3")} aria-label="Search"><SearchIcon aria-hidden className="size-5"/></button>
      </form>
      {rows.length === 0 && <Card className="text-body">No items found.</Card>}
      <div className="flex flex-col gap-4">
        {rows.map(({ item, batches, lastCount }) => (<Card key={item.id} className="py-3">
            <h2 className="py-2 text-lg font-bold"><a href={`/items/${item.id}`} className={linkClass}>{item.brand_name} {item.strength_form}</a></h2>
            <Stat label="In stock" strong>
              <span className="inline-flex items-center gap-2">
                {item.qty}
                {item.reorder_level !== null && item.qty <= item.reorder_level && <Badge tone="low">Low</Badge>}
              </span>
            </Stat>
            <Stat label="Last counted">
              {lastCount ? <>{lastCount.name}, {fmt(lastCount.at)}</> : <span className="text-muted">never</span>}
            </Stat>
            {batches.map((b) => (<Stat key={b.id} label={<span>
                  Batch {b.lot_no}
                  {b.expiry_date && <> · exp. {fmtDate(b.expiry_date)} {b.expiry_date < today && <Badge tone="expired">Expired</Badge>}</>}
                  <span className="block text-sm text-muted">Received by {b.received_by_name}, {fmt(b.received_at)}</span>
                </span>}>
                <strong className="text-ink">{b.qty}</strong>
              </Stat>))}
          </Card>))}
      </div>
    </>);
}
