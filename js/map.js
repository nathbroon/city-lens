// City Lens · Vector map tiles and the flat-phone 2D map.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- vector map tiles (OpenFreeMap, OpenMapTiles schema) ---------- */
// Small pre-made tiles from a CDN load far faster than one big street query, and the browser caches them.
let TILEURL=null,TILEOK=null,tilePromise=null;const TILES=new Map(),tq=[];let tInflight=0;
function tileUrl(){if(TILEURL)return Promise.resolve(TILEURL);if(!tilePromise)tilePromise=fetch('https://tiles.openfreemap.org/planet',{signal:timeout(10000)}).then(r=>r.json()).then(j=>{TILEURL=j.tiles[0];TILEOK=true;return TILEURL}).catch(e=>{tilePromise=null;throw e});return tilePromise}
const lon2x=(lon,z)=>(lon+180)/360*2**z,lat2y=(lat,z)=>{const r=rad(lat);return(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*2**z};
const x2lon=(x,z)=>x/2**z*360-180,y2lat=(y,z)=>deg(Math.atan(Math.sinh(Math.PI-2*Math.PI*y/2**z)));
function getTile(z,x,y,prio){const k=z+'/'+x+'/'+y;let t=TILES.get(k);if(t)return t;t={k,z,x,y,st:'wait',lines:{major:[],street:[],path:[],rail:[],water:[]},polys:[]};TILES.set(k,t);
  prio?tq.unshift(t):tq.push(t);pumpTiles();return t}
function pumpTiles(){while(tInflight<6&&tq.length){const t=tq.shift();tInflight++;loadTile(t).finally(()=>{tInflight--;pumpTiles()})}}
async function loadTile(t){
  try{const u=(await tileUrl()).replace('{z}',t.z).replace('{x}',t.x).replace('{y}',t.y);const r=await fetch(u,{signal:timeout(15000)});if(!r.ok)throw new Error(r.status);
    decodeTile(new Uint8Array(await r.arrayBuffer()),t);t.st='ok'}
  catch(e){t.st='err';setTimeout(()=>TILES.delete(t.k),15000);if(!TILEURL){TILEOK=false;loadAround()}}
}
// Minimal Mapbox Vector Tile decoder: only the transportation, waterway and water layers.
const TD=new TextDecoder();
function decodeTile(buf,t){
  let p=0;const vi=()=>{let r=0,s=0,b;do{b=buf[p++];r+=(b&127)*2**s;s+=7}while(b&128);return r};
  const skip=w=>{if(w===0)vi();else if(w===1)p+=8;else if(w===2)p+=vi();else if(w===5)p+=4};
  const str=()=>{const l=vi(),v=TD.decode(buf.subarray(p,p+l));p+=l;return v};
  const zz=n=>(n>>>1)^-(n&1);
  while(p<buf.length){const tag=vi();if(tag>>3===3&&(tag&7)===2){const le=vi()+p;layer(le);p=le}else skip(tag&7)}
  function layer(le){
    let name='',ext=4096;const keys=[],vals=[],feats=[];
    while(p<le){const tag=vi(),f=tag>>3,w=tag&7;
      if(f===1)name=str();else if(f===2){const l=vi();feats.push([p,p+l]);p+=l}
      else if(f===3)keys.push(str());
      else if(f===4){const ve=vi()+p;let v=null;while(p<ve){const tg=vi();if(tg>>3===1)v=str();else if((tg&7)===0)v=vi();else skip(tg&7)}vals.push(v)}
      else if(f===5)ext=vi();else skip(w)}
    if(name!=='transportation'&&name!=='waterway'&&name!=='water')return;
    for(const[a,b]of feats){p=a;const tags=[],geom=[];
      while(p<b){const tg=vi(),f=tg>>3,w=tg&7;
        if(f===2&&w===2){const e=vi()+p;while(p<e)tags.push(vi())}else if(f===4&&w===2){const e=vi()+p;while(p<e)geom.push(vi())}else skip(w)}
      const pr={};for(let i=0;i+1<tags.length;i+=2)pr[keys[tags[i]]]=vals[tags[i+1]];
      let cls=null;
      if(name==='transportation'){if(pr.brunnel==='tunnel')continue;const c=pr.class;
        cls=/^(motorway|trunk|primary|secondary)$/.test(c)?'major':/^(tertiary|minor)$/.test(c)?'street':/^(path|track|service|pedestrian)$/.test(c)?'path':/^(rail|transit)$/.test(c)?'rail':null}
      else cls=name==='waterway'?'water':'area';
      if(!cls)continue;
      const parts=[];let x=0,y=0,cur=null,i=0;
      while(i<geom.length){const id=geom[i++],cmd=id&7,cnt=id>>3;
        if(cmd===7){if(cur&&cur.length)cur.push(cur[0]);continue}
        for(let k=0;k<cnt&&i+1<geom.length;k++){x+=zz(geom[i++]);y+=zz(geom[i++]);if(cmd===1){cur=[];parts.push(cur)}
          cur.push([y2lat(t.y+y/ext,t.z),x2lon(t.x+x/ext,t.z)])}}
      if(cls==='area')t.polys.push(parts);else for(const g of parts)if(g.length>1)t.lines[cls].push(g);
    }
  }
}
// colour, width, dash for each kind of line
const FLATSTYLE={area:'rgba(55,105,165,.32)',water:['rgba(95,155,230,.7)',2.5],path:['rgba(190,200,212,.3)',1.2],street:['rgba(190,200,212,.48)',2.4],major:['rgba(205,214,225,.68)',4],rail:['rgba(255,255,255,.3)',1.5,[6,4]]};
const FLATNAV={area:'rgba(55,105,165,.24)',water:['rgba(95,155,230,.5)',2],path:['rgba(190,200,212,.22)',1.1],street:['rgba(190,200,212,.36)',1.9],major:['rgba(205,214,225,.5)',3],rail:['rgba(255,255,255,.22)',1.3,[6,4]]};
const MINISTYLE={area:'rgba(55,105,165,.3)',water:['rgba(95,155,230,.5)',1.2],path:['rgba(190,200,212,.16)',.7],street:['rgba(190,200,212,.3)',1],major:['rgba(205,214,225,.45)',1.6],rail:['rgba(255,255,255,.18)',.8,[4,3]]};
const MINIBIG={area:'rgba(55,105,165,.3)',water:['rgba(95,155,230,.55)',2],path:['rgba(190,200,212,.22)',1],street:['rgba(190,200,212,.36)',1.6],major:['rgba(205,214,225,.5)',2.6],rail:['rgba(255,255,255,.2)',1.2,[5,4]]};
const FLATSTYLE_L={area:'rgba(120,170,225,.45)',water:['rgba(60,125,205,.75)',2.5],path:['rgba(40,52,66,.3)',1.2],street:['rgba(40,52,66,.48)',2.4],major:['rgba(30,40,52,.68)',4],rail:['rgba(0,0,0,.35)',1.5,[6,4]]};
const FLATNAV_L={area:'rgba(120,170,225,.38)',water:['rgba(60,125,205,.55)',2],path:['rgba(40,52,66,.22)',1.1],street:['rgba(40,52,66,.36)',1.9],major:['rgba(30,40,52,.5)',3],rail:['rgba(0,0,0,.25)',1.3,[6,4]]};
const MINISTYLE_L={area:'rgba(120,170,225,.4)',water:['rgba(60,125,205,.55)',1.2],path:['rgba(40,52,66,.18)',.7],street:['rgba(40,52,66,.32)',1],major:['rgba(30,40,52,.45)',1.6],rail:['rgba(0,0,0,.2)',.8,[4,3]]};
const MINIBIG_L={area:'rgba(120,170,225,.4)',water:['rgba(60,125,205,.6)',2],path:['rgba(40,52,66,.24)',1],street:['rgba(40,52,66,.38)',1.6],major:['rgba(30,40,52,.5)',2.6],rail:['rgba(0,0,0,.22)',1.2,[5,4]]};
const TH_D={light:false,ink:'#fff',mapbg:'#0f151c',halo:'rgba(10,14,20,.85)',ring:'rgba(255,255,255,.12)',ringTxt:'rgba(255,255,255,.55)',route:'#fff',casing:'rgba(5,8,12,.88)',done:'rgba(255,255,255,.3)'};
const TH_L={light:true,ink:'#0e1620',mapbg:'#edf0f3',halo:'rgba(255,255,255,.92)',ring:'rgba(14,22,32,.14)',ringTxt:'rgba(14,22,32,.55)',route:'#0e1620',casing:'rgba(255,255,255,.95)',done:'rgba(14,22,32,.3)'};
let TH=TH_D;
// draw every loaded tile over the bounds [s,w,n,e]; returns how many tiles were ready
function drawTiles(c,XY,b,S){
  const span=Math.max((b[2]-b[0])*111,(b[3]-b[1])*111*Math.cos(rad(b[0])));
  const z=span<4?14:span<10?13:span<25?12:11;
  const x0=Math.floor(lon2x(b[1],z)),x1=Math.floor(lon2x(b[3],z)),y0=Math.floor(lat2y(b[2],z)),y1=Math.floor(lat2y(b[0],z));
  if((x1-x0+1)*(y1-y0+1)>36)return 0;
  const cxT=(x0+x1)/2,cyT=(y0+y1)/2,ts=[];
  for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++)ts.push([Math.hypot(x-cxT,y-cyT),x,y]);
  ts.sort((a,b)=>a[0]-b[0]); // nearest first
  const ready=[];for(const[,x,y]of ts){const t=getTile(z,x,y);if(t.st==='ok')ready.push(t)}
  if(!ready.length)return 0;
  c.lineCap='round';c.lineJoin='round';
  c.beginPath();for(const t of ready)for(const parts of t.polys)for(const g of parts)g.forEach((q,i)=>{const[x,y]=XY(q[0],q[1]);i?c.lineTo(x,y):c.moveTo(x,y)});
  c.fillStyle=S.area;c.fill('evenodd');
  for(const k of['water','path','rail','street','major']){const st_=S[k];c.beginPath();
    for(const t of ready)for(const g of t.lines[k])g.forEach((q,i)=>{const[x,y]=XY(q[0],q[1]);i?c.lineTo(x,y):c.moveTo(x,y)});
    c.strokeStyle=st_[0];c.lineWidth=st_[1];c.setLineDash(st_[2]||[]);c.stroke()}
  c.setLineDash([]);return ready.length;
}
/* ---------- flat-phone map ---------- */
const flat=$('#flat'),fx=flat.getContext('2d');let isFlat=false,flatSince=0,mapZoom=1,around=null,aroundAt=null,aroundBusy=false,hits=[],flatTold=false;
function updFlat(now){
  if(st.explore||!st.sensor){if(isFlat)setFlat(false);return}
  if(!isFlat){if(st.elev<-60){if(!flatSince)flatSince=now;if(now-flatSince>350)setFlat(true)}else flatSince=0}
  else if(st.elev>-40){setFlat(false);flatSince=0}
}
function setFlat(on){
  isFlat=on;document.body.classList.toggle('flat',on);if(!on)follow();
  if(on){tileUrl().catch(()=>{TILEOK=false;loadAround()});if(!flatTold){flatTold=true;note('Map view. Lift the phone to go back to the camera.')}}
}
async function loadAround(){
  if(st.lat==null||aroundBusy)return;if(aroundAt&&dist(st.lat,st.lon,aroundAt.lat,aroundAt.lon)<600)return;
  aroundBusy=true;const at={lat:st.lat,lon:st.lon};
  const q=`[out:json][timeout:20][bbox:${bbox(at.lat,at.lon,1200)}];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|footway|path|cycleway|steps)$"];way["waterway"~"^(river|canal|stream)$"];way["railway"="rail"];);out geom qt 6000;`;
  for(const ep of OVER){try{const r=await fetch(ep+'?data='+encodeURIComponent(q),{signal:timeout(22000)});if(!r.ok)throw 0;
    const j=await r.json();around=(j.elements||[]).filter(w=>w.geometry).map(w=>{const t=w.tags||{};
      return{t:t.waterway?'water':t.railway?'rail':/^(motorway|trunk|primary|secondary)$/.test(t.highway)?'major':/^(tertiary|unclassified|residential|living_street)$/.test(t.highway)?'street':'path',g:w.geometry}});
    aroundAt=at;break}catch(e){}}
  aroundBusy=false;
}
const zoomBy=f=>{if(fm.free&&G){const w=unproj(G.cx,G.cy);mapZoom=Math.max(.15,Math.min(12,mapZoom*f));anchor(w,G.cx,G.cy)}else mapZoom=Math.max(.15,Math.min(12,mapZoom*f))};
$('#fzIn').onclick=()=>zoomBy(1.6);$('#fzOut').onclick=()=>zoomBy(1/1.6);
const P2D={};const path2d=n=>P2D[n]||(P2D[n]=new Path2D(P[n]||P.pin));
function drawFlat(){
  const dpr=devicePixelRatio||1,W=flat.clientWidth,H=flat.clientHeight;if(!W||st.lat==null)return;
  if(flat.width!==Math.round(W*dpr)||flat.height!==Math.round(H*dpr)){flat.width=Math.round(W*dpr);flat.height=Math.round(H*dpr)}
  const c=fx;c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle=TH.mapbg;c.fillRect(0,0,W,H);
  const top=110,bottom=H-96,cx=W/2,cy=top+(bottom-top)*.6;
  const base=Math.max(200,Math.min(500,1000*Math.max(st.on.hist?st.hr:0,st.on.food?st.fr:0,.3)));
  const K=Math.min(W/2-16,(bottom-top)*.6)/base,sc=K*mapZoom,fol=!fm.free,rotD=fol?st.heading:fm.rot,h=rad(rotD),ch=Math.cos(h),sh=Math.sin(h);
  const oy=fol?st.lat:fm.olat,ox=fol?st.lon:fm.olon,ce=fol?0:fm.ce,cn=fol?0:fm.cn,kx=111320*Math.cos(rad(oy));
  G={cx,cy,K,sc,h,rotD,ox,oy,ce,cn};
  const XY=(lat,lon)=>{const e=(lon-ox)*kx-ce,n=(lat-oy)*111320-cn;return[cx+(e*ch-n*sh)*sc,cy-(e*sh+n*ch)*sc]};
  const line=(g,f)=>{c.beginPath();g.forEach((q,i)=>{const[x,y]=XY(q.lat??q[0],q.lon??q[1]);i?c.lineTo(x,y):c.moveTo(x,y)});f()};
  c.lineCap='round';c.lineJoin='round';
  // rings
  c.font='600 11px system-ui';c.textAlign='left';
  const[ux,uy]=XY(st.lat,st.lon);
  for(const r of[50,100,200,500,1000,2000,5000]){const rr=r*sc;if(rr<30||rr>Math.max(W,H)*1.5)continue;
    c.beginPath();c.arc(ux,uy,rr,0,7);c.strokeStyle=TH.ring;c.lineWidth=1;c.setLineDash([3,6]);c.stroke();c.setLineDash([]);
    c.fillStyle=TH.ringTxt;c.fillText(r<1000?r+' m':r/1000+' km',ux+4,uy-rr-4)}
  // streets and water from vector tiles (fallback: the older street query)
  if(TILEOK!==false){
    const cs=[[0,top],[W,top],[0,bottom],[W,bottom]].map(([x,y])=>{const[e,n]=unproj(x,y);return[oy+n/111320,ox+e/kx]});
    const b=[Math.min(...cs.map(q=>q[0])),Math.min(...cs.map(q=>q[1])),Math.max(...cs.map(q=>q[0])),Math.max(...cs.map(q=>q[1]))];
    const n=drawTiles(c,XY,b,TH.light?(nav?FLATNAV_L:FLATSTYLE_L):(nav?FLATNAV:FLATSTYLE));
    if(!n){c.fillStyle='rgba(255,255,255,.6)';c.textAlign='center';c.font='600 13px system-ui';c.fillText('Loading map…',cx,top+24)}
  }else if(around){const q=nav?.75:1;for(const w of around){line(w.g,()=>{const S=(TH.light?(nav?FLATNAV_L:FLATSTYLE_L):(nav?FLATNAV:FLATSTYLE))[w.t]||FLATSTYLE.path;c.strokeStyle=S[0];c.lineWidth=S[1];if(w.t==='rail')c.setLineDash([6,4]);c.stroke();c.setLineDash([])})}}
  else{c.fillStyle='rgba(255,255,255,.6)';c.textAlign='center';c.font='600 13px system-ui';c.fillText(aroundBusy?'Loading streets…':'Streets unavailable',cx,top+24)}
  // sun direction and sunset
  if(st.on.sun){const D=sunToday(),p=sunPos(new Date(),st.lat,st.lon);
    const ray=(az,col,dash,label)=>{const a=rad(az-rotD),L=Math.max(W,H)*2,x=ux+Math.sin(a)*L,y=uy-Math.cos(a)*L;
      c.beginPath();c.moveTo(ux,uy);c.lineTo(x,y);c.strokeStyle=col;c.lineWidth=2;c.setLineDash(dash);c.stroke();c.setLineDash([]);
      const dx=Math.sin(a),dy=-Math.cos(a),tx=dx>0?(W-40-ux)/dx:dx<0?(40-ux)/dx:1e9,ty=dy>0?(bottom-18-uy)/dy:dy<0?(top+18-uy)/dy:1e9,t=Math.max(0,Math.min(tx,ty)),ex=ux+dx*t,ey=uy+dy*t;
      c.font='600 12px system-ui';c.textAlign='center';c.fillStyle=col;c.fillText(label,ex,ey)};
    if(D.set)ray(D.set.az,nav?'rgba(255,180,61,.3)':'rgba(255,180,61,.7)',[6,6],'Sunset '+hm(D.set.t));
    if(p.alt>-4)ray(p.az,nav?'rgba(255,229,138,.4)':'rgba(255,229,138,.9)',[],'Sun')}
  // route and tour stops
  if(nav){
    const done=nav.pts.slice(0,nav.idx+1);if(done.length>1)line(done,()=>{c.strokeStyle=TH.done;c.lineWidth=2.5;c.setLineDash([2,6]);c.stroke();c.setLineDash([])});
    line(nav.pts.slice(nav.idx),()=>{c.strokeStyle=TH.casing;c.lineWidth=15;c.stroke();c.strokeStyle=TH.route;c.lineWidth=6.5;c.stroke()})}
  // places: keep the most important in each patch of screen; the rest fold into a "+n" count
  hits=[];const cols=getComputedStyle(document.documentElement),labelBoxes=[];
  const imp=it=>{if(nav&&it===nav.target)return 100;const ic=iconFor(it),d=(it.d||0)/2000;
    if(it.k==='sky')return 5+(it.known?1:0)+Math.min(3,(it.h||0)/40)-d;
    if(it.k==='hist')return(NOTABLE.has(ic)?4:ic==='book'?1.5:ic==='street'?1:2.5)-d;
    if(it.k==='food')return 2+(it.os&&it.os.open?.5:0)-d;
    if(it.k==='spot')return 3+(it.sc||0)*.3-d;if(it.k==='bus')return 1.6-d;return 1-d};
  const MINSEP=48,MAX=Math.max(8,Math.round(W*H/26000)),kept=[];
  const cand=shown.filter(it=>st.on[it.k]||(nav&&it===nav.target)).map(it=>{const[x,y]=XY(it.lat,it.lon);return{it,x,y,s:imp(it),n:0}})
    .filter(o=>o.x>-20&&o.x<W+20&&o.y>top-10&&o.y<bottom+10).sort((a,b)=>b.s-a.s);
  for(const o of cand){
    let near=null,nd=MINSEP;for(const k of kept){const d=Math.hypot(k.x-o.x,k.y-o.y);if(d<nd){nd=d;near=k}}
    if(near||kept.length>=MAX){(near||kept.reduce((a,k)=>Math.hypot(k.x-o.x,k.y-o.y)<Math.hypot(a.x-o.x,a.y-o.y)?k:a)).n++;continue}
    kept.push(o);
  }
  kept.forEach((o,rank)=>{const{it,x,y}=o,isT=nav&&it===nav.target,r=isT?17:o.s>=4?14:12,col=cols.getPropertyValue('--'+it.k).trim()||'#fff';
    c.globalAlpha=nav&&!isT?.35:1;
    c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=col;c.fill();c.lineWidth=isT?3:2;c.strokeStyle=isT?'#fff':'rgba(10,14,20,.8)';c.stroke();
    c.save();c.translate(x-r*.6,y-r*.6);c.scale(r*1.2/24,r*1.2/24);c.strokeStyle='#0b1118';c.lineWidth=2.2;c.lineCap='round';c.lineJoin='round';c.stroke(path2d(iconFor(it)));c.restore();
    hits.push({x,y,it});
    if(o.n&&!nav){const bx=x+r*.8,by=y-r*.8,t='+'+o.n;c.font='700 10.5px system-ui';const w=Math.max(18,c.measureText(t).width+8);
      c.beginPath();c.roundRect?c.roundRect(bx-w/2,by-9,w,18,9):c.rect(bx-w/2,by-9,w,18);c.fillStyle='#fff';c.fill();c.fillStyle='#0b1118';c.textAlign='center';c.fillText(t,bx,by+4);
      hits.push({x:bx,y:by,zoom:true,r:11})}
    // names only for the most important few
    c.globalAlpha=1;
    if((!nav&&rank<7)||isT){c.font='600 12.5px system-ui';const t=it.name.length>26?it.name.slice(0,25)+'…':it.name,w=c.measureText(t).width,bx=x+r+(o.n?14:5),by=y-8;
      const hitsBadge=kept.some(k=>k!==o&&k.x+16>bx&&k.x-16<bx+w&&k.y+16>by&&k.y-16<by+16);
      if(bx+w<W-4&&!hitsBadge&&!labelBoxes.some(b=>bx<b[0]+b[2]&&bx+w>b[0]&&by<b[1]+16&&by+16>b[1])){labelBoxes.push([bx,by,w]);
        c.lineWidth=4;c.strokeStyle=TH.halo;c.textAlign='left';c.strokeText(t,bx,y+4);c.fillStyle=TH.ink;c.fillText(t,bx,y+4)}}});
  // you
  const fa=rad(st.heading-rotD)-Math.PI/2;c.beginPath();c.moveTo(ux,uy);c.arc(ux,uy,46,fa-.5,fa+.5);c.closePath();c.fillStyle='rgba(80,160,255,.25)';c.fill();
  c.beginPath();c.arc(ux,uy,8,0,7);c.fillStyle='#3d8bff';c.fill();c.lineWidth=3;c.strokeStyle='#fff';c.stroke();
  // north arrow
  const nx=32,ny=bottom-26;c.save();c.translate(nx,ny);c.rotate(-h);c.beginPath();c.moveTo(0,-14);c.lineTo(7,8);c.lineTo(0,4);c.lineTo(-7,8);c.closePath();c.fillStyle='#ff6a6a';c.fill();
  c.fillStyle=TH.ink;c.font='700 11px system-ui';c.textAlign='center';c.fillText('N',0,-17);c.restore();
}
// ---- gestures: pan, pinch-zoom, twist-rotate; first touch switches from follow-me to free
let G=null;const fm={free:false,olat:0,olon:0,ce:0,cn:0,rot:0};const ptrs=new Map();let g0=null,moved=false;
function freeze(){if(fm.free||!G)return;Object.assign(fm,{free:true,olat:G.oy,olon:G.ox,ce:G.ce,cn:G.cn,rot:G.rotD});$('#fzRe').hidden=false}
function follow(){fm.free=false;$('#fzRe').hidden=true}
function unproj(x,y,P=G){const dx=(x-P.cx)/P.sc,dy=(P.cy-y)/P.sc,ch=Math.cos(P.h),sh=Math.sin(P.h);return[ch*dx+sh*dy+P.ce,-sh*dx+ch*dy+P.cn]}
function anchor(world,x,y){const sc=G.K*mapZoom,h=rad(fm.rot),dx=(x-G.cx)/sc,dy=(G.cy-y)/sc;fm.ce=world[0]-(Math.cos(h)*dx+Math.sin(h)*dy);fm.cn=world[1]-(-Math.sin(h)*dx+Math.cos(h)*dy)}
const mid=p=>({x:p.reduce((a,q)=>a+q.x,0)/p.length,y:p.reduce((a,q)=>a+q.y,0)/p.length});
const spread=p=>Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y),twist=p=>Math.atan2(p[1].y-p[0].y,p[1].x-p[0].x);
function startGesture(){const p=[...ptrs.values()];if(!p.length||!G){g0=null;return}
  const m=mid(p);g0={m,n:p.length,d:p.length>1?spread(p):1,a:p.length>1?twist(p):0,zoom:mapZoom,rot:fm.free?fm.rot:G.rotD,world:unproj(m.x,m.y)}}
flat.addEventListener('pointerdown',e=>{try{flat.setPointerCapture(e.pointerId)}catch(_){}ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});if(ptrs.size===1)moved=false;startGesture()});
flat.addEventListener('pointermove',e=>{
  const q=ptrs.get(e.pointerId);if(!q||!g0)return;q.x=e.clientX;q.y=e.clientY;
  const p=[...ptrs.values()],m=mid(p);
  if(!moved&&p.length<2&&Math.hypot(m.x-g0.m.x,m.y-g0.m.y)<6)return;
  moved=true;if(!fm.free){freeze();g0.rot=fm.rot}
  if(p.length>1&&g0.n>1){mapZoom=Math.max(.15,Math.min(12,g0.zoom*spread(p)/g0.d));fm.rot=(g0.rot-deg(twist(p)-g0.a)+720)%360}
  anchor(g0.world,m.x,m.y);
});
const endPtr=e=>{ptrs.delete(e.pointerId);startGesture()};
flat.addEventListener('pointerup',endPtr);flat.addEventListener('pointercancel',endPtr);
flat.addEventListener('wheel',e=>{e.preventDefault();if(!G)return;freeze();const w=unproj(e.offsetX,e.offsetY);mapZoom=Math.max(.15,Math.min(12,mapZoom*Math.exp(-e.deltaY*.0015)));anchor(w,e.offsetX,e.offsetY)},{passive:false});
flat.addEventListener('click',e=>{if(moved)return;const r=flat.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=null,bd=30*30;
  for(const h of hits){const d=(h.x-x)**2+(h.y-y)**2*(h.zoom?1:1);if(d<(h.zoom?14*14:bd)&&d<bd){bd=d;best=h}}
  if(!best)return;
  if(best.zoom){freeze();const w=unproj(best.x,best.y);mapZoom=Math.min(12,mapZoom*2.2);anchor(w,G.cx,G.cy);return}
  openInfo(best.it)});
$('#fzRe').onclick=follow;
