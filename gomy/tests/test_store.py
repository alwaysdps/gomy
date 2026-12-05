import io
import uuid

import pytest
from PIL import Image

import engine
import store

DEV = str(uuid.uuid4())


def _jpeg_with_exif():
    img = Image.new("RGB", (40, 30), "red")
    exif = Image.Exif()
    exif[0x010F] = "TestCam"
    buf = io.BytesIO()
    img.save(buf, "JPEG", exif=exif)
    return buf.getvalue()


def test_photo_exif_stripped():
    raw = _jpeg_with_exif()
    assert len(Image.open(io.BytesIO(raw)).getexif()) > 0
    out = store.process_photo(raw)
    assert len(Image.open(io.BytesIO(out)).getexif()) == 0


def test_photo_downscaled_and_rejects_garbage():
    big = io.BytesIO()
    Image.new("RGB", (3000, 1000), "blue").save(big, "PNG")
    assert max(Image.open(io.BytesIO(store.process_photo(big.getvalue()))).size) == 1600
    with pytest.raises(store.BadPhoto):
        store.process_photo(b"not an image")
    with pytest.raises(store.PhotoTooLarge):
        store.process_photo(b"x" * (5 * 1024 * 1024 + 1))


def test_vote_upsert_and_auto_resolve():
    rep = store.create_report("blocked", 3.13, 101.69, "", DEV, "ip")
    d1 = str(uuid.uuid4())
    store.vote(rep["id"], d1, False)
    r = store.vote(rep["id"], d1, False)
    assert r["gone_count"] == 1
    r = store.vote(rep["id"], d1, True)
    assert (r["gone_count"], r["still_there_count"]) == (0, 1)
    for _ in range(3):
        r = store.vote(rep["id"], str(uuid.uuid4()), False)
    assert r["gone_count"] == 3 and r["status"] == "resolved"


def test_trip_expiry():
    tid = store.create_trip(3.1, 101.6, 3.2, 101.7, "A", "B", {"walk": "some"}, "Train")
    assert store.get_trip(tid)["preferences"] == {"walk": "some"}
    with store._lock, store._conn:
        store._conn.execute("UPDATE shared_trips SET expires_at = '2000-01-01T00:00:00Z'")
    assert store.get_trip(tid) is None


def _result(path):
    return {"options": [{"legs": [{"mode": "walk", "path": path},
                                  {"mode": "train", "path": [[3.5, 101.9], [3.5, 101.95]]}]}],
            "notices": []}


def test_attach_reports_distance():
    path = [[3.1000, 101.6000], [3.1000, 101.6100]]  # ~1.1 km east-west
    near = {"id": "n", "lat": 3.1002, "lon": 101.6050}   # ~22 m north of the middle
    far = {"id": "f", "lat": 3.1005, "lon": 101.6050}    # ~55 m
    transit = {"id": "t", "lat": 3.5, "lon": 101.92}     # on a train leg only
    res = engine.attach_reports(_result(path), [near, far, transit])
    assert [r["id"] for r in res["options"][0]["reports"]] == ["n"]
    assert engine.NOTICE_REPORTS in res["notices"]


def test_attach_reports_empty_and_cap():
    res = engine.attach_reports(_result([[3.1, 101.6], [3.1, 101.61]]), [])
    assert res["options"][0]["reports"] == [] and res["notices"] == []
    many = [{"id": str(i), "lat": 3.1, "lon": 101.6 + i * 1e-5} for i in range(15)]
    res = engine.attach_reports(_result([[3.1, 101.6], [3.1, 101.61]]), many)
    assert len(res["options"][0]["reports"]) == 10
