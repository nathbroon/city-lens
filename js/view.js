// City Lens · Tags in the camera view, the render loop and touch handling.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- labels ---------- */
const layer=$('#layer');let shown=[];
function geom(){
  st.gpos={lat:st.lat,lon:st.lon};
  for(const it of st.items){it.d=dist(st.lat,st.lon,it.lat,it.lon);it.b=bear(st.lat,st.lon,it.lat,it.lon);
    it.e=it.k==='sky'?deg(Math.atan2(it.h-EYE,Math.max(it.d,20))):0;it.score=it.k==='sky'?it.e:-it.d}
  const hist=st.items.filter(i=>i.k==='hist'&&i.d<=st.hr*1000&&i.d>8).sort((a,b)=>a.d-b.d).slice(0,40);
  const sky=st.items.filter(i=>i.k==='sky'&&i.d<=st.sr*1000*(i.kind==='Peak'?2:1)&&i.d>25).sort((a,b)=>b.score-a.score).slice(0,40);
  for(const i of st.items)if(i.k==='food')i.os=openState(i.oh);
  const food=st.items.filter(i=>i.k==='food'&&i.d<=st.fr*1000&&(st.ff==='all'||i.cat===st.ff)&&!(st.openNow&&i.os&&!i.os.open)).sort((a,b)=>a.d-b.d).slice(0,40);
  $('#nHist').textContent=`${hist.length} nearby`;$('#nSky').textContent=`${sky.length} landmarks`;$('#nFood').textContent=st.on.food?`${food.length} places`:'Cafés, bars';
  const spot=st.on.spot?st.items.filter(i=>i.k==='spot'&&i.d<=5000).map(i=>(i.sc=spotScore(i),i)).sort((a,b)=>b.sc-a.sc).slice(0,15):[];
  const bus=st.on.bus?st.items.filter(i=>i.k==='bus'&&i.d<=900).sort((a,b)=>a.d-b.d).slice(0,16):[];
  $('#nSpot').textContent=st.on.spot?`${spot.length} spots`:'Best views tonight';$('#nBus').textContent=st.on.bus?`${bus.length} stops`:'Stops, departures';
  shown=[...sky,...spot,...food,...bus,...hist];
  if(nav){const t=nav.target;t.d=dist(st.lat,st.lon,t.lat,t.lon);t.b=bear(st.lat,st.lon,t.lat,t.lon);t.e=t.k==='sky'?deg(Math.atan2((t.h||30)-EYE,Math.max(t.d,20))):0;
    shown=[t,...shown.filter(i=>i.id!==t.id)]}
  for(const it of shown){
    if(!it.el){it.el=document.createElement('div');it.el.className='lbl '+it.k+(nav&&it===nav.target?' tgt':'');
      it.el.innerHTML=(it.k==='sky'?'<i class="stem"></i>':'')+'<div class="pill"><i class="ic">'+svgIcon(iconFor(it))+'</i><div class="tx"><b></b><span></span></div></div>';
      it.el.querySelector('b').textContent=it.name;it.el.querySelector('.pill').addEventListener('click',()=>openInfo(it));layer.appendChild(it.el)}
    if(it.k==='food'){const sp=it.el.querySelector('span');sp.textContent=`${it.cuisine||it.kind} · ${fmtD(it.d)}`;
      if(it.os){const o=document.createElement('em');o.className=it.os.open?'op':'cl';o.style.fontStyle='normal';o.textContent=it.os.open?' · Open':' · Closed';sp.appendChild(o)}}
    else if(it.k==='spot'||it.k==='bus')it.el.querySelector('span').textContent=`${it.kind} · ${fmtD(it.d)}${it.k==='spot'&&it.dir!=null&&sunToday().set&&Math.abs(norm(it.dir-sunToday().set.az))<55?' · faces sunset':''}`;
    else it.el.querySelector('span').textContent=it.k==='sky'?`${it.kind} · ${fmtD(it.d)}${it.known?' · '+Math.round(it.h)+' m':''}`:fmtD(it.d)+' '+cardOf(it.b);
  }
  const keepEl=new Set(shown.map(i=>i.el));
  for(const el of layer.querySelectorAll('.lbl'))if(!keepEl.has(el)){el.style.display='none';if(el._it){el._it.vis=false;el._it.op=0}}
  for(const it of shown){it.el._it=it;const far=nav&&it===nav.target?0:Math.min(1,it.d/({sky:st.sr,hist:st.hr,food:st.fr,spot:5,bus:.9}[it.k]*1000));it.sc=+(1-.22*far).toFixed(3);
    it.el.style.setProperty('--s',it.sc);const hid=it.el.style.display!=='block';if(hid)it.el.style.display='block';const p=it.el.querySelector('.pill');it.w=p.offsetWidth*it.sc;it.hh=p.offsetHeight*it.sc;if(hid)it.el.style.display='none'}
}
function build(){for(const el of layer.querySelectorAll('.lbl'))el.remove();for(const it of st.items)it.el=null;if(nav)nav.target.el=null;geom()}

/* ---------- render ---------- */
// Pinhole focal length in CSS px, allowing for how object-fit:cover crops the camera image
let camOk=false;
function focal(W,H){return focal0(W,H)*(st.zoom||1)}
function focal0(W,H){
  if(st.explore)return W/2/Math.tan(rad(35)); // 70° across while browsing
  const v=$('#cam'),vw=v.videoWidth,vh=v.videoHeight,t=Math.tan(rad(st.cfov/2));
  if(camOk&&vw&&vh){const s=Math.max(W/vw,H/vh);return Math.max(vw,vh)/2/t*s}
  return Math.max(W,H)/2/t;
}
const fb=$('#fallback');let vel=0;
let lastT=performance.now(),maxY=innerHeight-200;
const tape=$('#tape'),tc=tape.getContext('2d');
let lastDraw=0,lastPoke=0,busyUntil=0;const poke=()=>{lastPoke=performance.now()};
for(const t of['pointerdown','pointermove','wheel','keydown'])addEventListener(t,poke,{passive:true});
function frame(){
  requestAnimationFrame(frame);
  const now0=performance.now();
  // full speed while things move; a few frames a second when still; battery saver caps both
  const moving=now0<busyUntil||drag||pz||Math.abs(vel)>.3||nav||st.on.wx||now0-lastPoke<1200||(st.hRaw!=null&&Math.abs(norm((isFlat&&st.topRaw!=null?st.topRaw:st.hRaw)+st.off-st.heading))>.25)||(st.elevRaw!=null&&Math.abs(st.elevRaw-st.elev)>.25);
  const iv=moving?(st.saver?33:0):(st.saver?250:150);
  if(now0-lastDraw<iv-2)return;lastDraw=now0;
  const now=now0,dt=Math.min(.1,(now-lastT)/1000);lastT=now;
  // adaptive smoothing: tiny wobbles are damped hard, real turns follow quickly
  if(st.explore&&!drag&&Math.abs(vel)>.5){st.heading=(st.heading-vel*dt+360)%360;vel*=Math.exp(-dt*4.5)}
  updFlat(now);
  const hT=isFlat&&st.topRaw!=null?st.topRaw:st.hRaw;
  if(hT!=null&&!st.explore){const dd=norm(hT+st.off-st.heading),ad=Math.abs(dd),tau=ad<1.5?.7:ad<5?.35:ad<15?.15:.06;
    st.heading=(st.heading+dd*(1-Math.exp(-dt/tau))+360)%360}
  if(!isFinite(st.heading))st.heading=isFinite(st.hRaw)?st.hRaw:0;
  if(!isFinite(st.elev))st.elev=0;
  if(st.elevRaw!=null&&!st.explore){const de=st.elevRaw-st.elev,tau=Math.abs(de)<1.5?.5:.15;st.elev+=de*(1-Math.exp(-dt/tau))}
  const glide=1-Math.exp(-dt/.14),fadeK=1-Math.exp(-dt/.11);
  const W=innerWidth,H=innerHeight,f=focal(W,H),hf=deg(Math.atan(W/2/f));st.hf=hf;
  const px=d=>W/2+f*Math.tan(rad(d)), py=e=>H/2-f*Math.tan(rad(Math.max(-80,Math.min(80,e-st.elev))));
  const hy=py(0);
  $('#horizon').style.transform=`translateY(${hy}px)`;
  if(fb.style.display==='block')fb.style.setProperty('--hy',Math.round(hy)+'px');
  // ground tags: distance maps (log scale) onto the band below the horizon — near = low, far = just under the horizon
  const dmin=20,dmax=Math.max(st.on.hist?st.hr*1000:0,st.on.food?st.fr*1000:0,st.on.spot?5000:0,st.on.bus?900:0,nav&&nav.target.k!=='sky'?Math.min(nav.target.d||0,10000):0,150);
  const band=Math.max(70,Math.min(H*.46,maxY-hy-34));
  const gy=d=>hy+26+band*(1-Math.min(1,Math.max(0,Math.log(Math.max(d,dmin)/dmin)/Math.log(dmax/dmin))));
  const dpr=devicePixelRatio||1;if(rc.width!==Math.round(W*dpr)||rc.height!==Math.round(H*dpr)){rc.width=Math.round(W*dpr);rc.height=Math.round(H*dpr)}
  rcx.setTransform(dpr,0,0,dpr,0,0);rcx.clearRect(0,0,W,H);
  if(st.on.hist||st.on.food||st.on.spot||st.on.bus){
    rcx.font='600 11px system-ui';rcx.textAlign='left';rcx.textBaseline='bottom';
    for(const r of[50,100,200,500,1000,2000,5000,10000]){if(r<dmin*1.5||r>dmax)continue;const y=gy(r);if(y>maxY||y<hy+10)continue;
      rcx.strokeStyle='rgba(255,255,255,.22)';rcx.lineWidth=1;rcx.setLineDash([3,7]);rcx.beginPath();rcx.moveTo(0,y);rcx.lineTo(W,y);rcx.stroke();
      rcx.fillStyle='rgba(255,255,255,.7)';rcx.fillText(r<1000?r+' m':r/1000+' km',8,y-3)}
    rcx.setLineDash([]);
  }
  const placed=[];
  for(const it of shown){try{
    const isT=nav&&it===nav.target,want=st.on[it.k]||isT;let ok=false,tgt=0;
    if(want){const d=norm(it.b-st.heading),ef=Math.min(1,Math.max(0,(hf+6-Math.abs(d))/9));
      if(Math.abs(d)<hf+6){
        const x=px(d),ay=py(it.e);
        const ground=it.k!=='sky',base=ground?gy(it.d):ay-it.hh/2-16,step=it.hh+6;
        const fits=y=>!placed.some(p=>Math.abs(p.x-x)<(p.w+it.w)/2+6&&Math.abs(p.y-y)<(p.h+it.hh)/2+4);
        let lane=-1;
        // sky tags stack upwards; ground tags nudge alternately down/up so they stay near their distance
        const LN=ground?[0,1,-1,2,-2,3,-3,4]:[0,1,2,3,4,5,6,7,8],off_=n=>ground?LN[n]*step:-n*step;
        if(it.vis&&it.lane!=null&&fits(base+off_(it.lane)))lane=it.lane; // keep the lane it had, to stop labels hopping
        else for(let n=0;n<LN.length;n++)if(fits(base+off_(n))){lane=n;break}
        const y=base+(lane>=0?off_(lane):0);
        if(lane>=0&&y>60&&y<maxY){ok=true;it.lane=lane;placed.push({x,y,w:it.w,h:it.hh});
          it.sy=it.vis&&it.sy!=null?it.sy+(y-it.sy)*glide:y;
          it.el.style.transform=`translate3d(${x.toFixed(1)}px,${it.sy.toFixed(1)}px,0)`;
          if(it.k==='sky'){const s=it.el.firstChild;s.style.top=it.hh/2+'px';s.style.height=Math.max(0,ay-it.sy-it.hh/2)+'px'}
          tgt=(isT||it.k==='sky'?1:Math.max(.6,1-it.d/({hist:st.hr,food:st.fr,spot:5,bus:.9}[it.k]*1000)*.45))*(isT?1:ef)}}}
    // fade rather than blink
    it.op=(it.op||0)+(tgt-(it.op||0))*fadeK;if(Math.abs(it.op-tgt)<.01)it.op=tgt;else busyUntil=now+120;
    if(it.op>.01){if(it.el.style.display!=='block')it.el.style.display='block';it.el.style.opacity=it.op.toFixed(3)}
    else if(it.el.style.display!=='none')it.el.style.display='none';
    it.vis=ok;
  }catch(e){reportErr(e)}}
  if(isFlat){drawFlat();}
  if(st.on.sun&&!isFlat)drawSun(px,py,hf,W);
  if(st.on.night&&!isFlat)drawNight(px,py,hf);
  if(st.on.wx&&!isFlat)drawWx(px,py,hf,W,H,dt);
  aimUpdate(now,hf);
  if(nav){drawRoute(W,H,px,py,hf,now);if(now-miniT>160){miniT=now;drawMini()}}
  // compass tape
  if(tape.width!==W*dpr){tape.width=W*dpr;tape.height=46*dpr}
  tc.setTransform(dpr,0,0,dpr,0,0);tc.clearRect(0,0,W,46);tc.fillStyle=TH.ink;tc.strokeStyle=TH.light?'rgba(14,22,32,.6)':'rgba(255,255,255,.7)';tc.textAlign='center';
  const span=hf+10;
  for(let a=Math.ceil((st.heading-span)/5)*5;a<=st.heading+span;a+=5){const d=norm(a-st.heading);if(Math.abs(d)>=89)continue;const x=px(d),deg5=((a%360)+360)%360;
    const big=deg5%45===0;tc.lineWidth=big?2:1;tc.beginPath();tc.moveTo(x,big?6:10);tc.lineTo(x,big?18:15);tc.stroke();
    if(big){tc.font='600 13px system-ui';tc.fillText(CARD[deg5/45],x,34)}else if(deg5%15===0){tc.font='11px system-ui';tc.globalAlpha=.7;tc.fillText(deg5,x,32);tc.globalAlpha=1}}
  tc.fillStyle='#fff';tc.beginPath();tc.moveTo(W/2-6,44);tc.lineTo(W/2+6,44);tc.lineTo(W/2,37);tc.fill();
}
let lastS='';
setInterval(()=>{
  const p=[`${Math.round(st.heading)}° ${cardOf(st.heading)}`];
  if(st.demo)p.push('demo location');else if(st.acc!=null)p.push(`GPS ±${Math.round(st.acc)} m`);else p.push('finding you…');
  if(isFlat)p.push(fm.free?'map: drag, pinch, twist · ◎ to follow you':'map view · lift the phone for the camera');
  else if(st.explore)p.push('explore: drag to look around');
  else if(st.src==='gyro')p.push('no compass: set north with compass correction');
  else if(!st.sensor)p.push(st.motion?'no direction sensor: drag to look around':'no motion data: drag to look around');
  p.push(`${shown.filter(i=>i.vis).length} in view`);
  const L={hist:'history',sky:'skyline',food:'food',spot:'photo spots',bus:'stops'};
  for(const k of['hist','sky','food','spot','bus']){if(!st.on[k])continue;if(load[k]==='loading')p.push(L[k]+' loading…');else if(load[k]==='error')p.push(L[k]+' retrying…')}
  const s=p.join(' · ');if(s!==lastS){$('#status').textContent=s;lastS=s}
},400);

/* ---------- touch: pan freely (Explore / no compass) or swipe to line tags up ---------- */
let drag=null,lastTap=0;
// pinch with two fingers to zoom the camera (1–6×); the 1× button jumps between 1×, 2× and 4×
st.zoom=1;const zp=new Map();let pz=null;
function setZoom(z){st.zoom=Math.max(1,Math.min(6,z));const v=$('#cam');v.style.transform=st.zoom>1.001?`scale(${st.zoom.toFixed(3)})`:'';
  $('#zoomBtn').textContent=(st.zoom<9.95?(Math.round(st.zoom*10)/10).toString():Math.round(st.zoom))+'×'}
layer.addEventListener('pointerdown',e=>{zp.set(e.pointerId,[e.clientX,e.clientY]);if(zp.size===2){const[a,b]=[...zp.values()];pz={d:Math.max(20,Math.hypot(a[0]-b[0],a[1]-b[1])),z:st.zoom};drag=null}},true);
addEventListener('pointermove',e=>{if(!zp.has(e.pointerId))return;zp.set(e.pointerId,[e.clientX,e.clientY]);
  if(pz&&zp.size>=2){const[a,b]=[...zp.values()];setZoom(pz.z*Math.hypot(a[0]-b[0],a[1]-b[1])/pz.d)}});
const zEnd=e=>{zp.delete(e.pointerId);if(zp.size<2)pz=null};addEventListener('pointerup',zEnd);addEventListener('pointercancel',zEnd);
// Safari's own page zoom (aA menu) makes everything smaller and persists per site; spot it and say how to fix it
let zoomTold=false;function checkPageZoom(){const sw=Math.min(screen.width,screen.height),iw=Math.min(innerWidth,innerHeight);
  if(!zoomTold&&sw&&iw>sw*1.08){zoomTold=true;setTimeout(()=>note('Everything looks smaller because Safari’s page zoom is below 100%. Tap aA in the address bar and choose 100%.'),1500)}}
addEventListener('resize',checkPageZoom);setTimeout(checkPageZoom,2000);
$('#zoomBtn').onclick=()=>{const P=[1,2,4],n=P.find(v=>v>st.zoom+.05)||1;setZoom(n)};
for(const t of['gesturestart','gesturechange','gestureend'])document.addEventListener(t,e=>e.preventDefault(),{passive:false});
const free=()=>st.explore||!st.sensor;
layer.addEventListener('pointerdown',e=>{
  if(e.target!==layer&&e.target.id!=='horizon')return;
  if(zp.size>1)return;
  const now=performance.now();vel=0;
  if(now-lastTap<320&&!free()){st.off=0;off.value=0;showSet();save();note('Alignment reset');lastTap=0;return}
  lastTap=now;
  drag={x:e.clientX,y:e.clientY,h:st.heading,e:st.elev,o:st.off,lx:e.clientX,t:now,moved:false};
  try{layer.setPointerCapture(e.pointerId)}catch(_){}
});
addEventListener('pointermove',e=>{
  if(!drag||pz)return;
  const k=2*(st.hf||30)/innerWidth,dx=e.clientX-drag.x,dy=e.clientY-drag.y,now=performance.now();
  if(Math.abs(dx)>4||Math.abs(dy)>4)drag.moved=true;
  vel=Math.max(-150,Math.min(150,(e.clientX-drag.lx)*k/Math.max(16,now-drag.t)*1000));drag.lx=e.clientX;drag.t=now;
  if(free()){st.heading=(drag.h-dx*k+360)%360;st.elev=Math.max(-30,Math.min(45,drag.e+dy*k))}
  else if(drag.moved){st.off=Math.round(norm(drag.o-dx*k));off.value=st.off;showSet();note(`Alignment ${st.off>0?'+':''}${st.off}° · double-tap to reset`)}
});
const endDrag=()=>{if(drag&&drag.moved&&!free())save();if(drag&&performance.now()-drag.t>80)vel=0;drag=null};
addEventListener('pointerup',endDrag);addEventListener('pointercancel',endDrag);
function setExplore(on){
  st.explore=on;vel=0;const b=$('#tExp');b.setAttribute('aria-pressed',on);b.querySelector('span').textContent=on?'Camera':'Explore';
  const v=$('#cam');
  if(on){v.style.display='none';fb.style.display='block';v.pause&&v.pause()}
  else{if(camOk){v.style.display='';fb.style.display='none';v.play&&v.play().catch(()=>{});setTimeout(checkCamera,300)}}
  note(on?'Explore mode: drag to look all around. Tap Camera to go back.':'Back to the camera view.');
}
$('#tExp').onclick=()=>setExplore(!st.explore);
addEventListener('keydown',e=>{if(st.sensor)return;if(e.key==='ArrowLeft')st.heading=(st.heading+355)%360;if(e.key==='ArrowRight')st.heading=(st.heading+5)%360});

/* ---------- sheets ---------- */
function openSheet(id){document.body.classList.toggle('sheeted',!!id);for(const s of document.querySelectorAll('.sheet'))s.classList.toggle('open',s.id===id)}
document.querySelectorAll('[data-close]').forEach(b=>b.addEventListener('click',()=>openSheet('')));
async function openInfo(it){
  if(it.k==='tour')return;
  if(st.lat!=null){it.d=dist(st.lat,st.lon,it.lat,it.lon);it.b=bear(st.lat,st.lon,it.lat,it.lon)}
  if(it.k==='pin'||it.k==='spot'||it.k==='bus'){openPin(it);return}
  const body=$('#infoBody'),where=`${fmtD(it.d)} away · ${Math.round(it.b)}° ${cardOf(it.b)}`;
  let title=it.name,lang=it.lang,link='';
  if(it.k==='hist')link=`https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g,'_'))}`;
  else if(it.wiki.includes(':')){[lang,title]=[it.wiki.split(':')[0],it.wiki.slice(it.wiki.indexOf(':')+1)];link=`https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g,'_'))}`}
  if(it.k==='food'){
    const os=openState(it.oh),dir=`https://www.google.com/maps/dir/?api=1&destination=${it.lat},${it.lon}&travelmode=walking`;
    const web=/^https?:\/\//i.test(it.web)?it.web:'';
    body.className='food';body.innerHTML=`<h2><i class="ic">${svgIcon(iconFor(it))}</i>${esc(it.name)}</h2>
     <div class="meta">${esc(it.kind)}${it.cuisine?' · '+esc(it.cuisine):''} · ${esc(where)}</div>
     ${os?`<p class="${os.open?'open':'closed'}">${os.open?'Open now'+(os.until?' until '+esc(os.until):''):'Closed now'}</p>`:''}
     ${it.oh?`<p class="hint">Hours: ${esc(it.oh)}</p>`:'<p class="hint">No opening hours listed.</p>'}
     <div class="gos"><button class="go" data-mode="foot">${svgIcon('walk')} Walk there</button><button class="go" data-mode="bike">${svgIcon('bike')} Cycle there</button></div>
     ${it.addr?`<p>${esc(it.addr)}</p>`:''}${it.tel?`<p>Phone: ${esc(it.tel)}</p>`:''}
     <p><a href="${esc(dir)}" target="_blank" rel="noopener">Walking directions</a>${web?` · <a href="${esc(web)}" target="_blank" rel="noopener">Website</a>`:''} · <a href="https://www.openstreetmap.org/${esc(it.osm)}" target="_blank" rel="noopener">OpenStreetMap</a></p>`;
    openSheet('info');for(const b of document.querySelectorAll('#infoBody .go'))b.onclick=()=>startNav(it,b.dataset.mode);infoActions(it);return}
  const sub=it.k==='sky'?`${esc(it.kind)} · ${where}${it.known?' · '+Math.round(it.h)+' m tall':' · height estimated'}`:esc(where);
  body.className=it.k;body.innerHTML=`<h2><i class="ic">${svgIcon(iconFor(it))}</i>${esc(it.name)}</h2><div class="meta">${sub}</div><div class="gos"><button class="go" data-mode="foot">${svgIcon('walk')} Walk there</button><button class="go" data-mode="bike">${svgIcon('bike')} Cycle there</button></div><div id="sum">${link?'<p>Loading summary…</p>':''}</div>
   <p>${link?`<a href="${esc(link)}" target="_blank" rel="noopener">Read on Wikipedia</a> · `:''}${it.osm?`<a href="https://www.openstreetmap.org/${esc(it.osm)}" target="_blank" rel="noopener">View on OpenStreetMap</a>`:''}</p>
   ${it.k==='sky'?'<p class="hint">Distant landmarks can be hidden behind nearer buildings; the label marks where it stands.</p>':''}`;
  openSheet('info');for(const b of document.querySelectorAll('#infoBody .go'))b.onclick=()=>startNav(it,b.dataset.mode);infoActions(it);
  if(!link)return;
  try{const j=await(await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g,'_'))}`)).json();
    const sum=$('#sum');if(!sum)return;sum.innerHTML='';
    if(j.thumbnail?.source){const im=new Image();im.alt='';im.src=j.thumbnail.source;sum.appendChild(im)}
    const p=document.createElement('p');p.textContent=j.extract||'No summary available.';sum.appendChild(p)}
  catch(e){const sum=$('#sum');if(sum)sum.innerHTML='<p>Summary unavailable offline.</p>'}
}

