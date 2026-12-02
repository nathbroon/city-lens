// City Lens service worker: keeps the app, map tiles and place data so it works with a weak or no connection.
const SHELL='cl-shell-v14',TILES='cl-tiles-v1',DATA='cl-data-v1',IMG='cl-img-v1';
const API=/(overpass|wikipedia\.org|wikidata\.org|commons\.wikimedia\.org\/w\/api|open-meteo\.com|nominatim\.openstreetmap\.org|routing\.openstreetmap\.de|tiles\.openfreemap\.org\/planet$)/;

self.addEventListener('install',e=>{e.waitUntil(caches.open(SHELL).then(c=>c.addAll(['./','./index.html','./css/app.css','./manifest.webmanifest','./icons/icon-192.png']).catch(()=>{})));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{
  const keep=[SHELL,TILES,DATA,IMG];for(const k of await caches.keys())if(!keep.includes(k))await caches.delete(k);
  await self.clients.claim()})())});

async function trim(name,max){const c=await caches.open(name),k=await c.keys();for(let i=0;i<k.length-max;i++)await c.delete(k[i])}
// try the network first (fresh data), fall back to the saved copy when offline or slow
async function networkFirst(req,name,ms){
  const c=await caches.open(name);
  try{
    const res=await Promise.race([fetch(req),new Promise((_,rej)=>setTimeout(()=>rej(new Error('slow')),ms))]);
    if(res&&res.ok){c.put(req,res.clone());if(Math.random()<.05)trim(name,name===DATA?1500:200)}
    return res;
  }catch(e){const hit=await c.match(req,{ignoreVary:true});if(hit)return hit;throw e}
}
// map tiles and photos never change, so use the saved copy first
async function cacheFirst(req,name,max){
  const c=await caches.open(name),hit=await c.match(req);if(hit)return hit;
  const res=await fetch(req);if(res&&(res.ok||res.type==='opaque')){c.put(req,res.clone());if(Math.random()<.03)trim(name,max)}return res;
}
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;const u=r.url;
  if(u.startsWith(self.location.origin)){e.respondWith(networkFirst(r,SHELL,4000));return}
  if(/tiles\.openfreemap\.org\/.*\.pbf/.test(u)){e.respondWith(cacheFirst(r,TILES,3000));return}
  if(/upload\.wikimedia\.org/.test(u)){e.respondWith(cacheFirst(r,IMG,400));return}
  if(API.test(u)){e.respondWith(networkFirst(r,DATA,/open-meteo|wheretheiss/.test(u)?6000:12000));return}
});
