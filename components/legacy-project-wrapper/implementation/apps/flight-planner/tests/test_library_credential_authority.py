"""Exercise the mounted routes through the packaged credential client protocol."""

import json
from fastapi import FastAPI
from fastapi.testclient import TestClient
import httpx
import pytest

from app.routers.aircraft_library import install
from app.routers.charts import install as install_charts
from app.services.aircraft_library import credentials
from app.services.aircraft_library.discovery import AcquisitionError, Search
from app.services.aircraft_library.models import ModelUnavailable, Models
from app.services.aircraft_library.store import Store


FIRST = "r" * 40
SECOND = "s" * 40
CHART = "c" * 40
PATH = "/api/aircraft-library/equipment/N100AB"
CHART_PATH = "/api/charts/synthetic/download"


def auth(value):
    return {"Authorization": f"Bearer {value}"}


@pytest.fixture
def authority(tmp_path, monkeypatch):
    state = tmp_path / "state.json"
    calls = tmp_path / "calls.jsonl"
    helper = tmp_path / "client"
    helper.write_text(
        "#!/usr/bin/env python3\n"
        "import json, sys\n"
        "from pathlib import Path\n"
        "request = json.load(sys.stdin)\n"
        "assert request['operation'] == 'resolve'\n"
        "keys = request['keys']\n"
        f"with Path({str(calls)!r}).open('a') as stream: stream.write(json.dumps(keys) + '\\n')\n"
        f"service, records = json.loads(Path({str(state)!r}).read_text())\n"
        "if service is None: raise SystemExit(1)\n"
        "data = {'service': service, 'found': False, 'revision': 0}\n"
        "for key in keys:\n"
        "    if key in records:\n"
        "        value = records[key]\n"
        "        data.update(key=key, revision=1, found=value is not None)\n"
        "        if value is not None: data['value'] = value\n"
        "        break\n"
        "print(json.dumps({'schema':'aviation/credential-response@1','data':data}))\n"
    )
    helper.chmod(0o700)
    monkeypatch.setenv("AVIATION_APP_ID", "flight-planner")
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(helper))
    monkeypatch.setenv("AIRCRAFT_LIBRARY_TOKEN", FIRST)
    monkeypatch.setenv("AVIATION_CHARTS_TOKEN", FIRST)

    def set_state(values, service="flight-planner"):
        state.write_text(json.dumps([service, values]))

    set_state({credentials.LIBRARY_TOKEN: FIRST})
    return set_state, calls


def test_mounted_library_rotation_revocation_and_isolation(authority, tmp_path, monkeypatch):
    set_state, calls = authority
    app = FastAPI()
    install(app, store=Store(tmp_path / "library"), worker_enabled=False)
    client = TestClient(app)
    assert client.get(PATH).status_code == 401
    assert client.get(PATH, headers=auth(FIRST)).status_code == 404
    set_state({credentials.LIBRARY_TOKEN: SECOND})
    assert client.get(PATH, headers=auth(FIRST)).status_code == 401
    assert client.get(PATH, headers=auth(SECOND)).status_code == 404
    for values, service in (
        ({}, "flight-planner"),
        ({credentials.LIBRARY_TOKEN: None}, "flight-planner"),
        ({credentials.LIBRARY_TOKEN: {"raw": SECOND}}, "flight-planner"),
        ({credentials.LIBRARY_TOKEN: [SECOND]}, "flight-planner"),
        ({credentials.LIBRARY_TOKEN: SECOND}, "other-service"),
        ({}, None),
    ):
        set_state(values, service=service)
        response = client.put(PATH, content=b"not JSON", headers=auth(FIRST))
        assert response.status_code == 503
        assert response.headers["cache-control"] == "private, no-store"
        assert FIRST not in response.text and SECOND not in response.text

    before = calls.read_bytes()
    monkeypatch.setenv("AVIATION_E2E_RUN_ID", "synthetic-only")
    assert client.get(PATH, headers=auth(FIRST)).status_code == 503
    assert calls.read_bytes() == before


def test_chart_selection_is_atomic_and_revocation_fences_library_alias(authority):
    set_state, calls = authority
    app = FastAPI()
    install_charts(app)
    client = TestClient(app)
    assert client.post(CHART_PATH, headers=auth(FIRST), content=b"invalid").status_code == 422
    set_state({credentials.LIBRARY_TOKEN: FIRST, credentials.CHART_TOKEN: CHART})
    assert client.post(CHART_PATH, headers=auth(FIRST), content=b"invalid").status_code == 401
    assert client.post(CHART_PATH, headers=auth(CHART), content=b"invalid").status_code == 422
    set_state({credentials.LIBRARY_TOKEN: FIRST, credentials.CHART_TOKEN: None})
    assert client.post(CHART_PATH, headers=auth(FIRST), content=b"invalid").status_code == 503
    assert [json.loads(line) for line in calls.read_text().splitlines()] == [
        [credentials.CHART_TOKEN, credentials.LIBRARY_TOKEN]
    ] * 4


def test_provider_calls_use_current_keys_and_refuse_store_failure(authority, monkeypatch):
    set_state, _ = authority
    monkeypatch.setenv("AIRCRAFT_LIBRARY_LLM_BASE_URL", "http://127.0.0.1:8001/v1")
    monkeypatch.setenv("AIRCRAFT_LIBRARY_LLM_API_KEY", FIRST)
    monkeypatch.setenv("AIRCRAFT_LIBRARY_BRAVE_SEARCH_KEY", FIRST)
    sent = []

    def model(request):
        sent.append(request.headers["authorization"])
        return httpx.Response(200, json={"providerEcho": request.headers["authorization"]})

    captured_search = []

    def reply(_, __, **options):
        captured_search.append(options["headers"]["X-Subscription-Token"])
        return {"web": {"results": []}}

    models = Models(transport=httpx.MockTransport(model))
    search = Search()
    monkeypatch.setattr(search, "_json", reply)
    for key in (FIRST, SECOND):
        set_state({credentials.MODEL_KEY: key, credentials.SEARCH_KEY: key})
        result = models.post("/chat/completions", {})
        assert key not in result["providerEcho"]
        assert search.query("synthetic") == []
    set_state({credentials.MODEL_KEY: None, credentials.SEARCH_KEY: None})
    with pytest.raises(ModelUnavailable, match="credential is unavailable"):
        models.post("/chat/completions", {})
    with pytest.raises(AcquisitionError, match="credential unavailable"):
        search.query("synthetic")
    assert sent == ["Bearer " + FIRST, "Bearer " + SECOND]
    assert captured_search == [FIRST, SECOND]
