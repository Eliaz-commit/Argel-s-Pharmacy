"use client";
import { Plus } from "lucide-react";
import { useActionState, useState } from "react";
import { receiveAction } from "@/lib/actions/stock";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
import { Select } from "@/components/Select";
import { buttonClass, inputClass } from "@/components/styles";
type Row = {
    item: string;
    lot: string;
    expiry: string;
    qty: string;
    cost: string;
};
const blank = (): Row => ({ item: "", lot: "", expiry: "", qty: "", cost: "" });
const MAX_ROWS = 30;
/** One line per batch. Item: type part of the name and pick it from the list. */
export function ReceiveForm({ choices, suppliers }: {
    choices: string[];
    suppliers: string[];
}) {
    const [state, action] = useActionState(receiveAction, null);
    const [rows, setRows] = useState<Row[]>(() => Array.from({ length: 5 }, blank));
    const [supplier, setSupplier] = useState("");
    const [note, setNote] = useState("");
    const warned = Boolean(state?.warnings?.length);
    const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
    const cell = `${inputClass} min-w-0`;
    return (<form action={action} className="flex flex-col gap-5">
      {warned && <input type="hidden" name="confirm_past" value="1"/>}
      <Banner messages={state?.errors}/>
      <Banner tone="warn" messages={state?.warnings}/>

      <div className="grid gap-4 rounded-2xl border border-line bg-card p-5 shadow-card sm:grid-cols-2">
        <Field id="supplier" label="Supplier" hint={suppliers.length ? "Optional. Missing one? Ask someone with Suppliers access to add it." : "No suppliers yet. Add them on the Suppliers page to pick one here."}>
          <Select name="supplier" value={supplier} onChange={(e) => setSupplier(e.target.value)}>
            <option value="">Not recorded</option>
            {suppliers.map((s) => <option key={s}>{s}</option>)}
          </Select>
        </Field>
        <Field id="note" label="Note" hint="Optional, e.g. invoice number">
          <Input name="note" value={note} onChange={(e) => setNote(e.target.value)} autoComplete="off"/>
        </Field>
      </div>

      <div className="rounded-2xl border border-line bg-card p-5 shadow-card">
        <p className="mb-4 text-body">
          One line per batch. Type part of the item name and pick it from the list. Leave unused lines empty.
        </p>
        <datalist id="item-list">{choices.map((c) => <option key={c} value={c}/>)}</datalist>
        <div className="hidden grid-cols-[minmax(14rem,3fr)_repeat(4,minmax(7rem,1fr))] gap-2 pb-2 text-sm font-semibold text-body lg:grid">
          <span>Item</span><span>Batch / lot no.</span><span>Expiry date</span><span>Quantity</span><span>Cost each (optional)</span>
        </div>
        <ol className="flex flex-col gap-4 lg:gap-2">
          {rows.map((r, i) => (<li key={i} className="grid grid-cols-2 gap-2 border-b border-line pb-4 last:border-0 lg:grid-cols-[minmax(14rem,3fr)_repeat(4,minmax(7rem,1fr))] lg:border-0 lg:pb-0">
              <input name="item" list="item-list" value={r.item} onChange={(e) => set(i, "item", e.target.value)} aria-label={`Item, line ${i + 1}`} placeholder={`Line ${i + 1}: item`} autoComplete="off" className={`${cell} col-span-2 lg:col-span-1`}/>
              <input name="lot" value={r.lot} onChange={(e) => set(i, "lot", e.target.value)} aria-label={`Lot number, line ${i + 1}`} placeholder="Lot no." autoComplete="off" className={cell}/>
              <input name="expiry" type="date" value={r.expiry} onChange={(e) => set(i, "expiry", e.target.value)} aria-label={`Expiry date, line ${i + 1}`} className={cell}/>
              <input name="qty" inputMode="numeric" value={r.qty} onChange={(e) => set(i, "qty", e.target.value)} aria-label={`Quantity, line ${i + 1}`} placeholder="Qty" autoComplete="off" className={`${cell} tabular-nums`}/>
              <input name="cost" inputMode="decimal" value={r.cost} onChange={(e) => set(i, "cost", e.target.value)} aria-label={`Cost each, line ${i + 1}`} placeholder="₱ cost" autoComplete="off" className={`${cell} tabular-nums`}/>
            </li>))}
        </ol>
        {rows.length < MAX_ROWS && (<button type="button" onClick={() => setRows((rs) => [...rs, blank()])} className={buttonClass("ghost", "mt-3")}>
            <Plus aria-hidden className="size-5"/>Add line
          </button>)}
      </div>

      <div>
        <Button className="min-h-14 px-8 text-lg" pendingText="Saving…">{warned ? "Save anyway" : "Save delivery"}</Button>
      </div>
    </form>);
}
