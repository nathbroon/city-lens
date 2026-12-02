// City Lens · State, helpers, sensors, camera and place data.
// Plain scripts loaded in order (see index.html); they share one global scope.
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rad=d=>d*Math.PI/180, deg=r=>r*180/Math.PI;
const norm=d=>((d%360)+540)%360-180;
const EYE=1.6;

// Full screen height. In an iPhone home-screen web app Safari can report a page that is shorter
// than the screen (it subtracts the status bar again), which leaves an empty band at the bottom.
// We measure that band and let the CSS stretch over it (see --gap in app.css).
const IOS_APP=navigator.standalone===true||(/iPhone|iPad|iPod/.test(navigator.userAgent)&&matchMedia('(display-mode: standalone),(display-mode: fullscreen)').matches);
let GAP=0;
function appH(){return innerHeight}
function fitScreen(){
  let g=0;
  if(IOS_APP){const port=innerHeight>=innerWidth,full=port?Math.max(screen.width,screen.height):Math.min(screen.width,screen.height);
    g=Math.round(full-innerHeight);if(!(g>0&&g<160))g=0}
  GAP=g;document.documentElement.style.setProperty('--gap',(document.documentElement.dataset.fit==='stretch'?g:0)+'px')
}
fitScreen();
['resize','orientationchange','pageshow'].forEach(e=>addEventListener(e,()=>{fitScreen();setTimeout(fitScreen,350)}));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(fitScreen,200)});

const st={lat:null,lon:null,acc:null,heading:0,hRaw:null,elev:0,sensor:false,src:'',demo:false,
  items:[],last:null,
  saver:false,theme:'auto',on:{hist:true,sky:true,food:false,sun:false,wx:false,night:false,spot:false},distMin:false,cfov:65,off:0,hr:2,sr:8,fr:.5,ff:'all',openNow:false,lang:'auto'};
try{const sv=JSON.parse(localStorage.getItem('cityLens')||'{}');if(!sv.langV2){sv.lang='auto';sv.langV2=1}if(sv.on){sv.on=Object.assign({hist:true,sky:true,food:false,sun:false,wx:false,night:false,spot:false},sv.on);delete sv.on.then;delete sv.on.bus;delete sv.rpKey}Object.assign(st,sv,{items:[],last:null,hRaw:null,sensor:false})}catch(e){}
const save=()=>{try{localStorage.setItem('cityLens',JSON.stringify({saver:st.saver,langV2:1,theme:st.theme,distMin:st.distMin,on:st.on,cfov:st.cfov,off:st.off,hr:st.hr,sr:st.sr,fr:st.fr,ff:st.ff,openNow:st.openNow,lang:st.lang}))}catch(e){}};

function dist(a,b,c,d){const p=rad(c-a),q=rad(d-b),h=Math.sin(p/2)**2+Math.cos(rad(a))*Math.cos(rad(c))*Math.sin(q/2)**2;return 2*6371e3*Math.asin(Math.sqrt(h))}
function bear(a,b,c,d){const y=Math.sin(rad(d-b))*Math.cos(rad(c)),x=Math.cos(rad(a))*Math.sin(rad(c))-Math.sin(rad(a))*Math.cos(rad(c))*Math.cos(rad(d-b));return (deg(Math.atan2(y,x))+360)%360}
const fmtD=m=>m<1000?`${Math.round(m/10)*10} m`:`${(m/1000).toFixed(m<10000?1:0)} km`;
const CARD=['N','NE','E','SE','S','SW','W','NW'];
const cardOf=b=>CARD[Math.round(b/45)%8];

let lastErr='';
function reportErr(e){const m=String(e&&e.message||e);if(m!==lastErr){lastErr=m;note('Something went wrong: '+m)}}
addEventListener('error',e=>reportErr(e.error||e.message));
addEventListener('unhandledrejection',e=>reportErr(e.reason));
let toastT;
function note(t,ms){const el=$('#toast');el.textContent=t;el.classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove('show'),ms||4200)}

/* ---------- sensors ---------- */
// Direction the back camera points, from W3C device orientation angles (Z-X'-Y'' order)
function camVec(a,b,g){a=rad(a);b=rad(b);g=rad(g);
  const E=-(Math.cos(a)*Math.sin(g)+Math.sin(a)*Math.sin(b)*Math.cos(g));
  const N=Math.cos(a)*Math.sin(b)*Math.cos(g)-Math.sin(a)*Math.sin(g);
  const U=-(Math.cos(b)*Math.cos(g));
  return {h:(deg(Math.atan2(E,N))+360)%360,e:deg(Math.asin(Math.max(-1,Math.min(1,U))))}}
let gotAbs=false;
// circular moving average of the last few compass readings
const hBuf=[];function avgH(h){if(!isFinite(h))return st.hRaw;hBuf.push(h);if(hBuf.length>10)hBuf.shift();let x=0,y=0;for(const a of hBuf){x+=Math.cos(rad(a));y+=Math.sin(rad(a))}return(deg(Math.atan2(y,x))+360)%360}
function onOri(e,abs){
  if(e.beta==null)return;
  const v=camVec(e.alpha||0,e.beta,e.gamma||0);
  if(isFinite(v.e))st.elevRaw=v.e;
  st.motion=true;
  {const w=e.webkitCompassHeading;if(w!=null&&isFinite(w)&&w>=0)st.topRaw=w;else if(e.alpha!=null&&(abs||e.absolute||!gotAbs))st.topRaw=(360-e.alpha)%360}
  const wch=e.webkitCompassHeading;
  if(wch!=null&&isFinite(wch)&&wch>=0){if(st.src!=='compass')hBuf.length=0;st.hRaw=avgH(wch);st.src='compass';st.sensor=true}
  else if(abs||e.absolute){if(st.src!=='compass')hBuf.length=0;gotAbs=true;st.hRaw=avgH(v.h);st.src='compass';st.sensor=true}
  else if(!gotAbs&&e.alpha!=null){st.hRaw=avgH(v.h);st.src='gyro';st.sensor=true} // turns work, but north is unknown
}
function startOrientation(){
  addEventListener('deviceorientationabsolute',e=>onOri(e,true));
  addEventListener('deviceorientation',e=>onOri(e,false));
}
// Camera: use the plain main back camera (not ultra-wide/telephoto or the multi-lens virtual camera that
// switches lenses by itself, which makes the view jump in size), remember it, and restart cleanly on return.
let camStream=null,camStarted=false,camBusy=false;
function stopCamera(){try{camStream&&camStream.getTracks().forEach(t=>t.stop())}catch(e){}camStream=null}
function pickBack(devs){const v=devs.filter(d=>d.kind==='videoinput');
  return v.find(d=>/^back camera$/i.test(d.label))||v.find(d=>/back|rear|environment|bagside|arrière|rück/i.test(d.label)&&!/ultra|tele|dual|triple|0[.,]5/i.test(d.label))||null}
const openStream=id=>{const W_=st.saver?1280:1920,H_=st.saver?720:1080;return navigator.mediaDevices.getUserMedia({audio:false,video:id?{deviceId:{exact:id},width:{ideal:W_},height:{ideal:H_}}:{facingMode:{ideal:'environment'},width:{ideal:W_},height:{ideal:H_}}})};
async function startCamera(){
  if(camBusy)return;camBusy=true;camStarted=true;stopCamera();const v=$('#cam');
  try{
    let id=null,s=null;try{id=localStorage.getItem('clCam')}catch(e){}
    if(id){try{s=await openStream(id)}catch(e){s=null}}
    if(!s){s=await openStream(null);
      try{const b=pickBack(await navigator.mediaDevices.enumerateDevices()),cur=s.getVideoTracks()[0].getSettings().deviceId;
        if(b&&b.deviceId&&b.deviceId!==cur){s.getTracks().forEach(t=>t.stop());s=await openStream(b.deviceId)}
        const used=s.getVideoTracks()[0].getSettings().deviceId;if(used)localStorage.setItem('clCam',used)}catch(e){}}
    camStream=s;v.srcObject=s;await v.play();camOk=true;if(!st.explore)$('#fallback').style.display='none';
    s.getVideoTracks()[0].addEventListener('ended',()=>{if(document.visibilityState==='visible')setTimeout(startCamera,200)});
  }catch(e){camOk=false;$('#fallback').style.display='block';note('No camera available, so showing a plain backdrop.')}
  camBusy=false;
}
function checkCamera(){if(!camStarted||st.explore)return;const v=$('#cam'),t=camStream&&camStream.getVideoTracks()[0];
  if(!t||t.readyState!=='live'||!v.videoWidth)startCamera();else if(v.paused)v.play().catch(()=>startCamera())}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')setTimeout(checkCamera,300)});
addEventListener('pageshow',e=>{if(e.persisted)setTimeout(checkCamera,300)});
function startGeo(){
  if(!navigator.geolocation){useDemo();return}
  navigator.geolocation.watchPosition(p=>{if(st.test){G_.lat=null;return}st.demo=false;if(!gpsIn(p.coords.latitude,p.coords.longitude,p.coords.accuracy||30,p.timestamp||Date.now()))return;saveHere(st.lat,st.lon);onMove()},
    ()=>{if(st.lat==null)useDemo()},{enableHighAccuracy:true,maximumAge:5000,timeout:20000});
  setTimeout(()=>{if(st.lat==null)useDemo()},21000);
}
// GPS filter: a small Kalman filter that trusts accurate fixes more, ignores sudden jumps
// (GPS bouncing off buildings) unless they repeat, and snaps to the route while navigating.
const G_={lat:null,lon:null,v:0,t:0,rej:0,course:null,cLat:null,cLon:null};
function gpsIn(la,lo,acc,t){
  st.rawLat=la;st.rawLon=lo;st.acc=acc;
  if(G_.lat==null){Object.assign(G_,{lat:la,lon:lo,v:acc*acc,t,cLat:la,cLon:lo})}
  else{
    const dt=Math.max(.2,Math.min(30,(t-G_.t)/1000));G_.t=t;G_.v+=1.6*1.6*dt*dt+.5;   // allow walking/cycling speed between fixes
    const d=dist(G_.lat,G_.lon,la,lo),lim=3*Math.sqrt(G_.v+acc*acc)+25;
    if(d>lim&&G_.rej<2){G_.rej++;return false}                                       // a lone jump: ignore it
    if(d>lim){G_.v=acc*acc*4}G_.rej=0;
    const K=G_.v/(G_.v+acc*acc);G_.lat+=K*(la-G_.lat);G_.lon+=K*(lo-G_.lon);G_.v*=(1-K);
  }
  // direction of travel, from how we've moved
  if(dist(G_.cLat,G_.cLon,G_.lat,G_.lon)>8){G_.course=bear(G_.cLat,G_.cLon,G_.lat,G_.lon);G_.cLat=G_.lat;G_.cLon=G_.lon}
  st.course=G_.course;
  let la2=G_.lat,lo2=G_.lon;
  if(nav&&nav.pts&&nav.pts.length>1&&!nav.arrived){const i=nearestIdx(nav.pts,la2,lo2,(nav.idx||0)-25,(nav.idx||0)+250),q=nav.pts[i],d=dist(la2,lo2,q.lat,q.lon);
    if(d<Math.max(20,Math.min(40,acc))){la2=q.lat;lo2=q.lon}}                          // on the route: sit on it
  st.lat=la2;st.lon=lo2;return true;
}
// used when the user's location isn't known (yet)
const DEFAULT_PLACE={lat:51.5080,lon:-0.1281,name:'London',cc:'gb'};
function useDemo(){if(st.lat!=null)return;st.demo=true;const h=lastHere();
  if(h){st.lat=h.lat;st.lon=h.lon;note(`Can’t get your location right now, so using your last known place${h.name?' ('+h.name+')':''}. Check that Location Services is on for Safari.`)}
  else{st.lat=DEFAULT_PLACE.lat;st.lon=DEFAULT_PLACE.lon;note('Location is off, so this is a demo in central London. Turn on Location Services for Safari (Settings → Privacy → Location Services) and reload to use where you are.',9000)}
  onMove()}
// where the user was last seen: {lat,lon,name,cc,t}. Old versions stored just [lat,lon].
function lastHere(){try{const v=JSON.parse(localStorage.getItem('clLast')||'null');if(!v)return null;
  if(Array.isArray(v))return{lat:v[0],lon:v[1]};return v}catch(e){return null}}
function saveHere(lat,lon,extra){const o=lastHere()||{};const moved=!o.lat||dist(o.lat,o.lon,lat,lon)>1500;
  const v={lat:+lat.toFixed(3),lon:+lon.toFixed(3),name:moved?'':o.name||'',cc:moved?'':o.cc||'',t:Date.now(),...(extra||{})};
  try{localStorage.setItem('clLast',JSON.stringify(v))}catch(e){}
  if(!v.cc&&!saveHere.busy){saveHere.busy=true;placeName(v.lat,v.lon).then(p=>{saveHere.busy=false;const n=lastHere();if(p&&n&&dist(n.lat,n.lon,v.lat,v.lon)<1500){n.name=p.name;n.cc=p.cc;try{localStorage.setItem('clLast',JSON.stringify(n))}catch(e){}}})}
  return v}
// town name and country for a position (cached with the position)
async function placeName(lat,lon){
  try{const j=await(await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&addressdetails=1&accept-language=${WL()}&lat=${lat}&lon=${lon}`,{signal:timeout(8000)})).json();
    const a=j.address||{};return{name:a.city||a.town||a.village||a.municipality||a.county||a.state||'',cc:(a.country_code||'').toLowerCase()}}catch(e){return null}}

/* ---------- data ---------- */
function onMove(){
  if(pendingGo)takePendingGo();
  if(!st._themed){st._themed=true;applyTheme()}
  if(st.on.night&&$('#nightInfo').hidden){$('#nightInfo').hidden=false;$('#nightInfo .t').textContent=nightLine();issPoll()}
  if(st.on.wx&&!WX&&!wxBusy)wxRefresh();
  if(nav)navUpdate();
  if(!st.last||dist(st.lat,st.lon,st.last.lat,st.last.lon)>300) refetch();
  else if(!st.gpos||dist(st.lat,st.lon,st.gpos.lat,st.gpos.lon)>15) geom();
}
const WL=()=>st.lang==='auto'?'en':st.lang;
const CC_LANG={dk:'da',nl:'nl',de:'de',at:'de',fr:'fr',se:'sv',no:'no',fi:'fi',es:'es',it:'it',pt:'pt',pl:'pl',cz:'cs',sk:'sk',hu:'hu',gr:'el',tr:'tr',hr:'hr',si:'sl',ro:'ro',bg:'bg',ee:'et',lv:'lv',lt:'lt',is:'is',ru:'ru',ua:'uk',jp:'ja',cn:'zh',tw:'zh',kr:'ko',br:'pt',mx:'es',ar:'es',cl:'es',co:'es',pe:'es'};
function localLang(lat,lon){
  const h=lastHere();if(h&&h.cc&&Math.abs(h.lat-lat)<.5&&Math.abs(h.lon-lon)<.8)return CC_LANG[h.cc]||null;
  if(lat>54.5&&lat<57.9&&lon>8&&lon<15.3)return'da';
  if(lat>50.7&&lat<53.6&&lon>3.3&&lon<7.2)return'nl';
  if(lat>47.2&&lat<55.1&&lon>5.8&&lon<15.1)return'de';
  if(lat>42.3&&lat<51.1&&lon>-4.8&&lon<8.3)return'fr';
  if(lat>55.3&&lat<69.1&&lon>11&&lon<24.2&&(lon>=12.5||lat<59))return'sv';
  if(lat>57.9&&lat<71.2&&lon>4.5&&lon<31.2)return'no';
  return null}
const load={hist:'',sky:'',food:'',spot:''},seq={hist:0,sky:0,food:0,spot:0},FETCHERS={};let ffr=0;
const timeout=ms=>{const c=new AbortController();setTimeout(()=>c.abort(),ms);return c.signal};
const bucket=r=>r<=5?5:r<=10?10:20;let sfr=0;
const cacheKey=(k,lat,lon)=>`cl3:${k}:${k==='hist'?st.lang:k==='sky'?sfr:k==='food'?ffr:'v1'}:${lat.toFixed(2)},${lon.toFixed(2)}`;
function refetch(){
  if(st.lat==null)return;st.last={lat:st.lat,lon:st.lon};
  loadLayer('hist');loadLayer('sky');loadLayer('food');if(st.on.spot)loadLayer('spot');
}
function apply(k,items){st.items=st.items.filter(i=>i.k!==k).concat(items);build()}
// plain copy of an item without on-screen state, so cached data never carries stale DOM fields
const clean=({k,id,osm,name,kind,h,known,lat,lon,wiki,lang,cat,cuisine,oh,addr,web,tel,year,img,thumb,page,artist,lic,desc})=>({k,id,osm,name,kind,h,known,lat,lon,wiki,lang,cat,cuisine,oh,addr,web,tel,year,img,thumb,page,artist,lic,desc});
let offTold=false;
function areaPack(){try{return JSON.parse(localStorage.getItem('clArea')||'null')}catch(e){return null}}
// One download per layer and place at a time, shared by the camera and the front-page preload.
// Results are kept for a week; a skyline missing its OpenStreetMap half is kept for 20 minutes only.
const inflight={};
function freshCache(key){try{const c=JSON.parse(localStorage.getItem(key)||'null');if(c&&Date.now()-c.t<(c.life||7*864e5)&&c.items.length)return c}catch(e){}return null}
// an older or smaller-radius copy for the same spot, shown while the fresh one downloads
function staleCache(k,lat,lon){const tail=`:${lat.toFixed(2)},${lon.toFixed(2)}`,pre=`cl3:${k}:`;let best=null;
  try{for(let i=0;i<localStorage.length;i++){const n=localStorage.key(i);if(n.startsWith(pre)&&n.endsWith(tail)&&(k!=='hist'||n.startsWith(pre+st.lang+':'))){const c=JSON.parse(localStorage.getItem(n));if(c&&c.items?.length&&(!best||c.t>best.t))best=c}}}catch(e){}
  return best}
function fetchLayer(k,lat,lon,partial){
  const key=cacheKey(k,lat,lon);if(inflight[key])return inflight[key];
  const p=FETCHERS[k](lat,lon,partial).then(items=>{
    const store=items.map(clean),life=items.partial?20*60000:0;
    if(store.length){try{localStorage.setItem(key,JSON.stringify({t:Date.now(),life,items:store}))}catch(e){pruneCache();try{localStorage.setItem(key,JSON.stringify({t:Date.now(),life,items:store}))}catch(e2){}}}
    return items}).finally(()=>{delete inflight[key]});
  inflight[key]=p;return p}
// drop the oldest cached layers when storage is full
function pruneCache(){try{const ks=[];for(let i=0;i<localStorage.length;i++){const n=localStorage.key(i);if(n.startsWith('cl3:'))ks.push([n,(JSON.parse(localStorage.getItem(n))||{}).t||0])}
  ks.sort((a,b)=>a[1]-b[1]).slice(0,Math.ceil(ks.length/2)).forEach(([n])=>localStorage.removeItem(n))}catch(e){}}
// warm the cache for the camera while the front page is showing
function preloadLayers(lat,lon){
  sfr=Math.max(sfr,bucket(st.sr));ffr=Math.max(ffr,st.fr<=1?1:3);
  for(const k of['sky','hist','food'])if(!freshCache(cacheKey(k,lat,lon)))fetchLayer(k,lat,lon,null).catch(()=>{})}
async function loadLayer(k){
  if(k==='sky')sfr=Math.max(sfr,bucket(st.sr));
  if(k==='food')ffr=Math.max(ffr,st.fr<=1?1:3);
  const my=++seq[k],lat=st.lat,lon=st.lon,key=cacheKey(k,lat,lon);
  const fresh=freshCache(key);if(fresh){apply(k,fresh.items.map(clean));load[k]='';return}
  const old=staleCache(k,lat,lon);if(old)apply(k,old.items.map(clean));
  load[k]=old?'':'loading';
  try{
    const items=await fetchLayer(k,lat,lon,part=>{if(my===seq[k])apply(k,part.map(clean))});if(my!==seq[k])return;
    load[k]='';if(items.length||!old)apply(k,items.map(clean));
    if(items.partial){note('OpenStreetMap is slow, so some skyline names come from Wikidata for now. Trying again shortly.');setTimeout(()=>{if(my===seq[k])loadLayer(k)},60000)}
    if(!items.length&&!old)note({hist:'No Wikipedia articles found nearby.',sky:'No named landmarks found nearby. Try a bigger skyline radius.',food:'No places to eat or drink found nearby.'}[k]);
  }catch(e){
    if(my!==seq[k])return;
    const pk=areaPack();if(pk&&pk.items[k]&&dist(lat,lon,pk.lat,pk.lon)<pk.r+1500){load[k]='';apply(k,pk.items[k].map(clean));if(!offTold){offTold=true;note('Offline: using your saved area.')}return}
    if(old){load[k]='';setTimeout(()=>{if(my===seq[k])loadLayer(k)},30000);return}
    load[k]='error';
    note(navigator.onLine===false?'You’re offline. Save an area in Settings to use City Lens without a connection.':k==='hist'?'Could not reach Wikipedia. Retrying shortly.':'OpenStreetMap is busy. Retrying shortly.');
    setTimeout(()=>{if(my===seq[k])loadLayer(k)},15000);
  }
}
// the same article in the language chosen in Settings, when one exists (e.g. Danish OSM links -> English)
const wpCache=new Map();
async function wikiPref(lang,title){
  const want=WL();if(!lang||lang===want)return{lang,title};
  const k=lang+':'+title+'>'+want;if(wpCache.has(k))return wpCache.get(k);let r={lang,title};
  try{const j=await(await fetch(`https://${lang}.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=langlinks&lllang=${want}&redirects=1&format=json&origin=*`,{signal:timeout(8000)})).json();
    const p=Object.values(j.query?.pages||{})[0],t=p?.langlinks?.[0]?.['*'];if(t)r={lang:want,title:t}}catch(e){}
  wpCache.set(k,r);return r}
async function wikiGeo(lang,lat,lon){
  const u=`https://${lang}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${lat.toFixed(4)}%7C${lon.toFixed(4)}&gsradius=10000&gslimit=500&format=json&origin=*`;
  const r=await fetch(u,{signal:timeout(15000)});if(!r.ok)throw new Error(r.status);
  return((await r.json()).query?.geosearch||[]).map(g=>({k:'hist',id:'w'+lang+g.pageid,name:g.title,lat:g.lat,lon:g.lon,lang}));
}
async function fetchHist(lat,lon){
  const loc=st.lang==='auto'?localLang(lat,lon):null;
  if(!loc||loc==='en')return wikiGeo(WL(),lat,lon);
  // local articles, with the English title where an English article exists
  const u=`https://${loc}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat.toFixed(4)}%7C${lon.toFixed(4)}&ggsradius=10000&ggslimit=500&prop=coordinates|langlinks&lllang=en&lllimit=max&colimit=max&format=json&origin=*`;
  const[en,lo]=await Promise.allSettled([wikiGeo('en',lat,lon),fetch(u,{signal:timeout(15000)}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})]);
  if(en.status==='rejected'&&lo.status==='rejected')throw en.reason;
  const out=en.value||[],have=new Set(out.map(i=>i.name));
  for(const p of Object.values(lo.value?.query?.pages||{})){const c=p.coordinates?.[0];if(!c)continue;
    const enT=p.langlinks?.[0]?.['*'];
    if(enT){if(have.has(enT))continue;have.add(enT);out.push({k:'hist',id:'wen:'+enT,name:enT,lat:c.lat,lon:c.lon,lang:'en'})}
    else out.push({k:'hist',id:'w'+loc+p.pageid,name:p.title,lat:c.lat,lon:c.lon,lang:loc})}
  return out;
}
FETCHERS.hist=fetchHist;
const OVER=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
// Ask OpenStreetMap (Overpass). The server that answered fastest last time is asked first; if it
// hasn't answered within a few seconds the next one is asked too, and the first good answer wins.
// A server that times out or errors is moved to the back for next time.
let overOrder=(()=>{try{const o=JSON.parse(localStorage.getItem('clOver')||'null');if(Array.isArray(o)&&o.length===OVER.length&&o.every(e=>OVER.includes(e)))return o}catch(e){}return OVER.slice()})();
function overRank(ep,good){overOrder=overOrder.filter(e=>e!==ep);good?overOrder.unshift(ep):overOrder.push(ep);try{localStorage.setItem('clOver',JSON.stringify(overOrder))}catch(e){}}
function overpass(q,ms=25000){
  return new Promise((res,rej)=>{
    const list=overOrder.slice(),ctl=[];let done=false,left=list.length,next=0,timer=null,lastErr=null;
    const finish=(ok,v)=>{if(done)return;done=true;clearTimeout(timer);ctl.forEach(c=>c.abort());ok?res(v):rej(v)};
    const start=()=>{
      if(done||next>=list.length)return;
      const ep=list[next++],c=new AbortController();ctl.push(c);const t=setTimeout(()=>c.abort(),ms);
      fetch(ep+'?data='+encodeURIComponent(q),{signal:c.signal}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>{
        if(j.remark&&!(j.elements||[]).length&&/timed out|error|runtime/i.test(j.remark))throw new Error(j.remark);
        clearTimeout(t);if(!done)overRank(ep,true);finish(true,j);
      }).catch(e=>{clearTimeout(t);if(done)return;lastErr=e;overRank(ep,false);
        if(--left<=0)finish(false,lastErr||new Error('no response'));else{clearTimeout(timer);start();timer=setTimeout(hedge,4000)}});
    };
    const hedge=()=>{if(!done&&next<list.length){start();timer=setTimeout(hedge,4000)}};
    start();timer=setTimeout(hedge,4000);
  });
}
function bbox(lat,lon,m){const dl=m/111320,dn=m/(111320*Math.cos(rad(lat)));return[lat-dl,lon-dn,lat+dl,lon+dn].map(v=>v.toFixed(5)).join(',')}
async function fromOverpass(lat,lon){
  lat=Math.round(lat*200)/200;lon=Math.round(lon*200)/200; // a fixed grid (~500 m), so the same request can be cached and reused offline
  const R=sfr*1000+400;
  const q=`[out:json][timeout:20][bbox:${bbox(lat,lon,R)}];(
nwr["man_made"~"^(tower|mast|chimney|lighthouse|water_tower|communications_tower|windmill)$"]["name"];
nwr["building"~"^(church|cathedral|chapel)$"]["name"];
nwr["amenity"="place_of_worship"]["building"]["name"];
nwr["historic"~"^(castle|monument|windmill|tower)$"]["name"];
nwr["building"]["name"]["height"~"^(3[5-9]|[4-9][0-9]|[1-9][0-9][0-9])([.,][0-9]+)?( ?m)?$"];
);out center tags 400;
node[natural=peak][name](${bbox(lat,lon,R*2)});out tags 50;`;
  let j,err;
  j=await overpass(q);
  return(j.elements||[]).map(el=>{
    const t=el.tags||{},la=el.lat??el.center?.lat,lo=el.lon??el.center?.lon;if(la==null||!t.name)return null;
    const[kind,def]=kindOf(t);
    let h=parseFloat(t.height)||(t['building:levels']?parseFloat(t['building:levels'])*3.2:0)||def;
    if(kind==='Peak')h=parseFloat(t.ele)||100;
    return{k:'sky',id:el.type[0]+el.id,osm:`${el.type}/${el.id}`,name:t.name,kind,h,known:!!(t.height||t.ele),lat:la,lon:lo,wiki:t.wikipedia||''};
  }).filter(Boolean);
}
const WD={Q16970:['Church',30],Q2977:['Cathedral',60],Q12518:['Tower',30],Q39715:['Lighthouse',30],Q11303:['Skyscraper',80],Q38720:['Windmill',18],Q274153:['Water tower',30],Q8502:['Peak',100],Q54050:['Hill',60],Q23413:['Castle',20],Q1798641:['Mast',80],Q2962545:['Chimney',60],Q1081138:['Tower',30]};
async function fromWikidata(lat,lon){
  const lang=WL()==='en'?'en'+(localLang(lat,lon)?','+localLang(lat,lon):''):WL()+',en';
  const q=`SELECT ?item ?itemLabel ?loc ?h ?type ?article WHERE {
SERVICE wikibase:around { ?item wdt:P625 ?loc . bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral ; wikibase:radius "${sfr}" . }
VALUES ?type { ${Object.keys(WD).map(k=>'wd:'+k).join(' ')} } ?item wdt:P31 ?type .
OPTIONAL { ?item wdt:P2048 ?h } OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://${WL()}.wikipedia.org/> }
SERVICE wikibase:label { bd:serviceParam wikibase:language "${lang}" } } LIMIT 300`;
  const r=await fetch('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(q),{headers:{Accept:'application/sparql-results+json'},signal:timeout(20000)});
  if(!r.ok)throw new Error(r.status);
  const j=await r.json();
  return j.results.bindings.map(b=>{
    const m=/Point\(([-\d.]+) ([-\d.]+)\)/.exec(b.loc?.value||'');const name=b.itemLabel?.value||'';if(!m||/^Q\d+$/.test(name))return null;
    const[kind,def]=WD[b.type.value.split('/').pop()]||['Landmark',30];const h=parseFloat(b.h?.value);
    const art=b.article?.value?decodeURIComponent(b.article.value.split('/wiki/')[1]||'').replace(/_/g,' '):'';
    return{k:'sky',id:'q'+b.item.value.split('/').pop(),name,kind,h:h||def,known:!!h,lat:+m[2],lon:+m[1],wiki:art?WL()+':'+art:''};
  }).filter(Boolean);
}
async function fetchSky(lat,lon,partial){
  // show whichever source answers first, then merge in the other
  let osm=[],wd=[];
  const po=fromOverpass(lat,lon).then(v=>{osm=v;if(partial)partial(mergeSky(osm,wd))});
  const pw=fromWikidata(lat,lon).then(v=>{wd=v;if(partial)partial(mergeSky(osm,wd))});
  const[o,w]=await Promise.allSettled([po,pw]);
  if(o.status==='rejected'&&w.status==='rejected')throw o.reason;
  const out=mergeSky(osm,wd);out.partial=o.status==='rejected';return out;
}
function mergeSky(osm,wd){
  const best=new Map();
  for(const it0 of[...osm,...wd]){const it=clean(it0);
    const key=it.name.toLowerCase(),prev=best.get(key);
    if(!prev){best.set(key,it);continue}
    // merge: keep OSM position, take a known height and a Wikipedia link from whichever source has them
    if(!prev.known&&it.known){prev.h=it.h;prev.known=true}
    if(!prev.wiki&&it.wiki)prev.wiki=it.wiki;
  }
  return[...best.values()];
}
FETCHERS.sky=fetchSky;
const plain=h=>{try{return(new DOMParser().parseFromString(String(h||''),'text/html').body.textContent||'').replace(/\s+/g,' ').trim()}catch(e){return''}};
const FOODKIND={restaurant:['Restaurant','eat','restaurant'],fast_food:['Fast food','eat','burger'],cafe:['Café','coffee','cafe'],ice_cream:['Ice cream','coffee','icecream'],
  bar:['Bar','drink','bar'],pub:['Pub','drink','pub'],biergarten:['Beer garden','drink','pub'],bakery:['Bakery','coffee','bakery'],coffee:['Coffee','coffee','cafe']};
async function fetchFood(lat,lon){
  lat=Math.round(lat*200)/200;lon=Math.round(lon*200)/200;
  const q=`[out:json][timeout:20][bbox:${bbox(lat,lon,ffr*1000+400)}];(
nwr["amenity"~"^(restaurant|fast_food|cafe|ice_cream|bar|pub|biergarten)$"]["name"];
nwr["shop"~"^(bakery|coffee)$"]["name"];
);out center tags 1500;`;
  let j,err;
  j=await overpass(q);
  return(j.elements||[]).map(el=>{
    const t=el.tags||{},la=el.lat??el.center?.lat,lo=el.lon??el.center?.lon,fk=FOODKIND[t.amenity]||FOODKIND[t.shop];if(la==null||!fk||!t.name)return null;
    const cu=(t.cuisine||'').split(';')[0].replace(/_/g,' ');
    return{k:'food',id:el.type[0]+el.id,osm:`${el.type}/${el.id}`,name:t.name,kind:fk[0],cat:fk[1],cuisine:cu?cu[0].toUpperCase()+cu.slice(1):'',
      oh:t.opening_hours||'',addr:[t['addr:street'],t['addr:housenumber']].filter(Boolean).join(' '),web:t.website||t['contact:website']||'',tel:t.phone||t['contact:phone']||'',lat:la,lon:lo,wiki:''};
  }).filter(Boolean);
}
FETCHERS.food=fetchFood;
// ---- photo spots: viewpoints and places people photograph most, ranked for tonight's light
const compassDeg={N:0,NNE:22,NE:45,ENE:67,E:90,ESE:112,SE:135,SSE:157,S:180,SSW:202,SW:225,WSW:247,W:270,WNW:292,NW:315,NNW:337};
async function fetchSpots(lat,lon){
  lat=Math.round(lat*100)/100;lon=Math.round(lon*100)/100;
  const q=`[out:json][timeout:20][bbox:${bbox(lat,lon,5000)}];(nwr["tourism"="viewpoint"];nwr["tower:type"="observation"]["name"];nwr["man_made"="tower"]["tourism"];);out center tags 300;`;
  let vp=[];try{vp=(await overpass(q)).elements||[]}catch(e){}
  let ph=[];try{const j=await(await fetch(`https://commons.wikimedia.org/w/api.php?format=json&origin=*&action=query&list=geosearch&gscoord=${lat}%7C${lon}&gsradius=6000&gsnamespace=6&gslimit=500`,{signal:timeout(15000)})).json();ph=j.query?.geosearch||[]}catch(e){}
  const near=(la,lo,r)=>ph.filter(p=>dist(la,lo,p.lat,p.lon)<r).length;
  const out=vp.map(el=>{const t=el.tags||{},la=el.lat??el.center?.lat,lo=el.lon??el.center?.lon;if(la==null)return null;
    const dir=t.direction!=null?(isFinite(+t.direction)?+t.direction:compassDeg[String(t.direction).toUpperCase()]):null;
    return{k:'spot',id:'v'+el.id,osm:`${el.type}/${el.id}`,name:t.name||'Viewpoint',kind:t['tower:type']==='observation'?'Observation tower':'Viewpoint',lat:la,lon:lo,dir,photos:near(la,lo,150),vp:true}}).filter(Boolean);
  // busy photo places without a viewpoint tag: grid cells of about 120 m
  const cell=new Map();for(const p of ph){const k=Math.round(p.lat/.0011)+':'+Math.round(p.lon/.0019);const c=cell.get(k)||{n:0,la:0,lo:0};c.n++;c.la+=p.lat;c.lo+=p.lon;cell.set(k,c)}
  [...cell.values()].filter(c=>c.n>=8).sort((a,b)=>b.n-a.n).slice(0,10).forEach((c,i)=>{const la=c.la/c.n,lo=c.lo/c.n;if(out.some(o=>dist(o.lat,o.lon,la,lo)<150))return;
    const nm=st.items.filter(x=>x.k==='hist'||x.k==='sky').map(x=>[dist(la,lo,x.lat,x.lon),x.name]).sort((a,b)=>a[0]-b[0])[0];
    out.push({k:'spot',id:'h'+i+':'+la.toFixed(4),name:nm&&nm[0]<150?`Around ${nm[1]}`:'Popular photo spot',kind:'Photo hotspot',lat:la,lon:lo,photos:c.n,vp:false})});
  return out;
}
FETCHERS.spot=fetchSpots;
function spotScore(x){const D=sunToday();let s=Math.log(1+(x.photos||0))*1.4+(x.vp?1.5:0);
  if(D.set&&x.dir!=null&&Math.abs(norm(x.dir-D.set.az))<55)s+=2.5;return s-(x.d||0)/2500}
function spotInfo(it){const D=sunToday(),so=WX?sunsetOutlook(WX):null,box=$('#pinMore');
  const faces=it.dir!=null?`Looks ${cardName(it.dir)}${D.set&&Math.abs(norm(it.dir-D.set.az))<55?' — towards tonight’s sunset':''}.`:'';
  box.innerHTML=`<p>${esc(faces)} ${it.photos?`${it.photos} photos on Wikimedia Commons were taken within about 150 m.`:''}</p>
    ${D.set?`<p>Sunset ${esc(hm(D.set.t))}${D.ge0?`, golden hour from ${esc(hm(D.ge0.t))}`:''}${so?` · ${so.v==='Promising'?'looks promising':so.v==='Clear'?'clear sky':so.v==='Fair'?'might be worth it':'unlikely to be colourful'}`:''}.</p>`:''}
    <p><a href="https://commons.wikimedia.org/wiki/Special:Nearby#/coord/${it.lat.toFixed(5)},${it.lon.toFixed(5)}" target="_blank" rel="noopener">See photos taken here</a></p>`}
// Small opening_hours reader for the common forms ("Mo-Fr 08:00-17:00; Sa 10:00-14:00; Su off", "24/7").
// Returns {open:true|false, until:'22:00'} or null when the hours use a form it doesn't understand.
const DN=['Su','Mo','Tu','We','Th','Fr','Sa'];
function parseOH(oh){
  if(!oh)return null;oh=oh.trim();if(oh==='24/7')return'24/7';
  const rules=[];
  for(let r of oh.split(';')){r=r.trim().replace(/\s*,\s*PH\b|\bPH\s*,\s*/g,'');if(!r)continue;
    const m=/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)*)\s*(.*)$/.exec(r);
    const dayStr=m[1].trim(),timeStr=m[2].trim();let days=new Set();
    if(!dayStr)DN.forEach((_,i)=>days.add(i));
    else for(const part of dayStr.split(',').map(x=>x.trim()).filter(Boolean)){const[a,b]=part.split('-').map(x=>DN.indexOf(x.trim()));if(a<0)return null;
      if(b==null||b<0&&!part.includes('-'))days.add(a);else{if(b<0)return null;for(let i=a;;i=(i+1)%7){days.add(i);if(i===b)break}}}
    let ranges=[];
    if(/^(off|closed)$/i.test(timeStr))ranges=[];
    else{for(const tr of timeStr.split(',')){const t=/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\+?$/.exec(tr.trim());if(!t)return null;
      ranges.push([+t[1]*60+ +t[2],+t[3]*60+ +t[4]])}}
    rules.push({days,ranges});
  }
  return rules.length?rules:null;
}
function openState(oh,now=new Date()){
  const rules=parseOH(oh);if(!rules)return null;if(rules==='24/7')return{open:true,until:''};
  const forDay=d=>{let r=null;for(const x of rules)if(x.days.has(d))r=x.ranges;return r||[]};
  const today=now.getDay(),m=now.getHours()*60+now.getMinutes(),fmt=v=>`${String(Math.floor(v/60)%24).padStart(2,'0')}:${String(v%60).padStart(2,'0')}`;
  for(const[a,b]of forDay(today)){const end=b<=a?b+1440:b;if(m>=a&&m<end)return{open:true,until:fmt(end)}}
  for(const[a,b]of forDay((today+6)%7)){const end=b<=a?b:b-1440;if(end>0&&m<end)return{open:true,until:fmt(end)}}
  return{open:false};
}
function kindOf(t){
  const m=t.man_made,b=t.building,h=t.historic;
  if(t.natural==='peak')return['Peak',100];
  if(m==='lighthouse')return['Lighthouse',30];
  if(m==='chimney')return['Chimney',60];
  if(m==='mast'||m==='communications_tower'||t['tower:type']==='communication')return['Mast',80];
  if(m==='water_tower')return['Water tower',30];
  if(m==='windmill'||h==='windmill')return['Windmill',18];
  if(m==='tower'||h==='tower')return['Tower',30];
  if(b==='cathedral')return['Cathedral',60];
  if(b==='church'||b==='chapel'||t.amenity==='place_of_worship')return['Church',30];
  if(h==='castle')return['Castle',20];
  if(h==='monument')return['Monument',12];
  return['Tall building',40];
}


/* ---------- icons (24px line drawings) ---------- */
const P={
church:'M12 2v5M10 4h4M6 22V12l6-5 6 5v10M4 22h16M10 22v-4a2 2 0 0 1 4 0v4',
cathedral:'M5 22V10l2-5 2 5v12M15 22V10l2-5 2 5v12M9 22v-7l3-3 3 3v7M3 22h18M12 16v2',
tower:'M9 22V7h6v15M8 7l4-5 4 5M7 22h10M11 11h2M11 15h2',
lighthouse:'M10 22l1-13h2l1 13M9 9h6M10 9V6h4v3M12 3v3M7 22h10M3 5l4 2M21 5l-4 2',
windmill:'M12 11L6 5M12 11l6-6M12 11l-6 6M12 11l6 6M10.5 22l.8-8h1.4l.8 8M8 22h8',
castle:'M4 22V8h2.5v2.5H9V8h2v4h2V8h2v2.5h2.5V8H20v14M10 22v-4a2 2 0 0 1 4 0v4M3 22h18',
chimney:'M10 22l1-15h2l1 15M8 22h8M13 4.5c1.5-1.5 3-.5 4.5-2M10.5 4c-.8-1 0-2.2 1-2.2',
mast:'M12 5v17M8 22l4-14 4 14M9.2 17h5.6M7 5a7 7 0 0 1 10 0M9.3 7.3a3.6 3.6 0 0 1 5.4 0',
water:'M7 3h10v6a5 5 0 0 1-10 0zM9 13l-2 9M15 13l2 9M8.2 18h7.6',
peak:'M2 20l7-12 3.5 5.5L15 10l7 10zM7.5 10.5l1.5 1.5 1.5-1.5',
tall:'M8 22V3h8v19M5 22h14M11 7h2M11 11h2M11 15h2',
monument:'M12 2l2 4v13h-4V6zM8 22h8M9 19h6',
pin:'M12 22s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
museum:'M3 9l9-6 9 6M5 10v9M9.5 10v9M14.5 10v9M19 10v9M3 21h18',
train:'M7 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 10h14M8 21l2-4M16 21l-2-4M9 13.5h.01M15 13.5h.01',
school:'M2 9l10-5 10 5-10 5zM6 11v5c3 2.2 9 2.2 12 0v-5M22 9v5',
music:'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
tree:'M12 22v-5M12 2l6 8h-3l4 6H5l4-6H6z',
anchor:'M12 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 8v14M4 13a8 8 0 0 0 16 0M8 11h8',
bridge:'M2 18h20M4 18v-4M20 18v-4M2 14h20M4 14a8 8 0 0 1 16 0',
street:'M12 22V3M5 6h12l2.5 2.5L17 11H5zM19 14H7l-2.5 2.5L7 19h12',
stadium:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18',
health:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
cafe:'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 2c-.6 1 .6 2 0 3.2M12 2c-.6 1 .6 2 0 3.2M4 22h13',
restaurant:'M7 2v20M4 2v6a3 3 0 0 0 6 0V2M17 22V2c-2.5 1.5-3.5 4-3.5 7.5S14.5 13 17 13',
bar:'M4 3h16l-8 9zM12 12v9M8 21h8M14.5 6.5L18 3',
pub:'M6 7h10v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM16 10h2a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-2M6 7a3 3 0 0 1 5-2.2A3 3 0 0 1 16 7M9.5 11v7M12.5 11v7',
burger:'M4 11a8 6 0 0 1 16 0zM3 14.5h18M5 17h14v1a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2z',
icecream:'M7 10a5 5 0 0 1 10 0zM7 10l5 12 5-12',
bakery:'M5 11a7 5 0 0 1 14 0v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2zM9 11v5M12 11v5M15 11v5',
walk:'M13.5 5a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM9 22l2.5-7.5L14 17v5M7 12.5L9.5 8l3.5.5 2 3.5 3 1M12 8.5l-1.5 6',
bike:'M5.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18.5 18.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5.5 15L9 8.5h6L18.5 15M9 8.5L12 15h-6.5M13.5 5.5H16l-1 3',
sunny:'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 1.5v2.5M12 20v2.5M4.2 4.2l1.8 1.8M18 18l1.8 1.8M1.5 12H4M20 12h2.5M4.2 19.8L6 18M18 6l1.8-1.8',
cloud:'M17.5 19H8a5 5 0 1 1 1-9.9A6 6 0 0 1 20.5 12a3.5 3.5 0 0 1-3 7z',
moon:'M20.5 13.5A8.5 8.5 0 1 1 10.5 3.5a6.5 6.5 0 0 0 10 10z',
camera:'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
book:'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5zM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5'};
const svgIcon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n]||P.pin}"/></svg>`;
const SKYICON={Church:'church',Cathedral:'cathedral',Tower:'tower',Lighthouse:'lighthouse',Windmill:'windmill',Castle:'castle',Chimney:'chimney',Mast:'mast','Water tower':'water',Peak:'peak',Hill:'peak',Skyscraper:'tall','Tall building':'tall',Monument:'monument'};
// guess what a Wikipedia article is about from its title. Words in English, Danish, Norwegian,
// Swedish, German, Dutch, French, Spanish, Catalan, Italian, Portuguese and Polish. First match wins, so the
// more specific kinds come first. < and > mark a whole-word edge (works with letters like å, ó, ł).
const HW=src=>new RegExp(src.replace(/</g,'(?:^|[^\\p{L}])').replace(/>/g,'(?=[^\\p{L}]|$)'),'iu');
const HISTICON=[
[HW('domkirke|domkyrka|cathedral|cathédrale|kathedraal|kathedrale|catedral|cattedrale|katedra|<duomo>|<dom>|<sé>|minster'),'cathedral'],
[HW('kirke|kirche|kyrka|church|chapel|kapel|église|basilica|basílica|basilika|<kerk|kerk>|iglesia|igreja|chiesa|capilla|cappella|capela|kościół|bazylika|abbey|abbaye|abadía|abbazia|klooster|kloster|klasztor|mosteiro|convento|església|sagrada|monasterio|monastero|mosque|moské|moschee|mezquita|synagog|sinagoga|templ'),'church'],
[HW('<slot>|slott|castle|<borg>|burg>|schloss|château|herregård|manor|palace|palæ|palais|kasteel|paleis|castillo|castello|castelo|alcázar|alcazar|palacio|palazzo|palácio|zamek|pałac|fortress|fortaleza|fortezza|festung|<fort>|<forte>|citadel|cittadella|ciudadela'),'castle'],
[HW('museum|musée|museet|museo|museu|muzeum|galleri|gallery|galleria|galería|pinacoteca|kunsthal|kunsthalle|rijksmuseum|<aros>'),'museum'],
[HW('station|banegård|bahnhof|<gare>|letbane|tram|railway|jernbane|järnväg|airport|lufthavn|flughafen|aeropuerto|aeroporto|lotnisko|terminal|estación|estacion|stazione|estação|dworzec|stacja|<metro>|centraal'),'train'],
[HW('skole|skola|school|schule|school|universit|gymnasium|college|akademi|academia|accademia|lycée|liceo|liceum|institut|escuela|escola|scuola|szkoła|colegio|collegio|hogeschool'),'school'],
[HW('teater|theatre|theater|teatro|teatr|théâtre|musikhus|konserthus|concertgebouw|koncert|concert|opera|ópera|cinema|biograf|auditorio|auditorium|filharmoni|philharmoni|<scene>'),'music'],
[HW('stadion|stadium|stadio|estadio|estádio|<arena>|idræt|sports|velodrom'),'stadium'],
[HW('hospital|sygehus|sjukhus|krankenhaus|ziekenhuis|ospedale|szpital|klinik|clinic|clínica|clinica'),'health'],
[HW('<bro>|bridge|brücke|<brug>|<pont>|<ponte>|puente|<most>|viaduct|viadukt|viadotto|viaducto'),'bridge'],
[HW('havn|hamn|<hafen>|harbour|harbor|<port>|<haven>|marina|<kaj>|<bugt>|<bay>|fjord|<å>|river|<rio>|<río>|fiume|rivier|rzeka|<puerto>|<porto>|canal|kanal|<gracht>|<lago>|<laguna>|<meer>'),'anchor'],
[HW('park|parque|parco|<have>|garden|<hage>|trädgård|<tuin>|jardín|jardin|jardim|giardino|ogród|skov|<skog>|forest|wald>|<bosque>|<bosco>|<sø>|<sjö>|<lake>|strand|beach|playa|spiaggia|praia|plaża|botanisk|botanical|botánico|botanico|<isla>|<isola>|<ilha>'),'tree'],
[HW('tårn|<torn>|tower|turm|<tour>|<torre>|toren|wieża|campanile|belfry|belfort|lighthouse|fyr>|faro>'),'tower'],
[HW('statue|staty|estatua|estátua|statua|standbeeld|monument|monumento|pomnik|mindesmærke|denkmal|skulptur|sculpture|escultura|scultura|memorial|obelisk|obelisco|fountain|fontana|fuente|<fonte>|springbrunnen|<arc>|<arco>|triumph|triunfo|trionfo'),'monument'],
[HW('mølle|kvarn|windmill|<mill>|mühle|<molen>|molino|mulino|moinho|wiatrak'),'windmill'],
[HW('gade|gatan|<gata>|<vej>|<väg>|street|<road>|straße|strasse|<straat>|<calle>|<via>|<rua>|ulica|avenida|avenue|plads|<torg>|torget|square|<torv>|<plein>|<platz>|<plaza>|<piazza>|<praça>|<plaça>|<carrer>|<place>|rynek|kvarter|district|bydel|<barrio>|quartiere|<bairro>|<wijk>|viertel|<allé>|<gate>'),'street']];
const iconFor=it=>it.k==='tour'||it.k==='pin'?'pin':it.k==='spot'?'camera':it.k==='food'?((FOODKIND[Object.keys(FOODKIND).find(k=>FOODKIND[k][0]===it.kind)]||[0,0,'restaurant'])[2]):it.k==='sky'?(SKYICON[it.kind]||'pin'):((HISTICON.find(([re])=>re.test(it.name))||[0,'book'])[1]);
