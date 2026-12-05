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
