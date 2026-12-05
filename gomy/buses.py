"""Rapid bus live vehicle positions from data.gov.my GTFS Realtime.

Supports vehicle positions for Rapid bus categories (e.g. rapid-bus-kl,
rapid-bus-mrtfeeder, rapid-bus-penang). Rapid Rail (MRT/LRT/Monorail/BRT)
does not currently have a stable GTFS-RT feed on data.gov.my.
"""
import threading
import time
import urllib.request
from collections import OrderedDict

try:
    from google.transit import gtfs_realtime_pb2
except Exception:  # pragma: no cover
    gtfs_realtime_pb2 = None

USER_AGENT = "Gomy/0.1 (hackathon demo)"
BASE_URL = "https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana"
STATIC_URL = "https://api.data.gov.my/gtfs-static/prasarana"
TTL_S = 30
MAX_CACHE = 16

# Documented bus categories with realtime vehicle positions.
CATEGORIES = {
    "rapid-bus-kl": {
        "label": "Rapid Bus KL",
        "type": "bus",
        "operator": "Prasarana",
        "realtime": True,
    },
    "rapid-bus-mrtfeeder": {
        "label": "Rapid Bus MRT Feeder",
        "type": "bus",
        "operator": "Prasarana",
        "realtime": True,
    },
    "rapid-bus-penang": {
        "label": "Rapid Bus Penang",
        "type": "bus",
        "operator": "Prasarana",
        "realtime": True,
    },
}

_cache = OrderedDict()
_lock = threading.Lock()


class BusFeedError(Exception):
    pass


def _clock():
    return time.monotonic()


def list_categories():
    return [{"id": k, **v} for k, v in CATEGORIES.items()]


def _fetch_pb(category):
    url = f"{BASE_URL}?category={category}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.read()


def _parse_vehicle_positions(pb_bytes):
    if gtfs_realtime_pb2 is None:
        raise BusFeedError("GTFS realtime parser is not installed (gtfs-realtime-bindings).")
    feed = gtfs_realtime_pb2.FeedMessage()
    feed.ParseFromString(pb_bytes)

    vehicles = []
    for entity in feed.entity:
        if not entity.HasField("vehicle"):
            continue
        v = entity.vehicle
        pos = v.position if v.HasField("position") else None
        trip = v.trip if v.HasField("trip") else None
        vehicle = v.vehicle if v.HasField("vehicle") else None

        item = {
            "id": entity.id or "",
            "trip_id": trip.trip_id if trip and trip.trip_id else None,
            "route_id": trip.route_id if trip and trip.route_id else None,
            "start_time": trip.start_time if trip and trip.start_time else None,
            "start_date": trip.start_date if trip and trip.start_date else None,
            "vehicle_id": vehicle.id if vehicle and vehicle.id else None,
            "vehicle_label": vehicle.label if vehicle and vehicle.label else None,
            "lat": pos.latitude if pos and pos.HasField("latitude") else None,
            "lon": pos.longitude if pos and pos.HasField("longitude") else None,
            "bearing": pos.bearing if pos and pos.HasField("bearing") else None,
            "speed": pos.speed if pos and pos.HasField("speed") else None,
            "timestamp": v.timestamp if v.HasField("timestamp") else None,
        }
        # skip entries without coordinates
        if item["lat"] is None or item["lon"] is None:
            continue
        vehicles.append(item)

    header = feed.header
    return {
        "header": {
            "gtfs_realtime_version": header.gtfs_realtime_version or "",
            "incrementality": int(header.incrementality) if header.HasField("incrementality") else None,
            "timestamp": header.timestamp if header.HasField("timestamp") else None,
        },
        "vehicle_count": len(vehicles),
        "vehicles": vehicles,
    }


# ---- GTFS static shapes/routes (for route path on map) ----
_static_cache = {}
_static_lock = threading.Lock()
_static_ttl = 3600


def _fetch_static_zip(category):
    url = f"{STATIC_URL}?category={category}"
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        return resp.read()


def _parse_csv(text):
    # minimal CSV parser (GTFS files are simple CSV)
    import csv, io
    return list(csv.DictReader(io.StringIO(text)))


def _load_static(category):
    import zipfile, io
    now = _clock()
    with _static_lock:
        hit = _static_cache.get(category)
        if hit and (now - hit["fetched_at"] < _static_ttl):
            return hit
    raw = _fetch_static_zip(category)
    z = zipfile.ZipFile(io.BytesIO(raw))

    def read(name):
        with z.open(name) as f:
            return f.read().decode('utf-8-sig')

    routes = {}
    if 'routes.txt' in z.namelist():
        for r in _parse_csv(read('routes.txt')):
            rid = (r.get('route_id') or '').strip()
            if not rid: continue
            routes[rid] = {
                'route_id': rid,
                'short_name': (r.get('route_short_name') or '').strip() or rid,
                'long_name': (r.get('route_long_name') or '').strip(),
                'color': (r.get('route_color') or '').strip(),
                'text_color': (r.get('route_text_color') or '').strip(),
            }

    # trip -> shape, and also route -> most common shape
    trip_to_shape = {}
    route_shape_counts = {}
    if 'trips.txt' in z.namelist():
        for t in _parse_csv(read('trips.txt')):
            rid = (t.get('route_id') or '').strip()
            sid = (t.get('shape_id') or '').strip()
            tid = (t.get('trip_id') or '').strip()
            if tid and sid:
                trip_to_shape[tid] = sid
            if rid and sid:
                route_shape_counts.setdefault(rid, {})
                route_shape_counts[rid][sid] = route_shape_counts[rid].get(sid, 0) + 1

    route_to_shape = {}
    for rid, counts in route_shape_counts.items():
        route_to_shape[rid] = max(counts.items(), key=lambda kv: kv[1])[0]

    shapes = {}
    if 'shapes.txt' in z.namelist():
        for row in _parse_csv(read('shapes.txt')):
            sid = (row.get('shape_id') or '').strip()
            if not sid: continue
            try:
                lat = float(row['shape_pt_lat']); lon = float(row['shape_pt_lon']); seq = int(float(row.get('shape_pt_sequence') or 0))
            except Exception:
                continue
            shapes.setdefault(sid, []).append((seq, lat, lon))
        for sid in list(shapes.keys()):
            pts = sorted(shapes[sid], key=lambda x: x[0])
            shapes[sid] = [[p[1], p[2]] for p in pts]

    out = {
        'fetched_at': now,
        'routes': routes,
        'trip_to_shape': trip_to_shape,
        'route_to_shape': route_to_shape,
        'shapes': shapes,
    }
    with _static_lock:
        _static_cache[category] = out
    return out


def get_route_shape(category, route_id=None, trip_id=None):
    if category not in CATEGORIES:
        raise KeyError(category)
    static = _load_static(category)
    shape_id = None
    if trip_id:
        shape_id = static['trip_to_shape'].get(trip_id)
    if not shape_id and route_id:
        shape_id = static['route_to_shape'].get(route_id)
    shape = static['shapes'].get(shape_id) if shape_id else None
    route = static['routes'].get(route_id or '', None)
    return {
        'category': category,
        'route_id': route_id,
        'trip_id': trip_id,
        'shape_id': shape_id,
        'route': route,
        'shape': shape or [],
        'point_count': len(shape) if shape else 0,
    }


def _haversine_m(lat1, lon1, lat2, lon2):
    import math
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = p2 - p1
    dl = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371008.8 * math.asin(math.sqrt(h))


def _path_distance_m(points):
    d = 0.0
    for i in range(len(points) - 1):
        a, b = points[i], points[i + 1]
        d += _haversine_m(a[0], a[1], b[0], b[1])
    return d


def _nearest_point_index(points, lat, lon):
    best_i, best_d = None, None
    for i, p in enumerate(points):
        d = _haversine_m(lat, lon, p[0], p[1])
        if best_d is None or d < best_d:
            best_i, best_d = i, d
    return best_i, best_d


def _live_route_speed_kmh(category, route_id):
    # average speed from live vehicles on this route (m/s -> km/h)
    try:
        feed = get_vehicle_positions(category)
    except Exception:
        return None
    speeds = []
    for v in feed.get('vehicles', []):
        if route_id and v.get('route_id') != route_id:
            continue
        sp = v.get('speed')
        if isinstance(sp, (int, float)) and sp > 1.0:  # >1 m/s to ignore stopped
            speeds.append(sp * 3.6)
    if not speeds:
        return None
    speeds.sort()
    return speeds[len(speeds)//2]  # median


def estimate_bus_trip(category, olat, olon, dlat, dlon, max_walk_m=900):
    """Estimate bus travel time using GTFS static route shapes + live bus speeds."""
    if category not in CATEGORIES:
        raise KeyError(category)
    static = _load_static(category)
    shapes = static.get('shapes', {})
    route_to_shape = static.get('route_to_shape', {})
    routes = static.get('routes', {})

    candidates = []
    for route_id, shape_id in route_to_shape.items():
        shape = shapes.get(shape_id) or []
        if len(shape) < 2:
            continue
        oi, od = _nearest_point_index(shape, olat, olon)
        di, dd = _nearest_point_index(shape, dlat, dlon)
        if oi is None or di is None:
            continue
        if od > max_walk_m or dd > max_walk_m:
            continue
        if di == oi:
            continue
        # route distance along shape (handle both directions)
        if di > oi:
            seg = shape[oi:di+1]
        else:
            seg = list(reversed(shape[di:oi+1]))
        ride_m = _path_distance_m(seg)
        if ride_m < 200:
            continue
        walk_m = od + dd
        candidates.append({
            'route_id': route_id,
            'shape_id': shape_id,
            'route': routes.get(route_id),
            'walk_to_stop_m': round(od),
            'walk_from_stop_m': round(dd),
            'walk_total_m': round(walk_m),
            'ride_m': round(ride_m),
            'board_index': oi,
            'alight_index': di,
        })

    # sort by total walk then ride distance
    candidates.sort(key=lambda c: (c['walk_total_m'], c['ride_m']))
    candidates = candidates[:8]

    results = []
    for c in candidates:
        live_kmh = _live_route_speed_kmh(category, c['route_id'])
        # fallback speed: urban bus typical 18 km/h; if we have live but very low use min 12
        speed_kmh = live_kmh if live_kmh and live_kmh >= 8 else 18.0
        ride_min = (c['ride_m'] / 1000.0) / speed_kmh * 60.0
        walk_min = (c['walk_total_m'] / 1000.0) / 4.8 * 60.0  # 4.8 km/h walk
        wait_min = 7.0  # simple average wait estimate
        total_min = walk_min + wait_min + ride_min
        results.append({
            **c,
            'speed_source': 'live_gtfs_rt' if live_kmh and live_kmh >= 8 else 'fallback_average',
            'bus_speed_kmh': round(speed_kmh, 1),
            'walk_min': round(walk_min, 1),
            'wait_min': round(wait_min, 1),
            'ride_min': round(ride_min, 1),
            'total_min': round(total_min, 1),
        })

    results.sort(key=lambda r: r['total_min'])
    return {
        'category': category,
        'origin': {'lat': olat, 'lon': olon},
        'destination': {'lat': dlat, 'lon': dlon},
        'estimates': results[:5],
        'note': 'Estimate uses GTFS static route shape distance + live Rapid Bus speeds when available (fallback 18 km/h). Wait time is a simple average (7 min). Not a live arrival prediction.',
    }


def get_vehicle_positions(category, force=False):
    if category not in CATEGORIES:
        raise KeyError(category)

    now = _clock()
    with _lock:
        hit = _cache.get(category)
        if (not force) and hit and (now - hit["fetched_at"] < TTL_S):
            out = dict(hit["data"])
            out["cached"] = True
            out["age_s"] = round(now - hit["fetched_at"], 1)
            return out

    pb = _fetch_pb(category)
    data = _parse_vehicle_positions(pb)
    data["category"] = category
    data["category_info"] = CATEGORIES[category]
    data["cached"] = False
    data["age_s"] = 0

    with _lock:
        _cache[category] = {"fetched_at": now, "data": data}
        _cache.move_to_end(category)
        while len(_cache) > MAX_CACHE:
            _cache.popitem(last=False)
    return data
