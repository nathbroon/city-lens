// City Lens · Speech, saved places, search, the crosshair, pocket guide and route map.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- shared: speech and short summaries ---------- */
const sumCache=new Map();
function say(text){try{if(!('speechSynthesis' in window))return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang={da:'da-DK',no:'nb-NO',de:'de-DE',fr:'fr-FR'}[WL()]||'en-GB';speechSynthesis.speak(u)}catch(e){}}
function unlockSpeech(){try{const u=new SpeechSynthesisUtterance(' ');u.volume=0;speechSynthesis.speak(u)}catch(e){}}
async function shortSummary(x){if(sumCache.has(x.id))return sumCache.get(x.id);let r=null;try{r=await stopSummary(x)}catch(e){}sumCache.set(x.id,r);return r}
const firstSentences=(t,n=2)=>(String(t||'').match(/[^.!?]+[.!?]+/g)||[t||'']).slice(0,n).join(' ').trim();

/* ---------- saved, visited, sharing ---------- */
const LS=(k,v)=>{try{if(v===undefined)return JSON.parse(localStorage.getItem(k)||'null');localStorage.setItem(k,JSON.stringify(v))}catch(e){return null}};
let favs=LS('clFavs')||[],visited=LS('clVisited')||[];
const isFav=it=>favs.some(f=>f.id===it.id);
function toggleFav(it){if(isFav(it))favs=favs.filter(f=>f.id!==it.id);else favs.unshift({...clean(it),t:Date.now()});LS('clFavs',favs.slice(0,200));}
function shareUrl(lat,lon,name){const u=new URL(location.href.split('#')[0]);u.search='';u.searchParams.set('go',`${lat.toFixed(5)},${lon.toFixed(5)}`);if(name)u.searchParams.set('n',name);return u.toString()}
async function sharePlace(lat,lon,name,text){const url=shareUrl(lat,lon,name);
  try{if(navigator.share){await navigator.share({title:name||'City Lens',text:text||`Meet me at ${name}`,url});return}}catch(e){if(e&&e.name==='AbortError')return}
  try{await navigator.clipboard.writeText(url);note('Link copied. Paste it to a friend; it opens City Lens and guides them there.')}catch(e){note(url)}}
function infoActions(it){const body=$('#infoBody'),row=document.createElement('div');row.className='iact';
  const fav=document.createElement('button');fav.type='button';const upd=()=>{fav.textContent=isFav(it)?'★ Saved':'☆ Save'};upd();fav.onclick=()=>{toggleFav(it);upd()};
  const sh=document.createElement('button');sh.type='button';sh.textContent='Share';sh.onclick=()=>sharePlace(it.lat,it.lon,it.name,`${it.name} · via City Lens`);
  row.append(fav,sh);const h=body.querySelector('.meta');h?h.after(row):body.prepend(row)}
function openPin(it){const body=$('#infoBody');body.className=it.k;
  body.innerHTML=`<h2><i class="ic">${svgIcon(iconFor(it))}</i></h2><div class="meta"></div>
    <div class="gos"><button class="go" data-mode="foot">${svgIcon('walk')} Walk there</button><button class="go" data-mode="bike">${svgIcon('bike')} Cycle there</button></div><div id="pinMore"></div>`;
  body.querySelector('h2').append(it.name);body.querySelector('.meta').textContent=[it.kind,it.d!=null?`${fmtD(it.d)} away`:'',it.addr].filter(Boolean).join(' · ');
  openSheet('info');for(const b of body.querySelectorAll('.go'))b.onclick=()=>startNav(it,b.dataset.mode);infoActions(it);
  if(it.k==='bus')busBoard(it);if(it.k==='spot')spotInfo(it);}
// visited log: places you actually reach
function logVisits(){if(st.lat==null)return;let ch=false;
  for(const it of [...st.items,...favs]){if(!(it.k==='sky'||it.k==='food'||(it.k==='hist'&&iconFor(it)!=='street')||it.k==='pin'||it.k==='spot'))continue;
    if(dist(st.lat,st.lon,it.lat,it.lon)>(it.k==='sky'?45:28))continue;const v=visited.find(x=>x.id===it.id);
    if(v){if(Date.now()-v.t>3600e3){v.t=Date.now();v.n=(v.n||1)+1;ch=true}}else{visited.unshift({...clean(it),t:Date.now(),n:1});ch=true}}
  if(ch){visited.sort((a,b)=>b.t-a.t);LS('clVisited',visited.slice(0,300))}}
setInterval(logVisits,15000);
/* ---------- search and go ---------- */
let fTab='search',fSeq=0,fTimer=null,nomAt=0;
const FOODWORDS={pizza:'pizza',sushi:'sushi',burger:'burger',burgers:'burger',coffee:'coffee',café:'coffee',cafe:'coffee',bar:'bar',bars:'bar',pub:'pub',beer:'pub',bakery:'bakery',bread:'bakery',restaurant:'restaurant',food:'restaurant',ice:'ice cream',thai:'thai',indian:'indian',italian:'italian',chinese:'chinese',vegan:'vegan',vegetarian:'vegetarian',kebab:'kebab',ramen:'ramen',tapas:'tapas',breakfast:'breakfast',brunch:'brunch'};
function rowFor(it,onPick){const li=document.createElement('li');li.className=it.k;
  li.innerHTML='<i class="ic"></i><div><b></b><span></span></div><em></em>';li.querySelector('.ic').innerHTML=svgIcon(iconFor(it));li.querySelector('b').textContent=it.name;
  const os=it.k==='food'?openState(it.oh):null;
  li.querySelector('span').textContent=[it.k==='food'?(it.cuisine||it.kind):it.k==='hist'?'History':it.kind,os?(os.open?'Open':'Closed'):'',it.addr].filter(Boolean).join(' · ');
  li.querySelector('em').textContent=st.lat!=null?fmtD(dist(st.lat,st.lon,it.lat,it.lon)):'';li.onclick=()=>onPick(it);return li}
function renderList(items,empty){const L=$('#fList');L.textContent='';$('#fHint').textContent=items.length?'':empty;for(const it of items)L.appendChild(rowFor(it,x=>openInfo(x)))}
async function runSearch(){
  const q0=$('#fQ').value.trim(),my=++fSeq;if(fTab!=='search')return;
  if(!q0){renderList([],'Search for a place by name, an address, or something like “pizza open now” or “bar”.');return}
  let q=q0.toLowerCase();const openNow=/\bopen( now)?\b/.test(q);q=q.replace(/\bopen( now)?\b/,'').replace(/\bnear( me)?\b/,'').trim();
  const words=q.split(/\s+/).filter(Boolean),cat=words.map(w=>FOODWORDS[w]).find(Boolean);
  const here=st.lat!=null,dd=it=>here?dist(st.lat,st.lon,it.lat,it.lon):0;
  let local=st.items.filter(it=>{const n=it.name.toLowerCase();
    if(cat&&it.k==='food'){const hay=`${n} ${(it.cuisine||'').toLowerCase()} ${it.kind.toLowerCase()}`;if(!(hay.includes(cat)||(cat==='coffee'&&it.cat==='coffee')||(cat==='bar'&&it.cat==='drink')||(cat==='pub'&&it.kind==='Pub')))return false}
    else if(!words.every(w=>n.includes(w)))return false;
    if(openNow&&it.k==='food'){const os=openState(it.oh);if(os&&!os.open)return false}return true});
  local.sort((a,b)=>dd(a)-dd(b));local=local.slice(0,25);
  renderList(local,'Searching…');if(local.length)$('#fHint').textContent='Searching for more…';
  // addresses and places further away, from OpenStreetMap's search (Nominatim, max one request a second)
  const wait=Math.max(0,1100-(Date.now()-nomAt));await new Promise(r=>setTimeout(r,wait));if(my!==fSeq)return;nomAt=Date.now();
  try{const vb=here?`&viewbox=${(st.lon-.25).toFixed(3)},${(st.lat+.15).toFixed(3)},${(st.lon+.25).toFixed(3)},${(st.lat-.15).toFixed(3)}`:'';
    const j=await(await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=${WL()}&q=${encodeURIComponent(q)}${vb}`,{signal:timeout(10000)})).json();
    if(my!==fSeq)return;
    const more=(j||[]).map(r=>({k:'pin',id:'n'+r.osm_type+r.osm_id,name:r.name||r.display_name.split(',')[0],kind:(r.type||'').replace(/_/g,' '),addr:r.display_name.split(',').slice(1,3).join(',').trim(),lat:+r.lat,lon:+r.lon}))
      .filter(r=>!local.some(l=>l.name===r.name&&dist(l.lat,l.lon,r.lat,r.lon)<80));
    more.sort((a,b)=>dd(a)-dd(b));renderList([...local,...more].slice(0,30),'Nothing found. Try another spelling, or a street name.')}
  catch(e){if(my===fSeq)$('#fHint').textContent=local.length?'':'Search isn’t available right now.'}
}
function showTab(t){fTab=t;for(const b of document.querySelectorAll('#fTabs .chip'))b.setAttribute('aria-pressed',b.dataset.v===t);$('#fForm').hidden=t!=='search';$('#fMeet').parentElement.hidden=t!=='search';
  if(t==='search')runSearch();
  else if(t==='saved')renderList(favs,'Nothing saved yet. Tap ☆ Save on any place.');
  else renderList(visited.map(v=>({...v,addr:new Date(v.t).toLocaleDateString([], {day:'numeric',month:'short'})+(v.n>1?` · ${v.n} visits`:'')})),'Places you reach are logged here automatically.')}
for(const b of document.querySelectorAll('#fTabs .chip'))b.onclick=()=>showTab(b.dataset.v);
$('#fQ').addEventListener('input',()=>{clearTimeout(fTimer);fTimer=setTimeout(runSearch,350)});
$('#fForm').addEventListener('submit',e=>{e.preventDefault();clearTimeout(fTimer);runSearch();$('#fQ').blur()});
$('#tFind').onclick=()=>{openSheet('findS');showTab(fTab)};
$('#fMeet').onclick=()=>{if(st.lat==null){note('Waiting for your location…');return}sharePlace(st.lat,st.lon,'Meet here','Meet me here · City Lens')};
// opened from a shared link: guide there once we know where we are
let pendingGo=null;{const u=new URLSearchParams(location.search),g=u.get('go');if(g){const[la,lo]=g.split(',').map(Number);if(isFinite(la)&&isFinite(lo)){pendingGo={k:'pin',id:'go'+g,name:u.get('n')||'Shared place',kind:'Shared with you',lat:la,lon:lo};
  const w=document.querySelector('#introWhere');if(w)w.textContent=`Shared place: ${pendingGo.name}`;}}}
function takePendingGo(){if(pendingGo&&st.lat!=null&&!st.demo){const g=pendingGo;pendingGo=null;startNav(g,'foot');note(`Guiding you to ${g.name}`)}}

/* ---------- "What's that?" crosshair ---------- */
let aimT=null,aimSince=0,aimSpoke=null;
$('#tAim').onclick=()=>{st.aim=!st.aim;$('#tAim').setAttribute('aria-pressed',st.aim);document.body.classList.toggle('aim',st.aim);aimT=null;$('#aimCard').classList.remove('on');
  if(st.aim){unlockSpeech();note('Aim the circle at a building or place. Hold it there to hear about it.')}};
function aimPick(hf){
  // whatever lies closest to the centre of the view, preferring nearer and taller things
  let best=null,bs=1e9;
  for(const it of shown){if(!(st.on[it.k]||(nav&&it===nav.target)))continue;const d=Math.abs(norm(it.b-st.heading));if(d>Math.min(7,hf/3))continue;
    const sc=d*1.6+Math.min(it.d,3000)/400-(it.k==='sky'?1.2:0);if(sc<bs){bs=sc;best=it}}
  return best;
}
function aimUpdate(now,hf){
  if(!st.aim||isFlat)return;const it=aimPick(hf),card=$('#aimCard');
  if(it!==aimT){aimT=it;aimSince=now;$('#reticle').style.setProperty('--p',0);
    if(!it){card.classList.remove('on');return}
    card.classList.add('on');card.className='on '+it.k;card.querySelector('.ic').innerHTML=svgIcon(iconFor(it));card.querySelector('b').textContent=it.name;
    card.querySelector('.m').textContent=`${it.kind||(it.k==='hist'?'History':'Place')} · ${fmtD(it.d)} ${cardOf(it.b)}`;const p=card.querySelector('p');p.textContent='';
    shortSummary(it).then(r=>{if(aimT===it)p.textContent=r?firstSentences(r.text,2):''})}
  if(!it)return;const held=Math.min(1,(now-aimSince)/1500);$('#reticle').style.setProperty('--p',held.toFixed(3));busyUntil=now+100;
  if(held>=1&&aimSpoke!==it.id){aimSpoke=it.id;shortSummary(it).then(r=>{if(aimT===it)say(`${it.name}. ${r?firstSentences(r.text,3):''}`)})}
}
$('#aimMore').onclick=()=>{if(aimT)openInfo(aimT)};$('#aimWalk').onclick=()=>{if(aimT)startNav(aimT,'foot')};

/* ---------- pocket guide: announces places as you walk ---------- */
let wakeLock=null;const announced=new Set();let lastSaid=0;
async function keepAwake(on){try{if(on&&'wakeLock' in navigator){wakeLock=await navigator.wakeLock.request('screen')}else if(!on&&wakeLock){await wakeLock.release();wakeLock=null}}catch(e){}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&st.pocket)keepAwake(true)});
function setPocket(on){st.pocket=on;$('#pocket').checked=on;$('#pocketInfo').hidden=!on;keepAwake(on);
  if(on){unlockSpeech();say('Pocket guide on. I’ll tell you about places as you pass them.');lastSaid=Date.now()}}
$('#pocket').onchange=e=>setPocket(e.target.checked);$('#pocketInfo').onclick=()=>openSheet('tourS');
async function pocketCheck(){
  if(!st.pocket||st.lat==null||Date.now()-lastSaid<35000||(tour&&tour.active))return;
  let best=null,bd=1e9;
  for(const it of st.items){if(announced.has(it.id))continue;if(!(it.k==='sky'||(it.k==='hist'&&iconFor(it)!=='street')))continue;
    const d=dist(st.lat,st.lon,it.lat,it.lon),lim=it.k==='sky'?120:(NOTABLE.has(iconFor(it))?70:45);if(d>lim)continue;
    const sc=d-(NOTABLE.has(iconFor(it))||it.k==='sky'?40:0);if(sc<bd){bd=sc;best=it}}
  if(!best)return;announced.add(best.id);lastSaid=Date.now();
  const r=await shortSummary(best);if(!r||!r.text)return;
  let side='Nearby';if(st.course!=null){const rel=norm(bear(st.lat,st.lon,best.lat,best.lon)-st.course);side=Math.abs(rel)<35?'Ahead':Math.abs(rel)>145?'Behind you':rel<0?'On your left':'On your right'}
  say(`${side}: ${best.name}. ${firstSentences(r.text,2)}`);note(`🎧 ${best.name}`);
}
setInterval(pocketCheck,5000);

/* ---------- 2D route map ---------- */
const mini=$('#mini'),mc=$('#mc'),mcx=mc.getContext('2d');let miniT=0;
mini.addEventListener('click',()=>{mini.classList.toggle('big');mini.setAttribute('aria-label',mini.classList.contains('big')?'Route map, tap to shrink':'Route map, tap to enlarge');setTimeout(drawMini,240)});
async function loadStreets(n){
  // plain lines for the paths and streets around the route
  let s0=Infinity,w0=Infinity,n0=-Infinity,e0=-Infinity;
  for(const p of n.pts){s0=Math.min(s0,p.lat);n0=Math.max(n0,p.lat);w0=Math.min(w0,p.lon);e0=Math.max(e0,p.lon)}
  const pad=Math.max(.0012,(n0-s0)*.25),padx=Math.max(.002,(e0-w0)*.25);
  if((n0-s0+2*pad)*(e0-w0+2*padx)>.004)return; // very long routes: skip the street layer
  const bb=[s0-pad,w0-padx,n0+pad,e0+padx].map(v=>v.toFixed(5)).join(',');
  const q=`[out:json][timeout:20][bbox:${bb}];way["highway"~"^(footway|path|pedestrian|cycleway|steps|living_street|residential|service|unclassified|tertiary|secondary|primary|trunk|track|bridleway)$"];out geom qt 4000;`;
  for(const ep of OVER){try{const r=await fetch(ep+'?data='+encodeURIComponent(q),{signal:timeout(20000)});if(!r.ok)throw 0;
    const j=await r.json();n.streets=(j.elements||[]).filter(w=>w.geometry).map(w=>({major:/^(primary|secondary|tertiary|trunk)$/.test(w.tags?.highway),g:w.geometry.map(g=>[g.lat,g.lon])}));drawMini();return}catch(e){}}
}
function drawMini(){
  if(!nav||st.lat==null)return;const n=nav,big=mini.classList.contains('big');
  const dpr=devicePixelRatio||1,W=mc.clientWidth,H=mc.clientHeight;if(!W||!H)return;
  if(mc.width!==Math.round(W*dpr)||mc.height!==Math.round(H*dpr)){mc.width=Math.round(W*dpr);mc.height=Math.round(H*dpr)}
  const c=mcx;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,W,H);
  // fit the route, you and the destination, north up
  let s0=st.lat,n0=st.lat,w0=st.lon,e0=st.lon;
  for(const p of[...n.pts,n.target]){s0=Math.min(s0,p.lat);n0=Math.max(n0,p.lat);w0=Math.min(w0,p.lon);e0=Math.max(e0,p.lon)}
  const lat0=(s0+n0)/2,lon0=(w0+e0)/2,kx=111320*Math.cos(rad(lat0)),ky=111320;
  const wM=Math.max(60,(e0-w0)*kx),hM=Math.max(60,(n0-s0)*ky),m=big?28:14,sc=Math.min((W-2*m)/wM,(H-2*m)/hM);
  const X=lon=>W/2+(lon-lon0)*kx*sc,Y=lat=>H/2-(lat-lat0)*ky*sc;
  const line=(pts,f)=>{c.beginPath();pts.forEach((p,i)=>{const x=X(p[1]),y=Y(p[0]);i?c.lineTo(x,y):c.moveTo(x,y)});f()};
  c.lineCap='round';c.lineJoin='round';
  if(TILEOK!==false)drawTiles(c,(la,lo)=>[X(lo),Y(la)],[s0,w0,n0,e0],TH.light?(big?MINIBIG_L:MINISTYLE_L):(big?MINIBIG:MINISTYLE));
  else if(n.streets)for(const w of n.streets){line(w.g,()=>{c.strokeStyle=w.major?'rgba(180,192,205,.4)':'rgba(180,192,205,.22)';c.lineWidth=w.major?(big?2:1.3):(big?1:.7);c.stroke()})}
  // straight line to the destination
  c.setLineDash([3,6]);c.beginPath();c.moveTo(X(st.lon),Y(st.lat));c.lineTo(X(n.target.lon),Y(n.target.lat));c.strokeStyle='rgba(170,185,200,.35)';c.lineWidth=1;c.stroke();c.setLineDash([]);
  const col=getComputedStyle(document.documentElement).getPropertyValue('--'+n.target.k).trim()||'#fff';
  const done=n.pts.slice(0,n.idx+1).map(p=>[p.lat,p.lon]),todo=n.pts.slice(n.idx).map(p=>[p.lat,p.lon]);
  if(done.length>1)line(done,()=>{c.strokeStyle=TH.done;c.lineWidth=big?2.5:1.8;c.setLineDash([2,5]);c.stroke();c.setLineDash([])});
  line(todo,()=>{c.strokeStyle=TH.casing;c.lineWidth=big?11:7;c.stroke();c.strokeStyle=TH.route;c.lineWidth=big?5.5:3.5;c.stroke()});
  if(tour&&tour.active)tour.stops.forEach((x,i)=>{if(i<=tour.i)return;const sx=X(x.lon),sy=Y(x.lat);if(sx<0||sy<0||sx>W||sy>H)return;
    c.beginPath();c.arc(sx,sy,big?10:6,0,7);c.fillStyle='rgba(155,226,122,.9)';c.fill();if(big){c.fillStyle='#0f1a0a';c.font='700 11px system-ui';c.textAlign='center';c.fillText(i+1,sx,sy+4)}});
  // destination
  const tx=X(n.target.lon),ty=Y(n.target.lat);c.beginPath();c.arc(tx,ty,big?9:6,0,7);c.fillStyle=col;c.fill();c.lineWidth=2.5;c.strokeStyle='#fff';c.stroke();
  // you, with a cone for the way you face
  const ux=X(st.lon),uy=Y(st.lat),a=rad(st.heading-90),r=big?34:20;
  c.beginPath();c.moveTo(ux,uy);c.arc(ux,uy,r,a-.45,a+.45);c.closePath();c.fillStyle='rgba(80,160,255,.3)';c.fill();
  c.beginPath();c.arc(ux,uy,big?7:5,0,7);c.fillStyle='#3d8bff';c.fill();c.lineWidth=2.5;c.strokeStyle='#fff';c.stroke();
  // north marker and, when large, a scale bar
  c.fillStyle=TH.ink;c.font=`700 ${big?13:10}px system-ui`;c.textAlign='center';c.fillText('N',W-(big?18:11),big?22:14);
  c.beginPath();c.moveTo(W-(big?18:11),big?26:17);c.lineTo(W-(big?22:14),big?34:23);c.lineTo(W-(big?14:8),big?34:23);c.fill();
  if(big){const target=[50,100,200,500,1000,2000,5000].find(v=>v*sc>60)||100,len=target*sc,x0=W-16-len,y0=H-22;
    c.strokeStyle=TH.ink;c.lineWidth=2;c.beginPath();c.moveTo(x0,y0-5);c.lineTo(x0,y0);c.lineTo(x0+len,y0);c.lineTo(x0+len,y0-5);c.stroke();
    c.font='600 11.5px system-ui';c.fillText(target<1000?target+' m':target/1000+' km',x0+len/2,y0-7)}
}
