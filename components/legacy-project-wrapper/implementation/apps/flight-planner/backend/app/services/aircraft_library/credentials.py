"""Operation-time Aircraft Library credentials from the Aviation store."""

import os

from aviation.credentials import CredentialError, CredentialStoreClient

LIBRARY_TOKEN = "AIRCRAFT_LIBRARY_TOKEN"
CHART_TOKEN = "AVIATION_CHARTS_TOKEN"
MODEL_KEY = "AIRCRAFT_LIBRARY_LLM_API_KEY"
SEARCH_KEY = "AIRCRAFT_LIBRARY_BRAVE_SEARCH_KEY"
SERVICE = "flight-planner"


def current_secret(*keys):
    if "AVIATION_E2E_RUN_ID" in os.environ:
        raise CredentialError("Normal library credentials are unavailable in an isolated run")
    if os.environ.get("AVIATION_APP_ID", SERVICE) != SERVICE:
        raise CredentialError("Invalid Aircraft Library credential identity")
    if "AVIATION_CREDENTIAL_CLIENT" not in os.environ:
        return None
    record = CredentialStoreClient(expected_service=SERVICE).resolve(keys)
    if record["revision"] == 0:
        return None
    value = record.get("value")
    if not record["found"] or not isinstance(value, str) or not value or any(
        not 33 <= ord(character) <= 126 for character in value
    ):
        raise CredentialError("Aircraft Library credential is unavailable")
    return value


def operator_token(*keys):
    try:
        value = current_secret(*keys)
    except (CredentialError, OSError):
        return None
    return value if value is not None and len(value) >= 32 else None
