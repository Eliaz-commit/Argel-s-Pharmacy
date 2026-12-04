"use client";
import { ShieldCheck } from "lucide-react";
import { Field } from "../Field";
import { Input } from "../Input";
import { Select } from "../Select";
export type OverrideInput = {
    ownerId: string;
    pin: string;
    reason: string;
};
/** The owner approves selling expired stock by typing their PIN here. Stock cannot become negative. */
export function OverridePanel({ owners, value, onChange }: {
    owners: {
        id: number;
        name: string;
    }[];
    value: OverrideInput;
    onChange: (v: OverrideInput) => void;
}) {
    return (<div className="flex flex-col gap-3 rounded-xl border border-warn/30 bg-warn-soft p-4">
      <p className="flex items-center gap-2 font-semibold text-warn">
        <ShieldCheck aria-hidden className="size-5"/>
        Owner approval
      </p>
      <Field id="ov-owner" label="Owner">
        <Select value={value.ownerId} onChange={(e) => onChange({ ...value, ownerId: e.target.value })}>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </Field>
      <Field id="ov-pin" label="Owner's password or existing PIN"><Input id="ov-pin" name="ov-pin" type="password" maxLength={128} autoComplete="off" value={value.pin} onChange={e=>onChange({...value,pin:e.target.value})}/></Field>
      <Field id="ov-reason" label="Reason">
        <Input value={value.reason} onChange={(e) => onChange({ ...value, reason: e.target.value })} autoComplete="off"/>
      </Field>
    </div>);
}
