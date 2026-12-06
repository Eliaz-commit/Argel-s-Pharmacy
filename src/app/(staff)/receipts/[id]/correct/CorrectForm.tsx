"use client";
import { useActionState } from "react";
import { correctAction } from "@/lib/actions/stock";
import { Button } from "@/components/Button";
import { inputClass } from "@/components/styles";
export function CorrectForm({ receiptId, movementId, name }: {
    receiptId: number;
    movementId: number;
    name: string;
}) {
    const [state, action] = useActionState(correctAction, null);
    return (<form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="receipt_id" value={receiptId}/>
      <input type="hidden" name="movement_id" value={movementId}/>
      <div className="flex flex-wrap gap-2">
        <input name="qty" inputMode="numeric" placeholder="Right quantity" aria-label={`Right quantity for ${name}`} required autoComplete="off" className={`${inputClass} w-36 tabular-nums`}/>
        <input name="reason" placeholder="Why?" aria-label={`Reason for ${name}`} required autoComplete="off" className={`${inputClass} w-40 flex-1`}/>
        <Button kind="secondary" pendingText="Saving…">Correct</Button>
      </div>
      {state?.errors?.map((e) => <p key={e} role="alert" className="text-sm font-medium text-danger">{e}</p>)}
    </form>);
}
