// City Lens · Sun, weather and night-sky overlays.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- sun ---------- */
// Solar position from standard low-precision formulas (accurate to well under a degree)
const J1970=2440588,J2000=2451545,OBL=rad(23.4397);
function sunPos(date,lat,lon){
  const d=date/864e5-.5+J1970-J2000,M=rad(357.5291+.98560028*d);
  const L=M+rad(1.9148*Math.sin(M)+.02*Math.sin(2*M)+.0003*Math.sin(3*M))+rad(102.9372)+Math.PI;
  const dec=Math.asin(Math.sin(OBL)*Math.sin(L)),ra=Math.atan2(Math.sin(L)*Math.cos(OBL),Math.cos(L));
  const H=rad(280.16+360.9856235*d)-rad(-lon)-ra,phi=rad(lat);
  const az=Math.atan2(Math.sin(H),Math.cos(H)*Math.sin(phi)-Math.tan(dec)*Math.cos(phi));
  const alt=Math.asin(Math.sin(phi)*Math.sin(dec)+Math.cos(phi)*Math.cos(dec)*Math.cos(H));
  return{az:(deg(az)+180+360)%360,alt:deg(alt)};
}
const hm=t=>t?t.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',hour12:false}):'–';
let sunDay=null;
function sunToday(){
  const now=new Date(),key=now.toDateString()+st.lat.toFixed(1)+st.lon.toFixed(1);
  if(sunDay&&sunDay.key===key)return sunDay;
  const t0=new Date(now);t0.setHours(0,0,0,0);const S=[];
  for(let m=0;m<=1440;m+=2){const t=new Date(+t0+m*6e4);S.push({t,...sunPos(t,st.lat,st.lon)})}
  const cross=(lvl,up)=>{for(let i=1;i<S.length;i++){const a=S[i-1].alt,b=S[i].alt;if(up?(a<lvl&&b>=lvl):(a>=lvl&&b<lvl)){const f=(lvl-a)/(b-a);return{t:new Date(+S[i-1].t+f*12e4),az:S[i-1].az}}}return null};
  const noon=S.reduce((a,b)=>b.alt>a.alt?b:a);
  sunDay={key,S,noon,rise:cross(-.833,true),set:cross(-.833,false),gm0:cross(-4,true),gm1:cross(6,true),ge0:cross(6,false),ge1:cross(-4,false),bm0:cross(-6,true),be1:cross(-6,false)};
  return sunDay;
}
function sunSummary(){
  const D=sunToday(),now=new Date(),ev=[];
  if(D.gm0)ev.push([D.gm0.t,'Morning golden hour starts']);if(D.rise)ev.push([D.rise.t,'Sunrise']);if(D.gm1)ev.push([D.gm1.t,'Morning golden hour ends']);
  if(D.ge0)ev.push([D.ge0.t,'Golden hour starts']);if(D.set)ev.push([D.set.t,'Sunset']);if(D.ge1)ev.push([D.ge1.t,'Golden hour ends']);if(D.be1)ev.push([D.be1.t,'Blue hour ends']);
  const next=ev.filter(e=>e[0]>now).sort((a,b)=>a[0]-b[0])[0];
  const p=sunPos(now,st.lat,st.lon),gold=p.alt<=6&&p.alt>=-4,blue=p.alt<-4&&p.alt>=-6;
  const inMin=t=>{const m=Math.round((t-now)/6e4);return m<60?`${m} min`:`${Math.floor(m/60)} h ${m%60} min`};
  const now_=gold?'Golden hour now':blue?'Blue hour now':p.alt>0?'Sun up':'Sun down';
  return{p,D,gold,blue,line:next?`${now_} · ${next[1]} in ${inMin(next[0])}`:now_,next};
}
function openSun(){
  const{p,D,line}=sunSummary(),len=D.rise&&D.set?Math.round((D.set.t-D.rise.t)/6e4):null;
  const iv=(a,b)=>`${hm(a&&a.t)}–${hm(b&&b.t)}`;
  $('#sunBody').innerHTML=`<h2>Sun today</h2><p class="big">${esc(line)}</p>
   <ul class="times">
   <li class="gold"><b>Morning golden hour</b><span>${iv(D.gm0,D.gm1)}</span></li>
   <li><b>Sunrise</b><span>${hm(D.rise&&D.rise.t)}${D.rise?' · '+cardOf(D.rise.az):''}</span></li>
   <li><b>Highest</b><span>${hm(D.noon.t)} · ${Math.round(D.noon.alt)}° up</span></li>
   <li class="gold"><b>Evening golden hour</b><span>${iv(D.ge0,D.ge1)}</span></li>
   <li><b>Sunset</b><span>${hm(D.set&&D.set.t)}${D.set?' · '+cardOf(D.set.az):''}</span></li>
   <li class="blue"><b>Blue hour</b><span>${iv(D.ge1,{t:D.be1&&D.be1.t})}</span></li>
   ${len!=null?`<li><b>Daylight</b><span>${Math.floor(len/60)} h ${len%60} min</span></li>`:''}</ul>
   <p class="hint">Right now the sun is ${Math.abs(Math.round(p.alt))}° ${p.alt>=0?'above':'below'} the horizon, towards ${cardOf(p.az)} (${Math.round(p.az)}°). ${D.noon.alt<6?'It stays low all day, so the light is golden from sunrise to sunset.':''} Golden hour here means the sun is between 6° above and 4° below the horizon; blue hour between 4° and 6° below. With the Sun layer on, today's path is drawn across the sky with the golden part in gold.</p>`;
  openSheet('sunS');
}
$('#sunInfo').onclick=openSun;
function drawSun(px,py,hf,W){
  if(st.lat==null)return;const D=sunToday(),now=new Date(),c=rcx;
  // today's path; golden-hour stretches drawn in gold
  let prev=null;c.lineCap='round';
  for(const q of D.S){
    if(q.alt<-7){prev=null;continue}
    const rel=norm(q.az-st.heading);if(Math.abs(rel)>hf+15){prev=null;continue}
    const pt={x:px(rel),y:py(q.alt),g:q.alt<=6&&q.alt>=-4,a:q.alt};
    if(prev){c.beginPath();c.moveTo(prev.x,prev.y);c.lineTo(pt.x,pt.y);c.strokeStyle=pt.g?'rgba(255,180,61,.95)':pt.a<-4?'rgba(110,150,255,.7)':'rgba(255,255,255,.55)';c.lineWidth=pt.g?4:2.5;c.stroke()}
    prev=pt;
  }
  // hour marks
  c.font='600 11px system-ui';c.textAlign='center';c.fillStyle='rgba(255,255,255,.85)';
  for(const q of D.S){const t=q.t;if(t.getMinutes()!==0||q.alt<-2)continue;const rel=norm(q.az-st.heading);if(Math.abs(rel)>hf)continue;
    const x=px(rel),y=py(q.alt);c.beginPath();c.arc(x,y,3,0,7);c.fill();c.fillText(String(t.getHours()).padStart(2,'0'),x,y-8)}
  // sunrise and sunset on the horizon
  for(const[e,label]of[[D.rise,'Sunrise'],[D.set,'Sunset']]){if(!e)continue;const rel=norm(e.az-st.heading);if(Math.abs(rel)>hf)continue;
    const x=px(rel),y=py(0),txt=`${label} ${hm(e.t)}`;c.font='600 12px system-ui';const w=c.measureText(txt).width+16;
    c.strokeStyle='#ffb43d';c.lineWidth=2;c.beginPath();c.moveTo(x,y-14);c.lineTo(x,y+6);c.stroke();
    c.fillStyle='rgba(10,14,20,.75)';c.beginPath();c.roundRect?c.roundRect(x-w/2,y-38,w,22,11):c.rect(x-w/2,y-38,w,22);c.fill();
    c.fillStyle='#ffd25e';c.fillText(txt,x,y-22)}
  // the sun now
  const p=sunPos(now,st.lat,st.lon),rel=norm(p.az-st.heading);
  if(Math.abs(rel)<hf+4){const x=px(rel),y=py(p.alt),gr=c.createRadialGradient(x,y,4,x,y,38);
    gr.addColorStop(0,p.alt>0?'rgba(255,230,140,.9)':'rgba(255,230,140,.35)');gr.addColorStop(1,'rgba(255,200,80,0)');
    c.fillStyle=gr;c.beginPath();c.arc(x,y,38,0,7);c.fill();
    c.beginPath();c.arc(x,y,11,0,7);c.fillStyle=p.alt>0?'#ffe58a':'rgba(255,229,138,.25)';c.fill();c.lineWidth=2;c.strokeStyle='#fff';c.stroke();
    if(p.alt<0){c.fillStyle='rgba(255,255,255,.85)';c.font='600 11px system-ui';c.fillText('Sun · below horizon',x,y+26)}}
}
setInterval(()=>{if(st.on.sun&&st.lat!=null){const b=$('#sunInfo');b.hidden=false;b.querySelector('span').textContent=sunSummary().line}else $('#sunInfo').hidden=true},5000);
/* ---------- weather in the sky ---------- */
function wxRefresh(){if(!st.on.wx||st.lat==null)return;getWeather(st.lat,st.lon).then(w=>{const c=w.current,rn=rainNextHour(w);
  const b=$('#wxInfo');b.hidden=false;b.querySelector('.e').textContent=wxIcon(c.weather_code,!!c.is_day);b.querySelector('.t').textContent=`${Math.round(c.temperature_2m)}° · ${rn.text||wxText(c.weather_code)}`}).catch(()=>{})}
setInterval(wxRefresh,5*6e4);
$('#tWx').onclick=()=>{st.on.wx=!st.on.wx;syncTog();save();if(st.on.wx)wxRefresh();else $('#wxInfo').hidden=true};
$('#wxInfo').onclick=async()=>{try{const w=await getWeather(st.lat,st.lon);renderWeather($('#wxSheetCard'),w);
  const rn=rainNextHour(w),so=sunsetOutlook(w),mx=Math.max(1,...rn.bars);
  $('#wxMore').innerHTML=`<p class="big" style="margin-top:14px">Next hour</p><div style="display:flex;gap:8px;align-items:flex-end;height:60px;margin:6px 0">${rn.bars.map((v,i)=>`<div style="flex:1;text-align:center;font-size:11.5px"><div style="height:${Math.round(40*v/mx)+2}px;background:var(--wx);border-radius:4px;opacity:${v>=.1?1:.3}"></div>${esc(rn.times[i])}</div>`).join('')}</div><p>${esc(rn.text)}${rn.bars.some(v=>v>=.1)?` (up to ${Math.max(...rn.bars).toFixed(1)} mm in 15 min)`:''}.</p>
    <p class="big">Wind</p><p>${Math.round(w.current.wind_speed_10m)} m/s from the ${windFrom(w.current.wind_direction_10m)}${w.current.wind_gusts_10m>w.current.wind_speed_10m+4?`, gusts up to ${Math.round(w.current.wind_gusts_10m)} m/s`:''}.</p>
    <p class="big">Tomorrow</p><p>${wxIcon(w.daily.weather_code[1])} ${esc(wxText(w.daily.weather_code[1]))}, ${Math.round(w.daily.temperature_2m_min[1])}° to ${Math.round(w.daily.temperature_2m_max[1])}°${w.daily.precipitation_probability_max[1]>=30?`, ${w.daily.precipitation_probability_max[1]}% chance of rain`:''}.</p>
    ${so?`<p class="big">Tonight’s sunset · ${esc(so.time)}</p><p>${so.v==='Promising'?'Looks promising':so.v==='Clear'?'A clear sky':so.v==='Fair'?'Might be worth a look':'Unlikely to be colourful'}: ${esc(so.why)}. Cloud at sunset: low ${so.lo}%, middle ${so.mid}%, high ${so.hi}%.</p>`:''}
    <p class="hint">Forecast from Open-Meteo. With the Weather layer on, wind streaks drift across the sky in the real wind direction, and tonight’s sunset outlook is marked on the horizon.</p>`;openSheet('wxS')}catch(e){note('Weather isn’t available right now.')}};
// ---- richer weather drawing: clouds anchored in the sky, wind trails, rain/snow, fog, lightning
const WXS={puffs:null,key:'',wind:Array.from({length:52},()=>({x:Math.random(),y:Math.random(),s:.6+Math.random()*.8,tr:[]})),
  drops:Array.from({length:110},()=>({x:Math.random(),y:Math.random(),z:Math.random()})),flash:0,nextFlash:0,sprites:null};
function puffSprite(soft,tint){const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
  for(const[x,y,r]of[[64,72,40],[40,78,28],[88,78,30],[56,56,30],[78,58,26]]){const gr=g.createRadialGradient(x,y,0,x,y,r);gr.addColorStop(0,`rgba(${tint},${soft})`);gr.addColorStop(1,`rgba(${tint},0)`);g.fillStyle=gr;g.beginPath();g.arc(x,y,r,0,7);g.fill()}
  return c}
function wispSprite(){const c=document.createElement('canvas');c.width=256;c.height=64;const g=c.getContext('2d');
  for(let i=0;i<7;i++){const x=30+i*30,y=32+Math.sin(i)*6,gr=g.createRadialGradient(x,y,0,x,y,34);gr.addColorStop(0,'rgba(255,255,255,.22)');gr.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=gr;g.beginPath();g.ellipse(x,y,40,12,0,0,7);g.fill()}
  return c}
function makePuffs(w){
  const i=hIdx(w),H=w.hourly,lo=H.cloud_cover_low[i]||0,mid=H.cloud_cover_mid[i]||0,hi=H.cloud_cover_high[i]||0,key=`${lo}/${mid}/${hi}`;
  if(WXS.key===key&&WXS.puffs)return;WXS.key=key;
  if(!WXS.sprites)WXS.sprites={low:puffSprite(.55,'215,220,228'),lowDark:puffSprite(.6,'150,158,170'),mid:puffSprite(.42,'240,243,248'),high:wispSprite()};
  const P=[],add=(n,band,kind,size)=>{for(let k=0;k<n;k++)P.push({az:Math.random()*360,el:band[0]+Math.random()*(band[1]-band[0]),kind,size:size*(.7+Math.random()*.7),dark:lo>70&&Math.random()<.6})};
  add(Math.round(lo/100*38),[2,12],'low',1.3);add(Math.round(mid/100*30),[10,26],'mid',1);add(Math.round(hi/100*22),[22,50],'high',1.1);
  WXS.puffs=P;
}
function drawWx(px,py,hf,W,H,dt){
  if(!WX||st.lat==null)return;const c=rcx,w=WX,cur=w.current,hy=py(0),now=performance.now()/1000;
  const spd=cur.wind_speed_10m,gust=Math.max(spd,cur.wind_gusts_10m||spd),to=(cur.wind_direction_10m+180)%360,code=cur.weather_code;
  // clouds: fixed in the sky (world directions), drifting slowly with the wind
  makePuffs(w);const f=py(0)-py(1); // pixels per degree
  c.save();c.beginPath();c.rect(0,0,W,Math.max(0,hy));c.clip(); // clouds stay above the horizon
  for(const p of WXS.puffs){
    p.az=(p.az+Math.sin(rad(to-p.az))*spd*.012*dt*(p.kind==='high'?1.6:1)+360)%360;
    const rel=norm(p.az-st.heading);if(Math.abs(rel)>hf+25)continue;
    const x=px(rel),y=py(p.el),sz=p.size*f*(p.kind==='high'?17:p.kind==='mid'?14:16)/(1+p.el/45);
    const spr=p.kind==='high'?WXS.sprites.high:p.dark?WXS.sprites.lowDark:p.kind==='low'?WXS.sprites.low:WXS.sprites.mid;
    const ar=spr.width/spr.height;c.globalAlpha=Math.min(1,.55+.45*(1-p.el/60));c.drawImage(spr,x-sz*ar/2,y-sz/2,sz*ar,sz)}
  c.globalAlpha=1;c.restore();
  // fog: a haze along the horizon
  if(code===45||code===48){const g=c.createLinearGradient(0,hy-140,0,hy+90);g.addColorStop(0,'rgba(220,225,230,0)');g.addColorStop(.55,'rgba(220,225,230,.45)');g.addColorStop(1,'rgba(220,225,230,.15)');c.fillStyle=g;c.fillRect(0,hy-140,W,230)}
  // wind: flowing particles with fading trails; speed pulses with gusts
  const rel=rad(norm(to-st.heading)),vx=Math.sin(rel),vy=Math.cos(rel)*.3,top=Math.max(140,hy-280),bot=Math.max(top+60,hy-20);
  const pulse=1+(gust/Math.max(1,spd)-1)*.5*(1+Math.sin(now*1.3)),base=(24+spd*11)*pulse;
  c.lineCap='round';
  for(const q of st.saver?WXS.wind.slice(0,18):WXS.wind){
    const wob=Math.sin(now*.9+q.y*7)*.25,sx=(vx+wob*vy)*base*q.s*dt,sy=(vy-wob*vx*.4)*base*q.s*dt;
    q.x+=sx/W;q.y+=sy/(bot-top);let wrap=false;
    if(q.x<0){q.x+=1;wrap=true}if(q.x>1){q.x-=1;wrap=true}if(q.y<0){q.y+=1;wrap=true}if(q.y>1){q.y-=1;wrap=true}
    if(wrap)q.tr=[];q.tr.push([q.x*W,top+q.y*(bot-top)]);if(q.tr.length>16)q.tr.shift();
    for(let k=1;k<q.tr.length;k++){c.strokeStyle=`rgba(255,255,255,${.62*k/q.tr.length*q.s})`;c.lineWidth=.7+1.8*k/q.tr.length;c.beginPath();c.moveTo(q.tr[k-1][0],q.tr[k-1][1]);c.lineTo(q.tr[k][0],q.tr[k][1]);c.stroke()}
  }
  // precipitation by type and intensity
  const rn=rainNextHour(w),mm=Math.max(cur.precipitation||0,rn.bars[0]||0),snow=[71,73,75,77,85,86].includes(code),drizzle=code>=51&&code<=57;
  if(mm>=.05||(code>=51&&code<=86)){
    const n=Math.min(WXS.drops.length,Math.round(25+mm*60+(code>=63&&code<=67||code>=81?40:0))),slant=vx*Math.min(1,spd/10);
    if(snow){c.fillStyle='rgba(255,255,255,.85)';for(let k=0;k<n;k++){const d=WXS.drops[k];d.y+=(.04+d.z*.08)*dt;d.x+=(slant*.03+Math.sin(now*1.7+d.z*9)*.004)*dt*6;
        if(d.y>1){d.y-=1;d.x=Math.random()}if(d.x<0)d.x+=1;if(d.x>1)d.x-=1;c.beginPath();c.arc(d.x*W,d.y*H,1+d.z*2.4,0,7);c.fill()}}
    else{for(let k=0;k<n;k++){const d=WXS.drops[k],sp=(drizzle?.5:1.1)+d.z*1.2,len=(drizzle?5:10)+d.z*(drizzle?6:16);d.y+=sp*dt;d.x+=slant*sp*dt*.18;
        if(d.y>1){d.y-=1;d.x=Math.random()}if(d.x<0)d.x+=1;if(d.x>1)d.x-=1;const x=d.x*W,y=d.y*H;
        c.strokeStyle=`rgba(190,215,255,${.25+d.z*.4})`;c.lineWidth=.8+d.z*1.2;c.beginPath();c.moveTo(x,y);c.lineTo(x+slant*len*.6,y+len);c.stroke()}}
  }
  // thunderstorms: the occasional flash
  if(code>=95){if(now>WXS.nextFlash){WXS.flash=1;WXS.nextFlash=now+6+Math.random()*10}
    if(WXS.flash>.01){c.fillStyle=`rgba(235,240,255,${.35*WXS.flash})`;c.fillRect(0,0,W,H);WXS.flash*=Math.exp(-dt*7)}}
  // wind panel: dial shows where the wind comes from relative to the way you face
  const t1=`${Math.round(spd)} m/s from the ${windFrom(cur.wind_direction_10m)}${gust>spd+3?` · gusts ${Math.round(gust)}`:''}`,t2=rn.text||wxText(code);
  c.font='700 13.5px system-ui';const w1=c.measureText(t1).width;c.font='600 12px system-ui';const w2=c.measureText(t2).width+46;
  const bw=Math.max(w1,w2)+70,bh=54,bx=W/2-bw/2,by=top-6;
  c.fillStyle='rgba(5,8,12,.62)';c.beginPath();c.roundRect?c.roundRect(bx,by,bw,bh,16):c.rect(bx,by,bw,bh);c.fill();
  const dx=bx+27,dy=by+bh/2,R=18;c.strokeStyle='rgba(255,255,255,.35)';c.lineWidth=1.5;c.beginPath();c.arc(dx,dy,R,0,7);c.stroke();
  c.fillStyle='rgba(255,255,255,.75)';c.font='700 8.5px system-ui';c.textAlign='center';const nA=rad(-st.heading);c.fillText('N',dx+Math.sin(nA)*(R-6),dy-Math.cos(nA)*(R-6)+3);
  const fa=rad(norm(cur.wind_direction_10m-st.heading));c.save();c.translate(dx,dy);c.rotate(fa+Math.PI);c.fillStyle='#8fd0ff';c.beginPath();c.moveTo(0,-R+2);c.lineTo(6,4);c.lineTo(0,0);c.lineTo(-6,4);c.closePath();c.fill();
  c.strokeStyle='#8fd0ff';c.lineWidth=2;c.beginPath();c.moveTo(0,0);c.lineTo(0,R-4);c.stroke();c.restore();
  c.textAlign='left';c.fillStyle='#fff';c.font='700 13.5px system-ui';c.fillText(t1,bx+54,by+22);c.font='600 12px system-ui';c.globalAlpha=.85;c.fillText(t2,bx+54,by+41);c.globalAlpha=1;
  const mx=Math.max(.5,...rn.bars);rn.bars.forEach((v,i)=>{const h=Math.max(2,14*v/mx),x0=bx+bw-14-(4-i)*8;c.fillStyle=v>=.1?'#8fd0ff':'rgba(255,255,255,.25)';c.fillRect(x0,by+bh-10-h,5,h)});
  // sunset outlook on the horizon
  const so=sunsetOutlook(w),D=sunToday();if(so&&D.set&&new Date()<D.set.t){const r2=norm(D.set.az-st.heading);if(Math.abs(r2)<hf){const x=px(r2),y=hy+14,tx=`🌅 ${so.v==='Promising'?'Sunset looks promising':so.v==='Clear'?'Clear sunset':so.v==='Fair'?'Sunset: fair':'Sunset unlikely'}`;
    c.font='700 12.5px system-ui';const tw=c.measureText(tx).width+18;c.fillStyle='rgba(5,8,12,.68)';c.beginPath();c.roundRect?c.roundRect(x-tw/2,y,tw,24,12):c.rect(x-tw/2,y,tw,24);c.fill();
    c.fillStyle=so.v==='Promising'?'#ffd25e':'#fff';c.textAlign='center';c.fillText(tx,x,y+16)}}
}
/* ---------- night sky: stars, planets, Moon (low-precision formulas, good to well under a degree) ---------- */
const AST={};
AST.days=date=>date/864e5-.5+2440588-2451545;
AST.obl=d=>rad(23.4393-3.563e-7*d);
// right ascension/declination (radians) -> altitude/azimuth (degrees, azimuth from north)
AST.altaz=(ra,dec,date,lat,lon)=>{const d=AST.days(date),lst=rad(280.16+360.9856235*d)+rad(lon),H=lst-ra,phi=rad(lat);
  const alt=Math.asin(Math.sin(phi)*Math.sin(dec)+Math.cos(phi)*Math.cos(dec)*Math.cos(H));
  const az=Math.atan2(Math.sin(H),Math.cos(H)*Math.sin(phi)-Math.tan(dec)*Math.cos(phi));
  return{alt:deg(alt),az:(deg(az)+180+360)%360}};
AST.eq=(l,b,e)=>({ra:Math.atan2(Math.sin(l)*Math.cos(e)-Math.tan(b)*Math.sin(e),Math.cos(l)),dec:Math.asin(Math.sin(b)*Math.cos(e)+Math.cos(b)*Math.sin(e)*Math.sin(l))});
// bright stars: [name, RA hours, Dec degrees, magnitude]
AST.STARS=[['Sirius',6.752,-16.716,-1.46],['Arcturus',14.261,19.182,-.05],['Vega',18.616,38.784,.03],['Capella',5.278,45.998,.08],['Rigel',5.242,-8.202,.13],
 ['Procyon',7.655,5.225,.34],['Betelgeuse',5.919,7.407,.5],['Altair',19.846,8.868,.76],['Aldebaran',4.599,16.509,.86],['Antares',16.490,-26.432,.96],
 ['Spica',13.420,-11.161,.97],['Pollux',7.755,28.026,1.14],['Fomalhaut',22.961,-29.622,1.16],['Deneb',20.690,45.280,1.25],['Regulus',10.139,11.967,1.35],
 ['Castor',7.577,31.888,1.58],['Bellatrix',5.419,6.350,1.64],['Elnath',5.438,28.608,1.65],['Alnilam',5.604,-1.202,1.69],['Alnitak',5.679,-1.943,1.77],
 ['Alioth',12.900,55.960,1.77],['Dubhe',11.062,61.751,1.79],['Mirfak',3.405,49.861,1.79],['Alkaid',13.792,49.313,1.86],['Polaris',2.530,89.264,1.98],
 ['Mizar',13.399,54.925,2.04],['Alpheratz',.140,29.091,2.06],['Mirach',1.163,35.621,2.05],['Hamal',2.120,23.462,2.0],['Kochab',14.845,74.156,2.08],
 ['Rasalhague',17.582,12.560,2.08],['Algol',3.136,40.956,2.1],['Almach',2.065,42.330,2.1],['Denebola',11.818,14.572,2.14],['Navi',.945,60.717,2.15],
 ['Sadr',20.370,40.257,2.23],['Mintaka',5.533,-.299,2.23],['Schedar',.675,56.537,2.24],['Caph',.153,59.150,2.28],['Merak',11.031,56.382,2.37],
 ['Enif',21.736,9.875,2.38],['Scheat',23.063,28.083,2.42],['Phecda',11.897,53.695,2.44],['Alderamin',21.310,62.586,2.45],['Markab',23.079,15.205,2.49],
 ['Ruchbah',1.430,60.235,2.68],['Algenib',.221,15.184,2.83],['Pleiades',3.791,24.105,2.87],['Megrez',12.257,57.033,3.3],['Segin',1.907,63.670,3.35]];
AST.LINES=[['Big Dipper',['Alkaid','Mizar','Alioth','Megrez','Phecda','Merak','Dubhe','Megrez']],['Orion',['Betelgeuse','Bellatrix','Mintaka','Alnilam','Alnitak','Betelgeuse']],
 ['',['Mintaka','Rigel']],['Cassiopeia',['Caph','Schedar','Navi','Ruchbah','Segin']],['Summer Triangle',['Vega','Deneb','Altair','Vega']],
 ['Pegasus',['Markab','Scheat','Alpheratz','Algenib','Markab']],['',['Castor','Pollux']],['',['Dubhe','Polaris']]];
// planets from J2000 Keplerian elements and rates per century (Standish, valid 1800–2050)
AST.EL={Mercury:[.38709927,.20563593,7.00497902,252.2503235,77.45779628,48.33076593,3.7e-7,1.906e-5,-.00594749,149472.67411175,.16047689,-.12534081],
 Venus:[.72333566,.00677672,3.39467605,181.9790995,131.60246718,76.67984255,3.9e-6,-4.107e-5,-.0007889,58517.81538729,.00268329,-.27769418],
 Earth:[1.00000261,.01671123,-1.531e-5,100.46457166,102.93768193,0,5.62e-6,-4.392e-5,-.01294668,35999.37244981,.32327364,0],
 Mars:[1.52371034,.0933941,1.84969142,-4.55343205,-23.94362959,49.55953891,1.847e-5,7.882e-5,-.00813131,19140.30268499,.44441088,-.29257343],
 Jupiter:[5.202887,.04838624,1.30439695,34.39644051,14.72847983,100.47390909,-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106],
 Saturn:[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448,-.0012506,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]};
AST.helio=(name,T)=>{const E0=AST.EL[name],a=E0[0]+E0[6]*T,e=E0[1]+E0[7]*T,I=rad(E0[2]+E0[8]*T),L=E0[3]+E0[9]*T,wp=E0[4]+E0[10]*T,Om=E0[5]+E0[11]*T;
  const w=rad(wp-Om),M=rad(((L-wp)%360+540)%360-180);let E=M+e*Math.sin(M);for(let k=0;k<6;k++)E-=(E-e*Math.sin(E)-M)/(1-e*Math.cos(E));
  const xp=a*(Math.cos(E)-e),yp=a*Math.sqrt(1-e*e)*Math.sin(E),O=rad(Om),cw=Math.cos(w),sw=Math.sin(w),cO=Math.cos(O),sO=Math.sin(O),cI=Math.cos(I),sI=Math.sin(I);
  return[(cw*cO-sw*sO*cI)*xp+(-sw*cO-cw*sO*cI)*yp,(cw*sO+sw*cO*cI)*xp+(-sw*sO+cw*cO*cI)*yp,(sw*sI)*xp+(cw*sI)*yp]};
AST.planet=(name,date,lat,lon)=>{const d=AST.days(date),T=d/36525,p=AST.helio(name,T),E=AST.helio('Earth',T);
  const x=p[0]-E[0],y=p[1]-E[1],z=p[2]-E[2],l=Math.atan2(y,x),b=Math.atan2(z,Math.hypot(x,y)),q=AST.eq(l,b,AST.obl(d));
  return{...AST.altaz(q.ra,q.dec,date,lat,lon),dist:Math.hypot(x,y,z)}};
AST.moon=(date,lat,lon)=>{const d=AST.days(date),L=rad(218.316+13.176396*d),M=rad(134.963+13.064993*d),F=rad(93.272+13.22935*d);
  const D=rad(297.8502+12.190749*d),Ms0=rad(357.5291+.98560028*d);
  const l=L+rad(6.289*Math.sin(M)+1.274*Math.sin(2*D-M)+.658*Math.sin(2*D)+.214*Math.sin(2*M)-.186*Math.sin(Ms0)-.114*Math.sin(2*F)),b=rad(5.128*Math.sin(F)+.281*Math.sin(M+F)+.278*Math.sin(M-F)+.173*Math.sin(2*D-F)),dist=385001-20905*Math.cos(M)-3699*Math.cos(2*D-M)-2956*Math.cos(2*D),q=AST.eq(l,b,AST.obl(d)),h=AST.altaz(q.ra,q.dec,date,lat,lon);
  h.alt-=deg(Math.asin(6378/dist))*Math.cos(rad(h.alt)); // parallax
  // phase from the Sun's position
  const Ms=rad(357.5291+.98560028*d),Ls=Ms+rad(1.9148*Math.sin(Ms)+.02*Math.sin(2*Ms)+.0003*Math.sin(3*Ms))+rad(102.9372)+Math.PI,s=AST.eq(Ls,0,AST.obl(d));
  const phi=Math.acos(Math.sin(s.dec)*Math.sin(q.dec)+Math.cos(s.dec)*Math.cos(q.dec)*Math.cos(s.ra-q.ra)),inc=Math.atan2(149598000*Math.sin(phi),dist-149598000*Math.cos(phi));
  const ang=Math.atan2(Math.cos(s.dec)*Math.sin(s.ra-q.ra),Math.sin(s.dec)*Math.cos(q.dec)-Math.cos(s.dec)*Math.sin(q.dec)*Math.cos(s.ra-q.ra));
  const frac=(1+Math.cos(inc))/2,phase=.5+.5*inc*(ang<0?-1:1)/Math.PI;
  const name=phase<.03||phase>.97?'New moon':phase<.22?'Waxing crescent':phase<.28?'First quarter':phase<.47?'Waxing gibbous':phase<.53?'Full moon':phase<.72?'Waning gibbous':phase<.78?'Last quarter':'Waning crescent';
  return{...h,frac,phase,name,dist}};

let NS=null,ISS=null,issT=0;
function skyNow(){
  const now=new Date();if(NS&&now-NS.t<2000&&NS.lat===st.lat)return NS;
  const lat=st.lat,lon=st.lon,stars=AST.STARS.map(([n,ra,dec,m])=>({n,m,...AST.altaz(rad(ra*15),rad(dec),now,lat,lon)}));
  const byName=Object.fromEntries(stars.map(x=>[x.n,x]));
  const planets=['Mercury','Venus','Mars','Jupiter','Saturn'].map(n=>({n,...AST.planet(n,now,lat,lon)}));
  NS={t:now,lat,stars,byName,planets,moon:AST.moon(now,lat,lon),sun:sunPos(now,lat,lon)};return NS;
}
async function issPoll(){
  if(!st.on.night||st.lat==null||Date.now()-issT<4000)return;issT=Date.now();
  try{const j=await(await fetch('https://api.wheretheiss.at/v1/satellites/25544',{signal:timeout(6000)})).json();
    const R=6371,f=rad(st.lat),l=rad(st.lon),F=rad(j.latitude),L=rad(j.longitude),h=j.altitude;
    const ox=R*Math.cos(f)*Math.cos(l),oy=R*Math.cos(f)*Math.sin(l),oz=R*Math.sin(f),sx=(R+h)*Math.cos(F)*Math.cos(L),sy=(R+h)*Math.cos(F)*Math.sin(L),sz=(R+h)*Math.sin(F);
    const dx=sx-ox,dy=sy-oy,dz=sz-oz,e=-Math.sin(l)*dx+Math.cos(l)*dy,n=-Math.sin(f)*Math.cos(l)*dx-Math.sin(f)*Math.sin(l)*dy+Math.cos(f)*dz,u=Math.cos(f)*Math.cos(l)*dx+Math.cos(f)*Math.sin(l)*dy+Math.sin(f)*dz;
    ISS={alt:deg(Math.atan2(u,Math.hypot(e,n))),az:(deg(Math.atan2(e,n))+360)%360,range:Math.hypot(dx,dy,dz),lit:j.visibility==='daylight',lat:j.latitude,lon:j.longitude,t:Date.now()}}catch(e){}
}
setInterval(issPoll,4000);
const PCOL={Mercury:'#c9c3b8',Venus:'#fff4c8',Mars:'#ff8a65',Jupiter:'#f3dcb2',Saturn:'#e8cf8f'};
function nightLine(){const S=skyNow(),up=S.planets.filter(p=>p.alt>3).map(p=>p.n);return`${Math.round(S.moon.frac*100)}% Moon${S.moon.alt>0?' up':''}${up.length?' · '+up.join(', '):''}`}
function drawNight(px,py,hf){
  if(st.lat==null)return;const S=skyNow(),c=rcx,k=Math.min(1,Math.max(0,(-S.sun.alt-2)/8));
  const vis=o=>o.alt>-1&&Math.abs(norm(o.az-st.heading))<hf+20,P=o=>[px(norm(o.az-st.heading)),py(o.alt)];
  if(k>0){
    // constellation lines
    c.strokeStyle=`rgba(185,166,255,${.35*k})`;c.lineWidth=1.2;c.font='600 11px system-ui';c.textAlign='center';
    for(const[name,chain]of AST.LINES){const pts=chain.map(n=>S.byName[n]);c.beginPath();let any=false;
      for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i];if(!(vis(a)||vis(b))||a.alt<-2||b.alt<-2)continue;const[x1,y1]=P(a),[x2,y2]=P(b);c.moveTo(x1,y1);c.lineTo(x2,y2);any=true}
      c.stroke();if(any&&name){const v=pts.filter(vis);if(v.length){const cx=v.reduce((s,o)=>s+P(o)[0],0)/v.length,cy=v.reduce((s,o)=>s+P(o)[1],0)/v.length;c.fillStyle=`rgba(185,166,255,${.8*k})`;c.fillText(name,cx,cy-14)}}}
    // stars
    for(const o of S.stars){if(!vis(o))continue;const[x,y]=P(o),r=Math.max(1.1,3.4-o.m*.85);
      c.beginPath();c.arc(x,y,r,0,7);c.fillStyle=`rgba(255,255,255,${.95*k})`;c.fill();
      if(o.m<1.45||o.n==='Polaris'||o.n==='Pleiades'){c.fillStyle=`rgba(255,255,255,${.8*k})`;c.font='600 11.5px system-ui';c.textAlign='left';c.fillText(o.n,x+r+4,y+4)}}
  }
  // planets (Venus and Jupiter show even in twilight)
  for(const p of S.planets){if(!vis(p))continue;const a=Math.max(k,(p.n==='Venus'||p.n==='Jupiter')&&S.sun.alt<-1?.85:0);if(a<=0)continue;
    const[x,y]=P(p);c.beginPath();c.arc(x,y,p.n==='Venus'||p.n==='Jupiter'?5:4,0,7);c.fillStyle=PCOL[p.n];c.globalAlpha=a;c.fill();
    c.font='700 12.5px system-ui';c.textAlign='left';c.lineWidth=3;c.strokeStyle='rgba(5,8,12,.6)';c.strokeText(p.n,x+9,y+4);c.fillText(p.n,x+9,y+4);c.globalAlpha=1}
  // the Moon with its phase, lit side towards the Sun
  const m=S.moon;if(vis(m)){const[x,y]=P(m),r=15,sa=Math.atan2(-(S.sun.alt-m.alt),norm(S.sun.az-m.az));
    c.save();c.translate(x,y);c.rotate(sa);c.beginPath();c.arc(0,0,r,0,7);c.fillStyle='rgba(40,44,56,.85)';c.fill();
    const t=Math.cos(m.frac*Math.PI);c.beginPath();c.arc(0,0,r,-Math.PI/2,Math.PI/2);c.ellipse(0,0,Math.abs(t)*r,r,0,Math.PI/2,-Math.PI/2,t>0);c.fillStyle='#f4f1e6';c.fill();
    c.restore();c.beginPath();c.arc(x,y,r,0,7);c.lineWidth=1;c.strokeStyle='rgba(255,255,255,.5)';c.stroke();
    c.font='700 12.5px system-ui';c.textAlign='center';c.fillStyle='#fff';c.fillText(`${m.name} · ${Math.round(m.frac*100)}%`,x,y+r+16)}
  // the ISS
  if(ISS&&Date.now()-ISS.t<20000&&vis(ISS)){const[x,y]=P(ISS),seen=ISS.lit&&S.sun.alt<-6&&ISS.alt>10;
    c.strokeStyle=seen?'#ffd25e':'#fff';c.lineWidth=2;c.strokeRect(x-6,y-6,12,12);c.beginPath();c.moveTo(x-14,y);c.lineTo(x-6,y);c.moveTo(x+6,y);c.lineTo(x+14,y);c.stroke();
    c.font='700 12.5px system-ui';c.textAlign='left';c.fillStyle=seen?'#ffd25e':'#fff';c.fillText(`ISS · ${Math.round(ISS.range)} km${seen?' · visible now!':''}`,x+18,y+4)}
}
function openNight(){
  const S=skyNow(),m=S.moon,dir=o=>`${Math.round(o.alt)}° up in the ${cardName(o.az)}`;
  const pl=S.planets.map(p=>`<li><b>${p.n}</b><span>${p.alt>0?dir(p):'below the horizon'}</span></li>`).join('');
  const brightUp=S.stars.filter(x=>x.alt>10&&x.m<1).sort((a,b)=>a.m-b.m).slice(0,5).map(x=>x.n).join(', ');
  const dark=S.sun.alt<-12?'The sky is dark.':S.sun.alt<-6?'It’s getting dark; brighter stars are out.':S.sun.alt<0?'Twilight: only the Moon and the brightest planets show.':'The sun is up, so stars are hidden; the Moon and planets are shown where they are.';
  let iss='Looking for the ISS…';if(ISS){iss=ISS.alt>0?`Above your horizon now, ${Math.round(ISS.alt)}° up in the ${cardName(ISS.az)}, ${Math.round(ISS.range)} km away${ISS.lit&&S.sun.alt<-6?' — sunlit, so look for a bright moving star.':'.'}`:`Below your horizon, ${Math.round(ISS.range)} km away. It circles the Earth every 90 minutes.`}
  $('#nightBody').innerHTML=`<h2>Sky now</h2><p>${esc(dark)}</p><ul class="times">
    <li><b>Moon</b><span>${esc(m.name)}, ${Math.round(m.frac*100)}% lit · ${m.alt>0?esc(dir(m)):'below the horizon'}</span></li>${pl}
    <li><b>ISS</b><span style="white-space:normal;text-align:right">${esc(iss)}</span></li></ul>
    ${brightUp?`<p>Bright stars up now: ${esc(brightUp)}.</p>`:''}<p class="hint">Positions are worked out on your phone, accurate to about half a degree. ISS position from wheretheiss.at.</p>`;
  openSheet('nightS');
}
$('#nightInfo').onclick=openNight;
$('#tNight').onclick=()=>{st.on.night=!st.on.night;syncTog();save();issT=0;issPoll();const b=$('#nightInfo');if(st.on.night&&st.lat!=null){b.hidden=false;b.querySelector('.t').textContent=nightLine()}else b.hidden=true};
setInterval(()=>{const b=$('#nightInfo');if(st.on.night&&st.lat!=null){b.hidden=false;b.querySelector('.t').textContent=nightLine()}},30000);
