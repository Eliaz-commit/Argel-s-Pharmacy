// Never cache authenticated pages: staff permissions can change between requests.
const STATIC='pos-static-rbac';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==STATIC).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(e.request.method!=='GET'||url.origin!==location.origin||!url.pathname.startsWith('/_next/static/'))return;
 e.respondWith((async()=>{const cache=await caches.open(STATIC);const hit=await cache.match(e.request);if(hit)return hit;const response=await fetch(e.request);if(response.ok)await cache.put(e.request,response.clone());return response;})());
});
