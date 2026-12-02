"""Normal HTTP settings must never dispatch the legacy unauthenticated writer."""
import json
import subprocess

import pytest


@pytest.fixture
def production_client(monkeypatch, tmp_path):
    from app import create_app
    from config import ProductionConfig
    monkeypatch.setattr(ProductionConfig, "SQLALCHEMY_DATABASE_URI", "sqlite:///" + str(tmp_path / "production-fixture.db"))
    monkeypatch.setattr(ProductionConfig, "SECRET_KEY", "synthetic-production-session-fixture-key")
    application = create_app("production")
    assert application.config["TESTING"] is False and application.config["WTF_CSRF_ENABLED"] is True
    with application.test_client() as client:
        yield client


@pytest.mark.parametrize("content,kind", [
    (json.dumps({"service": "google-oauth", "key": "GOOGLE_CLIENT_SECRET", "value": "synthetic-private-value"}), "application/json"),
    ("{", "application/json"),
    ("null", "application/json"),
    (b"\xff\x00synthetic-private-value", "application/octet-stream"),
    ("synthetic-private-value" * 4000, "application/json"),
])
def test_normal_credential_posts_refuse_before_body_validation_or_subprocess(production_client, monkeypatch, content, kind):
    effects = []
    def forbidden(*args, **kwargs):
        effects.append((args, kwargs))
        raise AssertionError("Credential subprocess must not be dispatched")
    monkeypatch.setattr(subprocess, "run", forbidden)
    response = production_client.post("/api/settings/secrets", data=content,
                           headers={"content-type": kind, "authorization": "Bearer synthetic-unconfigured-operator"})
    assert response.status_code == 503
    assert response.get_json() == {"success": False, "error": "Settings changes are disabled"}
    assert "synthetic-private-value" not in response.get_data(as_text=True)
    assert effects == []


def test_settings_status_retains_shape_and_declares_shared_panel_read_only(production_client, monkeypatch):
    import app.routes.api_settings as settings
    services = [{"id": "google-oauth", "configured": True,
                 "fields": [{"key": "GOOGLE_CLIENT_SECRET", "configured": True}]}]
    monkeypatch.setattr(settings, "_build_services_response", lambda: services)
    monkeypatch.setenv("AVIATION_SETTINGS_TOKEN", "synthetic-unused-settings-token-32-characters")
    monkeypatch.setenv("KEYSTORE_ENCRYPTION_KEY", "synthetic-unused-key")
    response = production_client.get("/api/settings")
    assert response.status_code == 200
    assert response.get_json() == {"app_id": "flightschool", "services": services,
                               "write_access": {"enabled": False, "requires_token": False}}
