# City Lens

A phone web app that labels the world through your camera: history, skyline landmarks, food and drink,
photo spots, transport, sun, weather and the night sky — with walking guidance, tours and a flat-phone map.

Live: https://nathbroon.github.io/city-lens/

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
