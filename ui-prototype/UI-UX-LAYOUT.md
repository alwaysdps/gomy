# Gomy — Full UI/UX Layout

**Product:** Gomy (Klang Valley, pedestrian-first trip planner)  
**Platform:** Mobile-first web app (responsive to desktop)  
**Date:** 2026-12-05 (prototype/layout spec)  
**Prototype:** `index.html` (Preferences / Home / Route options / Journey)

---

## 1. Product Summary

Gomy helps people plan **safe, comfortable pedestrian journeys** in the Klang Valley by combining:
- Walking
- Rail/transit (MRT/LRT/Komuter where available)
- E-hailing (Grab/Bolt)

It personalizes routes using user preferences like shade/sidewalk comfort, rain cover, walking limit, rest needs, and **OKU/accessibility needs**.

### Core UX Principles
- **Pedestrian-first:** walking is a first-class mode, not an afterthought.
- **Clarity at a glance:** show where the user is, where to go, and the next action.
- **Safe/comfortable by preference:** shade, covered walkways, safer crossings, fewer transfers.
- **Honest guidance:** estimates are not live; stairs/lifts/kerbs are not verified.
- **Accessible (OKU-friendly):** tailored modes for wheelchair/stroller, low vision, elderly/slow pace, heavy bags.
- **Live when moving:** journey progress updates from real device movement (no fake movement).

---

## 2. Users & Accessibility (OKU) Personas

| Persona | Needs | UI/UX response |
|---|---|---|
| Everyday pedestrian | Fast/simple route | Default mix + clear route cards |
| OKU: Wheelchair/stroller | Shorter walks, easier pickup, fewer obstacles | OKU mode caps walk preference, prefers e-hailing/shorter routes, shows caution notice (stairs/lifts not checked) |
| OKU: Low vision | Readable text, simple steps, strong contrast | Easy-read mode (bigger text/high contrast), larger labels/markers, clearer step cards |
| Elderly / slow pace | Shorter walks, rest points, calm pacing | Slow-pace mode, rest-point suggestions, shorter walk bias |
| Heavy bags | Less walking, fewer transfers | Short-walk bias, simpler routes |
| Rain/crowd cautious user | Stay dry/covered | Keep-dry preference + rain status/simulated rain |
| Heat-avoidant user | Shade and better sidewalks | Shaded sidewalk preference + shaded route option |

---

## 3. Information Architecture (IA)

### Primary Screens (Built)
1. **Preferences** (onboarding/settings)
2. **Home / Planner** (map + origin/destination)
3. **Route Options** (compare routes)
4. **Journey** (live guidance)

### Supporting UI
- Global mobile status/top context (prototype shell)
- Loading overlay (“Finding the best routes…”)
- Notices (rain, OKU/accessibility, data estimate disclaimers)
- Map attribution (OpenStreetMap)

### Navigation Model
- Bottom/segmented prototype switcher (for demo): Preferences / Home / Route options
- Real app flow:
  - First launch -> Preferences -> Home
  - Home “Find routes” -> Loading -> Route options
  - Select route / “Start journey” -> Journey
  - Back/end journey -> Route options/Home

---

## 4. Global Layout System

### 4.1 Mobile Frame (Prototype)
- Max width: **430px** (mobile-first)
- Min height: **860–900px** viewport feel
- Soft card frame, rounded corners, light neutral background

### 4.2 Visual Style
- **Tone:** calm, safe, trustworthy, outdoor-urban
- **Color system:**
  - Primary text/navy: `#13213C`
  - Brand/accent blue: `#1D4ED8`
  - Support teal/green (walk/comfort): `#2BB3A0 / #1E8A6A`
  - Surface: white / `#F7F8F7`
  - Borders: soft gray-green `#D7E3DE`
- **Typography:** Overpass (clean, readable, friendly)
- **Shape:** rounded cards/chips (8–16px), pill labels
- **Icon style:** simple line icons + emoji/category map markers (prototype)

### 4.3 Layout Grid / Spacing
- 8px spacing base (8/12/16/24/32)
- Content padding: 16–24px
- Touch targets: min **44px** height
- Card spacing: 10–16px

### 4.4 Accessibility Layout Rules
- Visible labels (no icon-only critical actions)
- Strong text contrast
- Large tap targets
- Easy-read mode increases font sizes, line-height, and control sizes
- Map labels use high-contrast pills (“You are here”, destination)
- No reliance on color alone (icons + text + badges)

---

## 5. Screen-by-Screen Layout

## 5.1 Preferences (Onboarding / Personalization)

### Purpose
Collect travel preferences so routes are tailored before planning.

### Layout Structure (top to bottom)
1. **Header**
   - Brand: Gomy logo/name
   - Title: “Plan it your way”
   - Subtitle: pedestrian-first personalization

2. **Preference Groups (cards/sections)**
   - **1. Priority** (radio chips): Save money / Get there fast / A mix
   - **2. Walking limit** (radio chips): Up to 500 m / 1.2 km / 2.5 km
   - **3. Rain** (radio chips): Keep me dry / I don’t mind
   - **4. OKU / accessibility needs** (radio chips, wrap)
     - No specific needs
     - Wheelchair / stroller
     - Low vision
     - Elderly / slow pace
     - Heavy bags
   - **5. Sidewalk comfort** (radio chips): Prefer shade & sidewalks / No preference
   - **6. Rest & pace** (radio chips + display option)
     - Suggest rest points / No rest points needed
     - Easy read (bigger text) / Standard text
   - **7. Transport** (multi-select chips): Walk only / Train / Grab/Bolt

3. **Footer action**
   - Primary CTA: **Show routes**
   - Helper note: “Saved on this device. You can change it any time.”

### Key UX Behavior
- OKU selections auto-adjust related settings (e.g., shorter walking, easy read for low vision, rest points for slow pace).
- Transport must keep at least one option selected.
- Preferences persist in session (prototype) and influence route ranking/filtering.

### States
- Default
- Selected chip
- Multi-select on/off
- OKU mode active (affects rest of app)

---

## 5.2 Home / Planner (Map + Input)

### Purpose
Set start/destination quickly and understand current location/context on a live map.

### Layout Structure
1. **Map Area (hero, top ~45%)**
   - Live Leaflet/OSM map (pan/zoom)
   - **Top bar overlay**
     - Brand pill (Gomy)
     - Preference summary button (e.g., “A mix” / OKU label) -> opens Preferences
   - **Map markers/layers**
     - “You are here” marker (prominent blue dot + label)
     - Destination marker (“To: …”)
     - Route preview line (real routed path when available)
     - Curated place markers with icons/names (clean, low clutter)
     - Rest-point markers (when enabled/OKU relevant)
   - **Map controls**
     - Zoom controls (Leaflet)
     - Recenter/location affordance (visual)
   - **Attribution**: © OpenStreetMap contributors

2. **Planner Panel (bottom ~55%, sheet)**
   - Drag handle
   - Title: “Plan a trip”
   - Subtitle + **OKU mode pill** (when active)
   - **Rain status row** (live/simulated status)
   - **From / To inputs**
     - From input + “On map” + “Use my location”
     - To input + “On map”
   - **Map pick hint** (when pick mode active)
   - **Demo trips chips** (APU->KLCC, KL Sentral->Bukit Bintang, UM->Bukit Bintang)
   - **Primary CTA:** “Find routes”
   - **Rain simulation toggle** (prototype/demo control)

### Key UX Behavior
- Map is **zoomed in by default** to pedestrian level around start/“You are here”.
- “Use my location” uses browser geolocation and updates start marker.
- Picking on map sets start/destination coordinates.
- Route preview uses real walkable routing (OSRM/OSM) when available (no through-buildings line).
- Inputs trigger route search on **Find routes** or Enter.

### States
- Empty/default
- Pick-on-map mode (from/to)
- Location permission granted/denied/unavailable
- Rain on/off (simulated)
- OKU mode badge visible
- Route preview loading/computed

---

## 5.3 Route Options (Compare & Choose)

### Purpose
Compare route choices based on preferences and pick one to start.

### Layout Structure
1. **Map Area (top ~40%)**
   - Live map with selected route drawn
   - Top bar: Back, trip pill (“From → To”), preferences button
   - Start/end markers with labels
   - OSM attribution

2. **Results Panel (bottom ~60%)**
   - Drag handle
   - Header: “Route options” + summary (“Best for…” + count)
   - **OKU tailoring note** (when active)
   - **Notices**
     - Rain status
     - OKU/accessibility caution (stairs/lifts/kerbs not checked yet)
   - **Route cards list** (selectable)
   - **Start journey CTA** + selected route note
   - **Footnote/disclaimer**

### Route Card Layout (each option)
- Top row:
  - Route name (e.g., Train + Walk)
  - Mode summary (icons/text)
  - Time (minutes) + price/estimate
- Journey strip (visual segment bar: walk/train/e-hail/shaded)
- Badges (e.g., Cheapest, Fastest, Most shade, Better sidewalks, OKU-friendly where applicable)
- Expandable steps list (when selected)

### Built Route Types
- **A. Train + Walk** (default mixed)
- **B. Grab / Bolt** (e-hailing)
- **C. Walk only** (pedestrian-only)
- **D. Shaded sidewalk route** (walking comfort route)

### Step List Layout (inside selected card)
- Vertical step rows with icon, title, meta
- Meta includes distance/time/coverage notes (e.g., covered walkway)
- Rail line label pill where relevant

### Key UX Behavior
- Tapping a route card selects it and can start journey.
- Routes are generated from real path routing (OSRM) for the current inputs.
- If OKU mode is active, route ordering/selection is biased toward easier/shorter options.
- “Start journey” starts live guidance for selected route.

### States
- Loading routes
- Results list
- Selected card
- No route / route fetch issue (fallback messaging)
- Rain/OKU notices visible

---

## 5.4 Journey (Live Guidance)

### Purpose
Guide the user step-by-step while walking/traveling, with live position.

### Layout Structure (map-first)
1. **Full-screen Live Map**
   - Real OSM map
   - Selected route polyline
   - Start/destination markers
   - **Live user marker** (blue dot) + accuracy circle
   - Rest points (if enabled)

2. **Top Overlay**
   - Back/end button
   - Live status pill (“Waiting for location”, “Live location active”, “Stationary”, permission/error states)
   - “Enable/Retry” location action (when needed)
   - Mute guidance button (UI placeholder)

3. **Instruction Card (top-middle overlay)**
   - Step icon
   - “Now/Next” label
   - Primary instruction (large)
   - Secondary meta (distance/time/comfort note)

4. **Bottom Sheet (compact)**
   - ETA (minutes)
   - Destination label
   - Next step preview
   - End button
   - Progress bar + “Step x of y” + movement status

### Key UX Behavior
- **No auto-movement.** Marker/progress updates only from real device geolocation (`watchPosition`).
- Movement threshold filters GPS jitter; low-accuracy fixes do not advance progress.
- If location blocked/unavailable, app stays stationary and shows clear recovery action.
- Map remains pannable/zoomable during journey.

### States
- Waiting for location
- Live active / moving
- Stationary
- Low GPS accuracy
- Permission denied / unavailable
- Arrived

---

## 6. Component Inventory (UI Kit)

### Navigation & Controls
- Top bar brand pill
- Preference summary button
- Back button (map overlay)
- Segmented prototype tabs
- Primary CTA button
- Secondary/small buttons (“On map”, “Use my location”)
- Toggle switch (rain simulation)

### Inputs
- Text inputs (From/To)
- Radio chip groups
- Multi-select chips
- Map pick interaction

### Map Components
- Leaflet map container
- User location marker + accuracy ring
- Start/end markers
- Route polylines (walk/rail/drive/shaded)
- Place markers (icon + optional label)
- Rest-point markers
- Tooltip labels
- Attribution label

### Information Components
- Rain status row/badge
- OKU mode pill
- Accessibility notice card
- Route option card
- Journey strip (segment visualization)
- Badges (Fastest/Cheapest/Most shade/Easier/OKU-related)
- Step list rows
- Live instruction card
- Progress bar + ETA block
- Loading overlay

---

## 7. Map UX Rules (Important)

1. **Default zoom = pedestrian-level** (close enough to understand current position).
2. **Always show “You are here” and destination context** clearly.
3. **Routes follow real paths** (OSM/OSRM), not straight lines through buildings.
4. **Recompute routes for every user route input/search** (from/to changes, map picks, my location, demo selection + search).
5. **Allow free map movement** (pan/zoom) at all times.
6. **Keep map uncluttered**: limited labeled POIs; others icon-only with tooltip.
7. **Attribution visible**: © OpenStreetMap contributors.

---

## 8. Content & Trust Rules

- Use plain language (short, clear instructions).
- Show estimates as **estimates** (not live prices/ETAs unless connected).
- Do **not** claim step-free/wheelchair-safe/kerb-safe unless verified.
- Show OKU caution: “Stairs, lifts and kerbs are not checked yet.”
- No type-ahead search claims unless implemented.
- No operator logo copying (use text labels/icons).
- Location privacy: location used for live guidance on device; request permission clearly.

---

## 9. Key User Flows

### Flow A — First-time planning
1. Open app -> Preferences
2. Set priority/walk/rain/OKU/comfort/transport
3. Tap **Show routes**
4. Enter From/To (or My location / map pick)
5. Tap **Find routes**
6. Compare options -> select route

### Flow B — OKU-friendly route
1. Choose OKU need (e.g., wheelchair/stroller)
2. App auto-adjusts (shorter walk, rest points, easier options)
3. User searches route
4. Results show tailored note + suitable option bias
5. Start journey with clear guidance

### Flow C — Live journey
1. Tap **Start journey**
2. App requests/reads location
3. User moves -> marker/progress updates
4. User stops -> status shows stationary, no fake movement
5. Arrive / End journey

---

## 10. Responsive Behavior (Mobile -> Desktop)

- **Mobile (primary):** stacked layout (map top, panel bottom/sheet)
- **Tablet/Desktop:**
  - Split view: map left (larger), planner/results panel right
  - Preserve same hierarchy and controls
  - Keep route cards scrollable and map sticky

---

## 11. Prototype Implementation Notes (Current Build)

### Implemented
- Preferences, Home, Route options, Journey screens
- Leaflet + OSM live map tiles
- Curated POIs with icons/names and decluttered labels
- Real route path computation (OSRM) for walk/drive and mixed leg preview
- Geolocation-based live journey tracking (moves only when device moves)
- OKU/accessibility preferences, easy-read mode, rest point markers
- Rain simulation and preference-based route tailoring

### Next (Production)
- Real multimodal transit routing (GTFS + walking connectors)
- Verified accessibility data (lifts/stairs/kerbs/step-free)
- Real-time arrivals/pricing/traffic
- Turn-by-turn voice + haptics
- Saved places and recent trips
- Bahasa Melayu/English localization
