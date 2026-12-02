"""
API settings routes for the FlightSchool backend.

Provides GET /api/settings and POST /api/settings/secrets endpoints
that power the ConfigPanel React component.

Note: The existing settings_bp (app/routes/settings.py) handles the
/settings/* web UI routes. This module provides the separate /api/settings*
JSON API endpoints for the ConfigPanel component.
"""

from __future__ import annotations

import os
from typing import Any

from flask import Blueprint, jsonify

api_settings_bp = Blueprint("api_settings", __name__)

APP_ID = "flightschool"

# ---------------------------------------------------------------------------
# Service registry — minimal inline definition for this app.
# When packages/aviation-config is available, replace this block with:
#   from aviation_config import AviationConfig, SERVICE_REGISTRY
#   _config = AviationConfig(APP_ID)
# ---------------------------------------------------------------------------

_SERVICE_DEFINITIONS: list[dict[str, Any]] = [
    {
        "id": "google-oauth",
        "name": "Google OAuth",
        "category": "auth",
        "fields": [
            {"key": "GOOGLE_CLIENT_ID"},
            {"key": "GOOGLE_CLIENT_SECRET"},
        ],
    },
    {
        "id": "smtp",
        "name": "SMTP / Email",
        "category": "email",
        "fields": [
            {"key": "MAIL_SERVER"},
            {"key": "MAIL_USERNAME"},
            {"key": "MAIL_PASSWORD"},
        ],
    },
    {
        "id": "database",
        "name": "Database",
        "category": "infrastructure",
        "fields": [{"key": "DATABASE_URL"}],
    },
    {
        "id": "sentry",
        "name": "Sentry",
        "category": "monitoring",
        "fields": [{"key": "SENTRY_DSN"}],
    },
]


def _provider_required() -> bool:
    return bool(os.environ.get("AVIATION_CREDENTIAL_CLIENT")) or "AVIATION_E2E_RUN_ID" in os.environ


def _load_secrets_module():
    """Refuse unavailable enrolled providers without selecting legacy values."""
    provider, available = None, False
    try:
        from app_secrets import _secrets, KEYSTORE_AVAILABLE
        provider, available = _secrets, KEYSTORE_AVAILABLE
    except Exception:
        pass
    if _provider_required() and (not available or provider is None):
        raise RuntimeError("Settings provider is unavailable")
    return provider, available


def _is_configured(key: str) -> bool:
    """Return True if the secret key has a non-empty value."""
    s, ka = _load_secrets_module()
    if ka and s is not None:
        try:
            value = s.get(key)
            return value is not None and value.strip() != ""
        except Exception:
            if _provider_required():
                raise RuntimeError("Settings provider is unavailable") from None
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


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@api_settings_bp.route("/api/settings", methods=["GET"])
def get_settings():
    """Return configuration status for all services used by this app."""
    try:
        services = _build_services_response()
    except Exception:
        return jsonify({"error": "Settings could not be loaded"}), 503
    return jsonify(
        {
            "app_id": APP_ID,
            "services": services,
            "write_access": {"enabled": False, "requires_token": False},
        }
    )


@api_settings_bp.route("/api/settings/secrets", methods=["POST"])
def save_secret():
    """Refuse before body parsing or credential effects."""
    return jsonify({"success": False, "error": "Settings changes are disabled"}), 503
