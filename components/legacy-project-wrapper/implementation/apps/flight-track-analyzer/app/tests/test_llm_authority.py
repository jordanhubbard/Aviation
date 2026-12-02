"""Actual Analyzer routes + packaged SDK + private native identities; no provider I/O."""
import importlib.util
import json
import os
from pathlib import Path
import platform
import signal
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request

import httpx
import pytest
from fastapi.testclient import TestClient
from aviation.e2e import sign_e2e_headers
from flightlab import llm
from flightlab.api import create_app
from tests.synth import Sim, foreflight_kml

ROOT = Path(__file__).resolve().parents[4]
KEYS = ("ANTHROPIC_API_KEY", "KMLAB_LLM_API_KEY", "KMLAB_LLM_BASE_URL", "KMLAB_LLM_MODEL",
        "KMLAB_LLM_DISABLE", "AVIATION_CREDENTIAL_CLIENT", "AVIATION_CREDENTIAL_ENDPOINT",
        "AVIATION_CREDENTIAL_SOCKET", "AVIATION_E2E_SECRET", "AVIATION_APP_ID")
REFUSAL = {"error": "LLM credential authority unavailable"}


@pytest.fixture(autouse=True)
def isolated_environment(monkeypatch):
    for name in KEYS:
        monkeypatch.delenv(name, raising=False)


@pytest.fixture(scope="module")
def identities():
    # Output/seed stay outside the checkout, mode0700/0600, and are removed at exit.
    assert shutil.which("go"), "Go is required for the isolated native credential fixture"
    with tempfile.TemporaryDirectory(prefix="analyzer-credential-fixture-") as directory:
        root = Path(directory)
        seed = root / "seed"; seed.write_text(os.urandom(32).hex()); seed.chmod(0o600)
        path = ROOT / "packages/shared-sdk/credentials/build.py"
        spec = importlib.util.spec_from_file_location("analyzer_private_identities", path)
        builder = importlib.util.module_from_spec(spec); spec.loader.exec_module(builder)
        target = ("darwin" if platform.system() == "Darwin" else "linux") + "/" + ("arm64" if platform.machine() in ("arm64", "aarch64") else "amd64")
        output = root / "identities"
        builder.build(seed, output, ["flight-track-analyzer", "weather-briefing"], target, allow_dirty=True)
        yield output


@pytest.fixture
def hub(identities, monkeypatch):
    with tempfile.TemporaryDirectory(prefix="analyzer-state-fixture-") as directory:
        probe = socket.socket(); probe.bind(("127.0.0.1", 0)); port = probe.getsockname()[1]; probe.close()
        endpoint = f"http://127.0.0.1:{port}"
        environment = {"PATH": os.environ.get("PATH", ""), "AVIATION_CREDENTIAL_ENDPOINT": endpoint,
                       "AVIATION_CREDENTIAL_SOCKET": ""}
        process = subprocess.Popen([str(identities / "credential-store"), "--state-dir", str(Path(directory) / "state"),
            "--listen", f"127.0.0.1:{port}", "--services-file", str(identities / "services.json")],
            env={"PATH": environment["PATH"]}, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL, start_new_session=True)
        def call(operation, key, value=None):
            request = {"operation": "get", "namespace": "flight-track-analyzer", "key": key}
            def invoke(body):
                result = subprocess.run([str(identities / "credential-admin")], input=json.dumps(body),
                    text=True, capture_output=True, env=environment, timeout=5)
                assert result.returncode == 0, "synthetic credential helper refused"
                return json.loads(result.stdout)["data"]
            current = invoke(request)
            if operation == "get": return current
            request.update(operation=operation, expectedRevision=current["revision"])
            if operation == "put": request["value"] = value
            return invoke(request)
        try:
            for _ in range(100):
                assert process.poll() is None, "synthetic credential server exited"
                try:
                    with urllib.request.urlopen(endpoint + "/health", timeout=.2) as response:
                        assert response.status == 200
                    break
                except OSError: time.sleep(.05)
            else: pytest.fail("synthetic credential server did not start")
            for key, value in environment.items():
                if key != "PATH": monkeypatch.setenv(key, value)
            monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(identities / "flight-track-analyzer"))
            yield {"call": call, "process": process, "identities": identities}
        finally:
            if process.poll() is None: process.terminate()
            try: process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=5)


@pytest.fixture
def route(tmp_path):
    app = create_app(str(tmp_path / "analyses"))
    with TestClient(app) as client:
        yield app, client


def no_analysis_or_provider(app, monkeypatch):
    def refuse(*args, **kwargs): pytest.fail("refused request reached analysis/provider effects")
    monkeypatch.setattr(app.state.store, "get", refuse)
    monkeypatch.setattr(app.state.store, "list", refuse)
    monkeypatch.setattr(llm.httpx, "post", refuse)


def all_routes(client, expected):
    assert client.get("/api/capabilities").status_code == expected
    assert client.post("/api/flights/absent/debrief", json={}).status_code == expected
    assert client.post("/api/ask", json={"question": "synthetic question"}).status_code == expected


@pytest.mark.parametrize("provider,key", [("anthropic", "ANTHROPIC_API_KEY"), ("openai-compatible", "KMLAB_LLM_API_KEY")])
def test_native_rotation_snapshot_and_digest(hub, route, monkeypatch, provider, key):
    app, client = route
    monkeypatch.setenv(key, "legacy-fixture-key")
    monkeypatch.setenv("KMLAB_LLM_MODEL", "captured-model")
    if provider == "openai-compatible": monkeypatch.setenv("KMLAB_LLM_BASE_URL", "https://provider.invalid/v1/")
    hub["call"]("put", key, "central-fixture-a")
    data = foreflight_kml(Sim(seed=1, gps_alt=1.5).run_standard())
    uploaded = client.post("/api/flights", data={"aircraft": "E2E"}, files={"files": ("fixture.kml", data, "text/xml")})
    fid = uploaded.json()["results"][0]["id"]
    seen = []
    def wire(request):
        body = json.loads(request.content)
        seen.append((request, body))
        expected = "central-fixture-a" if len(seen) == 1 else "central-fixture-b"
        assert request.headers.get("x-api-key" if provider == "anthropic" else "authorization") == (expected if provider == "anthropic" else "Bearer " + expected)
        assert body["model"] == ("captured-model" if len(seen) == 1 else "next-model")
        prompt = next(message["content"] for message in body["messages"] if message["role"] == "user")
        marker = "\n\nDIGEST:" if "\n\nDIGEST:" in prompt else "\n\nDIGESTS:"
        digest = json.loads(prompt.split(marker, 1)[1])
        def check_privacy(value):
            if isinstance(value, dict):
                assert not {"lat", "lon", "series", "coordinates", "timestamps"}.intersection(value)
                for item in value.values(): check_privacy(item)
            elif isinstance(value, list):
                for item in value: check_privacy(item)
        check_privacy(digest)
        # Mutate while the provider is responding: returned metadata must stay captured.
        monkeypatch.setenv("KMLAB_LLM_MODEL", "next-model")
        hub["call"]("put", key, "central-fixture-b")
        response = {"content": [{"text": "fixture reply"}]} if provider == "anthropic" else {"choices": [{"message": {"content": "fixture reply"}}]}
        return httpx.Response(200, json=response)
    with httpx.Client(transport=httpx.MockTransport(wire), trust_env=False) as provider_client:
        monkeypatch.setattr(llm.httpx, "post", provider_client.post)
        assert client.get("/api/capabilities").json() == {"llm": True, "provider": provider, "model": "captured-model"}
        first = client.post(f"/api/flights/{fid}/debrief", json={})
        assert first.json() == {"text": "fixture reply", "model": "captured-model"}
        second = client.post("/api/ask", json={"question": "synthetic pattern question", "flight_ids": [fid]})
        assert second.json() == {"text": "fixture reply", "model": "next-model"}
    assert len(seen) == 2


@pytest.mark.parametrize("value", [None, "", " ", "bad\nheader", "nonascii-\u00e9", "x" * 16385, {"invalid": True}])
def test_managed_refusal_precedes_analysis_and_no_provider_failover(hub, route, monkeypatch, value):
    app, client = route
    monkeypatch.setenv("KMLAB_LLM_BASE_URL", "https://provider.invalid/v1")
    monkeypatch.setenv("KMLAB_LLM_API_KEY", "legacy-fixture")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "other-provider-fixture")
    # The real store bounds values first; oversized response is tested separately below.
    if isinstance(value, str) and len(value) > 16384:
        with pytest.raises(llm.LlmCredentialUnavailable):
            monkeypatch.setattr(llm.CredentialStoreClient, "get", lambda self, key: {"found": True, "revision": 2, "value": value})
            llm.config()
        return
    hub["call"]("put", "KMLAB_LLM_API_KEY", "initial-fixture" if value is None else value)
    if value is None: hub["call"]("delete", "KMLAB_LLM_API_KEY")
    no_analysis_or_provider(app, monkeypatch)
    for method, path, body in [("GET", "/api/capabilities", None), ("POST", "/api/flights/absent/debrief", {}), ("POST", "/api/ask", {"question": "fixture"})]:
        response = client.request(method, path, json=body)
        assert response.status_code == 503 and response.json() == REFUSAL


def test_native_outage_and_wrong_identity_refuse(hub, route, monkeypatch):
    app, client = route; no_analysis_or_provider(app, monkeypatch)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "legacy-fixture")
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(hub["identities"] / "weather-briefing"))
    all_routes(client, 503)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(hub["identities"] / "flight-track-analyzer"))
    hub["process"].terminate(); hub["process"].wait(timeout=5)
    all_routes(client, 503)


@pytest.mark.parametrize("client_path", ["", "/nonexistent/analyzer-fixture-client"])
def test_explicit_invalid_enrollment_never_falls_back(route, monkeypatch, client_path):
    app, client = route; no_analysis_or_provider(app, monkeypatch)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", client_path)
    monkeypatch.setenv("ANTHROPIC_API_KEY", "legacy-fixture")
    all_routes(client, 503)


def test_never_managed_and_unenrolled_compatibility(hub, monkeypatch):
    monkeypatch.setenv("KMLAB_LLM_BASE_URL", "https://provider.invalid/v1")
    assert llm.config()["key"] == ""  # Explicitly configured, never-managed keyless endpoint.
    monkeypatch.setenv("KMLAB_LLM_API_KEY", "legacy-fixture")
    assert llm.config()["key"] == "legacy-fixture"
    monkeypatch.delenv("KMLAB_LLM_BASE_URL"); monkeypatch.setenv("ANTHROPIC_API_KEY", "anthropic-fixture")
    assert llm.config()["key"] == "anthropic-fixture"
    monkeypatch.delenv("AVIATION_CREDENTIAL_CLIENT")
    assert llm.config()["key"] == "anthropic-fixture"


def test_explicit_off_and_verified_isolation_do_not_access_normal_credentials(route, monkeypatch):
    app, client = route; no_analysis_or_provider(app, monkeypatch)
    def no_credentials(*args, **kwargs): pytest.fail("disabled/isolated work read normal credentials")
    monkeypatch.setattr(llm.CredentialStoreClient, "get", no_credentials)
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", "/not-used")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "not-used")
    monkeypatch.setenv("KMLAB_LLM_DISABLE", "1")
    assert client.get("/api/capabilities").json() == {"llm": False, "provider": None, "model": None}
    assert client.post("/api/ask", json={"question": "fixture"}).status_code == 404
    monkeypatch.delenv("KMLAB_LLM_DISABLE")
    secret = "synthetic-analyzer-e2e-secret-over-thirty-two-bytes"
    monkeypatch.setenv("AVIATION_E2E_SECRET", secret)
    run = "e2e_" + "d" * 32
    headers = sign_e2e_headers("flight-track-analyzer", run, secret, int(time.time() * 1000), 60000)
    assert client.get("/api/capabilities", headers=headers).json() == {"llm": False, "provider": None, "model": None}
    assert client.post("/api/ask", json={"question": "fixture"}, headers=headers).status_code == 404
    assert client.post("/api/flights/absent/debrief", json={}, headers=headers).status_code == 404
    assert client.get("/api/capabilities", headers={"x-aviation-test-run": run}).status_code == 403
    foreign = sign_e2e_headers("flight-planner", run, secret, int(time.time() * 1000), 60000)
    assert client.get("/api/capabilities", headers=foreign).status_code == 403


def test_openapi_declares_fixed_authority_errors(route):
    _, client = route; schema = client.get("/api/openapi.json").json()
    for path, verb in [("/api/capabilities", "get"), ("/api/flights/{fid}/debrief", "post"), ("/api/ask", "post")]:
        responses = schema["paths"][path][verb]["responses"]
        assert responses["503"]["content"]["application/json"]["schema"]["$ref"].endswith("/LlmAuthorityError")
    assert schema["components"]["schemas"]["LlmAuthorityError"]["properties"]["error"]["const"] == REFUSAL["error"]


@pytest.mark.parametrize("extra", [{"value": "contradictory-fixture"}, {"error": False},
                                   {"error": None}, {"error": ""}, {"error": 0}])
def test_malformed_helper_record_cannot_select_legacy_credentials(route, tmp_path, monkeypatch, extra):
    app, client = route; no_analysis_or_provider(app, monkeypatch)
    data = {"service": "flight-track-analyzer", "found": False, "revision": 0, **extra}
    reply = json.dumps({"schema": "aviation/credential-response@1", "data": data})
    helper = tmp_path / "malformed-client"
    helper.write_text("#!/usr/bin/env python3\nimport sys,json\nr=json.load(sys.stdin)\nassert len(sys.argv)==1 and r=={\"operation\":\"get\",\"key\":\"ANTHROPIC_API_KEY\"}\nprint(" + repr(reply) + ")\n")
    helper.chmod(0o700)
    probe = subprocess.run([str(helper)], input=json.dumps({"operation": "get", "key": "ANTHROPIC_API_KEY"}),
        text=True, capture_output=True, env={"PATH": os.environ.get("PATH", "")}, timeout=4)
    assert probe.returncode == 0 and json.loads(probe.stdout)["data"] == data
    monkeypatch.setenv("AVIATION_CREDENTIAL_CLIENT", str(helper))
    monkeypatch.setenv("ANTHROPIC_API_KEY", "stale-environment-fixture")
    for method, path, body in [("GET", "/api/capabilities", None), ("POST", "/api/flights/absent/debrief", {}), ("POST", "/api/ask", {"question": "fixture"})]:
        response = client.request(method, path, json=body)
        assert response.status_code == 503 and response.json() == REFUSAL



def test_provider_http_error_stays_fixed_without_diagnostics(route, monkeypatch):
    app, client = route
    monkeypatch.setenv("ANTHROPIC_API_KEY", "legacy-fixture")
    data = foreflight_kml(Sim(seed=1, gps_alt=1.5).run_standard())
    fid = app.state.store.ingest(data, "fixture.kml", "E2E")[0]["id"]
    def wire(request):
        return httpx.Response(502, json={"private": "untrusted-provider-diagnostic-fixture"})
    with httpx.Client(transport=httpx.MockTransport(wire), trust_env=False) as provider:
        monkeypatch.setattr(llm.httpx, "post", provider.post)
        response = client.post(f"/api/flights/{fid}/debrief", json={})
    assert response.status_code == 502
    assert response.json() == {"error": "LLM request failed (HTTPStatusError)"}
