"use client";
import { Delete } from "lucide-react";
import { useRef, useState } from "react";
import { inputClass } from "./styles";
type Props = {
    id?: string;
    name?: string;
    label?: string;
    value?: string;
    onChange?: (pin: string) => void;
    autoFocus?: boolean;
};
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
const key = "flex h-16 items-center justify-center rounded-xl bg-sunken text-2xl font-semibold text-ink hover:bg-line active:bg-line";
/** Big digit keys for touch screens; typing on a keyboard works too. Controlled when value/onChange are given. */
export function PinPad({ id = "pin", name = "pin", label = "PIN", value, onChange, autoFocus }: Props) {
    const [own, setOwn] = useState("");
    const pin = value ?? own;
    const set = (p: string) => (onChange ?? setOwn)(p.replace(/\D/g, "").slice(0, 6));
    const input = useRef<HTMLInputElement>(null);
    const press = (d: string) => {
        set(pin + d);
        input.current?.focus();
    };
    return (<div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-medium text-ink">{label}</label>
      <input ref={input} id={id} name={name} type="password" inputMode="numeric" autoComplete="off" maxLength={6} autoFocus={autoFocus} value={pin} onChange={(e) => set(e.target.value)} className={`${inputClass} text-center text-2xl tracking-[0.5em]`}/>
      <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="PIN keys">
        {KEYS.map((d) => <button key={d} type="button" className={key} onClick={() => press(d)}>{d}</button>)}
        <button type="button" className={`${key} text-base`} onClick={() => set("")}>Clear</button>
        <button type="button" className={key} onClick={() => press("0")}>0</button>
        <button type="button" className={key} onClick={() => set(pin.slice(0, -1))} aria-label="Delete last digit">
          <Delete aria-hidden className="size-6"/>
        </button>
      </div>
    </div>);
}
