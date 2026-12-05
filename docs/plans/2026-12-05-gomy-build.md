# Gomy implementation plan

Spec: `docs/spec/gomy-build-architecture.md` (backend/API/data/deploy) and `docs/spec/gomy-ui-architecture.md` (features, screens, states, copy, colours). The spec is the binding authority. Where this plan gives exact values (constants, messages, field names), use them verbatim.

External-data facts (GTFS structure, API response shapes, demo coordinates) are in `data-staging/RESEARCH.md`. Read the parts relevant to your task.

## Global Constraints

- Everything lives in `gomy/` at the repo root. Backend files stay flat: `gomy/app.py`, `gomy/engine.py`, `gomy/services.py`, plus `gomy/store.py` (reports + shared trips, SQLite). Do not create the "When it grows" folder structure.
- Python 3.14, venv at `gomy/.venv` (git-ignored). Runtime deps in `gomy/requirements.txt`: `fastapi`, `uvicorn`, `python-multipart`, `pillow`. Dev deps in `gomy/requirements-dev.txt`: `-r requirements.txt`, `pytest`, `httpx` (for FastAPI TestClient). Outbound HTTP in services uses the stdlib (`urllib.request`), not a new dependency.
- Tests: `gomy/tests/` with pytest; run `gomy/.venv/Scripts/python -m pytest -q` from `gomy/`. Tests NEVER hit the network. Services take injectable fetch functions or are monkeypatched.
- Every outbound request sends `User-Agent: Gomy/0.1 (hackathon demo)`.
- Klang Valley bounds: lat 2.5–3.6, lon 101.2–102.0.
- Frontend: `gomy/web/`, Vite + React (JS, not TS), plain `leaflet` (no react-leaflet), `@fontsource/overpass` (400, 600, 800). Vitest for pure helper modules only. The dev server proxies `/api` to `http://localhost:8000`. `npm run build` writes `gomy/web/dist`, which IS committed (the Render deploy needs it).
- User-facing copy: use the exact strings in `gomy-ui-architecture.md` section 4 and in this plan.
- Design rules (UI spec section 7) are hard requirements: prices and times labelled as estimates; never call a route step-free or wheelchair-safe; keep "© OpenStreetMap contributors" visible; no type-ahead search; mode and line names always in text, not only colour; large tap targets; no Grab, Bolt or Rapid KL logos.
- Scope is Built + Next. Vision features are out of scope.
- Commit after each logical step, with clear messages. Never commit `.venv`, `node_modules`, `gomy.db`, `uploads/`, or `data-staging/`.

## Rulings by the controller (already decided)

- Reports and shared trips use SQLite (`gomy/gomy.db`, stdlib `sqlite3`) with lat/lon REAL columns and an index, instead of Postgres + PostGIS. The table shapes follow spec section 5.
- Rate limiting uses a per-host minimum interval (one lock per host), not one shared lock. The response cache is a bounded LRU (2000 entries). Both fix debts listed in spec section 7.
- Station names keep their GTFS form in the API. The frontend displays them title-cased via a helper (spec UX problem "Station names arrive in capitals").

---

### Task 1: Backend scaffold, data files, health endpoint

**Files:** `.gitignore` (repo root), `gomy/tools/build_covered.py`, `gomy/requirements.txt`, `gomy/requirements-dev.txt`, `gomy/app.py`, `gomy/rail.zip`, `gomy/covered.json`, `gomy/tests/test_health.py`, `gomy/tests/conftest.py`, `gomy/README.md`

1. Root `.gitignore`: `.venv/`, `__pycache__/`, `*.pyc`, `node_modules/`, `gomy/gomy.db`, `gomy/uploads/`, `data-staging/`, `.pytest_cache/`, `.superpowers/`. Do NOT ignore `gomy/web/dist`.
2. Copy `data-staging/rail.zip` → `gomy/rail.zip`. Do NOT copy `data-staging/covered.json`, because it wrongly includes roads (motorways, service roads) matched by `tunnel=building_passage`. Instead, write `gomy/tools/build_covered.py`, which reads an Overpass `out geom` JSON (path given as an argument) and keeps only ways whose `highway` tag is one of `footway, path, pedestrian, steps, corridor`. It densifies each way so consecutive points are ≤ 15 m apart, rounds to 6 decimals, dedupes, and writes `gomy/covered.json` as a JSON list of `[lat, lon]`. Run it with `-I` on `data-staging/covered_raw.json`. Report the point count, and commit the script and the output.
3. Create venv `gomy/.venv` with Python 3.14 and install the dev requirements. If `pillow` has no wheel for 3.14, report BLOCKED with the error. Do not swap versions silently.
4. `gomy/app.py`: FastAPI app `app`. `GET /api/health` returns `{"status": "ok"}`. If `web/dist` exists, mount it as static files at `/` with `html=True`, AFTER all `/api` routes so the API wins. App must import cleanly when `web/dist` is missing.
5. `tests/conftest.py` gives a `client` fixture (FastAPI TestClient). `tests/test_health.py` checks 200 and the body.
6. `gomy/README.md`: what Gomy is (one paragraph), how to run the backend (`pip install -r requirements.txt`, `uvicorn app:app --host 0.0.0.0 --port 8000`), how to run tests, how to run the frontend dev server. Leave a "Deploy" heading for Task 11.

### Task 2: Rail graph and rail search (engine.py, part 1)

**Files:** `gomy/engine.py`, `gomy/tests/test_rail.py`

Read the GTFS section of `data-staging/RESEARCH.md` first. Controller rulings on its gotchas:
- `stop_times.txt` has its own `route_id` codes (AGL, KJL…) that do NOT match `routes.txt`. Always map trip → route through `trips.txt` (trip_id → route_id) and ignore any route_id column in `stop_times.txt` and `stops.txt`.
- Open CSVs with `utf-8-sig`. Times are unpadded (`6:00:00`), so parse them to seconds and sort numerically. `stop_times` offsets from frequency-based trips are fine for ride minutes. Ignore `frequencies.txt` (the spec says waiting time is fixed).
- Strip stop names. Normalize names for matching by uppercasing, collapsing spaces, and removing suffixes like " - REDONE". Keep the stripped original for display.
- Shapes are `[lon, lat]` ordered per RESEARCH.md. Convert them to `[lat, lon]`. To slice a shape between two stations, take the nearest shape-point index to each station, in order.
- Interchanges have no `parent_station` and use separate stop_ids. The name + ≤ 300 m proximity rule covers KL Sentral (KJ15 ↔ MR1, about 200 m), Pasar Seni and Masjid Jamek. Also link "PERSIARAN KLCC"/KLCC only if they are ≤ 300 m apart; otherwise don't.
- Where the Sri Petaling line (PH) duplicates Ampang line (AG) stations with identical coordinates, treat them as interchanges via proximity. That is fine.

1. `load_rail(path="rail.zip") -> Rail` parses the GTFS zip with `zipfile` + `csv` (no pandas). Load it once, lazily, and cache it at module level (`get_rail()`).
2. Stations: one node per GTFS stop. Keep `stop_id`, `name`, `lat`, `lon`, and the routes serving it.
3. Ride edges: for each route and direction, choose the trip with the most stops as the representative. For each consecutive stop pair, ride minutes = the median over all trips of that route of (arrival_time[i+1] − departure_time[i]), with a minimum of 1 minute. GTFS times can exceed 24:00:00, so parse them as seconds.
4. Interchanges: stops on different routes that share a `parent_station`, OR whose normalized names match, OR that are ≤ 300 m apart, are linked by a transfer edge costing `TRANSFER_MIN = 4` minutes.
5. Search: Dijkstra over states `(stop_id, route_id)`. Boarding at the origin station costs `TRAIN_WAIT_MIN = 5`. Changing route costs `TRANSFER_MIN`. `rail_route(from_stop_id, to_stop_id)` returns `None` or a dict `{"min": int, "km": float, "fare": float, "segments": [...]}`. Each segment is `{"line": str, "color": "#RRGGBB", "from": name, "to": name, "path": [[lat, lon], ...]}`. Use one segment per line ridden. `line` is the route's long name (for example "Kelana Jaya Line"). Follow RESEARCH.md for which field holds it, and normalise it so it ends in " Line" when it is a line name. `color` is `#` + route_color. If route_color is empty, use the UI spec's line colour table. The path follows `shapes.txt` between the two stations when shapes are usable, otherwise the station coordinates in order. `km` is the summed haversine length of the paths, rounded to 2 decimals. `min` is the total including wait and transfers.
6. Fare estimate: `fare = round(min(RAIL_FARE_MAX, RAIL_FARE_BASE + RAIL_FARE_PER_KM * km), 1)` with `RAIL_FARE_BASE = 1.2`, `RAIL_FARE_PER_KM = 0.13`, `RAIL_FARE_MAX = 6.4`.
7. `nearest_stations(lat, lon, k=3)` returns the k nearest distinct stations (dedupe interchange duplicates by normalized name) with `est_km = haversine * DETOUR = 1.3`.
8. Shared helpers in engine.py: `haversine_km(a, b)` and `path_length_km(path)`.
9. Tests (use the real `rail.zip`; it is small): KL Sentral → Bukit Bintang returns ≥ 1 segment and a plausible total (10–35 min); a two-line trip (for example KL Sentral → Ampang Park, or any pair RESEARCH.md shows needs a transfer) has 2+ segments with different colours; the fare formula hits both the floor and the cap; `nearest_stations` near KLCC (3.1579, 101.7123) includes KLCC station; GTFS times above 24h parse.

All constants live at the top of `engine.py` (spec: "Prices, speeds, walking limits: constants at the top of engine.py").

### Task 3: External services (services.py)

**Files:** `gomy/services.py`, `gomy/tests/test_services.py`

Read the API section of `data-staging/RESEARCH.md` for the exact URL formats and response shapes.

1. `http_get_json(url, timeout=12)` uses stdlib urllib, the global User-Agent, and per-host rate limiting: a minimum interval between requests to the same host (`routing.openstreetmap.de` 1.0 s, `nominatim.openstreetmap.org` 1.1 s, `api.open-meteo.com` 0 s). Each host has its own `threading.Lock`, so a wait on one host never blocks another. The fetch function is module-level so tests can monkeypatch it.
2. `LRUCache(maxsize)` is a thread-safe, bounded `OrderedDict` cache. Routing results use one with 2000 entries keyed by `(profile, coords rounded to 5 decimals)`. Weather uses a cache keyed by rounded (2 dp) lat/lon with a 10-minute TTL. Search uses a cache keyed by the lowercased query.
3. `route(profile, a, b) -> {"km", "min", "path", "routed": True} | None`. `profile` is `"foot"` or `"car"`, and the URL is `https://routing.openstreetmap.de/routed-{profile}/route/v1/driving/{lon},{lat};{lon},{lat}?overview=full&geometries=geojson`. Convert the GeoJSON `[lon, lat]` coordinates to `[lat, lon]`. Return None on any error, timeout or non-"Ok" code. Never raise.
4. `rain_now(lat, lon) -> bool | None` calls Open-Meteo with `current=precipitation,rain,showers,weather_code`. Raining = precipitation > 0 or weather_code in {51–67, 80–82, 95–99}. Returns None on failure.
5. `search_places(q) -> list[{"name", "detail", "lat", "lon"}]` calls Nominatim with `format=jsonv2&limit=6&countrycodes=my&viewbox=101.2,3.6,102.0,2.5&bounded=1`. `name` = the result's `name`, falling back to the first part of `display_name`. `detail` = the rest of `display_name`, shortened to its first 3 comma parts after the name. Raises `SearchUnavailable` on failure, which the API turns into a 502. Nominatim keys: `lat`/`lon` are strings, so convert them to float. If `bounded=1` returns zero results, retry once with `bounded=0` (same viewbox, which still biases results) and keep only results inside the Klang Valley bounds. RESEARCH.md shows "Asia Pacific University" needs this.
6. Covered walkways: load `covered.json` once into a grid index (cell ≈ 0.0005°). `covered_near(lat, lon)` is True if any covered point is within `COVER_RADIUS_M = 20`. `measure_cover(path) -> (covered_km, covered_paths)`. Split the path into consecutive segments. A segment counts as covered if both its endpoints are near cover. Densify long segments to ≤ 10 m first so long straight segments are judged fairly. `covered_paths` is a list of the contiguous covered sub-polylines.
7. Tests with fake fetch functions: route parsing and coordinate flipping; route returns None on an exception and on a bad code; the cache is hit the second time (fetch called once); the LRU evicts the oldest entry; rain logic covers the precipitation and code cases plus failure → None; the search mapping, plus failure → SearchUnavailable; measure_cover on a synthetic path next to synthetic covered points (inject the points, don't rely on the real file); the rate limiter is per-host (a slow host does not block another; test with a fake clock or very short intervals).

### Task 4: Planning pipeline (engine.py, part 2)

**Files:** `gomy/engine.py`, `gomy/tests/test_engine.py`

This implements spec section 1's planning pipeline. Constants go at the top of engine.py:

```
WALK_KMH = 4.8           # straight-line fallback: km * DETOUR
CAR_KMH = 22             # fallback speed for car legs
EHAIL_WAIT_MIN = 5       # pickup wait added to every ehail leg
WALK_LIMITS = {"little": 0.5, "some": 1.2, "lots": 2.5}
MOBILITY_WALK_CAP = 0.3
EHAIL_MAX_ACCESS_KM = 8  # max straight-line*DETOUR for an ehail leg to/from a station
RM_PER_MIN = {"budget": 6.0, "mix": 2.0, "fastest": 0.5}   # minutes one ringgit is worth
RAIN_PENALTY_MIN_PER_KM = 15
```

E-hail price for a leg: `low = max(6, round(2.5 + 1.0*km + 0.2*min))` and `high = round(low * 1.7)`. These are integer RM, and the leg's `rm` is `[low, high]`. A walk leg's `rm` is `[0, 0]`.

`plan(olat, olon, dlat, dlon, prefs, services=default) -> dict`. `prefs` holds `priority, walk, keep_dry, mobility, train, ehail, simulate_rain`, and `now` (datetime, injectable for tests).

1. **Candidates** (straight-line estimates first):
   - "Walk": always.
   - "Grab/Bolt": if `ehail`.
   - Train options, if `train`: for the 3 nearest stations to the origin and 3 to the destination (`nearest_stations`), access mode at each end ∈ {walk, ehail if allowed}. A walk access leg is only allowed if its est_km ≤ 2.5. An ehail access leg is only allowed if est_km ≤ EHAIL_MAX_ACCESS_KM. Skip pairs where both stations are the same. Estimate each combo's total minutes with straight-line legs plus `rail_route`. Keep the single best (lowest estimated score, see Rank) per access-mode pattern: (walk,walk), (ehail,walk), (walk,ehail), (ehail,ehail).
2. **Refine:** replace every walk and ehail leg with `services.route("foot"|"car", ...)`. If the router returns None, keep the straight-line estimate with `routed: false`. If any leg in the returned options is unrouted, add the notice "Street router did not answer for some parts, so they are straight-line estimates." Walk legs shorter than 0.03 km straight-line are not routed; they get a 2-point path.
3. **Measure:** per option, compute `minutes` (sum of leg mins, rounded int), `cost` [low, high] (sum of ehail rm + train fare, both rounded to 1 dp), `walk_km`, `covered_km`, `open_km` (walk_km − covered_km), all to 2 dp. Walk legs get `covered_share` and `covered_paths` from `services.measure_cover`. Ehail legs do not have cover fields.
4. **Filter:** `limit = WALK_LIMITS[walk]`, capped at MOBILITY_WALK_CAP if mobility. Options with walk_km > limit are dropped, unless every option exceeds it. In that case keep them all, set `over_limit: true`, and add the notice "Every route needs more walking than you chose." If there are no options at all, return `options: []` with the notice "No route found with these choices. Allow Grab/Bolt or more walking."
5. **Rank:** `score = minutes + RM_PER_MIN[priority] * mean(cost) + rain_penalty`, where `rain_penalty = RAIN_PENALTY_MIN_PER_KM * open_km` if `keep_dry` and (it is raining or `simulate_rain`), else 0. Expose `score(option, priority, wet)` as a pure function. Sort ascending.
6. **Badges:** "Fastest" = lowest minutes, "Cheapest" = lowest mean cost, "Least walking" = lowest walk_km. On a tie, every tied option gets the badge. Badges are given even when only one option exists.
7. **Why this route (Next feature):** the first (top) option gets a `why` string comparing it to the best other option. Pick the comparison target as the fastest other option if the top option is not the fastest, otherwise the cheapest other option. Build the parts in this order: money ("RM{d} cheaper" / "RM{d} more", using the mean cost difference rounded to an int; omit if < 1), time ("{m} min faster" / "{m} min slower"; omit if 0), walking ("{x} km less walking" / "{x} km more walking", 1 dp; include only when ≥ 0.2). Format: `"{parts joined by ', '} than {target name}"`, for example "RM9 cheaper, 5 min slower than Grab/Bolt". Use `null` if there is only one option or no part qualifies. Other options get `why: null`.
8. **Names:** list the mode labels ("Grab/Bolt", "Train") in order of first appearance, then append "Walk" last if any walk leg exists. Examples: walk-train-walk → "Train + Walk"; ehail-train-walk → "Grab/Bolt + Train + Walk"; walk only → "Walk"; ehail only → "Grab/Bolt".
9. **Notices:**
   - mobility: "Stairs, lifts and kerbs are not checked yet. Gomy only keeps walking short."
   - local hour (Asia/Kuala_Lumpur; use `zoneinfo`, and fall back to UTC+8 if tzdata is missing) in [0, 6) and train allowed: "Rapid KL trains run about 6am to midnight, so they may be closed now."
   - plus the ones above.
10. **Weather:** `{"raining": bool, "simulated": bool, "known": bool}`. If simulate_rain, raining = true, simulated = true, known = true. Otherwise call rain_now at the origin; None → known false, raining false.
11. Response shape exactly as spec section 4: `{"options", "notices", "weather", "walk_limit_km"}`. Option keys: `name, minutes, cost, walk_km, covered_km, open_km, over_limit, badges, why, legs`. Leg shapes exactly as the spec's "Each leg" table. Every leg also carries `from` and `to` `[lat, lon]`. Train legs add `from_station` and `to_station`. Legs are listed in travel order.
12. Tests with a fake services object (no network): score ordering per priority; the rain penalty only applies when wet and keep_dry; the badges, including ties; filter drops over-limit options and the all-over-limit case flags them and adds the notice; train off → no train options; ehail off → no ehail legs; the why string matches the example format exactly for a constructed case; names; the mobility cap and notice; the early-hours notice using an injected `now`; the unrouted notice when the fake router returns None.

### Task 5: Plan and search API routes

**Files:** `gomy/app.py`, `gomy/tests/test_api.py`

1. `GET /api/plan`: query params exactly per spec section 4, with validation ranges (`olat`/`dlat` 2.5–3.6, `olon`/`dlon` 101.2–102.0). Use FastAPI `Query(..., ge=, le=)` and `Literal` enums, so invalid input returns 422. Call `engine.plan`. Run it in the threadpool (a sync `def` endpoint) so slow outbound calls don't block the event loop.
2. If origin and destination are less than 50 m apart, return 422 with detail "Start and end are the same place."
3. `GET /api/search?q=`: `q` is 2–80 chars after strip (422 otherwise). `SearchUnavailable` → 502 `{"detail": "Search did not answer. Pick the place on the map."}`.
4. CORS is not needed (same origin; the dev server proxies).
5. Tests with monkeypatched `engine.plan` / `services.search_places`: 422 for an out-of-range lat, a bad priority, and q too short or too long; 200 shape passthrough; 502 path; the same-place 422.

### Task 6: Reports, votes and shared trips (store.py + routes)

**Files:** `gomy/store.py`, `gomy/app.py`, `gomy/engine.py` (report-on-route only), `gomy/tests/test_store.py`, `gomy/tests/test_reports_api.py`

Spec sections 4 (Proposed endpoints) and 5 (tables and rules for reports).

1. `store.py`: SQLite at `GOMY_DB` env var or `gomy.db`. Use `check_same_thread=False` and one module lock. Run `init()` at startup. Tables follow spec section 5, with `location` stored as `lat REAL, lon REAL`, an index on (lat, lon), and preferences as JSON TEXT. Report `type` ∈ {blocked, no_sidewalk, no_shelter, unsafe}. `status` ∈ {active, resolved, hidden}.
2. `POST /api/reports` (multipart): `type`, `lat`, `lon` (Klang Valley bounds), `note` (optional, ≤ 200 chars after strip), `device_id` (must be a valid UUID), `photo` (optional, ≤ 5 MB, must open with Pillow). Re-encode the photo to JPEG (quality 85, max side 1600 px) WITHOUT EXIF or any metadata, and save it to `uploads/<report_id>.jpg`. The uploads dir is env `GOMY_UPLOADS` or `uploads`. Rate limits: max 5 reports per device_id per rolling hour and max 20 per client IP per rolling hour, else 429 `{"detail": "Too many reports. Try again later."}`. Returns 201 with the report JSON.
3. Report JSON: `{id, type, lat, lon, note, photo_url (null or "/api/reports/{id}/photo"), status, created_at (ISO 8601 UTC), still_there_count, gone_count}`. Never include device_id.
4. `GET /api/reports?bbox=minLon,minLat,maxLon,maxLat` returns active reports in the box, newest first, max 200. A malformed bbox → 422.
5. `GET /api/reports/{id}/photo` serves the JPEG, or 404.
6. `POST /api/reports/{id}/votes` (JSON `{device_id, still_there: bool}`) upserts one vote per device (PK report_id + device_id) and returns the updated report JSON. If gone_count ≥ 3 and gone_count > still_there_count, status → resolved. Unknown id → 404.
7. `POST /api/reports/{id}/hide` requires header `X-Admin-Token` equal to env `GOMY_ADMIN_TOKEN`. If the env var is unset → 404 (feature off). Wrong token → 403. Sets status hidden.
8. `POST /api/trips` (JSON `{olat, olon, dlat, dlon, origin_label, destination_label, preferences: {...}, option_name}`, coords validated) → 201 `{id}`. The id is `secrets.token_urlsafe(9)` (unguessable). `expires_at` = now + 30 days. `GET /api/trips/{id}` returns the stored trip, or 404 if missing or expired. Labels are ≤ 120 chars.
9. Reports on routes: in `/api/plan`, after `engine.plan`, attach `reports: [report JSON...]` to each option. These are the active reports within 40 m of any point of its walk-leg paths, max 10. Use a store bbox query over the option's walk paths, then a haversine check. If any option has reports, add the notice "Someone reported a problem on part of a route. Check the map." Put the matching logic in a function `attach_reports(result, reports)` in engine.py so it is unit-testable.
10. Tests: use a temp DB and a temp uploads dir via env and monkeypatch. Cover: creation with and without a photo; EXIF really stripped (create a JPEG with EXIF via Pillow, upload it, reopen the saved file, assert no exif); note too long → 422; bad type → 422; device rate limit → 429 on the 6th; bbox filter; vote upsert (the same device voting twice counts once); auto-resolve; hide auth (unset → 404, wrong → 403, right → hidden and gone from the list); trip create/get/expired → 404; attach_reports distance logic.

### Task 7: Frontend scaffold, design tokens, preferences screen

**Files:** `gomy/web/package.json`, `gomy/web/vite.config.js`, `gomy/web/index.html`, `gomy/web/src/main.jsx`, `gomy/web/src/App.jsx`, `gomy/web/src/Preferences.jsx`, `gomy/web/src/prefs.js`, `gomy/web/src/prefs.test.js`, `gomy/web/src/style.css`

1. Vite + React (latest stable), `leaflet`, `@fontsource/overpass`, `vitest`. Scripts: `dev`, `build`, `test` (`vitest run`). `vite.config.js` proxies `/api` → `http://localhost:8000`.
2. `index.html`: viewport meta, `theme-color` #13213C, title "Gomy", `lang="en"`.
3. `style.css`: CSS variables for every colour in UI spec section 5 (ink, mist, surface, border, shelter teal, covered glow, blue, secondary text, badge bg/text, warning bg/edge/text). Use the type sizes and corner radii from section 5. Layout: on phones the map takes the top 40% and the panel scrolls below; from 800 px wide, a 420 px panel sits on the left and the map fills the rest. Tap targets ≥ 44 px. Visible focus ring in blue.
4. `prefs.js`: `DEFAULT_PREFS = {priority:"mix", walk:"some", keep_dry:true, mobility:false, train:true, ehail:true}`, plus `loadPrefs()` and `savePrefs()` on localStorage key `gomy.prefs.v1`. `loadPrefs` returns null on missing or corrupt data and merges defaults on partial data. Add `priorityLabel(p)` → "Save money" / "Get there fast" / "A mix". Vitest covers load/save/corrupt/partial.
5. `Preferences.jsx` (full screen): title "How do you like to travel?", note "Gomy remembers this. You can change it any time." It asks five questions as tap chips, with choices and defaults exactly per UI spec section 2's preferences table (Priority; Walking limit "Up to 500 m"/"Up to 1.2 km"/"Up to 2.5 km"; Rain "Keep me dry"/"I don't mind"; "Wheelchair, stroller, heavy bags" No/Yes; Transport multi-select Train, Grab / Bolt with the text "Walking is always allowed"). Main button "Show routes". Fix the known UX problems: when prefs already exist, show a "Cancel" button that closes without saving, and Escape also closes; keep keyboard focus trapped inside the screen while it is open. Chips are buttons with `aria-pressed`.
6. `App.jsx` (initial version): on first visit, show Preferences. Otherwise show the shell: a header "Gomy" plus a button labelled with the current priority, for example "Priority: A mix" (fixes the awkward "A mix, change" label; give it `aria-label="Change travel preferences"`). Leave a placeholder panel and map region for later tasks.
7. Verify `npm run build` succeeds and `npm test` passes.

### Task 8: Home screen: map, place fields, demo trips

**Files:** `gomy/web/src/MapView.jsx`, `gomy/web/src/PlaceField.jsx`, `gomy/web/src/App.jsx`, `gomy/web/src/api.js`, `gomy/web/src/geo.js`, `gomy/web/src/geo.test.js`, `gomy/web/src/style.css`

1. `api.js`: `searchPlaces(q)` and `planTrip(from, to, prefs, simulateRain)`, which build the `/api/plan` query exactly per spec. Map errors to the UI-spec messages: a network failure → "Can't reach the route server. Check that it is running."; 5xx → "The route server had a problem. Try again."; a search 502 → "Search did not answer. Pick the place on the map."
2. `geo.js`: `inKlangValley(lat, lon)` (lat 2.5–3.6, lon 101.2–102.0) and `DEMO_TRIPS`, the three trips from the UI spec ("APU to KLCC", "KL Sentral to Bukit Bintang", "UM to Bukit Bintang") with coordinates from `data-staging/RESEARCH.md`. Vitest covers inKlangValley.
3. `MapView.jsx`: plain Leaflet with OSM tiles `https://tile.openstreetmap.org/{z}/{x}/{y}.png` and attribution "© OpenStreetMap contributors" (always visible). Centre on Kuala Lumpur (3.139, 101.6869), zoom 12. Props: `from`, `to`, `picking` ("from"|"to"|null), `onPick(latlng)`, plus later route props. Start pin: white dot with a dark ring. End pin: solid dark dot (use `L.circleMarker` or a divIcon, no image assets). Picking mode sets a crosshair cursor and the next tap calls onPick.
4. `PlaceField.jsx`: a labelled text input ("From" / "To"). Search runs on Enter only. There must be NO type-ahead; do not search on change. States: "Searching…", the result list (rows of name + detail, as buttons), "No place found. Try another name or pick it on the map.", and the search error message. Buttons: "On map" (its label becomes "Tap the map" while picking), and on From only, "My location" (navigator.geolocation; "This browser can't share your location." when unsupported, "Location is blocked. Pick your start on the map." on permission denial). A place outside the Klang Valley shows "Gomy only covers the Klang Valley for now. Choose two places there." and is not set.
5. `App.jsx`: From/To state `{name, lat, lon}`. Add a **Swap** button (swaps From and To) and a **Clear** button per field (Next feature / UX fix). When both are empty or either is missing, show "Or try a trip:" with three demo chips that set both places. Add the rain demo switch, labelled "Pretend it's raining (demo)", kept in app state (not persisted). When both places are set, trigger planning (Task 9 renders results; for now just call planTrip and keep the result in state).
6. Verify `npm run build` and `npm test`.

### Task 9: Results: option cards, journey strip, steps, route on map

**Files:** `gomy/web/src/Options.jsx`, `gomy/web/src/format.js`, `gomy/web/src/format.test.js`, `gomy/web/src/MapView.jsx`, `gomy/web/src/App.jsx`, `gomy/web/src/style.css`

1. `format.js` (pure, Vitest-tested):
   - `stationName(s)`: title case, keeping the tokens KL, KLCC, LRT, MRT, BRT, KTM, UM, TRX, PPR, IOI, KPJ, USJ, SS, PJ uppercase, plus any token containing a digit.
   - `price([lo, hi])`: "Free" for [0, 0]; "about RM1.60" when lo == hi (2 dp only when fractional, else "RM10"); otherwise "about RM10–19".
   - `distance(km)`: below 1 km → "60 m" (rounded to 10 m), else "1.2 km".
   - `stripParts(option)`: journey-strip segments `{mode, share, color}`, where share = leg min / total min. Walk → dotted style, train → line colour, ehail → ink.
2. `Options.jsx` renders the rain status line ("Raining at your start now" / "No rain at your start now" / "Simulated rain" / "Weather unavailable"), the notices as warning boxes, and option cards in the given order with the first selected automatically. Each card shows total minutes (large), price, journey strip, option name, walking distance and covered distance ("{x} covered"), and badges. An `over_limit` card gets the warning badge "More walking than you chose". The top card shows its `why` line when present. The selected card expands to numbered steps: walk "Walk {distance} ({min} min)" plus "{share}% covered" if > 0; train per segment "Take the {line} from {From} to {To}"; ehail "Grab/Bolt {distance} ({min} min), about RM{lo}–{hi}". Footnote: "Prices and times are estimates, not live." Cards are buttons/radio-like with keyboard support. Mode and line names always appear in text.
3. Loading state: the message "Finding routes. A new trip can take about 10 seconds." plus 2 placeholder skeleton cards (fixes the known UX problem).
4. Empty/error states per the UI spec table.
5. `MapView.jsx` draws the selected option. Walk: blue (#1D4ED8) dotted polyline, with covered stretches drawn underneath as a teal (#2BB3A0) wide glow. Train: per-segment line colour with a white casing underneath (draw a white wider line first). Ehail: solid ink (#13213C). Fit bounds to the route. Put a darker outline on the Putrajaya yellow (#FFCD00) casing so it is not faint (known UX problem): use casing colour #13213C for that line only.
6. Re-plan when preferences, places or the rain switch change. Ignore stale responses (request id). Changing preferences opens the Preferences screen from the header button.
7. Verify `npm run build` and `npm test`.

### Task 10: Report a problem, see reports, share a trip

**Files:** `gomy/web/src/Report.jsx`, `gomy/web/src/ReportDetails.jsx`, `gomy/web/src/device.js`, `gomy/web/src/api.js`, `gomy/web/src/MapView.jsx`, `gomy/web/src/Options.jsx`, `gomy/web/src/App.jsx`, `gomy/web/src/style.css`

UI spec screens E, F and G.

1. `device.js`: a random UUID (`crypto.randomUUID`, with a fallback) persisted in localStorage `gomy.device.v1`.
2. `api.js` adds createReport (FormData), listReports(bbox), voteReport, createTrip, getTrip.
3. A "Report a problem" button, reachable from the home/results panel. Flow: (1) place or move the pin: tap the map, default the map centre, show a draggable marker; (2) choose a type via large chips: "Blocked path" (blocked), "No sidewalk" (no_sidewalk), "No shelter" (no_shelter), "Feels unsafe" (unsafe); (3) optional photo (`<input type="file" accept="image/*" capture="environment">`) with the warning "Please don't photograph faces or number plates." and an optional note (max 200 chars, with a counter); (4) Submit → confirmation "Thanks. Your report is on the map." It must handle: no photo (fine), offline/network failure ("No signal. Your report was not sent. Try again."), 429 (show the API detail). One-handed: primary actions sit at the bottom of the panel with big buttons. Cancel returns to the previous view.
4. MapView shows active reports in the visible bounds (fetch on moveend, debounced 400 ms) as warning-coloured markers with a type letter or symbol plus an aria-label. Tapping one opens ReportDetails: type name, photo if any, "Reported {relative time}", and "Still there?" buttons "Yes, still there" / "No, it's gone" that vote and then show the updated counts.
5. Option cards show "{n} reported problem(s) on this route" when `option.reports` is non-empty.
6. Share: the selected option shows a "Share trip" button that POSTs /api/trips and copies `{origin}/?trip={id}` to the clipboard (falls back to showing the link in a text field), then shows "Link copied". On load, if `?trip=` is present, fetch the trip, set From/To/labels and preferences (without overwriting the saved device prefs) and plan; select the option whose name matches `option_name` if present. An expired or missing trip shows "This shared trip has expired."
7. Verify `npm run build` and `npm test`.

### Task 11: Build, end-to-end verification, deploy docs

**Files:** `gomy/web/dist/**` (built), `gomy/README.md`, `gomy/render.yaml`

1. Run `npm run build` and commit `gomy/web/dist`.
2. Start `uvicorn app:app --port 8000` from `gomy/` with network access. Check that `/` serves the app, `/api/health` is ok, and `/api/plan` works for all three demo trips with default prefs. Record the options (name, minutes, cost, badges) in the report. Check `/api/search?q=KLCC`. Create a report, list it via bbox, vote, then create and fetch a trip. Note anything broken as a finding rather than silently patching unrelated code. Fix only clear bugs on the path, with tests.
3. README: deploy options A (laptop), B (cloudflared quick tunnel) and C (Render) from spec section 6, the "Before every demo" checklist, env vars (`GOMY_DB`, `GOMY_UPLOADS`, `GOMY_ADMIN_TOKEN`), and the known limits (spec section 7), updated for which debts are now fixed.
4. `render.yaml`: a Python web service, rootDir `gomy`, build `pip install -r requirements.txt`, start `uvicorn app:app --host 0.0.0.0 --port $PORT`.
