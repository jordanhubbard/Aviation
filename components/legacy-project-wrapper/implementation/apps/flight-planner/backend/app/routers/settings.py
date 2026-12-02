"""
Settings API router for the Flight Planner backend.

Provides read-only status for ConfigPanel. Credential changes remain disabled
until the common authenticated settings adapter is integrated.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException

from app.secrets import _secrets, KEYSTORE_AVAILABLE

router = APIRouter()

APP_ID = "flight-planner"

# ---------------------------------------------------------------------------
# Service registry — minimal inline definition for this app.
# When packages/aviation-config is available, replace this block with:
#   from aviation_config import AviationConfig, SERVICE_REGISTRY
#   _config = AviationConfig(APP_ID)
# ---------------------------------------------------------------------------

_SERVICE_DEFINITIONS: list[dict[str, Any]] = [
    {
        "id": "openweather",
        "name": "OpenWeatherMap",
        "category": "weather",
        "fields": [{"key": "OPENWEATHER_API_KEY"}],
    },
    {
        "id": "openaip",
        "name": "OpenAIP",
        "category": "aviation",
        "fields": [{"key": "OPENAIP_API_KEY"}],
    },
    {
        "id": "opentopography",
        "name": "OpenTopography",
        "category": "terrain",
        "fields": [{"key": "OPENTOPOGRAPHY_API_KEY"}],
    },
    {
        "id": "sentry",
        "name": "Sentry",
        "category": "monitoring",
        "fields": [{"key": "SENTRY_DSN"}],
    },
    {
        "id": "database",
        "name": "Database",
        "category": "infrastructure",
        "fields": [{"key": "DATABASE_URL"}],
    },
    {
        "id": "redis",
        "name": "Redis",
        "category": "infrastructure",
        "fields": [{"key": "REDIS_URL"}],
    },
]


def _is_configured(key: str) -> bool:
    """Return True if the secret key has a non-empty value."""
    if KEYSTORE_AVAILABLE and _secrets is not None:
        try:
            value = _secrets.get(key)
            return value is not None and value.strip() != ""
        except Exception:
            pass
    import os
    value = os.environ.get(key)
    return value is not None and value.strip() != ""


def _build_services_response() -> list[dict[str, Any]]:
    services = []
    for svc in _SERVICE_DEFINITIONS:
        field_statuses = [
            {"key": f["key"], "configured": _is_configured(f["key"])}
            for f in svc["fields"]
        ]
        all_configured = all(f["configured"] for f in field_statuses)
        services.append(
            {
                "id": svc["id"],
                "name": svc["name"],
                "category": svc["category"],
                "configured": all_configured,
                "fields": field_statuses,
            }
        )
    return services


@router.get("/api/settings")
def get_settings() -> dict[str, Any]:
    """Retain status compatibility and explicitly disable normal credential edits."""
    return {
        "app_id": APP_ID,
        "services": _build_services_response(),
        "write_access": {"enabled": False, "requires_token": False},
    }


@router.post("/api/settings/secrets")
def save_secret() -> None:
    """Fail before body parsing or effects; common authenticated writes are separate."""
    raise HTTPException(status_code=503, detail="Settings changes are disabled")
