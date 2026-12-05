from pathlib import Path

from typing import Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.staticfiles import StaticFiles

import engine
import services

app = FastAPI(title="Gomy")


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
    return engine.plan(olat, olon, dlat, dlon, prefs)


@app.get("/api/search")
def search(q: str = Query(...)):
    q = q.strip()
    if not 2 <= len(q) <= 80:
        raise HTTPException(422, "q must be 2 to 80 characters.")
    try:
        return services.search_places(q)
    except services.SearchUnavailable:
        raise HTTPException(502, "Search did not answer. Pick the place on the map.")


# Later tasks add /api routes ABOVE this line. The static mount must stay the
# LAST thing registered, otherwise it would shadow the API routes.
_dist = Path(__file__).parent / "web" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="web")
