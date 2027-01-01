const CACHE='xinglvji-shell-v1.4.1';
const publicFiles=['/','/favicon.ico','/favicon.svg','/journey.webp','/cities.jpg','/client.js','/app.webmanifest','/icon-192.png','/icon-512.png','/vendor/atlas.json','/vendor/qrcode.js'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(publicFiles)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('xinglvji-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||!publicFiles.includes(u.pathname)||u.search)return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const response=await fetch(e.request);
   if(response.ok)await cache.put(u.pathname,response.clone());
   return response;
  }catch{return await cache.match(u.pathname)||Response.error()}
 })());
});
