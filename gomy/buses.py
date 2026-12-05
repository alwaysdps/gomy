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
