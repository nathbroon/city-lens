# City Lens

A phone web app that labels the world through your camera: history, skyline landmarks, food and drink,
photo spots, transport, sun, weather and the night sky — with walking guidance, tours and a flat-phone map.

Live: https://nathbroon.github.io/city-lens/

© 2026 Nathan Brown, Croftware. All rights reserved — see [LICENSE](LICENSE). Contact: nathan@croftware.com. Privacy: [privacy.html](privacy.html).

## Layout

| File | What it holds |
|---|---|
| `index.html` | Page structure only |
| `css/app.css` | All styles, light and dark |
| `js/core.js` | State, helpers, sensors, GPS filter, camera, place data |
| `js/sky.js` | Sun, weather and night-sky overlays |
| `js/guide.js` | Walking guidance and walking tours |
| `js/map.js` | Vector map tiles and the flat-phone 2D map |
| `js/extras.js` | Speech, saved places, search, the crosshair, pocket guide, route map |
| `js/view.js` | Tags in the camera view, render loop, touch |
| `js/app.js` | Controls, settings, offline area, weather card, front page |
| `sw.js` | Service worker: offline copies of the app, tiles and data |
| `manifest.webmanifest` | App name, colours and icons for installing to the home screen |
| `icons/` | App icons (`icon.svg` is the master), favicon, Apple touch icon |
| `og.png` | Link preview image (1200 × 630) |
| `privacy.html` | Privacy notice |

The scripts are plain scripts loaded in order and share one global scope.

## Tests

`tests/run.py` runs the app in headless Chromium with stand-in data for every outside service and checks
the main features. GitHub Actions runs it on every push (`.github/workflows/test.yml`).

```
pip install playwright && python -m playwright install --with-deps chromium
python tests/run.py
```

## Data

OpenStreetMap (Overpass, Nominatim, OpenFreeMap tiles, routing.openstreetmap.de), Wikipedia, Wikidata,
Wikimedia Commons, Open-Meteo, wheretheiss.at, and Rejseplanen (with your own key).

## Publishing

GitHub Pages serves the `main` branch from the repository root (Settings → Pages → Deploy from a branch → `main` / root).

### Moving to city-lens.croftware.com

1. In GoDaddy DNS for croftware.com, add a **CNAME** record: name `city-lens`, value `nathbroon.github.io`.
2. Add a file named `CNAME` to the repository root containing `city-lens.croftware.com`
   (or enter it under Settings → Pages → Custom domain, which creates the file).
3. When GitHub shows the certificate is ready, tick **Enforce HTTPS**.
4. Replace `https://nathbroon.github.io/city-lens/` with `https://city-lens.croftware.com/` in `index.html`
   (canonical link, `og:url`, `og:image`, `twitter:image` and the structured data).

The old address keeps working: GitHub redirects it to the custom domain.
Note that saved places, settings and offline areas are stored per web address, so they don't carry over.

### Regenerating icons

`icons/icon.svg` is the master artwork; `icons/icon-maskable.svg` is the same art scaled into the safe zone,
and `icons/favicon.svg` is a simplified small-size version. The PNGs and `og.png` were rendered from these.
