# Aviation SDK - Python Package

Python package providing shared utilities and services for aviation applications.

## Features

### Decision explanations

`aviation.explanation` supplies thin FastAPI and Flask bindings to the shared
`@aviation/ai-explainer` broker. Each application runs one broker beside its worker
pool using the SDK supervisor; Python workers share queued requests, callbacks and
result ownership through its loopback HTTP API. Provider behavior and browser UI
remain in the common SDK. See the [explanation package](../../ai-explainer/README.md)
for configuration, launch and isolated-test instructions. Install the application's
chosen web framework separately; these bindings import it only when used. For the
repository's qualified FastAPI environment, use the shared compatibility declaration
(from the implementation root):

```bash
python -m pip install -c deploy/python-web-constraints.txt -e packages/shared-sdk/python fastapi
```

The constraint does not install FastAPI into the SDK core or change application
framework pins. It is repository installation policy; ordinary request, authorization,
error, WebSocket and cleanup tests remain required.

### Google Calendar Integration

Full OAuth2 and Calendar API integration matching the TypeScript implementation.

**See:** [aviation/integrations/google/README.md](aviation/integrations/google/README.md)

### Weather Services

Weather data services (coming from TypeScript port).

### Logbook validation

`aviation.logbook` provides the Python realization of the Component-owned common
logbook duration contract, including PIC/dual/solo overlap and structured consistency
issues. It shares acceptance vectors with the TypeScript SDK.

```python
from aviation.logbook import LogbookTimeInput, validate_logbook_time

result = validate_logbook_time(LogbookTimeInput(
    total_time=0.8,
    pic_time=0.8,
    solo_time=0.8,
    day_time=0.8,
    pilot_role="PIC",
))
assert result.valid
```

### NOTAM record semantics

`aviation.notam` provides the Python realization of the Component-owned common
NOTAM contract. It normalizes provider records, classifies severity/category,
checks inclusive effective windows, filters route-relevant records, sorts stably,
and formats a conservative abbreviation set using the same acceptance vectors as
the TypeScript SDK.

```python
from aviation.notam import normalize_notam_record

notam = normalize_notam_record({
    "id": "6/1234",
    "location": "KSFO",
    "effectiveStart": "2026-10-31T10:00:00Z",
    "effectiveEnd": "2026-10-31T14:00:00Z",
    "text": "RWY 10L CLSD",
})
assert notam.severity == "critical"
```

Provider transport/authentication and application presentation remain outside this
module.

### GitHub issue reporting

`aviation.github_issues.GitHubIssueCreator` uses GitHub's title/body API and returns
`issue_number` and `issue_url`. Configure a server-side `GITHUB_ISSUES_TOKEN` and
`GITHUB_ISSUES_AUTOREPORT=1`; the default repository is `jordanhubbard/Aviation`.
Reporting remains off in CI/tests unless a private provider is explicitly selected
with `GITHUB_ISSUES_AUTOREPORT_FORCE=1`. Duplicate reports are suppressed, failed
requests can be retried, and filing is bounded to five attempts per hour.

## Airport data in Python packages

Wheels built from the full SDK and from its source distribution include the
[shared airport snapshot and provenance](../data/README.md). Default lookup uses
that snapshot from any working directory. Pass a dataset path to
`AirportDatabase` or set `AVIATION_AIRPORTS_DATA` to select another file.

Application images that build from the Python sources alone can continue to
supply their dataset separately. The SDK CI checks the installed wheel from a
working directory outside the checkout.

## Installation

### Development Installation

```bash
cd packages/shared-sdk/python
pip install -e .
```

### Production Installation

```bash
pip install aviation-sdk
```

## Quick Start

### Google Calendar

```python
from aviation.integrations.google import (
    GoogleCalendarAuth,
    GoogleCalendarClient,
    GoogleOAuthConfig,
    CalendarEvent,
    CalendarDateTime,
)

# Configure OAuth
config = GoogleOAuthConfig(
    client_id='your-client-id',
    client_secret='your-client-secret',
    redirect_uri='http://localhost:5000/callback',
)

# Initialize auth
auth = GoogleCalendarAuth(config)

# Get authorization URL
auth_url = auth.get_authorization_url(state='csrf-token')

# Handle callback
credentials = auth.handle_callback(code)

# Create calendar client
client = GoogleCalendarClient(auth, credentials)

# Create event
event = CalendarEvent(
    summary='Flight Training',
    start=CalendarDateTime(dateTime='2026-01-15T10:00:00Z'),
    end=CalendarDateTime(dateTime='2026-01-15T11:00:00Z'),
)

created_event = client.create_event(event)
```

## Documentation

- [Google Calendar Integration](aviation/integrations/google/README.md)

## TypeScript Equivalent

This Python package mirrors the TypeScript SDK at `packages/shared-sdk/src/`.

## License

MIT
