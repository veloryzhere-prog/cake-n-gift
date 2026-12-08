/* Cake n Gifts: deliberately network-only for commerce and personal data. */
const CACHE='cng-offline-v1';
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.add('/offline.html'))));
self.addEventListener('activate',event=>event.waitUntil(Promise.all([caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('cng-offline-')&&k!==CACHE).map(k=>caches.delete(k)))),self.clients.claim()])));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||request.mode!=='navigate'||new URL(request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(request).catch(async()=>await caches.match('/offline.html')||new Response('You are offline. Reconnect to use Cake n Gifts.',{status:503,headers:{'Content-Type':'text/plain;charset=utf-8'}})));
});
