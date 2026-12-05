from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

app = FastAPI(title="Gomy")


@app.get("/api/health")
def health():
    return {"status": "ok"}


# Later tasks add /api routes ABOVE this line. The static mount must stay the
# LAST thing registered, otherwise it would shadow the API routes.
_dist = Path(__file__).parent / "web" / "dist"
if _dist.is_dir():
    app.mount("/", StaticFiles(directory=_dist, html=True), name="web")
