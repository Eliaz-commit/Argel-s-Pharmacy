"use client";
import { useActionState, useEffect, useId, useRef } from "react";
import type { FormAction } from "@/lib/form";
import { Banner } from "./Banner";
import { Button } from "./Button";
import type { ButtonKind } from "./styles";
type Ask = {
    triggerLabel: React.ReactNode;
    triggerKind?: ButtonKind;
    title: string;
    message: React.ReactNode;
    confirmLabel: string;
    children?: React.ReactNode;
};
/** A button that opens a dialog saying exactly what will happen, then Confirm or Cancel.
 *  Renders no form of its own: put it inside one. `beforeOpen` can stop it opening (e.g. to show an error). */
export function ConfirmButton({ triggerLabel, triggerKind = "danger", title, message, confirmLabel, children, errors, beforeOpen }: Ask & {
    errors?: string[];
    beforeOpen?: () => boolean;
}) {
    const ref = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    useEffect(() => {
        if (errors?.length && ref.current && !ref.current.open)
            ref.current.showModal();
    }, [errors]);
    return (<>
      <Button type="button" kind={triggerKind} onClick={() => (!beforeOpen || beforeOpen()) && ref.current?.showModal()}>
        {triggerLabel}
      </Button>
      <dialog ref={ref} aria-labelledby={titleId} className="m-auto w-[min(34rem,calc(100%-2rem))] rounded-2xl bg-card p-0 text-body shadow-pop">
        <div className="flex flex-col gap-4 p-6">
          <h2 id={titleId} className="text-xl font-bold">{title}</h2>
          <div>{message}</div>
          {children}
          <Banner messages={errors}/>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button type="button" kind="secondary" onClick={() => ref.current?.close()}>Cancel</Button>
            <Button kind={triggerKind === "danger" ? "danger" : "primary"} pendingText="Please wait…">{confirmLabel}</Button>
          </div>
        </div>
      </dialog>
    </>);
}
/** A ConfirmButton in its own form that runs a server action with the hidden fields given. */
export function ConfirmDialog({ action, hidden = {}, ...ask }: Ask & {
    action: FormAction;
    hidden?: Record<string, string | number>;
}) {
    const [state, formAction] = useActionState(action, null);
    return (<form action={formAction}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v}/>)}
      <ConfirmButton {...ask} errors={state?.errors}/>
    </form>);
}
