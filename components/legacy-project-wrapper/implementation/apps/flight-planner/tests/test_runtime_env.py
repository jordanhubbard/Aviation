import json

from fastapi.testclient import TestClient

import app as application
from app.config import settings


def environment_payload(response):
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/javascript")
    assert response.headers["cache-control"] == "no-store"
    return json.loads(response.text.removeprefix("window.__ENV__ = ").removesuffix(";\n"))


def test_hosted_runtime_overrides_empty_static_configuration(monkeypatch, tmp_path):
    backend = tmp_path / "backend"
    static = backend / "static"
    static.mkdir(parents=True)
    (static / "index.html").write_text("<html>Planner</html>")
    (static / "env.js").write_text("window.__ENV__ = {}")
    monkeypatch.setattr(application, "__file__", str(backend / "app" / "__init__.py"))
    monkeypatch.setenv("VITE_OPENWEATHERMAP_API_KEY", "browser-weather-key")
    monkeypatch.setenv("OPENWEATHERMAP_API_KEY", "private-server-weather-key")
    monkeypatch.setenv("OPENCLAW_API_KEY", "private-chat-key")
    client = TestClient(application.create_app(settings))

    assert client.get("/").status_code == 200
    response = client.get("/env.js")
    assert environment_payload(response) == {"VITE_OPENWEATHERMAP_API_KEY": "browser-weather-key"}
    assert "private-" not in response.text


def test_server_credentials_are_not_automatically_published(monkeypatch, client):
    monkeypatch.delenv("VITE_OPENWEATHERMAP_API_KEY", raising=False)
    monkeypatch.setenv("OPENWEATHERMAP_API_KEY", "server-only-key")
    assert environment_payload(client.get("/env.js")) == {"VITE_OPENWEATHERMAP_API_KEY": ""}


def test_runtime_values_are_encoded_as_javascript_data(monkeypatch, client):
    value = 'quotes"\\\n;window.injected=true; //'
    monkeypatch.setenv("VITE_OPENWEATHERMAP_API_KEY", value)
    response = client.get("/env.js")
    assert environment_payload(response)["VITE_OPENWEATHERMAP_API_KEY"] == value
    assert len(response.text.splitlines()) == 1


def test_build_metadata_exposes_only_explicit_public_fields(monkeypatch, client):
    monkeypatch.setenv("REPO_URL", "https://github.com/example/aviation")
    monkeypatch.setenv("GIT_SHA", "public-build-revision")
    monkeypatch.setenv("OPENCLAW_API_KEY", "private-chat-key")
    assert client.get("/api/meta").json() == {
        "repo_url": "https://github.com/example/aviation",
        "revision": "public-build-revision",
    }
    monkeypatch.delenv("REPO_URL")
    monkeypatch.delenv("GIT_SHA")
    assert client.get("/api/meta").json() == {"repo_url": None, "revision": None}


def test_packaged_workspaces_support_cold_links_without_hiding_api_or_asset_errors(
    monkeypatch, tmp_path
):
    backend = tmp_path / "backend"
    static = backend / "static"
    (static / "assets").mkdir(parents=True)
    shell = "<html><body>Packaged planner shell</body></html>"
    (static / "index.html").write_text(shell)
    (static / "assets" / "probe.txt").write_text("static asset")
    monkeypatch.setattr(application, "__file__", str(backend / "app" / "__init__.py"))
    monkeypatch.delenv("AVIATION_CREDENTIAL_CLIENT", raising=False)
    with TestClient(application.create_app(settings)) as hosted:
        for path in (
            "/",
            "/weather",
            "/airports",
            "/aircraft-library",
            "/charts",
            "/notams",
            "/route-assessment",
            "/offline",
            "/cockpit",
            "/aircraft-performance",
        ):
            response = hosted.get(path)
            assert response.status_code == 200, path
            assert response.headers["content-type"].startswith("text/html"), path
            assert response.text == shell, path
        assert hosted.get("/assets/probe.txt").text == "static asset"
        for path in ("/api/not-an-endpoint", "/assets/missing.js", "/unknown-workspace"):
            response = hosted.get(path)
            assert response.status_code == 404, path
            assert response.text != shell, path
        schema = hosted.get("/api/openapi.json").json()
        assert "/offline" not in schema["paths"]
        assert "/cockpit" not in schema["paths"]
        assert "/aircraft-performance" not in schema["paths"]


def test_api_only_factory_does_not_claim_missing_frontend_artifacts(monkeypatch, tmp_path):
    monkeypatch.setattr(application, "__file__", str(tmp_path / "backend" / "app" / "__init__.py"))
    monkeypatch.delenv("AVIATION_CREDENTIAL_CLIENT", raising=False)
    with TestClient(application.create_app(settings)) as hosted:
        assert hosted.get("/api/health").status_code == 200
        assert hosted.get("/offline").status_code == 404
        assert hosted.get("/cockpit").status_code == 404
        assert hosted.get("/aircraft-performance").status_code == 404
