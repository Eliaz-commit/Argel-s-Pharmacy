"use client";
import { useEffect } from "react";
const CACHES = ["owner-pages", "owner-static"];
/** On the sign-in page: forget the owner pages saved on this phone (research decision 6). */
export function ClearOwnerCache() {
    useEffect(() => {
        if ("caches" in window)
            for (const c of CACHES)
                void caches.delete(c);
    }, []);
    return null;
}
/** Install the worker that caches static assets and clears legacy authenticated page caches. */
export function RegisterServiceWorker() {
    useEffect(() => {
        if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator)
            navigator.serviceWorker.register("/sw.js").catch(() => { });
    }, []);
    return null;
}
