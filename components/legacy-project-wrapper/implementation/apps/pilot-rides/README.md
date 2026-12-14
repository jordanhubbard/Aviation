# Pilot Ride Requests

A small, dependency-free service and browser UI for **volunteer pilot help**. It is
not a charter or commercial service. A pilot who must drop off or collect an aircraft
(maintenance, ferry, repositioning, other aircraft chores) asks a fellow pilot to
volunteer their time and/or aircraft.

## What a request records

- Requester name and contact (contact is private; see below).
- Purpose, origin and destination airports, earliest and optional latest date.
- **The aircraft being flown: type and tail number (both required).**
- **Whether the volunteer should expect to fly that aircraft** (`volunteerFliesAircraft`, required boolean).
- **Whether the requester pays gas and other expenses** (`paysExpenses`, a checkbox in the UI).
- Free-text notes.

A volunteer's offer states whether they **provide their own aircraft**; if so the
**type and tail number are required** (`ownAircraft`).

## Privacy and access

No accounts. Creating a request returns a one-time `manageToken`; creating an offer
returns an `offerToken`. Only SHA-256 hashes are stored. The public list never shows
contact details. The requester sees each volunteer's contact on the manage view; a
volunteer sees the requester's contact only once their offer is accepted. The UI keeps
the tokens in this browser's `localStorage`.

## API

The direct service publishes its [OpenAPI contract](openapi.json) at
`GET /api/openapi.json`.

| Method and path | Auth | Purpose |
| --- | --- | --- |
| `GET /api/health` | none | liveness and revision |
| `GET /api/options` | none | purposes and field limits |
| `GET /api/requests?status=open\|matched\|completed\|cancelled\|all&airport=KPAO` | none | public list |
| `POST /api/requests` | none | create; returns `manageToken` |
| `GET /api/requests/{id}` | none | public view |
| `GET /api/requests/{id}/manage` | manage token | requester view with offers and contacts |
| `POST /api/requests/{id}/offers` | none | volunteer; returns `offerToken` |
| `POST /api/requests/{id}/accept` `{offerId}` | manage token | match; other pending offers are declined |
| `POST /api/requests/{id}/complete` / `cancel` | manage token | close the request |
| `GET /api/offers/{id}` | offer token | offer state; requester contact once accepted |
| `DELETE /api/offers/{id}` | offer token | withdraw a not-yet-accepted offer |

Bodies are JSON only, at most 16 KiB. Writes are limited to 30 per minute per client
address. Validation failures return `422 {"error":"validation_failed","fields":{...}}`.

## Running

```sh
make test   # node --test
make run    # PORT=8080 RIDES_DATA_FILE=./rides.json
```

State is one JSON file (`RIDES_DATA_FILE`); unset keeps it in memory. Mutations
are checked against the last committed state. File-backed writes become visible
after atomic replacement succeeds. A failed write leaves the previous state
available and returns the documented internal error. The image mounts `/data`. The service is deployed as `pilot-rides` on
loopback port 18780 (`deploy/apps.json`) at `pilot-rides.jordanhubbard.net`, and is
registered with Meta App as namespace `rides`: HTTP `/api/v1/rides/*`, MCP tools
`v1.rides.request` and `v1.rides.describe`, and resource `aviation://v1/rides/openapi`.
The direct origin keeps the same contract. The process binds all container
interfaces; the Caddy site forwards the public host to Meta App.
