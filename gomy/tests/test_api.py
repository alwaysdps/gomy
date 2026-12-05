import engine
import services

OK = {"olat": 3.13, "olon": 101.69, "dlat": 3.15, "dlon": 101.71}


def _stub(monkeypatch):
    calls = []

    def fake(olat, olon, dlat, dlon, prefs, services=None):
        calls.append((olat, olon, dlat, dlon, prefs))
        return {"options": [], "notices": [], "weather": {}, "walk_limit_km": 1.2}

    monkeypatch.setattr(engine, "plan", fake)
    return calls


def test_plan_passthrough_and_defaults(client, monkeypatch):
    calls = _stub(monkeypatch)
    r = client.get("/api/plan", params=OK)
    assert r.status_code == 200
    assert r.json()["walk_limit_km"] == 1.2
    prefs = calls[0][4]
    assert prefs["priority"] == "mix" and prefs["walk"] == "some"
    assert prefs["keep_dry"] is True and prefs["mobility"] is False
    assert prefs["train"] is True and prefs["ehail"] is True
    assert prefs["simulate_rain"] is False


def test_plan_bool_params(client, monkeypatch):
    calls = _stub(monkeypatch)
    client.get("/api/plan", params={**OK, "train": 0, "simulate_rain": "true"})
    assert calls[0][4]["train"] is False and calls[0][4]["simulate_rain"] is True


def test_plan_rejects_bad_input(client, monkeypatch):
    _stub(monkeypatch)
    assert client.get("/api/plan", params={**OK, "olat": 9}).status_code == 422
    assert client.get("/api/plan", params={**OK, "dlon": 100}).status_code == 422
    assert client.get("/api/plan", params={**OK, "priority": "x"}).status_code == 422
    assert client.get("/api/plan", params={**OK, "walk": "far"}).status_code == 422
    assert client.get("/api/plan", params={"olat": 3.1}).status_code == 422


def test_plan_same_place(client, monkeypatch):
    calls = _stub(monkeypatch)
    r = client.get("/api/plan", params={**OK, "dlat": 3.13001, "dlon": 101.69001})
    assert r.status_code == 422
    assert r.json()["detail"] == "Start and end are the same place."
    assert not calls


def test_search_ok(client, monkeypatch):
    hit = [{"name": "KLCC", "detail": "KL", "lat": 3.15, "lon": 101.71}]
    monkeypatch.setattr(services, "search_places", lambda q: hit)
    r = client.get("/api/search", params={"q": " klcc "})
    assert r.status_code == 200 and r.json() == hit


def test_search_length(client, monkeypatch):
    monkeypatch.setattr(services, "search_places", lambda q: [])
    assert client.get("/api/search", params={"q": "a"}).status_code == 422
    assert client.get("/api/search", params={"q": " a "}).status_code == 422
    assert client.get("/api/search", params={"q": "x" * 81}).status_code == 422
    assert client.get("/api/search").status_code == 422


def test_search_unavailable(client, monkeypatch):
    def boom(q):
        raise services.SearchUnavailable("down")

    monkeypatch.setattr(services, "search_places", boom)
    r = client.get("/api/search", params={"q": "klcc"})
    assert r.status_code == 502
    assert r.json() == {"detail": "Search did not answer. Pick the place on the map."}
