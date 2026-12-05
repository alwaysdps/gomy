"""Gomy engine: rail graph and rail search (planning pipeline is added later)."""
import csv
import heapq
import io
import math
import re
import statistics
import zipfile
from collections import defaultdict
from pathlib import Path

# ---- Constants (prices, speeds, limits live here) ----
TRANSFER_MIN = 4
TRAIN_WAIT_MIN = 5
INTERCHANGE_M = 300
DETOUR = 1.3
RAIL_FARE_BASE = 1.2
RAIL_FARE_PER_KM = 0.13
RAIL_FARE_MAX = 6.4
EARTH_RADIUS_KM = 6371.0088
RAIL_ZIP = Path(__file__).resolve().parent / "rail.zip"

# Fallback line colours (UI spec section 5), keyed by normalised line name.
LINE_COLOR_FALLBACK = {
    "AMPANG": "#E57200",
    "KELANA JAYA": "#D50032",
    "SRI PETALING": "#76232F",
    "KAJANG": "#047940",
    "PUTRAJAYA": "#FFCD00",
    "KL MONORAIL": "#84BD00",
    "SUNWAY": "#115740",
    "SHAH ALAM": "#FF00FF",
}
DEFAULT_LINE_COLOR = "#555555"


# ---- Geometry helpers ----
def haversine_km(a, b):
    """Great-circle distance in km between (lat, lon) points a and b."""
    lat1, lon1 = math.radians(a[0]), math.radians(a[1])
    lat2, lon2 = math.radians(b[0]), math.radians(b[1])
    h = (math.sin((lat2 - lat1) / 2) ** 2
         + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2)
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(h))


def path_length_km(path):
    """Summed haversine length of a [[lat, lon], ...] path."""
    return sum(haversine_km(path[i], path[i + 1]) for i in range(len(path) - 1))


def rail_fare(km):
    return round(min(RAIL_FARE_MAX, RAIL_FARE_BASE + RAIL_FARE_PER_KM * km), 1)


# ---- GTFS parsing ----
def parse_gtfs_time(s):
    """'H:MM:SS' (possibly unpadded, possibly >= 24h) to seconds."""
    h, m, sec = s.strip().split(":")
    return int(h) * 3600 + int(m) * 60 + int(sec)


def normalize_name(name):
    n = re.sub(r"\s+", " ", name.strip().upper())
    n = re.sub(r"\s*-\s*REDONE$", "", n)
    return n.strip()


def display_name(name):
    """Stripped GTFS name without a ' - REDONE' style suffix (case kept)."""
    return re.sub(r"\s*-\s*REDONE$", "", re.sub(r"\s+", " ", name.strip()), flags=re.I).strip()


def _line_name(long_name):
    n = long_name.strip()
    return n if n.lower().endswith(" line") else n + " Line"


def _line_color(route_color, line):
    c = (route_color or "").strip().lstrip("#")
    if re.fullmatch(r"[0-9A-Fa-f]{6}", c):
        return "#" + c.upper()
    key = re.sub(r"\s+LINE$", "", line.upper())
    return LINE_COLOR_FALLBACK.get(key, DEFAULT_LINE_COLOR)


def _find_member(zf, name):
    for n in zf.namelist():
        if n.startswith("__MACOSX") or n.endswith("/"):
            continue
        if n == name or n.endswith("/" + name):
            return n
    raise KeyError(name)


def _read_csv(zf, name):
    with zf.open(_find_member(zf, name)) as f:
        text = io.TextIOWrapper(f, encoding="utf-8-sig", newline="")
        return list(csv.DictReader(text))


class Rail:
    def __init__(self):
        self.stations = {}              # stop_id -> {stop_id,name,norm,lat,lon,routes}
        self.routes = {}                # route_id -> {line,color}
        self.edges = defaultdict(list)  # stop_id -> [(to_stop, route_id, minutes, shape_id)]
        self.links = defaultdict(list)  # stop_id -> [(other_stop, minutes)]
        self.shapes = {}                # shape_id -> [[lat, lon], ...]


def load_rail(path=RAIL_ZIP):
    rail = Rail()
    with zipfile.ZipFile(path) as zf:
        rows = {n: _read_csv(zf, n + ".txt")
                for n in ("routes", "trips", "stops", "stop_times", "shapes")}

    for r in rows["routes"]:
        line = _line_name(r["route_long_name"])
        rail.routes[r["route_id"]] = {
            "line": line, "color": _line_color(r.get("route_color"), line)}

    for s in rows["stops"]:
        sid = s["stop_id"].strip()
        name = display_name(s["stop_name"])
        rail.stations[sid] = {
            "stop_id": sid, "name": name, "norm": normalize_name(name),
            "lat": float(s["stop_lat"]), "lon": float(s["stop_lon"]),
            "routes": set()}

    # shapes.txt is lon,lat ordered; store as [lat, lon] sorted by sequence
    tmp = defaultdict(list)
    for p in rows["shapes"]:
        tmp[p["shape_id"]].append(
            (int(p["shape_pt_sequence"]), float(p["shape_pt_lat"]), float(p["shape_pt_lon"])))
    for sid, pts in tmp.items():
        rail.shapes[sid] = [[la, lo] for _, la, lo in sorted(pts)]

    # route membership comes from trips.txt only (stop_times route codes differ)
    trip_info = {t["trip_id"]: (t["route_id"], t["direction_id"], t["shape_id"])
                 for t in rows["trips"]}
    seqs = defaultdict(list)
    for st in rows["stop_times"]:
        sid = st["stop_id"].strip()
        if st["trip_id"] in trip_info and sid in rail.stations:
            seqs[st["trip_id"]].append((
                int(st["stop_sequence"]), sid,
                parse_gtfs_time(st["arrival_time"]), parse_gtfs_time(st["departure_time"])))
    for tid, lst in seqs.items():
        lst.sort()
        for _, sid, _, _ in lst:
            rail.stations[sid]["routes"].add(trip_info[tid][0])

    # representative trip per (route, direction): the one with the most stops
    rep = {}
    for tid, lst in seqs.items():
        key = trip_info[tid][:2]
        if key not in rep or len(lst) > len(seqs[rep[key]]):
            rep[key] = tid

    # ride minutes: median over all trips of the route for each consecutive pair
    durations = defaultdict(list)
    for tid, lst in seqs.items():
        route = trip_info[tid][0]
        for a, b in zip(lst, lst[1:]):
            durations[(route, a[1], b[1])].append(b[2] - a[3])
    for (route, _direction), tid in rep.items():
        shape_id = trip_info[tid][2]
        lst = seqs[tid]
        for a, b in zip(lst, lst[1:]):
            sec = statistics.median(durations[(route, a[1], b[1])])
            rail.edges[a[1]].append((b[1], route, max(1.0, sec / 60.0), shape_id))

    # interchanges between stops of different routes: same name or <= 300 m
    ids = list(rail.stations)
    for i, ai in enumerate(ids):
        a = rail.stations[ai]
        for bi in ids[i + 1:]:
            b = rail.stations[bi]
            if a["routes"] & b["routes"]:
                continue
            near = haversine_km((a["lat"], a["lon"]), (b["lat"], b["lon"])) * 1000 <= INTERCHANGE_M
            if near or a["norm"] == b["norm"]:
                rail.links[ai].append((bi, TRANSFER_MIN))
                rail.links[bi].append((ai, TRANSFER_MIN))
    return rail


_RAIL = None


def get_rail():
    global _RAIL
    if _RAIL is None:
        _RAIL = load_rail()
    return _RAIL


# ---- Search ----
def _nearest_index(shape, lat, lon):
    best, bi = None, 0
    for i, p in enumerate(shape):
        d = (p[0] - lat) ** 2 + (p[1] - lon) ** 2
        if best is None or d < best:
            best, bi = d, i
    return bi


def _segment_path(rail, shape_id, stops):
    pts = [[rail.stations[s]["lat"], rail.stations[s]["lon"]] for s in stops]
    shape = rail.shapes.get(shape_id)
    if not shape or len(shape) < 2:
        return pts
    i = _nearest_index(shape, *pts[0])
    j = _nearest_index(shape, *pts[-1])
    if i == j:
        return pts
    sl = shape[i:j + 1] if i < j else shape[j:i + 1][::-1]
    return [list(p) for p in sl]


def rail_route(from_stop_id, to_stop_id):
    rail = get_rail()
    if (from_stop_id not in rail.stations or to_stop_id not in rail.stations
            or from_stop_id == to_stop_id):
        return None
    # interchange partners of origin are free starting points, of destination valid ends
    starts = [from_stop_id] + [o for o, _ in rail.links.get(from_stop_id, [])]
    ends = {to_stop_id} | {o for o, _ in rail.links.get(to_stop_id, [])}
    dist = {(s, None): 0.0 for s in starts}
    prev = {}  # state -> (prev_state, kind, shape_id)
    heap = [(0.0, i, st) for i, st in enumerate(dist)]
    counter = len(heap)
    goal = None
    while heap:
        d, _, state = heapq.heappop(heap)
        if d > dist.get(state, math.inf):
            continue
        stop, route = state
        if stop in ends:
            goal = state
            break
        nxt = []
        if route is None:
            for r in rail.stations[stop]["routes"]:
                nxt.append(((stop, r), TRAIN_WAIT_MIN, "board", None))
        else:
            for to, r, mins, shp in rail.edges.get(stop, []):
                if r == route:
                    nxt.append(((to, r), mins, "ride", shp))
            for other, cost in rail.links.get(stop, []):
                for r in rail.stations[other]["routes"]:
                    if r != route:
                        nxt.append(((other, r), cost, "transfer", None))
        for ns, cost, kind, shp in nxt:
            nd = d + cost
            if nd < dist.get(ns, math.inf):
                dist[ns] = nd
                prev[ns] = (state, kind, shp)
                heapq.heappush(heap, (nd, counter, ns))
                counter += 1
    if goal is None:
        return None

    chain = []
    s = goal
    while s in prev:
        p, kind, shp = prev[s]
        chain.append((p, s, kind, shp))
        s = p
    chain.reverse()

    # one segment per run of ride edges on the same route
    runs = []
    for p, s, kind, shp in chain:
        if kind != "ride":
            continue
        if runs and runs[-1]["route"] == s[1] and runs[-1]["stops"][-1] == p[0]:
            runs[-1]["stops"].append(s[0])
        else:
            runs.append({"route": s[1], "stops": [p[0], s[0]], "shape": shp})
    segments, total_km = [], 0.0
    for run in runs:
        info = rail.routes[run["route"]]
        path = _segment_path(rail, run["shape"], run["stops"])
        total_km += path_length_km(path)
        segments.append({
            "line": info["line"], "color": info["color"],
            "from": rail.stations[run["stops"][0]]["name"],
            "to": rail.stations[run["stops"][-1]]["name"],
            "path": path})
    if not segments:
        return None
    km = round(total_km, 2)
    return {"min": int(round(dist[goal])), "km": km, "fare": rail_fare(km),
            "segments": segments}


def nearest_stations(lat, lon, k=3):
    """k nearest distinct stations (interchange duplicates deduped by name)."""
    rail = get_rail()
    cand = sorted(rail.stations.values(),
                  key=lambda s: haversine_km((lat, lon), (s["lat"], s["lon"])))
    out, seen = [], set()
    for s in cand:
        if s["norm"] in seen:
            continue
        seen.add(s["norm"])
        km = haversine_km((lat, lon), (s["lat"], s["lon"]))
        out.append({"stop_id": s["stop_id"], "name": s["name"], "lat": s["lat"],
                    "lon": s["lon"], "est_km": round(km * DETOUR, 2),
                    "routes": sorted(s["routes"])})
        if len(out) == k:
            break
    return out
