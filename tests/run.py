"""City Lens end-to-end checks.

Runs the app in headless Chromium with stand-in data for every outside service
(Wikipedia, OpenStreetMap, weather, routing, tiles, Rejseplanen…), walks through
the main features, and fails on any script error or wrong result.

    pip install playwright && python -m playwright install --with-deps chromium
    python tests/run.py            # from the repository root
"""
import asyncio, datetime, http.server, json, math, os, sys, threading
from urllib.parse import parse_qs, urlparse, unquote
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, 'tests', 'fixtures')
LAT, LON = 56.1567, 10.2108
PORT = 8799

# ---------- stand-in data ----------
WIKI_EN = {"query": {"geosearch": [
    {"pageid": i, "title": t, "lat": LAT + dy, "lon": LON + dx} for i, (t, dy, dx) in enumerate([
        ("Aarhus Cathedral", .0015, .003), ("Den Gamle By", .004, -.006), ("Aarhus City Hall", -.001, .001),
        ("ARoS Aarhus Art Museum", -.0012, -.002), ("Marselisborg Palace", -.02, .01), ("Church of Our Lady, Aarhus", .003, .004),
        ("Latin Quarter, Aarhus", .0035, .0025), ("Aarhus Theatre", .0022, .0042)])] +
    [{"pageid": 100 + i, "title": ["Museum", "Castle", "Tower", "Street"][i % 4] + f" {i}", "lat": LAT + ((i * 37) % 41 - 20) * .0002,
      "lon": LON + ((i * 53) % 43 - 21) * .0003} for i in range(30)]}}
# Danish articles: one has an English twin (must be merged), one is Danish-only (must be added)
WIKI_DA = {"query": {"pages": {
    "1": {"pageid": 1, "title": "Aarhus Domkirke", "coordinates": [{"lat": LAT + .0015, "lon": LON + .003}], "langlinks": [{"lang": "en", "*": "Aarhus Cathedral"}]},
    "2": {"pageid": 2, "title": "Mejlgade", "coordinates": [{"lat": LAT + .002, "lon": LON + .0035}]},
    "3": {"pageid": 3, "title": "Vor Frue Kloster", "coordinates": [{"lat": LAT + .0031, "lon": LON + .0041}]}}}}
SKY = {"elements": [
    {"type": "node", "id": 1, "lat": LAT + .0016, "lon": LON + .0031, "tags": {"name": "Aarhus Domkirke", "building": "cathedral", "height": "93", "wikipedia": "da:Aarhus Domkirke"}},
    {"type": "node", "id": 2, "lat": LAT + .010, "lon": LON + .020, "tags": {"name": "Rådhustårnet", "man_made": "tower", "height": "60"}}]}
FOOD = {"elements": [{"type": "node", "id": 50 + i, "lat": LAT + ((i * 13) % 9 - 4) * .0006, "lon": LON + ((i * 7) % 9 - 4) * .001,
                      "tags": {"name": n, "amenity": a, "opening_hours": "24/7", **({"cuisine": c} if c else {})}}
                     for i, (n, a, c) in enumerate([("La Cabra", "cafe", None), ("Fermentoren", "pub", None), ("Pizzeria Roma", "restaurant", "pizza"),
                                                    ("St. Pauls Apothek", "bar", None), ("Great Coffee", "cafe", None), ("Burger Bar", "fast_food", "burger")])]}
STOPS = {"elements": [{"type": "node", "id": 900, "lat": LAT + .001, "lon": LON + .001, "tags": {"name": "Aarhus H", "railway": "station"}},
                      {"type": "node", "id": 901, "lat": LAT - .0008, "lon": LON + .0012, "tags": {"name": "Park Allé", "highway": "bus_stop"}}]}
VIEWS = {"elements": [{"type": "node", "id": 700, "lat": LAT - .004, "lon": LON - .01, "tags": {"tourism": "viewpoint", "name": "Harbour view", "direction": "SW"}}]}
STREETS = {"elements": [{"type": "way", "id": 1000 + i, "tags": {"highway": "residential"},
                         "geometry": [{"lat": LAT - .006 + .0012 * i, "lon": LON - .01}, {"lat": LAT - .006 + .0012 * i, "lon": LON + .01}]} for i in range(10)]}
ROUTE = {"code": "Ok", "routes": [{"distance": 420, "duration": 330, "geometry": {"coordinates": [[LON, LAT], [LON, LAT + .0006], [LON + .002, LAT + .0006], [LON + .003, LAT + .0015]]},
         "legs": [{"steps": [{"name": "Banegårdsgade", "maneuver": {"type": "depart", "location": [LON, LAT], "bearing_after": 0}},
                             {"name": "Søndergade", "maneuver": {"type": "turn", "modifier": "right", "location": [LON, LAT + .0006]}},
                             {"name": "", "maneuver": {"type": "arrive", "location": [LON + .003, LAT + .0015]}}]}]}]}
NOMINATIM = [{"osm_type": "node", "osm_id": 1, "name": "Pizza Express", "display_name": "Pizza Express, Clemens Bro, Aarhus", "type": "restaurant", "lat": str(LAT + .002), "lon": str(LON + .001)}]
# (transport removed)
_RP_STOPS = {"stopLocationOrCoordLocation": [{"StopLocation": {"name": "Aarhus H", "extId": "751000"}}]}
_RP_BOARD = {"Departure": [{"name": "Bus 3A", "direction": "Lisbjerg", "time": "14:05:00", "rtTime": "14:07:00", "ProductAtStop": {"displayNumber": "3A"}},
                          {"name": "Letbane L2", "direction": "Grenaa", "time": "14:11:00", "ProductAtStop": {"displayNumber": "L2"}}]}
COMMONS = {"query": {"geosearch": [{"pageid": 3000 + i, "title": f"File:Harbour {i}.jpg", "lat": LAT - .004 + (i % 5) * .0001, "lon": LON - .01, "dist": 10 * i} for i in range(15)]}}
WEATHER = json.load(open(os.path.join(FIX, 'weather.json')))
TILE = open(os.path.join(FIX, 'tile.pbf'), 'rb').read()


def respond(url, post):
    """Return (content_type, body) for an outside request."""
    u = urlparse(url); q = parse_qs(u.query); data = unquote(q.get('data', [''])[0])
    j = lambda o: ('application/json', json.dumps(o))
    if 'tiles.openfreemap.org' in url:
        return ('application/x-protobuf', TILE) if url.endswith('.pbf') else j({"tiles": ["https://tiles.openfreemap.org/planet/test/{z}/{x}/{y}.pbf"]})
    if 'open-meteo' in url: return j(WEATHER)
    if 'routing.openstreetmap.de' in url: return j(ROUTE)
    if 'nominatim' in url and '/reverse' in url:
        paris = float(q.get('lat', ['56'])[0]) < 50
        return j({"address": {"city": "Paris", "country_code": "fr"} if paris else {"city": "Aarhus", "country_code": "dk"}})
    if 'nominatim' in url: return j(NOMINATIM)
    if 'wheretheiss' in url: return j({"latitude": 57.5, "longitude": 12.0, "altitude": 418, "visibility": "daylight"})
    if 'wikidata.org' in url: return j({"results": {"bindings": []}})
    if 'commons.wikimedia.org' in url: return j(COMMONS)
    if 'da.wikipedia.org' in url and 'generator=geosearch' in url: return j(WIKI_DA)
    if 'prop=langlinks' in url and 'titles=' in url: return j({"query": {"pages": {"1": {"title": "Aarhus Domkirke", "langlinks": [{"lang": "en", "*": "Aarhus Cathedral"}]}}}})
    if 'wikipedia.org' in url:
        if '/page/summary/' in url: return j({"extract": "A large cathedral from the 1300s. It is the longest church in Denmark."})
        if 'pageimages' in url: return j({"query": {"pages": {str(i): {"pageid": i, "index": i, "title": t, "description": "Landmark in Aarhus", "pageimage": "x.jpg",
            "coordinates": [{"lat": LAT + .001 * i, "lon": LON}], "thumbnail": {"source": f"https://upload.wikimedia.org/intro/{i}/1600px-a.jpg", "width": 1600, "height": 1000}}
            for i, t in enumerate(["Aarhus Cathedral", "Den Gamle By", "Dokk1", "Marselisborg Palace"])}}})
        return j(WIKI_EN)
    if 'overpass' in url or 'interpreter' in url:
        if 'restaurant' in data: return j(FOOD)
        if 'bus_stop' in data: return j(STOPS)
        if 'viewpoint' in data: return j(VIEWS)
        if 'highway' in data: return j(STREETS)
        return j(SKY)
    if 'upload.wikimedia.org' in url:
        return ('image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000"><rect width="1600" height="1000" fill="#456"/></svg>')
    return j({})


# ---------- harness ----------
class Quiet(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def log_message(self, *a): pass


FAILS = []
def check(cond, what):
    print(('  ok   ' if cond else '  FAIL ') + what)
    if not cond: FAILS.append(what)


async def page(browser, night=False, touch=False, ios_app=False, geo=None, saved=True, perms=True, slow_osm=False):
    ctx = await browser.new_context(viewport={'width': 390, 'height': 790 if ios_app else 844}, screen={'width': 390, 'height': 844}, geolocation={'latitude': (geo or (LAT, LON))[0], 'longitude': (geo or (LAT, LON))[1]},
                                    permissions=(['geolocation'] if perms else []) + ['camera', 'clipboard-read', 'clipboard-write'], has_touch=touch)
    if night:  # pretend it is 22:00 in Aarhus
        t = int(datetime.datetime(2026, 11, 28, 21, 0, tzinfo=datetime.timezone.utc).timestamp() * 1000)
        await ctx.add_init_script(f"(()=>{{const off={t}-Date.now(),D=Date;function F(...a){{return a.length?new D(...a):new D(D.now()+off)}}F.prototype=D.prototype;F.now=()=>D.now()+off;F.UTC=D.UTC;F.parse=D.parse;window.Date=F}})()")
    if ios_app:  # iPhone home-screen web app where Safari makes the page 54px shorter than the screen
        await ctx.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true})")
    p = await ctx.new_page(); p.errors = []
    p.on('pageerror', lambda e: p.errors.append(str(e)))
    p.urls = []; p.on('request', lambda r: p.urls.append(r.url))
    async def route(r):
        if r.request.url.startswith(f'http://localhost:{PORT}'): return await r.continue_()
        if slow_osm and 'overpass-api.de' in r.request.url:  # the usual server hangs
            await asyncio.sleep(40)
            try: return await r.abort()
            except Exception: return
        ct, body = respond(r.request.url, r.request.post_data)
        await r.fulfill(status=200, content_type=ct, headers={'Access-Control-Allow-Origin': '*'}, body=body)
    await p.route('**/*', route)
    await p.goto(f'http://localhost:{PORT}/index.html')
    await p.evaluate("localStorage.clear();" + ("localStorage.setItem('clLast',JSON.stringify([56.157,10.211]))" if saved else ""))
    await p.reload(); await p.wait_for_timeout(1200)
    return p


compass = """(h)=>{clearInterval(window.__iv);window.__iv=setInterval(()=>{const e=new Event('deviceorientationabsolute');
  Object.assign(e,{alpha:(360-h)%360,beta:90,gamma:0,absolute:true});dispatchEvent(e)},16)}"""
flat = """()=>{clearInterval(window.__iv);window.__iv=setInterval(()=>{const e=new Event('deviceorientationabsolute');
  Object.assign(e,{alpha:300,beta:2,gamma:1,absolute:true});dispatchEvent(e)},16)}"""
click = lambda p, sel: p.eval_on_selector(sel, 'e=>e.click()')


async def main():
    srv = http.server.ThreadingHTTPServer(('localhost', PORT), Quiet)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])

        print('Front page')
        p = await page(b)
        card = await p.inner_text('#wxCard')
        check('4°' in card and 'Now' in card, 'weather card shows the temperature and next hours')
        photo = lambda: p.evaluate("document.querySelector('#introCredit').textContent")
        first = await photo()
        check('Photo:' in first and 'tap the photo' in first, 'front page shows a local photo with a tap hint')
        await p.mouse.click(195, 200); await p.wait_for_timeout(900)
        second = await photo()
        check(second != first and 'Photo:' in second, 'tapping the photo shows another one')
        await p.click('#wxCard'); await p.wait_for_timeout(700)
        check(await photo() == second, 'tapping the weather card leaves the photo alone')
        check('Nathan Brown, Croftware' in await p.inner_text('#intro'), 'copyright on the front page')
        await p.click('#go'); await p.wait_for_timeout(2500)
        check(await p.evaluate("!!document.querySelector('#cam').srcObject"), 'camera starts')

        print('Travelling: the app follows the user')
        q = await page(b, geo=(48.8566, 2.3522)); await q.wait_for_timeout(1500)
        check(await q.inner_text('#introWhere') == 'Paris', 'front page names the town the user is in now, not the last one')
        wx = [u for u in q.urls if 'open-meteo' in u]
        check(wx and 'latitude=48.8' in wx[-1], 'front page weather is for where the user is now')
        await q.click('#go'); await q.wait_for_timeout(2500)
        geo_q = [u for u in q.urls if 'wikipedia.org' in u and 'geosearch' in u]
        near = await q.evaluate("[Math.abs(st.lat-48.8566)<.01, Object.keys(localStorage).some(k=>k.startsWith('cl3:hist:')&&k.endsWith(':48.86,2.35'))]")
        check(all(near), f'landmarks are looked up around the user, not Aarhus ({near})')
        ic = await q.evaluate("['Duomo di Milano','Castello Sforzesco','Museo del Prado','Puente de Triana','Kościół Mariacki','Storkyrkan','Parque del Retiro','Fontana di Trevi','Rijksmuseum','Aarhus Domkirke'].map(n=>iconFor({k:'hist',name:n}))")
        check(ic == ['cathedral', 'castle', 'museum', 'bridge', 'church', 'church', 'tree', 'monument', 'museum', 'cathedral'], f'landmark icons understand other languages ({ic})')
        await click(q, '#tSet'); await click(q, '#tcity [data-c=nyc]'); await q.wait_for_timeout(2500)
        geo_q = [u for u in q.urls if 'wikipedia.org' in u and 'geosearch' in u]
        check(geo_q and '40.7' in geo_q[-1] and 'New York' in await q.inner_text('#status'), 'test location button moves the lens to New York')
        await click(q, '#tcity [data-c=""]'); await q.wait_for_timeout(2500)
        pos = await q.evaluate("[st.lat,st.lon,st.items.length]")
        check(abs(pos[0] - 48.8566) < .01 and pos[2] > 0 and 'New York' not in await q.inner_text('#status'), f'“Me” returns to the real location ({pos})')
        check(json.loads(await q.evaluate("localStorage.getItem('clLast')"))['lat'] < 50, 'test location is not saved as the last known place')
        check(not q.errors, 'no script errors while travelling')
        await q.context.close()
        q = await page(b, saved=False, perms=False); await q.wait_for_timeout(1500)
        where, card = await q.inner_text('#introWhere'), await q.inner_text('#wxCard')
        wx = [u for u in q.urls if 'open-meteo' in u]
        check('example' in where and 'London' in where and wx and 'latitude=51.5' in wx[-1], f'location off: London is shown, labelled as an example ({where})')
        await q.click('#go'); await q.wait_for_timeout(23500)
        geo_q = [u for u in q.urls if 'wikipedia.org' in u and 'geosearch' in u]
        check(geo_q and '51.5' in geo_q[-1], 'no location: the camera view falls back to London')
        await q.context.close()
        # a phone that takes a while to find itself must not look like it's in London meanwhile
        q = await page(b, saved=False, perms=False)
        await q.add_init_script("navigator.geolocation.getCurrentPosition=()=>{};navigator.geolocation.watchPosition=()=>0")
        q.urls.clear(); await q.reload(); await q.wait_for_timeout(2500)
        where, card = await q.inner_text('#introWhere'), await q.inner_text('#wxCard')
        wx = [u for u in q.urls if 'open-meteo' in u and 'latitude=51.5' in u]
        check('London' not in where + card and not wx and 'Finding' in where, f'while still finding the user, nothing says London ({where} / {card[:45]})')
        await q.context.close()

        print('Slow OpenStreetMap server')
        q = await page(b, slow_osm=True)
        await q.click('#go'); await q.wait_for_timeout(7000)
        n = await q.evaluate("st.items.filter(i=>i.k==='sky'&&/^[nwr]\\d/.test(i.id)).length")
        check(n > 0, f'skyline loads from another server within seconds when the usual one hangs ({n} OSM landmarks)')
        order = json.loads(await q.evaluate("localStorage.getItem('clOver')") or '[]')
        check(order and 'overpass-api.de' not in order[0], 'the faster server is asked first next time')
        await q.context.close()
        q = await page(b); await q.wait_for_timeout(2500)
        cached = await q.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('cl3:sky:')).length")
        check(cached > 0, 'the skyline is downloaded in advance while the front page is showing')
        await q.context.close()

        print('Home-screen app on iPhone')
        q = await page(b, ios_app=True)
        await q.click('#go'); await q.wait_for_timeout(2500)
        r = await q.evaluate("[Math.round(document.querySelector('#cam').getBoundingClientRect().bottom),Math.round(document.querySelector('#dock').getBoundingClientRect().bottom),innerHeight]")
        check(r[0] == r[2] and r[1] <= r[2] - 8, f'camera fills the page and the bottom bar stays fully on screen ({r})')
        check(await q.evaluate("document.documentElement.dataset.fit") == 'vh', 'home-screen app uses full-height units by default')
        for fit in ['stretch', 'vh', 'nocover', 'std']:
            await click(q, '#tSet'); await q.select_option('#fit', fit); await q.wait_for_timeout(1500)
            await q.click('#go'); await q.wait_for_timeout(1500)
            r = await q.evaluate("[document.documentElement.dataset.fit,Math.round(document.querySelector('#cam').getBoundingClientRect().bottom),Math.round(document.querySelector('#dock').getBoundingClientRect().bottom),innerHeight]")
            check(r[0] == (fit if fit != 'std' else '') and r[1] >= r[3] and r[2] <= r[3] - 8, f'screen fit “{fit or "standard"}”: camera reaches the bottom, controls stay on screen ({r})')
        check(not q.errors, 'no script errors in the home-screen app')
        await q.context.close()
        q = await page(b)
        await q.click('#go'); await q.wait_for_timeout(1500)
        r = await q.evaluate("[Math.round(document.querySelector('#cam').getBoundingClientRect().bottom),Math.round(document.querySelector('#dock').getBoundingClientRect().bottom)]")
        check(r == [844, 832], f'normal browser layout unchanged ({r})')
        await q.context.close()

        print('Publishing assets')
        assets = ['manifest.webmanifest', 'favicon.ico', 'icons/favicon.svg', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
                  'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'og.png', 'privacy.html', 'robots.txt', 'LICENSE']
        import urllib.request
        bad = []
        for f in assets:
            try:
                with urllib.request.urlopen(f'http://localhost:{PORT}/{f}') as r:
                    if r.status != 200 or not r.read(): bad.append(f)
            except Exception as e: bad.append(f'{f} ({e})')
        check(not bad, 'icons, manifest, preview and privacy page all load' + (': missing ' + ', '.join(bad) if bad else ''))
        man = await p.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
        check(man['name'] == 'City Lens' and any(i.get('purpose') == 'maskable' for i in man['icons']), 'manifest has name and maskable icon')
        og = await p.evaluate("document.querySelector('meta[property=\"og:image\"]').content")
        check(og.startswith('https://') and og.endswith('og.png'), 'link preview image set')
        print('Layers and places')
        await p.evaluate(compass, 45); await p.wait_for_timeout(1500)
        names = await p.evaluate("[...document.querySelectorAll('.lbl')].map(e=>e.innerText.split('\\n')[0])")
        check('Aarhus Cathedral' in names, 'English article shown')
        check('Vor Frue Kloster' in names, 'Danish-only article added')
        check('Aarhus Domkirke' not in [n for n in names if n == 'Aarhus Domkirke' and names.count(n) > 1], 'no duplicate cathedral')
        await p.click('#tLayers'); await p.wait_for_timeout(400)
        check(await p.evaluate("document.querySelector('#layersS').classList.contains('open')"), 'layers panel opens')
        for t in ['#tFood', '#tSpot', '#tSun', '#tWx']: await p.click(t)
        await p.wait_for_timeout(1500)
        check((await p.inner_text('#nFood')).startswith('6'), 'food places listed')
        check('spot' in await p.inner_text('#nSpot'), 'photo spots listed')
        check(await p.locator('#tBus').count() == 0, 'transport removed')
        await p.mouse.click(195, 120); await p.wait_for_timeout(300)
        check(await p.evaluate("document.querySelectorAll('#ldots i').length") >= 5, 'dock shows active layers')

        print("What's that?")
        await click(p, '#tAim'); await p.evaluate(compass, 63); await p.wait_for_timeout(2600)
        aim = await p.inner_text('#aimCard')
        check(len(aim) > 3, 'crosshair card shows a place')

        print('Search, save, share')
        await click(p, '#tAim')
        await click(p, '#tFind'); await p.fill('#fQ', 'pizza open now'); await p.wait_for_timeout(1800)
        res = await p.inner_text('#fList')
        check('Pizzeria Roma' in res, 'finds a loaded pizza place')
        check('Pizza Express' in res, 'adds an address search result')
        await p.click('#fList li'); await p.wait_for_timeout(400)
        await p.click("#infoBody .iact button:first-child"); await p.wait_for_timeout(200)
        check('Saved' in await p.inner_text('#infoBody .iact'), 'place can be saved')
        await p.click("#infoBody .iact button:nth-child(2)"); await p.wait_for_timeout(300)
        clip = await p.evaluate("navigator.clipboard.readText()")
        check('?go=' in clip, 'share link copied')

        print('English previews')
        await p.evaluate("st.lang='en'")
        await p.evaluate("openInfo(st.items.find(i=>i.k==='sky'&&i.name==='Aarhus Domkirke'))"); await p.wait_for_timeout(900)
        links = await p.eval_on_selector_all('#infoBody a', 'e=>e.map(a=>a.href)')
        check(any('en.wikipedia.org/wiki/Aarhus_Cathedral' in l for l in links), 'Danish-linked landmark opens the English article')
        await p.evaluate("openInfo(st.items.find(i=>i.k==='food'&&i.name==='La Cabra'))"); await p.wait_for_timeout(300)
        print('Guidance and maps')
        await p.click('#infoBody .go[data-mode=foot]'); await p.wait_for_timeout(1800)
        check('Søndergade' in await p.inner_text('#guide') or 'Arrive' in await p.inner_text('#guide'), 'turn-by-turn card')
        await p.evaluate(flat); await p.wait_for_timeout(1500)
        check('flat' in await p.evaluate('document.body.className'), 'flat phone shows the map')
        await p.evaluate(compass, 0); await p.wait_for_timeout(1500)
        check('flat' not in await p.evaluate('document.body.className'), 'lifting returns to the camera')
        await p.click('#gStop')

        print('Tour planner')
        await click(p, '#tTour'); await p.wait_for_timeout(200); await p.click('#tCafe'); await p.click('#tMake'); await p.wait_for_timeout(1500)
        stops = await p.eval_on_selector_all('#tList li b', 'e=>e.map(x=>x.textContent)')
        check(len(stops) >= 3, f'tour planned ({len(stops)} stops)')
        check(await p.locator('#tList li.food').count() == 1, 'drink stop included')
        before = stops[1]
        await p.click('#tList li:nth-child(2) button[aria-label^="Swap"]'); await p.wait_for_timeout(500)
        check((await p.eval_on_selector_all('#tList li b', 'e=>e.map(x=>x.textContent)'))[1] != before, 'swap replaces a stop')

        print('Zoom, offline, settings')
        await p.click('#tourS .close')
        ev = "(a)=>{const c=document.querySelector('#layer');for(const [t,id,x,y] of a)c.dispatchEvent(new PointerEvent(t,{pointerId:id,clientX:x,clientY:y,bubbles:true}))}"
        await p.evaluate(ev, [["pointerdown", 1, 150, 400], ["pointerdown", 2, 250, 400]])
        for i in range(1, 8): await p.evaluate(ev, [["pointermove", 1, 150 - i * 10, 400], ["pointermove", 2, 250 + i * 10, 400]])
        await p.evaluate(ev, [["pointerup", 1, 0, 0], ["pointerup", 2, 0, 0]])
        check(float((await p.inner_text('#zoomBtn')).rstrip('×')) > 1.5, 'pinch zooms the camera')
        await click(p, '#tSet'); await p.click('#offBtn'); await p.wait_for_timeout(5000)
        check('Saved' in await p.inner_text('#offStat'), 'area saved for offline use')
        check(await p.evaluate("!!JSON.parse(localStorage.getItem('clArea')).items.hist.length"), 'offline pack has places')
        await p.click('#saver')
        check(await p.evaluate('st.saver===true'), 'battery saver turns on')
        errs = list(p.errors); await p.context.close()

        print('Night sky')
        n = await page(b, night=True)
        await n.click('#go'); await n.wait_for_timeout(2000)
        await click(n, '#tNight'); await n.wait_for_timeout(1500)
        check('Moon' in await n.inner_text('#nightInfo'), 'night pill shows the Moon')
        await n.click('#nightInfo'); await n.wait_for_timeout(300)
        check('Saturn' in await n.inner_text('#nightBody'), 'sky list includes the planets')
        errs += n.errors; await n.context.close()

        check(not errs, 'no script errors' + (': ' + '; '.join(errs[:3]) if errs else ''))
        await b.close()
    srv.shutdown()
    print(f"\n{'All checks passed' if not FAILS else str(len(FAILS)) + ' check(s) failed'}")
    sys.exit(1 if FAILS else 0)

asyncio.run(main())
