"use client";
import { Minus, Plus, ShoppingBasket, X } from "lucide-react";
import { formatPesos } from "@/lib/money";
import { Badge } from "../Badge";
export type Line = {
    id: number;
    name: string;
    price_centavos: number;
    available: number;
    rx: boolean;
    unit: string;
    qty: number;
};
const step = "grid size-12 place-items-center rounded-xl border border-line bg-card text-ink hover:bg-sunken";
/** The items in the sale, with steppers. Quantity can be typed too. */
export function Cart({ lines, setQty, remove }: {
    lines: Line[];
    setQty: (id: number, qty: number) => void;
    remove: (id: number) => void;
}) {
    if (!lines.length)
        return (<div className="flex flex-col items-center gap-2 py-8 text-center text-muted">
        <ShoppingBasket aria-hidden className="size-10" strokeWidth={1.5}/>
        No items yet.
      </div>);
    return (<ul className="divide-y divide-line">
      {lines.map((l) => (<li key={l.id} className="py-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">
                {l.name} {l.rx && <Badge tone="rx">Rx</Badge>}
              </p>
              <p className="text-sm text-muted tabular-nums">{formatPesos(l.price_centavos)} each</p>
              {l.qty > l.available && <p className="text-sm font-medium text-warn">Only {Math.max(l.available, 0)} in stock</p>}
            </div>
            <button type="button" onClick={() => remove(l.id)} aria-label={`Remove ${l.name}`} className="-mt-1 -mr-2 grid size-12 shrink-0 place-items-center rounded-xl text-muted hover:bg-danger-soft hover:text-danger">
              <X aria-hidden className="size-5"/>
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button type="button" className={step} onClick={() => setQty(l.id, l.qty - 1)} disabled={l.qty <= 1} aria-label={`One less ${l.name}`}>
                <Minus aria-hidden className="size-5"/>
              </button>
              <input inputMode="numeric" aria-label={`Quantity of ${l.name}`} value={l.qty} onChange={(e) => setQty(l.id, Number(e.target.value.replace(/\D/g, "")) || 0)} onBlur={() => l.qty < 1 && setQty(l.id, 1)} className="h-12 w-16 rounded-xl border border-line text-center text-lg font-semibold text-ink tabular-nums"/>
              <button type="button" className={step} onClick={() => setQty(l.id, l.qty + 1)} aria-label={`One more ${l.name}`}>
                <Plus aria-hidden className="size-5"/>
              </button>
            </div>
            <span className="text-lg font-bold text-ink tabular-nums">{formatPesos(l.qty * l.price_centavos)}</span>
          </div>
        </li>))}
    </ul>);
}
