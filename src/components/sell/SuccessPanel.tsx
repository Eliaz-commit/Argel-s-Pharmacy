"use client";
import { CircleCheck, Printer } from "lucide-react";
import { buttonClass } from "../styles";
export function SuccessPanel({ saleId, change, onNew }: {
    saleId: number;
    change: string;
    onNew: () => void;
}) {
    return (<div role="status" className="flex flex-col items-center gap-3 py-4 text-center">
      <CircleCheck aria-hidden className="size-14 text-mint" strokeWidth={1.75}/>
      <p className="text-lg font-semibold text-ink">Sale #{saleId} saved.</p>
      <p className="font-display text-[28px] leading-tight font-bold text-mint tabular-nums">Change: {change}</p>
      <div className="mt-2 grid w-full grid-cols-2 gap-3">
        <a href={`/sales/${saleId}/slip`} target="_blank" rel="noopener" className={buttonClass("secondary", "min-h-14")}>
          <Printer aria-hidden className="size-5"/>
          Print slip
        </a>
        <button type="button" onClick={onNew} className={buttonClass("primary", "min-h-14")}>New sale</button>
      </div>
    </div>);
}
