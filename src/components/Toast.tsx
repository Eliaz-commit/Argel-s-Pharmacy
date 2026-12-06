"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useEffect, useState } from "react";
type Flash = {
    id: string;
    tone: "ok" | "error";
    message: string;
};
/** Shows the one-time message from the last change, then forgets it. Errors stay until closed. */
export function Toast({ flash }: {
    flash: Flash | null;
}) {
    const [closed, setClosed] = useState<string | null>(null);
    const id = flash?.id;
    const tone = flash?.tone;
    useEffect(() => {
        if (!id)
            return;
        document.cookie = "titopos_flash=; Max-Age=0; path=/";
        if (tone === "error")
            return;
        const t = setTimeout(() => setClosed(id), 6000);
        return () => clearTimeout(t);
    }, [id, tone]);
    if (!flash || closed === flash.id)
        return null;
    const error = flash.tone === "error";
    const Icon = error ? CircleAlert : CircleCheck;
    return (<div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 md:bottom-6 print:hidden">
      <div role={error ? "alert" : "status"} className={`pointer-events-auto flex max-w-xl items-start gap-3 rounded-xl px-4 py-3 text-white shadow-pop ${error ? "bg-danger" : "bg-ink"}`}>
        <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${error ? "" : "text-[#5eead4]"}`}/>
        <p className="font-medium">{flash.message}</p>
        <button type="button" onClick={() => setClosed(flash.id)} aria-label="Close message" className="-m-2 ml-1 rounded-lg p-2 text-white/80 hover:text-white">
          <X aria-hidden className="size-5"/>
        </button>
      </div>
    </div>);
}
