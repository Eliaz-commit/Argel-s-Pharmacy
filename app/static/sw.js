// Keeps the last copy of each owner page so the owner can still read it when the store PC is unreachable.
// Only /owner/* pages are cached; everything else always goes to the network.
const CACHE = "owner-pages-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || !url.pathname.startsWith("/owner/")) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(async () => (await caches.match(e.request)) || new Response(
        "<!doctype html><meta name=viewport content='width=device-width'><p style='font:18px system-ui;padding:1rem'>" +
        "The store PC cannot be reached, and this page was not saved on your phone before. " +
        "Check that the PC is on and connected, then try again.</p>",
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } })),
  );
});
