"""SQLite store for citizen reports, votes and shared trips."""
import io
import json
import os
import secrets
import sqlite3
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageOps

REPORT_TYPES = ("blocked", "no_sidewalk", "no_shelter", "unsafe")
MAX_PHOTO_BYTES = 5 * 1024 * 1024
DEVICE_LIMIT_PER_HOUR = 5
IP_LIMIT_PER_HOUR = 20
TRIP_DAYS = 30

_lock = threading.RLock()
_conn = None
_uploads = None

_SCHEMA = """
CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    note TEXT,
    photo_path TEXT,
    device_id TEXT NOT NULL,
    client_ip TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reports_loc ON reports (lat, lon);
CREATE INDEX IF NOT EXISTS idx_reports_device ON reports (device_id, created_at);
CREATE INDEX IF NOT EXISTS idx_reports_ip ON reports (client_ip, created_at);
CREATE TABLE IF NOT EXISTS report_votes (
    report_id TEXT NOT NULL REFERENCES reports(id),
    device_id TEXT NOT NULL,
    still_there INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (report_id, device_id)
);
CREATE TABLE IF NOT EXISTS shared_trips (
    id TEXT PRIMARY KEY,
    olat REAL NOT NULL, olon REAL NOT NULL,
    dlat REAL NOT NULL, dlon REAL NOT NULL,
    origin_label TEXT, destination_label TEXT,
    preferences TEXT NOT NULL,
    option_name TEXT,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
"""


class RateLimited(Exception):
    pass


class BadPhoto(Exception):
    pass


class PhotoTooLarge(Exception):
    pass


def _iso(dt):
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _now():
    return datetime.now(timezone.utc)


def init(db_path=None, uploads_dir=None):
    """(Re)open the database. Reads GOMY_DB / GOMY_UPLOADS when args are None."""
    global _conn, _uploads
    with _lock:
        if _conn is not None:
            _conn.close()
        db_path = db_path or os.environ.get("GOMY_DB") or "gomy.db"
        _uploads = Path(uploads_dir or os.environ.get("GOMY_UPLOADS") or "uploads")
        _conn = sqlite3.connect(str(db_path), check_same_thread=False)
        _conn.row_factory = sqlite3.Row
        with _conn:
            _conn.executescript(_SCHEMA)


def close():
    global _conn
    with _lock:
        if _conn is not None:
            _conn.close()
            _conn = None


def _db():
    if _conn is None:
        init()
    return _conn


def valid_uuid(value):
    """Return the canonical string of a valid UUID, else None."""
    try:
        return str(uuid.UUID(str(value)))
    except (ValueError, AttributeError, TypeError):
        return None


_REPORT_SELECT = """
SELECT r.id, r.type, r.lat, r.lon, r.note, r.photo_path, r.status, r.created_at,
  (SELECT COUNT(*) FROM report_votes v WHERE v.report_id = r.id AND v.still_there = 1) AS still_there_count,
  (SELECT COUNT(*) FROM report_votes v WHERE v.report_id = r.id AND v.still_there = 0) AS gone_count
FROM reports r
"""


def _report_json(row):
    return {
        "id": row["id"], "type": row["type"], "lat": row["lat"], "lon": row["lon"],
        "note": row["note"],
        "photo_url": f"/api/reports/{row['id']}/photo" if row["photo_path"] else None,
        "status": row["status"], "created_at": row["created_at"],
        "still_there_count": row["still_there_count"],
        "gone_count": row["gone_count"],
    }


def process_photo(data):
    """Re-encode to a metadata-free JPEG (max side 1600). Raises BadPhoto."""
    if len(data) > MAX_PHOTO_BYTES:
        raise PhotoTooLarge()
    try:
        img = Image.open(io.BytesIO(data))
        img.load()
        img = ImageOps.exif_transpose(img)
        img = img.convert("RGB")
    except Exception:
        raise BadPhoto()
    img.thumbnail((1600, 1600))
    out = io.BytesIO()
    img.save(out, "JPEG", quality=85)  # no exif= argument: metadata is dropped
    return out.getvalue()


def create_report(type_, lat, lon, note, device_id, client_ip, photo_bytes=None):
    jpeg = process_photo(photo_bytes) if photo_bytes else None
    rid = str(uuid.uuid4())
    now = _now()
    since = _iso(now - timedelta(hours=1))
    with _lock:
        db = _db()
        n_dev = db.execute("SELECT COUNT(*) FROM reports WHERE device_id = ? AND created_at > ?",
                           (device_id, since)).fetchone()[0]
        n_ip = db.execute("SELECT COUNT(*) FROM reports WHERE client_ip = ? AND created_at > ?",
                          (client_ip, since)).fetchone()[0]
        if n_dev >= DEVICE_LIMIT_PER_HOUR or n_ip >= IP_LIMIT_PER_HOUR:
            raise RateLimited()
        photo_path = None
        if jpeg:
            _uploads.mkdir(parents=True, exist_ok=True)
            photo_path = _uploads / f"{rid}.jpg"
            photo_path.write_bytes(jpeg)
            photo_path = str(photo_path)
        with db:
            db.execute(
                "INSERT INTO reports (id, type, lat, lon, note, photo_path, device_id, client_ip, status, created_at)"
                " VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)",
                (rid, type_, lat, lon, note or None, photo_path, device_id, client_ip, _iso(now)))
        return get_report(rid)


def get_report(rid):
    with _lock:
        row = _db().execute(_REPORT_SELECT + " WHERE r.id = ?", (rid,)).fetchone()
    return _report_json(row) if row else None


def list_reports(min_lon, min_lat, max_lon, max_lat, limit=200):
    with _lock:
        rows = _db().execute(
            _REPORT_SELECT + " WHERE r.status = 'active' AND r.lat BETWEEN ? AND ?"
            " AND r.lon BETWEEN ? AND ? ORDER BY r.created_at DESC, r.rowid DESC LIMIT ?",
            (min_lat, max_lat, min_lon, max_lon, limit)).fetchall()
    return [_report_json(r) for r in rows]


def photo_file(rid):
    with _lock:
        row = _db().execute("SELECT photo_path FROM reports WHERE id = ? AND status != 'hidden'",
                            (rid,)).fetchone()
    if not row or not row["photo_path"]:
        return None
    p = Path(row["photo_path"])
    return p if p.is_file() else None


def vote(rid, device_id, still_there):
    """Upsert one vote per device. Returns the updated report, or None if unknown."""
    with _lock:
        db = _db()
        if db.execute("SELECT 1 FROM reports WHERE id = ?", (rid,)).fetchone() is None:
            return None
        with db:
            db.execute(
                "INSERT INTO report_votes (report_id, device_id, still_there, created_at)"
                " VALUES (?, ?, ?, ?) ON CONFLICT(report_id, device_id)"
                " DO UPDATE SET still_there = excluded.still_there, created_at = excluded.created_at",
                (rid, device_id, 1 if still_there else 0, _iso(_now())))
            rep = get_report(rid)
            if (rep["status"] == "active" and rep["gone_count"] >= 3
                    and rep["gone_count"] > rep["still_there_count"]):
                db.execute("UPDATE reports SET status = 'resolved' WHERE id = ?", (rid,))
        return get_report(rid)


def hide(rid):
    with _lock:
        db = _db()
        with db:
            cur = db.execute("UPDATE reports SET status = 'hidden' WHERE id = ?", (rid,))
        if cur.rowcount == 0:
            return None
        return get_report(rid)


def create_trip(olat, olon, dlat, dlon, origin_label, destination_label, preferences, option_name):
    tid = secrets.token_urlsafe(9)
    now = _now()
    with _lock:
        db = _db()
        with db:
            db.execute(
                "INSERT INTO shared_trips (id, olat, olon, dlat, dlon, origin_label, destination_label,"
                " preferences, option_name, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                (tid, olat, olon, dlat, dlon, origin_label, destination_label,
                 json.dumps(preferences or {}), option_name, _iso(now),
                 _iso(now + timedelta(days=TRIP_DAYS))))
    return tid


def get_trip(tid):
    with _lock:
        row = _db().execute("SELECT * FROM shared_trips WHERE id = ?", (tid,)).fetchone()
    if row is None or row["expires_at"] <= _iso(_now()):
        return None
    return {
        "id": row["id"], "olat": row["olat"], "olon": row["olon"],
        "dlat": row["dlat"], "dlon": row["dlon"],
        "origin_label": row["origin_label"], "destination_label": row["destination_label"],
        "preferences": json.loads(row["preferences"]), "option_name": row["option_name"],
        "created_at": row["created_at"], "expires_at": row["expires_at"],
    }
