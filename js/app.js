// City Lens · Controls, settings, weather card and the front page.
// Plain scripts loaded in order (see index.html); they share one global scope.
/* ---------- controls ---------- */
function layerDots(){const d=$('#ldots');d.textContent='';for(const k of['hist','sky','food','spot','sun','wx','night'])if(st.on[k]){const i=document.createElement('i');i.className=k;d.appendChild(i)}}
function syncTog(){layerDots();for(const[k,id]of[['hist','#tHist'],['sky','#tSky'],['food','#tFood'],['sun','#tSun'],['wx','#tWx'],['night','#tNight'],['spot','#tSpot']])$(id).setAttribute('aria-pressed',st.on[k]);
  for(const c of document.querySelectorAll('.chip[data-f]'))c.setAttribute('aria-pressed',c.dataset.f===st.ff);$('#openNow').setAttribute('aria-pressed',st.openNow)}
$('#tFood').onclick=()=>{st.on.food=!st.on.food;syncTog();showDist();save()};
$('#tSun').onclick=()=>{st.on.sun=!st.on.sun;document.body.classList.toggle('sunon',st.on.sun);syncTog();save();const b=$('#sunInfo');if(st.on.sun&&st.lat!=null){b.hidden=false;b.querySelector('span').textContent=sunSummary().line}else b.hidden=true};
for(const c of document.querySelectorAll('.chip[data-f]'))c.onclick=()=>{st.ff=c.dataset.f;syncTog();save();soon()};
$('#openNow').onclick=()=>{st.openNow=!st.openNow;syncTog();save();soon()};
setInterval(()=>{if(st.on.food&&st.items.length)geom()},60000);
$('#tHist').onclick=()=>{st.on.hist=!st.on.hist;syncTog();showDist();save()};
$('#tSky').onclick=()=>{st.on.sky=!st.on.sky;syncTog();showDist();save()};
$('#fit').value=document.documentElement.dataset.fit||'std';
$('#fit').onchange=e=>{try{localStorage.setItem('clFit',e.target.value)}catch(_){}location.reload()};
$('#tSet').onclick=()=>{openSheet('settings');
  // screen details, to help sort out display problems on a particular phone
  $('#diag').textContent=`Screen ${screen.width}×${screen.height} · page ${innerWidth}×${innerHeight} · short by ${GAP} · safe area ${(()=>{const d=document.createElement('div');d.style.cssText='position:fixed;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)';document.body.appendChild(d);const c=getComputedStyle(d),v=parseInt(c.paddingTop)+'/'+parseInt(c.paddingBottom);d.remove();return v})()} · fit ${document.documentElement.dataset.fit||'standard'} · ${IOS_APP?'home-screen app':'browser'} · ${location.host}`};
// Test location (Settings): stand in Paris, London or New York instead of using GPS. Not saved.
const TEST_CITIES={paris:{lat:48.8584,lon:2.2945,name:'Paris'},london:{lat:51.5080,lon:-0.1281,name:'London'},nyc:{lat:40.7580,lon:-73.9855,name:'New York'}};
function setTestCity(key){
  const c=TEST_CITIES[key]||null;
  document.querySelectorAll('#tcity button').forEach(b=>b.classList.toggle('on',b.dataset.c===(c?key:'')));
  if(typeof nav!=='undefined'&&nav)stopNav();
  st.test=c;st.items=[];st.last=null;st.gpos=null;WX=null;build();
  if(c){st.demo=false;st.lat=c.lat;st.lon=c.lon;st.acc=null;note(`Test location: ${c.name}. Tap “Me” in Settings to go back.`);onMove()}
  else{st.lat=null;st.lon=null;G_.lat=null;note('Back to your own location.');
    if(st.rawLat!=null&&gpsIn(st.rawLat,st.rawLon,st.acc||30,Date.now()))onMove();else setTimeout(()=>{if(st.lat==null&&!st.test)useDemo()},6000)}
}
$('#tcity').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setTestCity(b.dataset.c)});
for(const[k,id]of[['spot','#tSpot']])$(id).onclick=()=>{st.on[k]=!st.on[k];syncTog();showDist();save();if(st.on[k]&&st.lat!=null)loadLayer(k);else geom()};
async function saveArea(){
  if(st.lat==null){note('Waiting for your location…');return}
  const btn=$('#offBtn'),stat=$('#offStat'),lat=st.lat,lon=st.lon,R=2500;btn.disabled=true;
  const step=t=>{stat.textContent=t};let done=0;
  try{
    // 1. map tiles around you (the service worker keeps them)
    const tl=[];for(const z of[12,13,14]){const b=[lat-R/111320,lon-R/(111320*Math.cos(rad(lat))),lat+R/111320,lon+R/(111320*Math.cos(rad(lat)))];
      for(let x=Math.floor(lon2x(b[1],z));x<=Math.floor(lon2x(b[3],z));x++)for(let y=Math.floor(lat2y(b[2],z));y<=Math.floor(lat2y(b[0],z));y++)tl.push([z,x,y])}
    const tu=await tileUrl();for(const[z,x,y]of tl){step(`Saving map… ${++done} of ${tl.length}`);try{await fetch(tu.replace('{z}',z).replace('{x}',x).replace('{y}',y))}catch(e){}}
    // 2. places for every layer, kept on this phone
    const pk={lat,lon,r:R,t:Date.now(),items:{}};const saveR={food:ffr,sky:sfr};ffr=3;sfr=Math.max(sfr,10);
    for(const k of['hist','sky','food','spot']){step(`Saving ${({hist:'history',sky:'skyline',food:'food and drink',spot:'photo spots'})[k]}…`);
      try{pk.items[k]=(await FETCHERS[k](lat,lon,null)).map(clean).filter(i=>k==='sky'||dist(lat,lon,i.lat,i.lon)<R+800)}catch(e){pk.items[k]=st.items.filter(i=>i.k===k).map(clean)}}
    ffr=Math.max(saveR.food,ffr);
    try{localStorage.setItem('clArea',JSON.stringify(pk))}catch(e){for(const k of['food','spot'])pk.items[k]=pk.items[k].slice(0,400);localStorage.setItem('clArea',JSON.stringify(pk))}
    // 3. summaries for the nearest history places
    const hs=(pk.items.hist||[]).map(i=>[dist(lat,lon,i.lat,i.lon),i]).sort((a,b)=>a[0]-b[0]).slice(0,80).map(x=>x[1]);done=0;
    for(const h of hs){step(`Saving summaries… ${++done} of ${hs.length}`);try{await fetch(`https://${h.lang||'en'}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(h.name.replace(/ /g,'_'))}`)}catch(e){}}
    // 4. weather
    try{await getWeather(lat,lon)}catch(e){}
    const n=Object.values(pk.items).reduce((a,v)=>a+v.length,0);
    step(`Saved ${new Date().toLocaleDateString([], {day:'numeric',month:'short'})}: about 2.5 km around here, ${n} places, ${tl.length} map tiles.`);note('Area saved. City Lens will use it when you’re offline.');
  }catch(e){step('Saving stopped. Check your connection and try again.')}
  btn.disabled=false;
}
$('#offBtn').onclick=saveArea;
{const pk=areaPack();if(pk)$('#offStat').textContent=`Saved ${new Date(pk.t).toLocaleDateString([], {day:'numeric',month:'short'})}: about ${(pk.r/1000).toFixed(1)} km around a spot you chose. Save again to update or move it.`}
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});

for(const i of document.querySelectorAll('.tile i[data-ic]'))i.innerHTML=svgIcon(i.dataset.ic);
{const L=$('#layersS'),B=$('#tLayers');
  B.onclick=()=>{const open=!L.classList.contains('open');openSheet(open?'layersS':'');B.setAttribute('aria-expanded',open);if(open)showDist()};
  // tap the view, or drag the grab bar down, to close
  layer.addEventListener('pointerdown',()=>{if(L.classList.contains('open')){openSheet('');B.setAttribute('aria-expanded',false)}},true);
  let y0=null;const g=$('#lGrab');
  g.addEventListener('touchstart',e=>{y0=e.touches[0].clientY},{passive:true});
  g.addEventListener('touchmove',e=>{if(y0!=null&&e.touches[0].clientY-y0>40){y0=null;openSheet('');B.setAttribute('aria-expanded',false)}},{passive:true});
  g.addEventListener('click',()=>{openSheet('');B.setAttribute('aria-expanded',false)});}
const fov=$('#fov'),off=$('#off');
const showSet=()=>{$('#fovO').textContent=st.cfov+'°';$('#offO').textContent=(st.off>0?'+':'')+st.off+'°'};
fov.value=st.cfov;off.value=st.off;$('#lang').value=st.lang;showSet();syncTog();
fov.oninput=()=>{st.cfov=+fov.value;showSet();save()};
off.oninput=()=>{st.off=+off.value;showSet();save()};
// distance sliders on a log scale: history 0.2–10 km, skyline 1–20 km
const HR=[.2,10],SR=[1,20],FR=[.1,3];
const toKm=(v,[a,b])=>a*(b/a)**(v/100),toV=(km,[a,b])=>Math.round(100*Math.log(km/a)/Math.log(b/a));
const fmtKm=km=>km<1?Math.round(km*1000/(km<.3?10:50))*(km<.3?10:50)+' m':(km<10?km.toFixed(1):Math.round(km))+' km';
const hrS=$('#hrS'),srS=$('#srS'),frS=$('#frS');
function distSummary(){const sm=$('#dSum');sm.textContent='';
  for(const[k,label,v]of[['hist','History',st.hr],['food','Food',st.fr],['sky','Skyline',st.sr]]){if(!st.on[k])continue;
    const e=document.createElement('span');e.className=k;e.innerHTML='<i></i>';e.append(`${label} ${fmtKm(v)}`);sm.appendChild(e)}}
function setDistMin(m){st.distMin=m;const d=$('#dist'),h=$('#dHandle');d.classList.toggle('min',m);h.setAttribute('aria-expanded',!m);
  h.setAttribute('aria-label',m?'Show distance sliders':'Hide distance sliders');save();requestAnimationFrame(()=>{showDist();if(st.items.length)geom()})}
{const h=$('#dHandle');let y0=null,swiped=false;
  h.addEventListener('click',e=>{e.preventDefault();if(swiped){swiped=false;return}setDistMin(!st.distMin)});
  h.addEventListener('touchstart',e=>{y0=e.touches[0].clientY;swiped=false},{passive:true});
  h.addEventListener('touchmove',e=>{if(y0==null)return;const dy=e.touches[0].clientY-y0;if(Math.abs(dy)>18){swiped=true;y0=null;setDistMin(dy>0)}},{passive:true});
  h.addEventListener('touchend',()=>{y0=null});
  h.addEventListener('pointerdown',e=>{if(e.pointerType==='touch')return;y0=e.clientY;swiped=false});
  addEventListener('pointerup',e=>{if(e.pointerType==='touch'||y0==null)return;const dy=e.clientY-y0;y0=null;if(Math.abs(dy)>18){swiped=true;setDistMin(dy>0)}});}
function showDist(){distSummary();$('#dist').classList.toggle('none',!(st.on.hist||st.on.food||st.on.sky));
$('#hrO').textContent=fmtKm(st.hr);$('#srO').textContent=fmtKm(st.sr);$('#frO').textContent=fmtKm(st.fr);
  $('#dFood').classList.toggle('off',!st.on.food);$('#chips').classList.toggle('off',!st.on.food);
  $('#dHist').classList.toggle('off',!st.on.hist);$('#dSky').classList.toggle('off',!st.on.sky);
  const r=$('#dock').getBoundingClientRect();if(!r.height)return;maxY=r.top-12;document.documentElement.style.setProperty('--panel',(innerHeight-r.top+6)+'px')}
hrS.value=toV(st.hr,HR);srS.value=toV(st.sr,SR);frS.value=toV(st.fr,FR);

frS.oninput=()=>{st.fr=+toKm(+frS.value,FR).toFixed(2);showDist();soon()};
frS.onchange=()=>{save();if((st.fr<=1?1:3)>ffr&&st.lat!=null)loadLayer('food')};
let geomT;const soon=()=>{clearTimeout(geomT);geomT=setTimeout(()=>{if(st.items.length)geom()},60)};
hrS.oninput=()=>{st.hr=+toKm(+hrS.value,HR).toFixed(2);showDist();soon()};
srS.oninput=()=>{st.sr=+toKm(+srS.value,SR).toFixed(1);showDist();soon()};
hrS.onchange=save;
srS.onchange=()=>{save();if(bucket(st.sr)>sfr&&st.lat!=null)loadLayer('sky')};
st.distMin=false;showDist();
$('#lang').onchange=e=>{st.lang=e.target.value;save();st.last=null;refetch()};
addEventListener('resize',()=>{showDist();if(st.items.length)geom()});

/* ---------- weather (Open-Meteo, no key needed) ---------- */
const WXC={0:['☀️','Clear','🌙'],1:['🌤️','Mostly clear','🌙'],2:['⛅','Partly cloudy','☁️'],3:['☁️','Overcast'],45:['🌫️','Fog'],48:['🌫️','Freezing fog'],
  51:['🌦️','Light drizzle'],53:['🌦️','Drizzle'],55:['🌧️','Heavy drizzle'],56:['🌧️','Freezing drizzle'],57:['🌧️','Freezing drizzle'],61:['🌦️','Light rain'],63:['🌧️','Rain'],65:['🌧️','Heavy rain'],
  66:['🌧️','Freezing rain'],67:['🌧️','Freezing rain'],71:['🌨️','Light snow'],73:['🌨️','Snow'],75:['❄️','Heavy snow'],77:['🌨️','Snow grains'],80:['🌦️','Showers'],81:['🌧️','Showers'],82:['⛈️','Heavy showers'],
  85:['🌨️','Snow showers'],86:['🌨️','Snow showers'],95:['⛈️','Thunderstorm'],96:['⛈️','Thunderstorm, hail'],99:['⛈️','Thunderstorm, hail']};
const wxIcon=(code,day=true)=>{const w=WXC[code]||['🌡️','—'];return!day&&w[2]?w[2]:w[0]};
const wxText=code=>(WXC[code]||['','Unknown'])[1];
let WX=null,wxAt=0,wxBusy=null;
function getWeather(lat,lon){
  if(WX&&Date.now()-wxAt<10*6e4&&dist(lat,lon,WX.lat,WX.lon)<3000)return Promise.resolve(WX);
  if(wxBusy)return wxBusy;
  const u=`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=auto&forecast_days=2&wind_speed_unit=ms`+
    `&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,cloud_cover,is_day`+
    `&minutely_15=precipitation&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,weather_code,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,is_day`+
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset`;
  wxBusy=fetch(u,{signal:timeout(12000)}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(j=>{WX={...j,lat,lon};wxAt=Date.now();wxBusy=null;try{localStorage.setItem('clWx',JSON.stringify(WX))}catch(e){}return WX})
    .catch(e=>{wxBusy=null;try{const o=JSON.parse(localStorage.getItem('clWx')||'null');if(o&&dist(lat,lon,o.lat,o.lon)<20000){WX=o;return WX}}catch(_){}throw e});
  return wxBusy;
}
// hourly arrays are in the place's local time; find the index for "now"
const hIdx=w=>{const t=w.hourly.time;let i=0;
  const nowLocal=new Date(Date.now()+((w.utc_offset_seconds||0)+new Date().getTimezoneOffset()*60)*1000);
  for(let k=0;k<t.length;k++){if(new Date(t[k])<=nowLocal)i=k}return i};
function rainNextHour(w){
  const m=w.minutely_15;if(!m)return{bars:[],text:''};
  const nowLocal=new Date(Date.now()+((w.utc_offset_seconds||0)+new Date().getTimezoneOffset()*60)*1000);
  let i=m.time.findIndex(t=>new Date(t)>nowLocal);if(i<0)i=0;i=Math.max(0,i-1);
  const bars=m.precipitation.slice(i,i+4).map(v=>v||0),times=m.time.slice(i,i+4).map(t=>t.slice(11,16));
  const first=bars.findIndex(v=>v>=.1);
  const text=first<0?'Dry for the next hour':first===0?(bars.every(v=>v>=.1)?'Rain for the next hour':'Raining now, easing soon'):`Rain from about ${times[first]}`;
  return{bars,times,text};
}
// will tonight's sunset be worth it? high/mid cloud catches colour; thick low cloud blocks it
function sunsetOutlook(w){
  const ss=w.daily?.sunset?.[0];if(!ss)return null;const t=w.hourly.time,i=t.findIndex(x=>x.slice(0,13)===ss.slice(0,13));if(i<0)return null;
  const lo=w.hourly.cloud_cover_low[i],mid=w.hourly.cloud_cover_mid[i],hi=w.hourly.cloud_cover_high[i],rain=w.hourly.precipitation_probability?.[i]??0;
  let v,why;
  if(lo>75||rain>60){v='Unlikely';why='thick low cloud'+(rain>60?' and rain':'')}
  else if((hi+mid)>=25&&(hi+mid)<=140&&lo<45){v='Promising';why='high cloud to catch the colour'}
  else if(lo+mid+hi<15){v='Clear';why='a clean sky, colour near the horizon'}
  else if(lo<60){v='Fair';why='some breaks in the cloud'}
  else{v='Unlikely';why='mostly cloudy'}
  return{v,why,time:ss.slice(11,16),lo,mid,hi};
}
function wearAdvice(feels,rainP,wind,code){
  const e=[],t=[];
  if(feels<0){e.push('🧥','🧣','🧤','🧢');t.push('a winter coat','hat','scarf','gloves')}
  else if(feels<7){e.push('🧥','🧣');t.push('a warm coat','a scarf')}
  else if(feels<13){e.push('🧥');t.push('a jacket')}
  else if(feels<18){e.push('🧶');t.push('a jumper or light jacket')}
  else if(feels<24){e.push('👕');t.push('a T-shirt')}
  else{e.push('👕','🩳');t.push('shorts','a T-shirt')}
  const snow=[71,73,75,77,85,86].includes(code);
  if(snow){e.push('🥾');t.push('boots')}
  if(rainP>=40&&!snow){if(wind>=9){e.push('🧥');t.push('a rain jacket (too windy for an umbrella)')}else{e.push('☂️');t.push('an umbrella')}}
  if(code<=1&&feels>=15){e.push('🕶️');t.push('sunglasses')}
  let s=t.length>1?t.slice(0,-1).join(', ')+' and '+t[t.length-1]:t[0];
  s=s[0].toUpperCase()+s.slice(1)+'.';if(wind>=9&&rainP<40)s+=' It’s windy.';if(wind>=9&&rainP<40)e.push('💨');
  const list=[...new Set(e)];return{e:list.join(''),list,s};
}
const windFrom=d=>['N','NE','E','SE','S','SW','W','NW'][Math.round(d/45)%8];
function renderWeather(el,w){
  const c=w.current,day=!!c.is_day,i=hIdx(w),H=w.hourly,rp=Math.max(...H.precipitation_probability.slice(i,i+4).map(v=>v||0));
  const wear=wearAdvice(c.apparent_temperature,rp,c.wind_speed_10m,c.weather_code),rn=rainNextHour(w);
  const hrs=[];for(let k=0;k<5;k++){const j=i+k;if(j>=H.time.length)break;const p=H.precipitation_probability[j]||0;
    hrs.push(`<div class="h"><span class="tm">${k?esc(H.time[j].slice(11,13)):'Now'}</span><span class="em">${k?wxIcon(H.weather_code[j],!!H.is_day[j]):wxIcon(c.weather_code,day)}</span><span class="tp">${Math.round(k?H.temperature_2m[j]:c.temperature_2m)}°</span><span class="rp">${p>=20?p+'%':''}</span></div>`)}
  el.innerHTML=`<div class="now"><div class="ico">${wxIcon(c.weather_code,day)}</div><div style="min-width:0"><div class="tl"><span class="t">${Math.round(c.temperature_2m)}°</span><span class="c">${esc(wxText(c.weather_code))}</span></div>
    <div class="f">Feels like ${Math.round(c.apparent_temperature)}° · wind ${Math.round(c.wind_speed_10m)} m/s</div></div></div>
    <div class="wear"><span class="e">${[...wear.e].filter(ch=>ch.trim()&&ch!=='️').length?wear.list.map(x=>`<span>${x}</span>`).join(''):''}</span><span>${esc(wear.s)}</span></div>
    <div class="hrs">${hrs.join('')}</div>
    ${rn.text?`<div class="rain"><span>${[71,73,75,77,85,86].includes(c.weather_code)?'🌨️':'🌂'}</span><span>${esc([71,73,75,77,85,86].includes(c.weather_code)?rn.text.replace('Raining','Snowing').replace('Rain','Snow'):rn.text)}</span></div>`:''}`;
}
async function introWeather(){
  const h=lastHere(),card=$('#wxCard');
  $('#introDay').textContent=' · '+new Date().toLocaleDateString([], {weekday:'long'})+' '+hm(new Date());
  // never show London's weather as if it were the user's: wait for the location, and only fall back
  // to London (clearly labelled as an example) once location is known to be off
  if(!h&&!introDenied){card.innerHTML='<div class="load">Finding your location for the local weather…</div>';return}
  const at=h||DEFAULT_PLACE;
  try{renderWeather(card,await getWeather(at.lat,at.lon))}catch(e){card.innerHTML='<div class="load">Weather isn’t available right now.</div>'}
}
// Front page: find out where the user is now, so the weather, photo and theme are local.
// A saved place is shown straight away; if the user has moved on (another city), everything refreshes.
let introDenied=false;
function introWhere(){const h=lastHere(),w=$('#introWhere');if(!w||(typeof pendingGo!=='undefined'&&pendingGo))return;
  w.textContent=h?(h.name||'Near you'):introDenied?'Location off · example: London':'Finding you…'}
function introOff(){introDenied=true;introWhere();if(!lastHere()){introWeather();introPhoto()}}
function introLocate(){
  if(!navigator.geolocation){introOff();return}
  let tries=0;
  const ok=async p=>{
    const before=lastHere(),la=p.coords.latitude,lo=p.coords.longitude;
    const moved=!before||dist(before.lat,before.lon,la,lo)>1500;
    let h=saveHere(la,lo);
    if(moved||!h.name){const pn=await placeName(h.lat,h.lon);if(pn){h=saveHere(la,lo,pn)}}
    introWhere();applyTheme();preloadLayers(la,lo);
    if(moved||introDenied){introDenied=false;introWeather();introPool=[];introPhoto()}
  };
  // a slow first fix (indoors, just after the permission prompt) gets a second, longer, GPS attempt
  const fail=e=>{if(e&&e.code===1){introOff();return}
    if(++tries<2)navigator.geolocation.getCurrentPosition(ok,fail,{enableHighAccuracy:true,maximumAge:30*60000,timeout:30000});else introOff()};
  navigator.geolocation.getCurrentPosition(ok,fail,{enableHighAccuracy:false,maximumAge:10*60000,timeout:15000});
}
function applyTheme(){
  let light;if(st.theme==='light')light=true;else if(st.theme==='dark')light=false;
  else{const h=lastHere(),loc=st.lat!=null?[st.lat,st.lon]:h?[h.lat,h.lon]:null;
    if(loc)light=sunPos(new Date(),loc[0],loc[1]).alt>-4;else{const hr=new Date().getHours();light=hr>=8&&hr<16}}
  document.body.classList.toggle('light',light);TH=light?TH_L:TH_D;
  const m=document.querySelector('meta[name=theme-color]');if(m)m.content=light?'#edf0f3':'#0b0f14';
}
applyTheme();setInterval(applyTheme,120000);
$('#saver').checked=!!st.saver;$('#saver').onchange=e=>{st.saver=e.target.checked;save();note(st.saver?'Battery saver on: smoother animation and some effects are reduced.':'Battery saver off.');if(camStarted)startCamera()};
$('#theme').value=st.theme||'auto';$('#theme').onchange=e=>{st.theme=e.target.value;save();applyTheme()};
introWhere();introWeather();introLocate();document.body.classList.toggle('sunon',!!st.on.sun);
/* ---------- front page photo ---------- */
// front page photo: a notable landmark near you; tap the photo for another
let introPool=[],introAt=0,introLang='en',introNear=false,introLoc=null,introBusy=false;
async function introPhoto(){
  const known=lastHere();if(!known&&!introDenied)return; // no London photo while we're still finding the user
  const h=known||DEFAULT_PLACE,loc=[h.lat,h.lon];introLoc=loc;
  const api=lang=>`https://${lang}.wikipedia.org/w/api.php?format=json&origin=*&action=query&prop=pageimages|description|coordinates&piprop=thumbnail|name&pithumbsize=1600`;
  let last='';try{last=localStorage.getItem('clIntroLast')||''}catch(e){}
  // good landscape photos, best first, then shuffled within the top few so each visit differs
  const rank=pages=>{const c=[];pages.forEach((p,i)=>{const t=p.thumbnail;if(!t||t.width<900||t.width<t.height*1.2)return;
      const ic=iconFor({k:'hist',name:p.title}),sc=(NOTABLE.has(ic)?2:0)+((p.description&&iconFor({k:'hist',name:p.description})!=='book'&&iconFor({k:'hist',name:p.description})!=='street')?1:0)+1-(p.index||i)*.015;
      c.push([sc,p])});
    c.sort((a,b)=>b[0]-a[0]);const top=c.slice(0,14).map(x=>x[1]);
    for(let i=top.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[top[i],top[j]]=[top[j],top[i]]}
    return top};
  let lang=WL();
  try{if(loc){const j=await(await fetch(`${api(lang)}&generator=geosearch&ggscoord=${loc[0]}%7C${loc[1]}&ggsradius=5000&ggslimit=40`,{signal:timeout(8000)})).json();
      introPool=rank(Object.values(j.query?.pages||{}));introNear=introPool.length>0;introLang=lang}}catch(e){}
  if(introPool.length<3){try{const r=await(await fetch(`${api(lang)}&generator=geosearch&ggscoord=${loc[0]}%7C${loc[1]}&ggsradius=10000&ggslimit=60`,{signal:timeout(8000)})).json();
      const more=rank(Object.values(r.query?.pages||{})).filter(p=>!introPool.some(q=>q.title===p.title));introPool=introPool.concat(more);introNear=introPool.length>0;introLang=lang}catch(e){}}
  if(!introPool.length)return;
  if(introPool.length>1&&introPool[0].title===last)introPool.push(introPool.shift());   // never the same photo twice in a row
  introAt=0;showIntro(introPool[0],true);
}
function showIntro(best,first){
  const ph=$('#introPh');if(!ph)return;introBusy=true;
  const img=new Image();
  img.onload=()=>{
    const swap=()=>{
      try{localStorage.setItem('clIntroLast',best.title)}catch(e){}
      ph.style.backgroundImage=`url(${JSON.stringify(best.thumbnail.source)})`;ph.classList.add('on');
      introWhere();
      const cr=$('#introCredit');cr.textContent=`Photo: ${best.title} · `;const a=document.createElement('a');a.target='_blank';a.rel='noopener';a.textContent='Wikimedia Commons';
      a.href=best.pageimage?'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(best.pageimage):`https://${introLang}.wikipedia.org/wiki/${encodeURIComponent(best.title)}`;
      cr.appendChild(a);if(introPool.length>1)cr.append(' · tap the photo for another');introBusy=false};
    if(first)swap();else{ph.classList.add('quick');ph.classList.remove('on');setTimeout(swap,380)}};
  img.onerror=()=>{introBusy=false;if(!first)nextIntro()};
  img.src=best.thumbnail.source;
}
function nextIntro(){if(introBusy||introPool.length<2)return;introAt=(introAt+1)%introPool.length;showIntro(introPool[introAt],false)}
$('#intro').addEventListener('click',e=>{if(e.target.closest('#wxCard,#go,a,button'))return;nextIntro()});
introPhoto();
$('#go').addEventListener('click',async()=>{
  try{if(typeof DeviceOrientationEvent!=='undefined'&&typeof DeviceOrientationEvent.requestPermission==='function'){
    const r=await DeviceOrientationEvent.requestPermission();if(r!=='granted')note('Motion access declined. Drag to look around.')}}catch(e){}
  $('#intro').remove();$('#rot').classList.add('live');
  startOrientation();startCamera();startGeo();requestAnimationFrame(frame);
  setTimeout(()=>{if(st.src==='compass'){let seen=false;try{seen=localStorage.getItem('clTip')}catch(e){}if(!seen){note('Tip: swipe sideways on the view to line tags up with buildings. Double-tap to reset.');try{localStorage.setItem('clTip','1')}catch(e){}}}
  else if(st.src==='gyro')note('No compass on this device. Turning works, but swipe sideways to line one tag up with its building.');else if(!st.sensor)note(st.motion?'No direction sensor found, so drag to look around.':'No motion data. Check Settings → Safari → Motion & Orientation Access, then reload.')},4000);
});

