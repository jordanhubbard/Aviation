"""Normal HTTP settings must never dispatch the legacy unauthenticated writer."""
import json
import subprocess

import pytest


@pytest.mark.parametrize("content,kind", [
    (json.dumps({"service": "openweather", "key": "OPENWEATHER_API_KEY", "value": "synthetic-private-value"}), "application/json"),
    ("{", "application/json"),
    ("null", "application/json"),
    (b"\xff\x00synthetic-private-value", "application/octet-stream"),
    ("synthetic-private-value" * 4000, "application/json"),
])
def test_normal_credential_posts_refuse_before_body_validation_or_subprocess(client, monkeypatch, content, kind):
    effects = []
    def forbidden(*args, **kwargs):
        effects.append((args, kwargs))
        raise AssertionError("Credential subprocess must not be dispatched")
    monkeypatch.setattr(subprocess, "run", forbidden)
    response = client.post("/api/settings/secrets", content=content,
                           headers={"content-type": kind, "authorization": "Bearer synthetic-unconfigured-operator"})
    assert response.status_code == 503
    assert response.json() == {"detail": "Settings changes are disabled"}
    assert "synthetic-private-value" not in response.text
    assert effects == []


def test_settings_status_retains_shape_and_declares_shared_panel_read_only(client, monkeypatch):
    import app.routers.settings as settings
    services = [{"id": "openweather", "configured": True,
                 "fields": [{"key": "OPENWEATHER_API_KEY", "configured": True}]}]
    monkeypatch.setattr(settings, "_build_services_response", lambda: services)
    monkeypatch.setenv("AVIATION_SETTINGS_TOKEN", "synthetic-unused-settings-token-32-characters")
    monkeypatch.setenv("KEYSTORE_ENCRYPTION_KEY", "synthetic-unused-key")
    response = client.get("/api/settings")
    assert response.status_code == 200
    assert response.json() == {"app_id": "flight-planner", "services": services,
                               "write_access": {"enabled": False, "requires_token": False}}
