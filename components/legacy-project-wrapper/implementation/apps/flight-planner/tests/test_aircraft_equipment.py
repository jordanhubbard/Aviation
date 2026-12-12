"""Installed-equipment ownership, extension, and private transport contracts."""

from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient
import pytest

from app.routers.aircraft_equipment import install as install_equipment
from app.routers.aircraft_library import install
from app.routers.weight_balance import RateLimits
from app.services.aircraft_library.store import Store
from aviation.aircraft_library import AircraftEquipmentClient


API = "/api/aircraft-library"
FIRST = API + "/equipment/N100AB"
SECOND = API + "/equipment/N101AB"
AUTH = {"Authorization": "Bearer " + "fixture-" * 6}
SOURCE = {"sha256": "f" * 64, "worksheet": "Equipment", "header_row": 6}
INITIAL = {
    "description": "Synthetic aircraft",
    "source": SOURCE,
    "columns": ["", "Equipment", "Notes", ""],
    "rows": [
        {"source_row": 8, "cells": ["Vendor", "Radio", None, True]},
        {"source_row": 9, "cells": [None, None, "Continuation", 0]},
    ],
}


@pytest.fixture
def app_client(tmp_path, monkeypatch):
    monkeypatch.setattr("app.services.aircraft_library.credentials.operator_token", lambda *keys: AUTH["Authorization"][7:])
    app = FastAPI(openapi_url="/api/openapi.json")
    store = Store(tmp_path)
    install(app, store=store, worker_enabled=False)
    return app, TestClient(app), tmp_path


def test_read_write_and_extend_existing_database(app_client):
    _, _, root = app_client
    with Store(root).connection() as conn:
        conn.execute("DROP TABLE equipment_inventory")
    install_app = FastAPI()
    install(install_app, store=Store(root), worker_enabled=False)
    client = TestClient(install_app)

    def transport(path, *, method="GET", **kwargs):
        return client.request(method, API + path, headers=AUTH, **kwargs)

    sdk = AircraftEquipmentClient(transport)
    assert sdk.get(" n100ab ").status_code == 404
    first = sdk.put("n100ab", INITIAL, 0)
    assert first.status_code == 200
    assert first.headers["cache-control"] == "private, no-store"
    assert first.json()["inventory"] == INITIAL
    assert sdk.get("N101AB").status_code == 404
    assert sdk.put("N101AB", {"columns": ["Name"], "rows": []}, 0).status_code == 200

    changed = {
        **INITIAL,
        "columns": [*INITIAL["columns"], "Status"],
        "rows": [
            *[{**row, "cells": [*row["cells"], None]} for row in INITIAL["rows"]],
            {"source_row": None, "cells": [None, "GPS", None, False, "Installed"]},
        ],
    }
    assert sdk.put("N100AB", changed, 1).json()["inventory"] == changed
    assert sdk.put("N100AB", INITIAL, 1).status_code == 409
    assert sdk.get("N100AB").json()["revision"] == 2
    assert sdk.get("N101AB").json()["inventory"]["columns"] == ["Name"]


def test_invalid_and_anonymous_requests_are_private(app_client):
    _, client, _ = app_client
    data = {"expected_revision": 0, "inventory": INITIAL}
    for response in [client.get(FIRST), client.put(FIRST, json=data)]:
        assert response.status_code == 401
        assert response.headers["cache-control"] == "private, no-store"
    invalid = {**data, "inventory": {**INITIAL, "rows": [{"cells": ["private data"]}]}}
    response = client.put(FIRST, headers=AUTH, json=invalid)
    assert response.status_code == 422
    assert "private data" not in response.text
    assert client.put(FIRST, headers=AUTH, content="x" * 1_000_001).status_code == 413
    assert client.get(FIRST + "?scope=all", headers=AUTH).status_code == 422
    assert client.get(FIRST, headers=AUTH).status_code == 404


def test_concurrent_creation_and_rate_limit(app_client):
    _, client, root = app_client

    def write():
        return client.put(FIRST, headers=AUTH, json={"expected_revision": 0, "inventory": INITIAL}).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: write(), range(2))) == [200, 409]
    app = FastAPI()
    install_equipment(app, store_factory=lambda: Store(root), limiter=RateLimits(reads=1))
    limited = TestClient(app)
    assert limited.get(SECOND, headers=AUTH).status_code == 404
    refused = limited.get(SECOND, headers=AUTH)
    assert refused.status_code == 429
    assert int(refused.headers["retry-after"]) > 0
    assert refused.headers["cache-control"] == "private, no-store"


def test_registered_openapi(app_client):
    app, _, _ = app_client
    path = API + "/equipment/{registration}"
    schema = app.openapi()
    contract = json.loads((Path(__file__).parents[3] / "apps/meta-app/gateway-contract.json").read_text())
    planning = next(service for service in contract["services"] if service["namespace"] == "planning")
    for method in ("get", "put"):
        operation = schema["paths"][path][method]
        entry = next(entry for entry in planning["operations"] if entry["operationId"] == operation["operationId"])
        assert entry["path"] == path
        assert entry["method"].lower() == method
        assert operation["security"] == [{"HTTPBearer": []}]
        assert operation["x-aviation-limits"]["responseBytes"] == entry["maxResponseBytes"]
        assert operation["x-aviation-write-policy"]["automaticRetry"] is False
        assert {"401", "404", "409", "413", "422", "429", "503"} <= set(operation["responses"])
    assert "requestBody" in schema["paths"][path]["put"]
