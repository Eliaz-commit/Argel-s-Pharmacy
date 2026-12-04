"use client";
import { useActionState } from "react";
import { countAction } from "@/lib/actions/stock";
import { Banner } from "@/components/Banner";
import { Button } from "@/components/Button";
import { Field } from "@/components/Field";
import { Input } from "@/components/Input";
import { Select } from "@/components/Select";
type Props = {
    itemId: number;
    batchId: number;
    heading: React.ReactNode;
    system: number;
    receivedBy: string;
    reasons: string[];
};
export function CountForm({ itemId, batchId, heading, system, receivedBy, reasons }: Props) {
    const [state, action] = useActionState(countAction, null);
    const v = state?.values ?? {};
    const id = (k: string) => `${k}-${batchId}`;
    return (<form action={action} className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-5 shadow-card">
      <input type="hidden" name="item" value={itemId}/>
      <input type="hidden" name="batch" value={batchId}/>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">{heading}</h3>
        <p className="text-body">System says <strong className="text-ink tabular-nums">{system}</strong>
          <span className="text-muted"> (received by {receivedBy})</span></p>
      </div>
      <Banner messages={state?.errors}/>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id={id("counted")} label="Counted">
          <Input name="counted" inputMode="numeric" defaultValue={v.counted} required autoComplete="off" className="tabular-nums"/>
        </Field>
        <Field id={id("reason")} label="Reason if different">
          <Select name="reason" defaultValue={v.reason ?? ""}>
            <option value="">(only needed if different)</option>
            {reasons.map((r) => <option key={r}>{r}</option>)}
          </Select>
        </Field>
        <Field id={id("note")} label="Note" hint="Optional">
          <Input name="note" defaultValue={v.note} autoComplete="off"/>
        </Field>
      </div>
      <div><Button pendingText="Saving…">Save count</Button></div>
    </form>);
}
