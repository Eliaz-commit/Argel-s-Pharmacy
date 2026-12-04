"use client";
import { useActionState } from "react";
import { saveItemAction } from "@/lib/actions/items";
import { Banner } from "./Banner";
import { Button, LinkButton } from "./Button";
import { Field } from "./Field";
import { Checkbox, Input } from "./Input";
/** Add or edit an item. `initial` holds the item's current values as text (empty for a new item). */
export function ItemForm({ id, initial }: {
    id?: number;
    initial: Record<string, string>;
}) {
    const [state, action] = useActionState(saveItemAction, null);
    const v = state?.values ?? initial;
    return (<form action={action} className="flex flex-col gap-5">
      {id && <input type="hidden" name="id" value={id}/>}
      {id && <input type="hidden" name="version" value={v.version}/>}
      <Banner messages={state?.errors}/>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="brand_name" label="Item name (brand)">
          <Input name="brand_name" defaultValue={v.brand_name} placeholder="Biogesic" required autoComplete="off"/>
        </Field>
        <Field id="generic_name" label="Generic name">
          <Input name="generic_name" defaultValue={v.generic_name} placeholder="Paracetamol" autoComplete="off"/>
        </Field>
        <Field id="strength_form" label="Strength and form">
          <Input name="strength_form" defaultValue={v.strength_form} placeholder="500 mg tablet" autoComplete="off"/>
        </Field>
        <Field id="unit" label="Sold per">
          <Input name="unit" defaultValue={v.unit} placeholder="tablet, bottle, box" autoComplete="off"/>
        </Field>
        <Field id="price" label="Price">
          <Input peso name="price" defaultValue={v.price} placeholder="5.00" required/>
        </Field>
        <Field id="reorder_level" label="Reorder when stock is at or below" hint="Optional">
          <Input name="reorder_level" defaultValue={v.reorder_level} inputMode="numeric" autoComplete="off"/>
        </Field>
        <Field id="barcode" label="Barcode" hint="Optional: scan it here">
          <Input name="barcode" defaultValue={v.barcode} autoComplete="off"/>
        </Field>
      </div>
      <div className="flex flex-col">
        <Checkbox name="rx_required" value="1" defaultChecked={v.rx_required === "1"} label="Needs a prescription"/>
        <Checkbox name="has_expiry" value="1" defaultChecked={v.has_expiry === "1"} label="Has an expiry date"/>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button pendingText="Saving…">Save</Button>
        <LinkButton href={id ? `/items/${id}` : "/items"}>Cancel</LinkButton>
      </div>
    </form>);
}
