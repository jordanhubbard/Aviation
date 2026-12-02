"""Actual Planner routes exercise the shared authority/cache boundary."""
import json
import shlex
from types import SimpleNamespace

import httpx
import pytest


@pytest.fixture
def authority(tmp_path, monkeypatch):
    import app.routers.weather as router
    from aviation.weather import weather_cache
    weather_cache.clear()
    state, incoming, failure = [tmp_path / name for name in ("state", "input", "failure")]
    executable = tmp_path / "client"
    executable.write_text("#!/bin/sh\n/bin/cat > " + shlex.quote(str(incoming)) +
                          "\nif [ -e " + shlex.quote(str(failure)) +
                          " ]; then printf synthetic-private-provider >&2; exit 1; fi\n/bin/cat " + shlex.quote(str(state)) + "\n")
    executable.chmod(0o700)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(executable))
    # Planner must use its literal identity, including when ambient identity disagrees.
    monkeypatch.setenv("AVIATION_APP_ID", "foreign")
    monkeypatch.setenv("OPENWEATHERMAP_API_KEY", "synthetic-stale-environment")
    monkeypatch.setenv("OPENWEATHER_API_KEY", "synthetic-stale-alias")
    monkeypatch.delenv("AVIATION_E2E_RUN_ID", raising=False)
    monkeypatch.setattr(router, "get_airport_coordinates", lambda _code: {"latitude": 40, "longitude": -75})
    monkeypatch.setattr(router.metar, "fetch_metar_raw", lambda _code: None)
    calls = []
    def record(**data):
        full = {"service": "flight-planner", **data}
        if data.get("revision", 0) > 0 and "key" not in full:
            full["key"] = "OPENWEATHERMAP_API_KEY"
        state.write_text(json.dumps({"schema": "aviation/credential-response@1", "data": full}))
    def transport(url, *, params, timeout):
        assert url == "https://api.openweathermap.org/data/2.5/weather" and timeout == 20
        calls.append(dict(params))
        return httpx.Response(200, json={"main": {"temp": 60 + len(calls)}}, request=httpx.Request("GET", url))
    monkeypatch.setattr(router.openweathermap.httpx, "get", transport)
    record(found=True, revision=1, value="synthetic-central-a")
    return SimpleNamespace(record=record, incoming=incoming, failure=failure, calls=calls)


def test_actual_weather_route_observes_rotation_and_revocation_after_cache_warming(authority, client):
    a = authority
    first = client.get("/api/weather/AAA")
    assert first.status_code == 200 and first.json()["temperature"] == 61
    assert client.get("/api/weather/AAA").json()["temperature"] == 61
    assert len(a.calls) == 1
    a.record(found=True, revision=2, value="synthetic-central-b")
    second = client.get("/api/weather/AAA")
    assert second.status_code == 200 and second.json()["temperature"] == 62
    a.record(found=False, revision=3)
    denied = client.get("/api/weather/AAA")
    assert denied.status_code == 503
    assert [p["appid"] for p in a.calls] == ["synthetic-central-a", "synthetic-central-b"]
    assert "synthetic" not in denied.text
    assert json.loads(a.incoming.read_text()) == {
        "operation": "resolve", "keys": ["OPENWEATHERMAP_API_KEY", "OPENWEATHER_API_KEY"]}


def test_actual_weather_route_refuses_foreign_authority_despite_matching_ambient_identity(authority, client):
    a = authority
    a.record(service="foreign", found=True, revision=1, value="synthetic-private-provider")
    response = client.get("/api/weather/AAA")
    assert response.status_code == 503 and not a.calls
    assert "synthetic-private-provider" not in response.text


def test_actual_weather_route_cannot_serve_warm_data_after_store_outage(authority, client):
    a = authority
    assert client.get("/api/weather/AAA").status_code == 200
    a.failure.write_text("failure")
    response = client.get("/api/weather/AAA")
    assert response.status_code == 503 and len(a.calls) == 1
    assert "synthetic" not in response.text
