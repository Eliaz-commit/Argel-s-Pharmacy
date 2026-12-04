"use client";
import { useActionState, useState } from "react";
import { writeOffAction } from "@/lib/actions/stock";
import { Banner } from "@/components/Banner";
import { LinkButton } from "@/components/Button";
import { ConfirmButton } from "@/components/ConfirmDialog";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
type Batch = {
    id: number;
    label: string;
    lot: string;
    qty: number;
    expiry: string | null;
};
/** Quantity and reason, checked here first, then a dialog that says exactly what will be written off. */
export function WriteOffForm({ batch }: {
    batch: Batch;
}) {
    const [state, action] = useActionState(writeOffAction, null);
    const [qty, setQty] = useState(String(batch.qty));
    const [reason, setReason] = useState("");
    const [problem, setProblem] = useState<string | null>(null);
    function check() {
        const p = !/^\s*\d+\s*$/.test(qty) || Number(qty) <= 0 ? "The quantity must be a whole number above 0."
            : !reason.trim() ? "Please give a reason, for example: expired." : null;
        setProblem(p);
        return !p;
    }
    return (<form action={action} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-card">
      <input type="hidden" name="batch" value={batch.id}/>
      <p className="text-body">
        <strong className="text-ink">{batch.label}</strong> · batch <strong className="text-ink">{batch.lot}</strong>
        {batch.expiry && ` · expiry ${batch.expiry}`} · <strong className="text-ink tabular-nums">{batch.qty}</strong> in stock
      </p>
      <Banner messages={problem ? [problem] : undefined}/>
      <Field id="qty" label="How many to write off">
        <Input name="qty" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} required autoComplete="off" className="tabular-nums"/>
      </Field>
      <Field id="reason" label="Reason">
        <Input name="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Expired, damaged, recalled…" required autoComplete="off"/>
      </Field>
      <div className="flex flex-wrap gap-3 pt-2">
        <ConfirmButton triggerLabel="Continue" title="Write off this stock?" confirmLabel="Write off" beforeOpen={check} errors={state?.errors} message={`${qty.trim()} of ${batch.label} batch ${batch.lot} will be removed from stock as written off, with your name and the reason. It stays in the item's history.`}/>
        <LinkButton href="/alerts">Cancel</LinkButton>
      </div>
    </form>);
}
