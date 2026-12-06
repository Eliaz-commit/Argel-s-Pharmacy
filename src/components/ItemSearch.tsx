import Link from "next/link";
import { ChevronRight, Search as SearchIcon } from "lucide-react";
import type { ItemWithStock } from "@/lib/items";
import { Button } from "./Button";
import { Input } from "./Input";
/** Find an item, then go to `${base}?item=<id>` (used by Count and Write-off). */
export function ItemSearch({ base, q, results, placeholder }: {
    base: string;
    q: string;
    results: ItemWithStock[];
    placeholder: string;
}) {
    return (<div className="max-w-2xl">
      <form className="flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} autoFocus autoComplete="off"/>
        <Button kind="secondary"><SearchIcon aria-hidden className="size-5"/>Find</Button>
      </form>
      {q && results.length === 0 && <p className="mt-4 text-body">No item found.</p>}
      <ul className="mt-4 flex flex-col gap-2">
        {results.map((r) => (<li key={r.id}>
            <Link href={`${base}?item=${r.id}`} className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-line bg-card px-4 py-3 shadow-card hover:border-brand hover:bg-brand-soft">
              <span className="font-semibold text-ink">{r.brand_name} {r.strength_form}</span>
              <span className="flex items-center gap-2 whitespace-nowrap text-body tabular-nums">
                {r.qty} in stock <ChevronRight aria-hidden className="size-5"/>
              </span>
            </Link>
          </li>))}
      </ul>
    </div>);
}
