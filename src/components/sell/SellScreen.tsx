"use client";
import { PackageX, ScanBarcode } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { completeSaleAction } from "@/lib/actions/sell";
import type { LookupRow } from "@/lib/items";
import { formatPesos, parsePesos } from "@/lib/money";
import { Badge } from "../Badge";
import { Banner } from "../Banner";
import { Checkbox, Input } from "../Input";
import { buttonClass, inputClass } from "../styles";
import { Cart, type Line } from "./Cart";
import { OverridePanel, type OverrideInput } from "./OverridePanel";
import { SuccessPanel } from "./SuccessPanel";
const UNREACHABLE = "Could not reach the till. Check that the counter PC is on, then try again. The sale was not saved.";
function cashValue(text: string) {
    try {
        return parsePesos(text);
    }
    catch {
        return null;
    }
}
/** Scan or search, build the sale, take cash, complete. The server re-checks everything. */
export function SellScreen({ owners,canDiscount=false }: {
    canDiscount?:boolean;
    owners: {
        id: number;
        name: string;
    }[];
}) {
    const [q, setQ] = useState("");
    const [results, setResults] = useState<LookupRow[] | null>(null);
    const [cart, setCart] = useState<Line[]>([]);
    const [cash, setCash] = useState("");
    const [discount,setDiscount]=useState('');
    const [rx, setRx] = useState(false);
    const [override, setOverride] = useState<OverrideInput | null>(null);
    const [errors, setErrors] = useState<string[]>([]);
    const [saved, setSaved] = useState<{
        saleId: number;
        change: string;
    } | null>(null);
    const [pending, startTransition] = useTransition();
    const router = useRouter();
    const search = useRef<HTMLInputElement>(null);
    const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
    const inflight = useRef<AbortController>(undefined);
    useEffect(() => () => clearTimeout(timer.current), []);
    async function lookup(text: string): Promise<LookupRow[] | null> {
        inflight.current?.abort();
        const ctl = new AbortController();
        inflight.current = ctl;
        try {
            const r = await fetch(`/sell/lookup?q=${encodeURIComponent(text)}`, { signal: ctl.signal });
            if (r.status === 401)
                router.push("/signin");
            return r.ok ? await r.json() : [];
        }
        catch {
            return null; // replaced by a newer search, or the PC is unreachable
        }
    }
    function onType(text: string) {
        setQ(text);
        clearTimeout(timer.current);
        const t = text.trim();
        if (!t) {
            inflight.current?.abort();
            setResults(null);
            return;
        }
        timer.current = setTimeout(async () => {
            const rows = await lookup(t);
            if (rows)
                setResults(rows);
        }, 150);
    }
    // A scanner types the barcode then Enter: add it at once (also when only one item matches).
    async function onEnter() {
        clearTimeout(timer.current);
        const t = q.trim();
        if (!t)
            return;
        const rows = await lookup(t);
        if (!rows)
            return;
        if (rows.length && (rows[0].barcode_match || rows.length === 1))
            add(rows[0]);
        else
            setResults(rows);
    }
    function add(r: LookupRow) {
        setSaved(null);
        setErrors([]);
        setCart((c) => (c.some((l) => l.id === r.id)
            ? c.map((l) => (l.id === r.id ? { ...l, qty: l.qty + 1 } : l))
            : [...c, { id: r.id, name: r.name, price_centavos: r.price_centavos, available: r.available, rx: r.rx, unit: r.unit, qty: 1 }]));
        setQ("");
        setResults(null);
        search.current?.focus();
    }
    const setQty = (id: number, qty: number) => setCart((c) => c.map((l) => (l.id === id ? { ...l, qty: Math.max(qty, 0) } : l)));
    const remove = (id: number) => setCart((c) => c.filter((l) => l.id !== id));
    function reset() {
        setCart([]);
        setCash("");
        setDiscount('');
        setRx(false);
        setOverride(null);
        setErrors([]);
        search.current?.focus();
    }
    const subtotal = cart.reduce((n, l) => n + l.qty * l.price_centavos, 0);
    const total=subtotal-(canDiscount?(cashValue(discount)||0):0);
    const cashCentavos = cash.trim() ? cashValue(cash) : null;
    const hasRx = cart.some((l) => l.rx);
    function complete() {
        setErrors([]);
        startTransition(async () => {
            try {
                const r = await completeSaleAction({
                    lines: cart.map((l) => ({ itemId: l.id, qty: l.qty })), cash, rxConfirmed: hasRx && rx,
                    discount:canDiscount?discount||'0':'0',
                    override: override && { ownerId: Number(override.ownerId), pin: override.pin, reason: override.reason },
                });
                if (!r.ok) {
                    setErrors(r.errors);
                    if (r.needsOverride)
                        setOverride((o) => ({ ownerId: o?.ownerId ?? String(owners[0]?.id ?? ""), pin: "", reason: o?.reason ?? "" }));
                    return;
                }
                reset();
                setSaved({ saleId: r.saleId, change: r.change });
            }
            catch {
                setErrors([UNREACHABLE]);
            }
        });
    }
    return (<div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_26rem]">
      <section aria-label="Find items">
        <label htmlFor="search" className="mb-2 block font-semibold text-ink">Scan a barcode or type an item name</label>
        <div className="relative">
          <ScanBarcode aria-hidden className="pointer-events-none absolute inset-y-0 left-4 my-auto size-6 text-body"/>
          <input id="search" ref={search} autoFocus autoComplete="off" placeholder="e.g. biogesic or paracetamol" value={q} onChange={(e) => onType(e.target.value)} onKeyDown={async (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                void (await onEnter());
            }
        }} className={`${inputClass} min-h-14 pl-13 text-lg`}/>
        </div>

        <div aria-live="polite" className="mt-4">
          {results === null ? (<p className="flex items-center gap-2 text-body">
              Results appear here as you type. A scanned barcode goes straight into the sale.
            </p>) : results.length === 0 ? (<div className="flex items-center gap-3 rounded-2xl border border-dashed border-line bg-card p-5 text-body">
              <PackageX aria-hidden className="size-6 shrink-0 text-muted"/>
              No item found. Check the spelling, or ask the owner to add it.
            </div>) : (<ul className="grid gap-3 sm:grid-cols-2">
              {results.map((r) => (<li key={r.id}>
                  <button type="button" onClick={() => add(r)} className="flex h-full min-h-20 w-full flex-col gap-2 rounded-2xl border border-line bg-card p-4 text-left shadow-card hover:border-brand hover:bg-brand-soft">
                    <span className="flex flex-wrap items-center gap-2 font-semibold text-ink">{r.name} {r.rx && <Badge tone="rx">Rx</Badge>}</span>
                    {r.generic && <span className="text-sm text-muted">{r.generic}</span>}
                    <span className="mt-auto flex items-center justify-between gap-2">
                      {r.available > 0
                    ? <Badge tone="ok">{r.available} in stock</Badge>
                    : <Badge tone="expired">Out of stock</Badge>}
                      <span className="text-lg font-bold text-ink tabular-nums">{r.price}</span>
                    </span>
                  </button>
                </li>))}
            </ul>)}
        </div>
      </section>

      <form aria-label="Current sale" onSubmit={(e) => { e.preventDefault(); complete(); }} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-card lg:sticky lg:top-6">
        {saved && !cart.length ? (<SuccessPanel saleId={saved.saleId} change={saved.change} onNew={() => { setSaved(null); search.current?.focus(); }}/>) : (<>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Current sale</h2>
              {cart.length > 0 && (<button type="button" className={buttonClass("ghost", "-mr-2")} onClick={() => confirm("Clear this sale?") && reset()}>Clear</button>)}
            </div>
            <Cart lines={cart} setQty={setQty} remove={remove}/>
            {canDiscount&&<label className="grid gap-1 font-medium">Sales discount (₱)<Input peso aria-label="Sales discount" value={discount} onChange={e=>setDiscount(e.target.value)}/><span className="text-sm font-normal text-muted">Subtotal: {formatPesos(subtotal)}. Discount must be less than this amount.</span></label>}
            <div className="border-t border-line pt-4">
              <p className="text-body">Total</p>
              <p className="font-display text-[40px] leading-tight font-bold text-ink tabular-nums">{formatPesos(total)}</p>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="cash" className="font-medium text-ink">Cash received</label>
              <Input peso id="cash" value={cash} onChange={(e) => setCash(e.target.value)} className="min-h-14 text-xl"/>
              <p aria-live="polite" className="min-h-9 font-display text-[28px] leading-tight font-bold tabular-nums">
                {cashCentavos !== null && cart.length > 0 && (cashCentavos >= total
                ? <span className="text-mint">Change: {formatPesos(cashCentavos - total)}</span>
                : <span className="text-danger">{formatPesos(total - cashCentavos)} short</span>)}
              </p>
            </div>
            {hasRx && (<Checkbox checked={rx} onChange={(e) => setRx(e.target.checked)} label="I checked the prescription" className="rounded-xl border border-rx/30 bg-rx-soft px-4"/>)}
            {override && <OverridePanel owners={owners} value={override} onChange={setOverride}/>}
            <Banner messages={errors}/>
            <button disabled={!cart.length || pending} className={buttonClass("primary", "min-h-14 w-full text-lg")}>
              {pending ? "Saving…" : "Complete sale"}
            </button>
          </>)}
      </form>
    </div>);
}
