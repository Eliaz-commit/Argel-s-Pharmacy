"use client";
import { useEffect } from "react";
import { buttonClass, linkClass } from "@/components/styles";
/** Opens the print dialog once; the buttons are not printed. */
export function PrintControls({ otherWidth }: {
    otherWidth: number;
}) {
    useEffect(() => {
        window.print();
    }, []);
    return (<div className="mt-6 flex flex-col gap-3 font-sans text-sm print:hidden">
      <button type="button" onClick={() => window.print()} className={buttonClass("primary")}>Print again</button>
      <a href={`?w=${otherWidth}`} className={linkClass}>Use {otherWidth} mm paper</a>
    </div>);
}
