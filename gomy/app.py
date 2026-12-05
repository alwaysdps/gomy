from pathlib import Path

from typing import Literal

import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

import engine
import services
import store
import buses


@asynccontextmanager
async def lifespan(app):
    store.init()
    yield


app = FastAPI(title="Gomy", lifespan=lifespan)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/plan")
def plan(
    olat: float = Query(..., ge=2.5, le=3.6),
    olon: float = Query(..., ge=101.2, le=102.0),
    dlat: float = Query(..., ge=2.5, le=3.6),
    dlon: float = Query(..., ge=101.2, le=102.0),
    priority: Literal["budget", "fastest", "mix"] = "mix",
    walk: Literal["little", "some", "lots"] = "some",
    keep_dry: bool = True,
    mobility: bool = False,
    train: bool = True,
    ehail: bool = True,
    simulate_rain: bool = False,
):
    if engine.haversine_km((olat, olon), (dlat, dlon)) < 0.05:
        raise HTTPException(422, "Start and end are the same place.")
    prefs = {"priority": priority, "walk": walk, "keep_dry": keep_dry,
             "mobility": mobility, "train": train, "ehail": ehail,
             "simulate_rain": simulate_rain}
    result = engine.plan(olat, olon, dlat, dlon, prefs)
    paths = engine.walk_paths(result)
    if paths:
        pad = engine.REPORT_PAD_DEG
        pts = [p for path in paths for p in path]
        reports = store.list_reports(
            min(p[1] for p in pts) - pad, min(p[0] for p in pts) - pad,
            max(p[1] for p in pts) + pad, max(p[0] for p in pts) + pad, limit=500)
        engine.attach_reports(result, reports)
    else:
        engine.attach_reports(result, [])
    return result


@app.get("/api/search")
def search(q: str = Query(...)):
    q = q.strip()
    if not 2 <= len(q) <= 80:
        raise HTTPException(422, "q must be 2 to 80 characters.")
    try:
        return services.search_places(q)
    except services.SearchUnavailable:
        raise HTTPException(502, "Search did not answer. Pick the place on the map.")


KV_LAT = dict(ge=2.5, le=3.6)
KV_LON = dict(ge=101.2, le=102.0)


def _proxy_hops():
    try:
        return max(0, int(os.environ.get("GOMY_PROXY_HOPS", "0")))
    except ValueError:
        return 0


def client_ip(request):
    """Client IP for rate limiting. With GOMY_PROXY_HOPS=N, trust only the Nth
    X-Forwarded-For entry from the right (appended by our nearest trusted proxy)."""
    peer = request.client.host if request.client else "unknown"
    hops = _proxy_hops()
    if hops < 1:
        return peer
    header = request.headers.get("x-forwarded-for")
    if not header:
        return peer
    entries = [e.strip() for e in header.split(",") if e.strip()]
    if len(entries) < hops:
        return peer
    return entries[-hops]


def _device(value):
    d = store.valid_uuid(value)
    if d is None:
        raise HTTPException(422, "device_id must be a valid UUID.")
    return d


@app.post("/api/reports", status_code=201)
def create_report(
    request: Request,
    type: str = Form(...),
    lat: float = Form(..., **KV_LAT),
    lon: float = Form(..., **KV_LON),
    device_id: str = Form(...),
    note: str = Form(""),
    photo: UploadFile | None = File(None),
):
    if type not in store.REPORT_TYPES:
        raise HTTPException(422, "type must be one of: " + ", ".join(store.REPORT_TYPES) + ".")
    note = note.strip()
    if len(note) > 200:
        raise HTTPException(422, "Note must be 200 characters or fewer.")
    device_id = _device(device_id)
    data = None
    if photo is not None and photo.filename:
        data = photo.file.read(store.MAX_PHOTO_BYTES + 1)
    ip = client_ip(request)
    try:
        return store.create_report(type, lat, lon, note, device_id, ip, data)
    except store.PhotoTooLarge:
        raise HTTPException(413, "Photo must be 5 MB or smaller.")
    except store.BadPhoto:
        raise HTTPException(422, "Photo must be an image.")
    except store.RateLimited:
        raise HTTPException(429, "Too many reports. Try again later.")


@app.get("/api/reports")
def list_reports(bbox: str = Query(...)):
    try:
        min_lon, min_lat, max_lon, max_lat = (float(x) for x in bbox.split(","))
    except ValueError:
        raise HTTPException(422, "bbox must be minLon,minLat,maxLon,maxLat.")
    if min_lon > max_lon or min_lat > max_lat:
        raise HTTPException(422, "bbox must be minLon,minLat,maxLon,maxLat.")
    return store.list_reports(min_lon, min_lat, max_lon, max_lat)


@app.get("/api/reports/{report_id}/photo")
def report_photo(report_id: str):
    path = store.photo_file(report_id)
    if path is None:
        raise HTTPException(404, "Photo not found.")
    return FileResponse(path, media_type="image/jpeg",
                        headers={"X-Content-Type-Options": "nosniff"})


class VoteBody(BaseModel):
    device_id: str
    still_there: bool


@app.post("/api/reports/{report_id}/votes")
def vote_report(request: Request, report_id: str, body: VoteBody):
    try:
        rep = store.vote(report_id, _device(body.device_id), body.still_there, client_ip(request))
    except store.VoteLimited:
        raise HTTPException(429, "Too many votes. Try again later.")
    if rep is None:
        raise HTTPException(404, "Report not found.")
    return rep


@app.post("/api/reports/{report_id}/hide")
def hide_report(report_id: str, x_admin_token: str | None = Header(None)):
    expected = os.environ.get("GOMY_ADMIN_TOKEN")
    if not expected:
        raise HTTPException(404, "Not found.")
    if x_admin_token is None or not secrets.compare_digest(x_admin_token.encode(), expected.encode()):
        raise HTTPException(403, "Forbidden.")
    rep = store.hide(report_id)
    if rep is None:
        raise HTTPException(404, "Report not found.")
    return rep


class TripPrefs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    priority: Literal["budget", "fastest", "mix"] = "mix"
    walk: Literal["little", "some", "lots"] = "some"
    keep_dry: bool = True
    mobility: bool = False
    train: bool = True
    ehail: bool = True


class TripBody(BaseModel):
    olat: float = Field(..., **KV_LAT)
    olon: float = Field(..., **KV_LON)
    dlat: float = Field(..., **KV_LAT)
    dlon: float = Field(..., **KV_LON)
    origin_label: str = Field("", max_length=120)
    destination_label: str = Field("", max_length=120)
    preferences: TripPrefs = Field(default_factory=TripPrefs)
    option_name: str = Field("", max_length=120)


@app.post("/api/trips", status_code=201)
def create_trip(request: Request, body: TripBody):
    try:
        tid = store.create_trip(body.olat, body.olon, body.dlat, body.dlon, body.origin_label,
                                body.destination_label, body.preferences.model_dump(),
                                body.option_name, client_ip(request))
    except store.TripLimited:
        raise HTTPException(429, "Too many shared trips. Try again later.")
    return {"id": tid}


@app.get("/api/trips/{trip_id}")
def get_trip(trip_id: str):
    trip = store.get_trip(trip_id)
    if trip is None:
        raise HTTPException(404, "Trip not found or expired.")
    return trip


@app.get("/bus-viewer")
def bus_viewer():
    p = Path(__file__).parent / "web" / "bus-viewer.html"
    if not p.is_file():
        raise HTTPException(404, "Bus viewer not found.")
    return FileResponse(p, media_type="text/html")


# ---- Bus live positions (data.gov.my GTFS Realtime) ----

@app.get("/api/buses/categories")
def bus_categories():
    """List supported Rapid bus realtime categories."""
    return {
        "categories": buses.list_categories(),
        "notes": [
            "Realtime vehicle positions are available for Rapid bus categories via data.gov.my GTFS Realtime.",
            "Rapid Rail KL (MRT/LRT/Monorail/BRT) does not currently have a stable GTFS-RT feed (static GTFS only).",
        ],
    }


@app.get("/api/buses/positions")
def bus_positions(
    category: str = Query("rapid-bus-kl"),
    force: bool = Query(False),
):
    """Live vehicle positions for a Rapid bus category (GTFS Realtime)."""
    try:
        return buses.get_vehicle_positions(category, force=bool(force))
    except KeyError:
        raise HTTPException(400, f"Unknown category. Use one of: {', '.join(buses.CATEGORIES.keys())}")
    except buses.BusFeedError as e:
        raise HTTPException(503, str(e))
    except Exception as e:
        raise HTTPException(502, f"Bus feed unavailable: {type(e).__name__}: {e}")


@app.get("/api/buses/route")
def bus_route(
    category: str = Query("rapid-bus-kl"),
    route_id: str | None = Query(None),
    trip_id: str | None = Query(None),
):
    """Route shape (from GTFS static) for a bus route/trip."""
    if not route_id and not trip_id:
        raise HTTPException(400, "Provide route_id or trip_id")
    try:
        return buses.get_route_shape(category, route_id=route_id, trip_id=trip_id)
    except KeyError:
        raise HTTPException(400, f"Unknown category. Use one of: {', '.join(buses.CATEGORIES.keys())}")
    except Exception as e:
        raise HTTPException(502, f"Route shape unavailable: {type(e).__name__}: {e}")


@app.get("/api/buses/estimate")
def bus_estimate(
    olat: float = Query(..., ge=-90, le=90),
    olon: float = Query(..., ge=-180, le=180),
    dlat: float = Query(..., ge=-90, le=90),
    dlon: float = Query(..., ge=-180, le=180),
    category: str = Query("rapid-bus-kl"),
    max_walk_m: int = Query(1200, ge=100, le=5000),
):
    """Estimate bus travel time for an origin/destination using GTFS static + live bus speeds."""
    try:
        return buses.estimate_bus_trip(category, olat, olon, dlat, dlon, max_walk_m=max_walk_m)
    except KeyError:
        raise HTTPException(400, f"Unknown category. Use one of: {', '.join(buses.CATEGORIES.keys())}")
    except Exception as e:
        raise HTTPException(502, f"Bus estimate unavailable: {type(e).__name__}: {e}")


@app.get("/")
def home():
    p = Path(__file__).parent / "web" / "home.html"
    if p.is_file():
        return FileResponse(p, media_type="text/html")
    dist_index = Path(__file__).parent / "web" / "dist" / "index.html"
    if dist_index.is_file():
        return FileResponse(dist_index, media_type="text/html")
    raise HTTPException(404, "Not found")


@app.get("/app")
def planner_app():
    p = Path(__file__).parent / "web" / "dist" / "index.html"
    if not p.is_file():
        raise HTTPException(404, "Planner app not found. Build web/dist first.")
    return FileResponse(p, media_type="text/html")


# Later tasks add /api routes ABOVE this line. The static mount must stay the
# LAST thing registered, otherwise it would shadow the API routes.
_dist = Path(__file__).parent / "web" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="web")


