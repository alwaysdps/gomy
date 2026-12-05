# Gomy

Gomy is a hackathon trip planner for the Klang Valley. It plans door-to-door trips that combine walking, Rapid KL rail and Grab/Bolt rides, and shows prices and times as estimates only.

## Run the backend

```
cd gomy
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt
uvicorn app:app --host 0.0.0.0 --port 8000
```

## Tests

```
cd gomy
.venv/Scripts/python -m pip install -r requirements-dev.txt
.venv/Scripts/python -m pytest -q
```

## Frontend dev server

```
cd gomy/web
npm install
npm run dev
```

The dev server proxies `/api` to `http://localhost:8000`. `npm run build` writes `gomy/web/dist`, which is committed.

## Deploy

TODO (Task 11).
