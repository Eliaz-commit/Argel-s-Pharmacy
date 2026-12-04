import type { Metadata } from "next";
import Link from "next/link";
import { PackageSearch, Plus, Search as SearchIcon } from "lucide-react";
import { getDb } from "@/lib/db";
import { first, type Search } from "@/lib/form";
import { searchItems } from "@/lib/items";
import { formatPesos } from "@/lib/money";
import { requireUser } from "@/lib/session";
import { Badge } from "@/components/Badge";
import { Button, LinkButton } from "@/components/Button";
import { PageHeader } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { Input } from "@/components/Input";
import { linkClass } from "@/components/styles";
import { Table } from "@/components/Table";
import { can } from '@/lib/permissions';
export const metadata: Metadata = { title: "Items" };
const LIMIT = 100;
export default async function ItemsPage({ searchParams }: {
    searchParams: Search;
}) {
    const user = await requireUser();
    const sp = await searchParams;
    const q = first(sp.q).trim();
    const showInactive = first(sp.inactive) === "1";
    const owner = can(user,'products_write');
    const rows = (await searchItems(getDb(), q, { activeOnly: !showInactive, limit: LIMIT }));
    const toggle = `/items?${new URLSearchParams({ ...(showInactive ? {} : { inactive: "1" }), q })}`;
    return (<>
      <PageHeader title="Items">
        <LinkButton href="/items/transfer">Import / Export</LinkButton>
        {owner && <LinkButton href="/items/new" kind="primary"><Plus aria-hidden className="size-5"/>Add item</LinkButton>}
      </PageHeader>

      <form className="mb-3 flex gap-2" role="search">
        {showInactive && <input type="hidden" name="inactive" value="1"/>}
        <Input name="q" defaultValue={q} placeholder="Search by name, generic name or barcode" aria-label="Search items" autoFocus/>
        <Button kind="secondary"><SearchIcon aria-hidden className="size-5"/><span className="max-sm:sr-only">Search</span></Button>
      </form>
      <p className="mb-4 text-body">
        {showInactive ? <>Showing all items, including ones no longer sold. <Link href={toggle} className={linkClass}>Hide them</Link></>
            : <Link href={toggle} className={linkClass}>Show items no longer sold</Link>}
        {rows.length >= LIMIT && <> · Showing the first {LIMIT}. Search to narrow the list.</>}
      </p>

      {rows.length === 0 ? (<EmptyState icon={PackageSearch} action={owner ? <LinkButton href="/items/new" kind="primary">Add item</LinkButton> : undefined}>
          No items found.
        </EmptyState>) : (<Table tall>
          <thead>
            <tr><th>Item</th><th>Generic</th><th>Barcode</th><th className="num">Price</th><th className="num">In stock</th></tr>
          </thead>
          <tbody>
            {rows.map((i) => (<tr key={i.id} className={i.active ? "" : "text-muted"}>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <Link href={`/items/${i.id}`} className={linkClass}>{i.brand_name} {i.strength_form}</Link>
                    {i.rx_required ? <Badge tone="rx">Rx</Badge> : null}
                    {!i.active && <Badge tone="neutral">Not sold</Badge>}
                    {i.reorder_level !== null && i.qty <= i.reorder_level && <Badge tone="low">Low</Badge>}
                  </div>
                </td>
                <td>{i.generic_name}</td>
                <td className="tabular-nums">{i.barcode}</td>
                <td className="num">{formatPesos(i.price_centavos)}</td>
                <td className="num">{i.qty} {i.unit}</td>
              </tr>))}
          </tbody>
        </Table>)}
    </>);
}
