// City Lens · Walking guidance and walking tours.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- walking guidance ---------- */
let nav=null,navBusy=false;
const rc=$('#rc'),rcx=rc.getContext('2d');let rcDirty=false;
const cardName=b=>['north','north-east','east','south-east','south','south-west','west','north-west'][Math.round(b/45)%8];
const TURN={left:'Turn left',right:'Turn right','slight left':'Bear left','slight right':'Bear right','sharp left':'Sharp left','sharp right':'Sharp right',straight:'Go straight',uturn:'Turn around'};
function stepText(x,tname){
  const m=x.maneuver||{},on=x.name?` onto ${x.name}`:'';
  if(m.type==='depart')return`Head ${cardName(m.bearing_after||0)}${x.name?' on '+x.name:''}`;
  if(m.type==='arrive')return`Arrive at ${tname}`;
  if(m.type==='roundabout'||m.type==='rotary')return`Take the roundabout${on}`;
  if(m.type==='continue'||m.type==='new name')return`Continue${on}`;
  return(TURN[m.modifier]||'Continue')+on;
}
function nearestIdx(pts,lat,lon,from,to){
  const c=Math.cos(rad(lat));let bi=from,bd=Infinity;
  for(let i=Math.max(0,from);i<Math.min(pts.length,to);i++){const dy=pts[i].lat-lat,dx=(pts[i].lon-lon)*c,d=dx*dx+dy*dy;if(d<bd){bd=d;bi=i}}
  return bi;
}
function buildPath(coords){ // densify to ~4 m so the ground path and progress are smooth
  const pts=[{lat:coords[0][1],lon:coords[0][0],s:0}];let cum=0;
  for(let i=1;i<coords.length;i++){const[plo,pla]=coords[i-1],[lo,la]=coords[i],seg=dist(pla,plo,la,lo),n=Math.max(1,Math.ceil(seg/4));
    for(let k=1;k<=n;k++){const f=k/n;pts.push({lat:pla+(la-pla)*f,lon:plo+(lo-plo)*f,s:cum+seg*f})}cum+=seg}
  return{pts,total:cum};
}
async function routeTo(target,quiet){
  if(navBusy||st.lat==null)return;navBusy=true;
  const from={lat:st.lat,lon:st.lon},mode0=nav?nav.mode:'foot';let path,steps=[],routed=false,dur=0;
  try{
    const mode=nav?nav.mode:'foot';const u=`https://routing.openstreetmap.de/routed-${mode==='bike'?'bike':'foot'}/route/v1/driving/${from.lon.toFixed(6)},${from.lat.toFixed(6)};${target.lon.toFixed(6)},${target.lat.toFixed(6)}?overview=full&geometries=geojson&steps=true`;
    const r=await fetch(u,{signal:timeout(15000)});const j=await r.json();
    if(j.code!=='Ok'||!j.routes?.length)throw new Error(j.code||'no route');
    path=buildPath(j.routes[0].geometry.coordinates);routed=true;dur=j.routes[0].duration;
    for(const leg of j.routes[0].legs)for(const x of leg.steps){const[lo,la]=x.maneuver.location;const i=nearestIdx(path.pts,la,lo,0,path.pts.length);steps.push({s:path.pts[i].s,text:stepText(x,target.name),type:x.maneuver.type})}
  }catch(e){
    path=buildPath([[from.lon,from.lat],[target.lon,target.lat]]);
    steps=[{s:path.total,text:`Arrive at ${target.name}`,type:'arrive'}];
    if(!quiet)note(`No ${mode0==='bike'?'cycling':'walking'} route found, so showing a straight line.`);
  }
  navBusy=false;
  if(nav&&nav.target.id!==target.id&&quiet)return;
  const keep=nav&&nav.target.id===target.id?nav.target:target;
  nav={target:keep,mode:mode0,pts:path.pts,total:path.total,steps,routed,dur:dur||path.total/(mode0==='bike'?4.2:1.35),idx:0,t:Date.now(),arrived:false,streets:nav&&nav.target.id===target.id?nav.streets:null};
  if(!nav.streets&&TILEOK===false)loadStreets(nav);
  document.body.classList.add('nav');document.body.style.setProperty('--gc',`var(--${keep.k})`);
  $('#gArrow').style.background=`var(--${keep.k})`;
  navUpdate();build();
}
function startNav(it,mode='foot'){
  const t=clean(it);t.el=null;
  if(nav&&nav.target.el)nav.target.el.remove();
  nav={target:t,mode,pts:[{lat:st.lat,lon:st.lon,s:0},{lat:t.lat,lon:t.lon,s:dist(st.lat,st.lon,t.lat,t.lon)}],total:dist(st.lat,st.lon,t.lat,t.lon),dur:dist(st.lat,st.lon,t.lat,t.lon)/(mode==='bike'?4.2:1.35),steps:[],routed:false,streets:null,idx:0,t:Date.now(),arrived:false};
  document.body.classList.add('nav');$('#gArrow').style.background=`var(--${t.k})`;
  $('#gText b').textContent=mode==='bike'?'Finding a cycling route…':'Finding a walking route…';$('#mini').classList.remove('big');$('#gText span').textContent=t.name;
  openSheet('');build();routeTo(t,false);
}
function stopNav(){if(tour&&tour.active&&nav){tour.active=false;tour=null}if(nav&&nav.target.el)nav.target.el.remove();mini.classList.remove('big');nav=null;document.body.classList.remove('nav');build()}
$('#gStop').onclick=stopNav;
function navUpdate(){
  if(!nav||st.lat==null)return;
  const n=nav,pla=G_.lat??st.lat,plo=G_.lon??st.lon,i=nearestIdx(n.pts,pla,plo,n.idx-25,n.idx+250);
  // if we jumped (or wandered), search the whole path once
  let idx=i,off=dist(pla,plo,n.pts[i].lat,n.pts[i].lon);
  if(off>30){idx=nearestIdx(n.pts,pla,plo,0,n.pts.length);off=dist(pla,plo,n.pts[idx].lat,n.pts[idx].lon)}
  n.idx=idx;n.off=off;
  const pos=n.pts[idx].s,left=Math.max(0,n.total-pos)+(n.routed?0:0),toT=dist(st.lat,st.lon,n.target.lat,n.target.lon);
  if((left<(tour?25:15)||toT<(tour?25:15))&&!n.arrived){n.arrived=true;if(tour&&tour.active){$('#gText b').textContent=`You've arrived`;$('#gText span').textContent=n.target.name;if(tour.home)openStop(true);else tourArrived();return}$('#gText b').textContent=`You've arrived`;$('#gText span').textContent=n.target.name;note(`You've arrived at ${n.target.name}.`);setTimeout(()=>{if(nav===n)stopNav()},8000);return}
  if(n.arrived)return;
  if(n.routed&&off>(n.mode==='bike'?45:35)&&Date.now()-n.t>20000){n.t=Date.now();note('Off the route, finding a new one…');routeTo(n.target,true)}
  const next=n.steps.find(x=>x.s>pos+4&&x.type!=='depart')||n.steps[n.steps.length-1];
  const ahead=next?next.s-pos:left;
  $('#gText b').textContent=next?(ahead<15?'Now: ':`In ${fmtD(ahead)}: `)+next.text:`Head towards ${n.target.name}`;
  $('#gText span').textContent=`${tour&&tour.active?(tour.home?'Heading back · ':`Stop ${tour.i+1} of ${tour.stops.length} · `):''}${fmtD(left)} · ${Math.max(1,Math.round(n.dur*left/Math.max(1,n.total)/60))} min ${n.mode==='bike'?'by bike':'walk'}${n.routed?'':' (straight line)'} · ${n.target.name}`;
}
function drawRoute(W,H,px,py,hf,now){
  // Camera view guidance needs only the compass: a beacon over the next turn, or an edge arrow when it's off-screen
  const n=nav;if(!n||st.lat==null||n.arrived)return;const c=rcx;
  const pos=n.pts[n.idx].s,next=n.steps.find(x=>x.s>pos+12&&x.type!=='depart'),wpS=next?next.s:n.total;
  const far=wpS-pos>150,aim=far?(n.pts.find(p=>p.s>=pos+60)||n.pts[n.pts.length-1]):(n.pts.find(p=>p.s>=wpS)||n.pts[n.pts.length-1]);
  const rel=norm(bear(st.lat,st.lon,aim.lat,aim.lon)-st.heading),hy=py(0);
  // the card arrow uses the same direction
  $('#gArrow svg').style.transform=`rotate(${rel.toFixed(1)}deg)`;
  const label=(far||!next?'Continue':next.text).replace(/^(.{30}).+$/,'$1…'),sub=fmtD(Math.max(0,wpS-pos));
  const pill=(x,y,t1,t2)=>{c.font='700 15px system-ui';const w1=c.measureText(t1).width;c.font='600 12.5px system-ui';const w=Math.max(w1,c.measureText(t2).width)+28;
    const L=Math.max(8,Math.min(W-8-w,x-w/2));c.fillStyle='rgba(5,8,12,.72)';c.beginPath();c.roundRect?c.roundRect(L,y-46,w,46,14):c.rect(L,y-46,w,46);c.fill();
    c.textAlign='center';c.fillStyle='#fff';c.font='700 15px system-ui';c.fillText(t1,L+w/2,y-26);c.font='600 12.5px system-ui';c.globalAlpha=.8;c.fillText(t2,L+w/2,y-10);c.globalAlpha=1};
  if(Math.abs(rel)<hf-4){
    const x=px(rel),base=Math.min(Math.max(hy+8,420),maxY-10),topY=Math.max(Math.min(base-60,400),base-130),pulse=(now%1600)/1600;
    const g=c.createLinearGradient(0,topY,0,base);g.addColorStop(0,'rgba(255,255,255,0)');g.addColorStop(.25,'rgba(255,255,255,.95)');g.addColorStop(1,'rgba(255,255,255,.95)');
    c.strokeStyle='rgba(5,8,12,.45)';c.lineWidth=7;c.beginPath();c.moveTo(x,topY+30);c.lineTo(x,base);c.stroke();
    c.strokeStyle=g;c.lineWidth=3.5;c.beginPath();c.moveTo(x,topY);c.lineTo(x,base);c.stroke();
    c.beginPath();c.ellipse(x,base,10+pulse*26,(10+pulse*26)*.32,0,0,7);c.strokeStyle=`rgba(255,255,255,${.8*(1-pulse)})`;c.lineWidth=2;c.stroke();
    c.beginPath();c.ellipse(x,base,7,2.4,0,0,7);c.fillStyle='#fff';c.fill();
    c.save();c.translate(x,topY+18);c.rotate(Math.PI/4);c.fillStyle='#fff';c.strokeStyle='rgba(5,8,12,.6)';c.lineWidth=2;c.fillRect(-8,-8,16,16);c.strokeRect(-8,-8,16,16);c.restore();
    // label beside the diamond, on whichever side has room
    c.font='700 15px system-ui';const lw=Math.max(c.measureText(label).width,90)+28,side=x+18+lw<W-6?1:-1,lx=side>0?x+18:x-18-lw;
    pill(lx+lw/2,topY+18+23,label,sub);
  }else{
    const right=rel>0,back=Math.abs(rel)>150,x=right?W-34:34,y=Math.max(150,Math.min(maxY-40,hy));
    c.save();c.translate(x,y);if(!right)c.scale(-1,1);
    c.beginPath();c.moveTo(-14,-24);c.lineTo(10,0);c.lineTo(-14,24);c.lineWidth=13;c.lineCap='round';c.lineJoin='round';c.strokeStyle='rgba(5,8,12,.5)';c.stroke();
    c.lineWidth=7;c.strokeStyle='#fff';c.stroke();c.restore();
    pill(right?W-60:60,y-34,back?'Turn around':right?'Turn right':'Turn left',`${Math.round(Math.abs(rel))}° · ${sub} to go`);
  }
}
/* ---------- walking tour ---------- */
let tour=null,plan=null;const tcfg={len:45,theme:'mix'};
const NOTABLE=new Set(['church','cathedral','castle','museum','monument','tower','windmill','bridge','music','school','stadium']);
function segSync(){for(const b of document.querySelectorAll('#tLen .chip'))b.setAttribute('aria-pressed',+b.dataset.v===tcfg.len);for(const b of document.querySelectorAll('#tTheme .chip'))b.setAttribute('aria-pressed',b.dataset.v===tcfg.theme)}
for(const b of document.querySelectorAll('#tLen .chip'))b.onclick=()=>{tcfg.len=+b.dataset.v;segSync();$('#tStart').hidden=true};
for(const b of document.querySelectorAll('#tTheme .chip'))b.onclick=()=>{tcfg.theme=b.dataset.v;segSync();$('#tStart').hidden=true};
segSync();
$('#tTour').onclick=()=>{if(tour&&tour.active){openStop(false);return}openSheet('tourS')};
function speak(t){try{if(!tour||!tour.voice||!('speechSynthesis' in window))return;speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(t);
  u.lang={da:'da-DK',no:'nb-NO',de:'de-DE',fr:'fr-FR'}[WL()]||'en-GB';speechSynthesis.speak(u)}catch(e){}}
function planTour(){
  if(st.lat==null)return null;
  const walkM=tcfg.len*60*1.3*.7,nStops=Math.max(3,Math.min(10,Math.round(tcfg.len/9))),F=1.3,loop=$('#tLoop').checked;
  for(const i of st.items){i.d=dist(st.lat,st.lon,i.lat,i.lon)}
  const pool=st.items.filter(i=>i.d<walkM/2&&(tcfg.theme==='landmarks'?(i.k==='sky'||(i.k==='hist'&&NOTABLE.has(iconFor(i)))):(i.k==='hist'||i.k==='sky')));
  const interest=i=>i.k==='sky'?1.6+(i.known?.3:0):NOTABLE.has(iconFor(i))?1.8:iconFor(i)==='street'?.6:1;
  let cur={lat:st.lat,lon:st.lon},used=0;const stops=[];
  while(stops.length<nStops){
    let best=null,bs=-1;
    for(const c of pool){
      if(stops.includes(c)||stops.some(x=>dist(x.lat,x.lon,c.lat,c.lon)<60))continue;
      const d=dist(cur.lat,cur.lon,c.lat,c.lon);if(d<40)continue;
      const back=loop?dist(c.lat,c.lon,st.lat,st.lon):0;if((used+d+back)*F>walkM)continue;
      const sc=interest(c)/(1+d/120)/(loop?1+back/walkM:1);if(sc>bs){bs=sc;best=c}
    }
    if(!best)break;used+=dist(cur.lat,cur.lon,best.lat,best.lon);stops.push(best);cur=best;
  }
  if($('#tCafe').checked&&stops.length>=2){
    const k=Math.ceil(stops.length/2),a=stops[k-1],b=stops[k]||{lat:st.lat,lon:st.lon};
    let best=null,bc=Infinity;
    for(const f of st.items){if(f.k!=='food'||!(f.cat==='coffee'||f.cat==='drink'))continue;const os=openState(f.oh);if(os&&!os.open)continue;
      const c=dist(a.lat,a.lon,f.lat,f.lon)+dist(f.lat,f.lon,b.lat,b.lon)-dist(a.lat,a.lon,b.lat,b.lon);if(c<bc){bc=c;best=f}}
    if(best&&bc<600)stops.splice(k,0,best);
  }
  return{stops:stops.map(clean),loop,start:{lat:st.lat,lon:st.lon}};
}
// ---- the planned tour: overview map, swap any stop, move the drink stop
const ICO_SWAP='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h13l-3-3M20 17H7l3 3"/></svg>';
const ICO_UP='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 14l6-6 6 6"/></svg>';
const ICO_DN='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 10l6 6 6-6"/></svg>';
const tourInterest=i=>i.k==='sky'?1.6+(i.known?.3:0):i.k==='food'?1:NOTABLE.has(iconFor(i))?1.8:iconFor(i)==='street'?.6:1;
function tourPool(x){
  if(x.k==='food')return st.items.filter(f=>f.k==='food'&&(f.cat==='coffee'||f.cat==='drink')&&!(openState(f.oh)&&!openState(f.oh).open));
  return st.items.filter(i=>tcfg.theme==='landmarks'?(i.k==='sky'||(i.k==='hist'&&NOTABLE.has(iconFor(i)))):(i.k==='hist'||i.k==='sky'));
}
// replace stop i with the alternative that adds the least walking, without dropping much in interest
function swapStop(i){
  const x=plan.stops[i],prev=i?plan.stops[i-1]:plan.start,next=plan.stops[i+1]||(plan.loop?plan.start:null);
  plan.tried=plan.tried||{};const tried=plan.tried[i]=plan.tried[i]||new Set([x.id]);
  const base=dist(prev.lat,prev.lon,x.lat,x.lon)+(next?dist(x.lat,x.lon,next.lat,next.lon):0),ix=tourInterest(x);
  let best=null,bc=Infinity;
  for(const c of tourPool(x)){
    if(tried.has(c.id)||plan.stops.some(s=>s.id===c.id||dist(s.lat,s.lon,c.lat,c.lon)<50))continue;
    const add=dist(prev.lat,prev.lon,c.lat,c.lon)+(next?dist(c.lat,c.lon,next.lat,next.lon):0)-base;
    const cost=add+Math.max(0,ix-tourInterest(c))*250;if(cost<bc){bc=cost;best=c}
  }
  if(!best||bc>900){note(tried.size>1?'No more nearby alternatives for that stop. Starting the list again.':'No good alternative nearby for that stop.');if(tried.size>1)plan.tried[i]=new Set([x.id]);return}
  tried.add(best.id);plan.stops[i]=clean(best);renderPlan(i);
}
function moveStop(i,d){const j=i+d;if(j<0||j>=plan.stops.length)return;[plan.stops[i],plan.stops[j]]=[plan.stops[j],plan.stops[i]];if(plan.tried){const t=plan.tried[i];plan.tried[i]=plan.tried[j];plan.tried[j]=t}renderPlan(j)}
let routeSeq=0;
async function routePlan(){
  const my=++routeSeq,sum=$('#tSum');sum.textContent='Working out the walking route…';
  try{const pts=[plan.start,...plan.stops,...(plan.loop?[plan.start]:[])].slice(0,25).map(p=>`${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
    const j=await(await fetch(`https://routing.openstreetmap.de/routed-foot/route/v1/driving/${pts}?overview=full&geometries=geojson`,{signal:timeout(15000)})).json();
    if(my!==routeSeq)return;const r=j.routes[0];plan.geom=r.geometry.coordinates;
    sum.textContent=`${fmtD(r.distance)} on foot · about ${Math.round(r.duration/60)} min walking plus ${plan.stops.length*4} min at stops${plan.loop?', back to where you started':''}.`}
  catch(e){if(my!==routeSeq)return;plan.geom=null;let m=0,p=plan.start;for(const x of[...plan.stops,...(plan.loop?[plan.start]:[])]){m+=dist(p.lat,p.lon,x.lat,x.lon)*1.3;p=x}
    sum.textContent=`About ${fmtD(m)} on foot (estimate) plus ${plan.stops.length*4} min at stops.`}
  drawTourMap();
}
function renderPlan(flash){
  const list=$('#tList');list.innerHTML='';let prev=plan.start;
  plan.stops.forEach((x,i)=>{const li=document.createElement('li');li.className=x.k==='food'?'food':'';if(i===flash)li.classList.add('flash');
    li.innerHTML='<div><b></b><span></span></div><em></em><div class="acts"></div>';
    li.querySelector('b').textContent=x.name;li.querySelector('span').textContent=x.k==='food'?`Drink stop · ${x.kind}`:x.k==='sky'?x.kind:'History';
    li.querySelector('em').textContent=fmtD(dist(prev.lat,prev.lon,x.lat,x.lon));
    const acts=li.querySelector('.acts'),btn=(ic,lab,fn,dis)=>{const b=document.createElement('button');b.type='button';b.innerHTML=ic;b.setAttribute('aria-label',lab);b.title=lab;b.disabled=!!dis;b.onclick=fn;acts.appendChild(b)};
    if(x.k==='food'){btn(ICO_UP,'Move the drink stop earlier',()=>moveStop(i,-1),i===0);btn(ICO_DN,'Move the drink stop later',()=>moveStop(i,1),i===plan.stops.length-1)}
    btn(ICO_SWAP,`Swap ${x.name} for something nearby`,()=>swapStop(i));
    list.appendChild(li);prev=x});
  $('#tMapBox').hidden=false;drawTourMap();routePlan();
}
function drawTourMap(){
  if(!plan)return;const cv=$('#tMap'),W=cv.clientWidth,H=cv.clientHeight;if(!W)return;const dpr=devicePixelRatio||1;
  if(cv.width!==Math.round(W*dpr)||cv.height!==Math.round(H*dpr)){cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr)}
  const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=TH.mapbg;c.fillRect(0,0,W,H);
  const pts=[plan.start,...plan.stops];let s0=Infinity,n0=-Infinity,w0=Infinity,e0=-Infinity;
  for(const p of pts.concat((plan.geom||[]).map(g=>({lat:g[1],lon:g[0]})))){s0=Math.min(s0,p.lat);n0=Math.max(n0,p.lat);w0=Math.min(w0,p.lon);e0=Math.max(e0,p.lon)}
  const lat0=(s0+n0)/2,lon0=(w0+e0)/2,kx=111320*Math.cos(rad(lat0)),sc=Math.min((W-50)/Math.max(80,(e0-w0)*kx),(H-50)/Math.max(80,(n0-s0)*111320));
  const X=lon=>W/2+(lon-lon0)*kx*sc,Y=lat=>H/2-(lat-lat0)*111320*sc;
  const pad=20/sc/111320;drawTiles(c,(la,lo)=>[X(lo),Y(la)],[s0-pad,w0-pad*2,n0+pad,e0+pad*2],TH.light?MINIBIG_L:MINIBIG);
  c.lineCap='round';c.lineJoin='round';
  const path=plan.geom?plan.geom.map(g=>[X(g[0]),Y(g[1])]):[...pts,...(plan.loop?[plan.start]:[])].map(p=>[X(p.lon),Y(p.lat)]);
  c.beginPath();path.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.strokeStyle=TH.casing;c.lineWidth=8;c.stroke();c.strokeStyle=TH.route;c.lineWidth=4;if(!plan.geom)c.setLineDash([6,6]);c.stroke();c.setLineDash([]);
  // start
  c.beginPath();c.arc(X(plan.start.lon),Y(plan.start.lat),7,0,7);c.fillStyle='#3d8bff';c.fill();c.lineWidth=2.5;c.strokeStyle='#fff';c.stroke();
  // numbered stops
  plan.stops.forEach((x,i)=>{const sx=X(x.lon),sy=Y(x.lat);c.beginPath();c.arc(sx,sy,11,0,7);c.fillStyle=x.k==='food'?getComputedStyle(document.documentElement).getPropertyValue('--food'):'#9be27a';c.fill();
    c.lineWidth=2;c.strokeStyle=TH.light?'#fff':'#0b1118';c.stroke();c.fillStyle='#0f1a0a';c.font='700 11.5px system-ui';c.textAlign='center';c.fillText(i+1,sx,sy+4)});
}
setInterval(()=>{if(plan&&$('#tourS').classList.contains('open'))drawTourMap()},700); // tiles arrive in the background
$('#tMake').onclick=()=>{
  plan=planTour();const sum=$('#tSum');
  if(!plan||!plan.stops.length){$('#tList').innerHTML='';$('#tMapBox').hidden=true;sum.textContent='Not enough places nearby for that tour yet. Wait for places to load, or try another theme or a longer tour.';$('#tStart').hidden=true;return}
  plan.tried={};$('#tStart').hidden=false;$('#tMake').textContent='Plan again';renderPlan();
};
$('#tStart').onclick=()=>{
  if(!plan)return;tour={...plan,i:0,active:true,voice:$('#tVoice').checked,home:false};
  speak(`Starting your tour. First stop: ${tour.stops[0].name}.`);
  startNav(tour.stops[0],'foot');
};
async function stopSummary(x){
  if(x.k==='food')return{text:`Time for a break at ${x.name}, a ${x.kind.toLowerCase()}${x.cuisine?' serving '+x.cuisine.toLowerCase():''}.`};
  let lang=x.lang||WL(),title=x.k==='hist'?x.name:'';
  if(x.k==='sky'&&x.wiki&&x.wiki.includes(':')){lang=x.wiki.split(':')[0];title=x.wiki.slice(x.wiki.indexOf(':')+1)}
  if(title)({lang,title}=await wikiPref(lang,title));
  if(!title)return{text:`${x.name}${x.kind?', a '+x.kind.toLowerCase():''}${x.known?', '+Math.round(x.h)+' metres tall':''}.`};
  try{const j=await(await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g,'_'))}`,{signal:timeout(10000)})).json();
    return{text:j.extract||x.name,img:j.thumbnail?.source}}catch(e){return{text:x.name}}
}
async function openStop(arrived){
  if(!tour)return;const x=tour.home?null:tour.stops[tour.i],b=$('#stopBody'),n=tour.stops.length;
  if(!x){b.innerHTML=`<p class="step">Tour complete</p><h2>${tour.loop?'Back where you started':'All stops visited'}</h2><p>You visited ${n} stops. Thanks for walking with City Lens.</p><div class="gos"><button class="go" id="sEnd">Finish</button></div>`;
    $('#sEnd').onclick=endTour;openSheet('stopS');speak('Tour complete. Thanks for walking with City Lens.');return}
  b.innerHTML=`<p class="step">${arrived?'You’ve arrived · ':''}Stop ${tour.i+1} of ${n}</p><h2></h2><div id="stopSum"><p>Loading…</p></div>
    <div class="gos"><button class="go" id="sNext">${tour.i+1<n?'Next stop':tour.loop?'Head back':'Finish tour'}</button><button class="go" id="sEnd" style="background:transparent;color:#fff;border:1px solid var(--line)">End tour</button></div>`;
  b.querySelector('h2').textContent=x.name;openSheet('stopS');
  $('#sNext').onclick=nextStop;$('#sEnd').onclick=endTour;
  const sm=await stopSummary(x),box=$('#stopSum');if(!box)return;box.innerHTML='';
  if(sm.img){const im=new Image();im.alt='';im.src=sm.img;box.appendChild(im)}
  const p=document.createElement('p');p.textContent=sm.text;box.appendChild(p);
  if(arrived)speak(`${x.name}. ${sm.text}`);
}
function tourArrived(){openStop(true)}
function nextStop(){
  try{speechSynthesis.cancel()}catch(e){}
  openSheet('');tour.i++;
  if(tour.i<tour.stops.length){speak(`Next stop: ${tour.stops[tour.i].name}.`);startNav(tour.stops[tour.i],'foot')}
  else if(tour.loop&&!tour.home){tour.home=true;tour.i=tour.stops.length;startNav({k:'tour',id:'home',name:'your starting point',lat:tour.start.lat,lon:tour.start.lon},'foot')}
  else{tour.home=true;openStop(true)}
}
function endTour(){try{speechSynthesis.cancel()}catch(e){}if(tour)tour.active=false;tour=null;openSheet('');stopNav()}
$('#gText').onclick=()=>{if(tour&&tour.active)openStop(false)};
