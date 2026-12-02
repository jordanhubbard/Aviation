"""Current service authority must precede every credentialed weather cache access."""
import json
import shlex
import traceback
from types import SimpleNamespace

import httpx
import pytest

from aviation.weather import openweathermap as weather
from aviation.weather import weather_cache

CANONICAL = "OPENWEATHERMAP_API_KEY"
ALIAS = "OPENWEATHER_API_KEY"
SERVICE = "weather-fixture"


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    weather_cache.clear()
    for name in ("AVIATION_CREDENTIAL_CLIENT", "AVIATION_APP_ID", "AVIATION_E2E_RUN_ID", CANONICAL, ALIAS):
        monkeypatch.delenv(name, raising=False)
    yield
    weather_cache.clear()


@pytest.fixture
def authority(tmp_path, monkeypatch):
    state, counter, incoming, failure = [tmp_path / name for name in ("state", "calls", "input", "failure")]
    executable = tmp_path / "client"
    executable.write_text("#!/bin/sh\n/bin/cat > " + shlex.quote(str(incoming)) +
                          "\nprintf x >> " + shlex.quote(str(counter)) +
                          "\nif [ -e " + shlex.quote(str(failure)) +
                          " ]; then printf synthetic-private-provider >&2; exit 1; fi\n/bin/cat " + shlex.quote(str(state)) + "\n")
    executable.chmod(0o700)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(executable))
    monkeypatch.setenv("AVIATION_APP_ID", SERVICE)
    monkeypatch.setenv(CANONICAL, "synthetic-stale-environment")
    monkeypatch.setenv(ALIAS, "synthetic-stale-alias")
    calls, reply = [], {"fail": False}

    def record(**data):
        full = {"service": SERVICE, **data}
        if data.get("revision", 0) > 0 and "key" not in full:
            full["key"] = CANONICAL
        state.write_text(json.dumps({"schema": "aviation/credential-response@1", "data": full}))

    def transport(url, *, params, timeout):
        assert url == "https://api.openweathermap.org/data/2.5/weather"
        assert timeout == 20 and params["units"] == "imperial"
        calls.append(dict(params))
        if reply["fail"]:
            raise RuntimeError("synthetic-private-provider " + params["appid"])
        return httpx.Response(200, json={"main": {"temp": 60 + len(calls)}}, request=httpx.Request("GET", url))

    monkeypatch.setattr(weather.httpx, "get", transport)
    record(found=True, revision=1, value="synthetic-key-a")
    return SimpleNamespace(record=record, state=state, counter=counter, incoming=incoming,
                           failure=failure, calls=calls, reply=reply)


def current(**options):
    return weather.get_current_weather(lat=40, lon=-75, **options)


def test_current_authority_precedes_warm_cache_rotation_and_revocation(authority):
    a = authority
    first = current(api_key="synthetic-stale-explicit")
    assert current() == first
    assert len(a.calls) == 1 and a.counter.read_text() == "xx"
    a.record(found=True, revision=2, value="synthetic-key-b")
    assert current() != first
    a.record(found=False, revision=3)
    with pytest.raises(weather.OpenWeatherMapError):
        current(api_key="synthetic-stale-explicit")
    with pytest.raises(weather.OpenWeatherMapError):
        weather._get_current_weather_uncached(lat=40, lon=-75)
    assert [p["appid"] for p in a.calls] == ["synthetic-key-a", "synthetic-key-b"]
    assert json.loads(a.incoming.read_text()) == {"operation": "resolve", "keys": [CANONICAL, ALIAS]}
    assert all("synthetic" not in key for key in weather_cache._cache)


def test_atomic_alias_selection_and_managed_empty_are_authoritative(authority):
    a = authority
    a.record(found=True, revision=1, key=ALIAS, value="synthetic-central-alias")
    assert current()
    a.record(found=False, revision=2, key=CANONICAL)
    with pytest.raises(weather.OpenWeatherMapError):
        current()
    for value in ("", " ", "synthetic\n", "synthetic\r\n", "\x00", 42, None, "a" * 16385):
        a.record(found=True, revision=3, value=value)
        with pytest.raises(weather.OpenWeatherMapError):
            current()
    assert [p["appid"] for p in a.calls] == ["synthetic-central-alias"]


def test_malformed_authority_and_outage_never_fall_back_or_echo(authority):
    a = authority
    for data in (
        {"service": "foreign", "found": True, "revision": 1, "value": "synthetic-private-provider"},
        {"found": False, "revision": 0, "value": "synthetic-private-provider"},
        {"found": False, "revision": 0, "error": False},
        {"found": False, "revision": 1, "key": "FOREIGN"},
    ):
        a.record(**data)
        with pytest.raises(weather.OpenWeatherMapError) as caught:
            current(api_key="synthetic-stale-explicit")
        assert caught.value.__cause__ is None and caught.value.__context__ is None
        assert "synthetic-private-provider" not in "".join(traceback.format_exception(caught.value))
    a.failure.write_text("failure")
    with pytest.raises(weather.OpenWeatherMapError):
        current()
    assert not a.calls


def test_never_managed_compatibility_rechecks_and_partitions_legacy_values(authority, monkeypatch):
    a = authority
    a.record(found=False, revision=0)
    assert current()
    monkeypatch.setenv(CANONICAL, "synthetic-fresh-environment")
    assert current()
    assert current(api_key="synthetic-explicit")
    assert [p["appid"] for p in a.calls] == ["synthetic-stale-environment", "synthetic-fresh-environment", "synthetic-explicit"]
    assert a.counter.read_text() == "xxx"


def test_unenrolled_explicit_and_environment_alias_compatibility(monkeypatch):
    calls = []
    def transport(url, *, params, timeout):
        calls.append(params["appid"])
        return httpx.Response(200, json={"main": {"temp": 65}}, request=httpx.Request("GET", url))
    monkeypatch.setattr(weather.httpx, "get", transport)
    monkeypatch.setenv(ALIAS, "synthetic-alias")
    current(); current()
    monkeypatch.setenv(CANONICAL, "synthetic-canonical")
    current(); current(api_key="synthetic-explicit")
    assert calls == ["synthetic-alias", "synthetic-canonical", "synthetic-explicit"]


def test_signed_runs_and_invalid_identity_refuse_before_client_or_http(authority, monkeypatch):
    a = authority
    monkeypatch.setenv("AVIATION_E2E_RUN_ID", "e2e_" + "a" * 32)
    with pytest.raises(weather.OpenWeatherMapError):
        current(api_key="synthetic-explicit")
    assert not a.counter.exists() and not a.calls
    monkeypatch.delenv("AVIATION_E2E_RUN_ID")
    monkeypatch.setenv("AVIATION_APP_ID", SERVICE + "\n")
    with pytest.raises(weather.OpenWeatherMapError):
        current()
    assert not a.counter.exists() and not a.calls
    assert current(service_id=SERVICE)


def test_stale_fallback_is_limited_to_current_identity_provider_failure(authority):
    a = authority
    first = current()
    for entry in weather_cache._cache.values():
        entry.stored_at = 0
    a.reply["fail"] = True
    assert current() == first
    a.record(found=True, revision=2, value="synthetic-key-b")
    with pytest.raises(weather.OpenWeatherMapError) as caught:
        current()
    assert len(a.calls) == 3
    assert caught.value.__cause__ is None and caught.value.__context__ is None
    assert "synthetic" not in "".join(traceback.format_exception(caught.value))
    a.record(found=False, revision=3)
    with pytest.raises(weather.OpenWeatherMapError):
        current()
    assert len(a.calls) == 3


def test_http_failure_has_no_credential_bearing_url_or_exception_context(authority, monkeypatch):
    calls = []
    def transport(url, *, params, timeout):
        calls.append(params)
        request = httpx.Request("GET", url + "?appid=" + params["appid"])
        return httpx.Response(503, request=request)
    monkeypatch.setattr(weather.httpx, "get", transport)
    with pytest.raises(weather.OpenWeatherMapError) as caught:
        current()
    assert str(caught.value) == "OpenWeatherMap API error: 503"
    assert caught.value.__cause__ is None and caught.value.__context__ is None
    assert "synthetic-key-a" not in "".join(traceback.format_exception(caught.value))
    assert len(calls) == 1
