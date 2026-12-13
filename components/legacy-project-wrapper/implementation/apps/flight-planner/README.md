# flight-planner

> Part of the [Aviation Monorepo](../../README.md)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Unified VFR flight planning app with route + local planning, terrain checks, and weather.
The VFR planning form does not request instrument departure, arrival, or approach
procedures and does not fetch instrument-procedure catalogs when airports change.

**Note**: This application is now part of the Aviation monorepo. For monorepo-wide documentation, see the [root README](../../README.md).

## Features

- **Route planning** (direct or multi-leg with fuel stops)
- **Local planning** (nearby airports within a radius)
- **Terrain profile** and optional terrain clearance enforcement (Open-Meteo by default, with bounded batches of up to 50 samples per request; optional OpenTopography provider)
- **Weather**: OpenWeatherMap current conditions + METAR enrichment + Open-Meteo forecasts
- **Map UI**: Leaflet route display + optional OpenWeatherMap tile overlays + wind markers

## Quickstart

### Prerequisites

- Python 3
- Node 18+
- Git LFS (recommended for large `backend/data/*` caches)

### Setup

1. **Navigate to the application directory**:
   ```bash
   # From the monorepo root
   cd apps/flight-planner
   ```

### Backend

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt

# Run API
.venv/bin/python -m uvicorn backend.main:app --reload --port 8000
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` to the backend (`http://localhost:8000`) by default.

## Environment variables

Copy `.env.example` → `.env` and set any API keys you plan to use.

### Backend

- `OPENWEATHERMAP_API_KEY`: required for `GET /api/weather/{code}` and the map tile endpoints if you call OpenWeatherMap directly
- `TERRAIN_PROVIDER`: defaults to `open-meteo`; set to `opentopography` to select the optional OpenTopography provider.
- `OPENTOPOGRAPHY_API_KEY`: required only when `TERRAIN_PROVIDER=opentopography`.
- `OPENAIP_API_KEY`: server-side access to openAIP airports, airspaces, navaids, reporting points, hotspots and obstacles (CC BY-NC 4.0; attribution required)

### Frontend

- `VITE_OPENWEATHERMAP_API_KEY`: enables OpenWeatherMap tile overlays in the map UI (can be the same key as `OPENWEATHERMAP_API_KEY`)

For the combined hosted container, set both variables in its protected runtime
environment and restart the service. The backend serves `/env.js` from an explicit
allowlist with `Cache-Control: no-store`, so overlay configuration does not require
rebuilding the image. Only the explicitly set `VITE_OPENWEATHERMAP_API_KEY` is
public browser configuration; server credentials are not automatically published.

## Usage examples

Plan a route:

```bash
curl -sS -X POST http://localhost:8000/api/plan \
  -H 'Content-Type: application/json' \
  -d '{
    "mode": "route",
    "origin": "KSFO",
    "destination": "KLAX",
    "speed": 110,
    "speed_unit": "knots",
    "altitude": 5500,
    "avoid_airspaces": false,
    "avoid_terrain": false,
    "apply_wind": true
  }'
```

Find nearby airports:

```bash
curl -sS -X POST http://localhost:8000/api/plan \
  -H 'Content-Type: application/json' \
  -d '{"mode":"local","airport":"KSFO","radius_nm":25}'
```

Search airports:

```bash
curl -sS 'http://localhost:8000/api/airports/search?q=SFO&limit=10'
```

## API documentation

- Interactive OpenAPI UI: `http://localhost:8000/docs`
- Markdown reference: `docs/API.md`

## Tests

Backend:

```bash
.venv/bin/python -m pytest
```

Frontend:

```bash
cd frontend
npm run type-check
npm run lint
```

## Data files (Git LFS)

Large cache files live in `backend/data/` and are tracked via Git LFS.

To regenerate caches from the source datasets:

```bash
.venv/bin/python scripts/build_data_caches.py
```

## Docker (backend)

Build:

```bash
docker build -f backend/Dockerfile -t flight-planner-backend .
```

Run:

```bash
docker run --rm -p 8000:8000 --env-file .env flight-planner-backend
```

## Screenshots

Coming soon.

## Private aircraft manual library

Open **Aircraft library** in the navigation or `/aircraft-library`. Upload one or more
POH, AFM, PIM, maintenance or supplement PDFs, with an ICAO type and optional registrations.
The library retains original bytes, every acquisition, extracted physical/printed pages,
and extraction completeness. General references and another registration's aircraft-specific
documents remain separate in search. Metadata and associations can be corrected explicitly
without replacing originals; changes invalidate previous generated distillations.

Provision a private library access key of at least 32 characters as
`flight-planner/AIRCRAFT_LIBRARY_TOKEN` in the [Aviation credential store](../../../../../docs/architecture/credential-service.md).
The enrolled Planner resolves it for each authentication attempt. The operator uses
the existing private credential administration channel to provision or retrieve
the key. Missing, revoked or unavailable credentials make these routes unavailable.
The UI holds this key in page memory only; API clients send `Authorization: Bearer ...`.
Do not put access or provider keys in URLs. `AIRCRAFT_LIBRARY_DIR` defaults to
`/app/data/aircraft-library`; back up this whole private directory (including SQLite and
originals) consistently while stopped (or use a consistent SQLite backup), and retain the service's persistent data mount across deployments.

Text search and extractive section indexes work without a model. To enable generation, set
`AIRCRAFT_LIBRARY_LLM_BASE_URL` to an OpenAI-compatible API base,
`AIRCRAFT_LIBRARY_LLM_MODEL` to an explicit model. Keep any required
`AIRCRAFT_LIBRARY_LLM_API_KEY` and `AIRCRAFT_LIBRARY_BRAVE_SEARCH_KEY` in the
same central namespace. Providers resolve credentials for each outbound operation. `AIRCRAFT_LIBRARY_EMBEDDING_MODEL` independently enables
semantic vectors at the same endpoint. Provider keys stay server-side. Retrieved page
excerpts are sent to the configured model when requesting answers/distillations; embedding
requests send indexed passages. The service labels the configured model and validates returned
page citations, exact quotes and numeric values against quoted evidence. This validation
is not proof that a generated interpretation or aircraft applicability is correct.

Automated discovery uses `AIRCRAFT_LIBRARY_BRAVE_SEARCH_KEY`, or a SearXNG JSON
`AIRCRAFT_LIBRARY_SEARCH_URL` such as an operator-run `/search` endpoint. It runs multiple
type/model/manual queries and seeks multiple examples with per-source failures and provenance.
Without search configuration, supplied public PDF or manual-library URLs can still be acquired.
Robots restrictions, access controls and paywalls are not bypassed. Discovered examples have
unverified identity, kind, variant and applicability until reviewed; they are not silently
stamped with the requested variant/revision. Copyright/license status remains explicit and
originals stay private. Tesseract (included in the application image) and PDFium provide OCR
for scanned pages. Missing/unreadable pages and encrypted/malformed originals stay visible.

Uploads/acquisitions create persistent jobs. Use **Refresh jobs and documents** to inspect
progress; interrupted jobs can resume after their five-minute process lease expires. Individual
PDF extraction has a ten-minute deadline and Linux subprocess resource limits. Each upload is
limited to 100 MiB and 1,500 pages. Discovery batches support up to 200 examples; repeat with
more specific terms for further examples. Extraction, model and acquisition failures retain
originals and prior provenance. No extracted figure is automatically promoted to an aircraft
performance dataset or operational approval.

For asymmetric embedding providers such as NVIDIA NeMo Retriever, set
`AIRCRAFT_LIBRARY_EMBEDDING_MODE=query_passage`. Document indexing then sends
`input_type=passage`; question retrieval sends `input_type=query`. The default
`symmetric` omits this extension for OpenAI-compatible providers. Persisted vectors
are scoped to endpoint, model and mode; re-run each document's embedding job when
changing these settings or upgrading from the earlier model-name-only index.

Set `AIRCRAFT_LIBRARY_EMBEDDING_BATCH_SIZE` from 1 to 32 (default 32) when the
provider limits batching. A value of 1 still embeds every passage individually.

For models supporting `chat_template_kwargs.enable_thinking`, operators can set
`AIRCRAFT_LIBRARY_LLM_ENABLE_THINKING=true` or `false` explicitly. Leaving it unset
omits the provider-specific field. Invalid values fail configuration validation;
changing a configured mode restarts incompatible partial distillations while
preserving embedding identity. Truncated responses remain rejected and are reported
distinctly from other invalid cited-JSON responses. This setting does not change
source citation, numeric evidence or completeness checks.

## Timed route hazard assessment

Open **Route assessment** at `/route-assessment`, or use the panel below a completed
route plan. Prepare an airport route or use the displayed route, explicitly review
the assumed groundspeed/altitude/departure time, then edit every waypoint's planned
UTC arrival and altitude in feet MSL for climb/descent or timing changes. Draft
profiles use constant groundspeed and altitude; they do not model aircraft climb
performance. Assess the reviewed profile to see centerline/proximity encounters,
source geometry, sampled terrain clearances and individual source coverage.

Source warnings remain beside the results: full NOTAM access is pending, TFR
geometry may be absent, schedules or altitude references may need interpretation,
and provider queries may be truncated/unavailable. No-encounter results do not
mean safe or cleared. Terrain samples do not bound intervening peaks. A local
projected corridor uses the disclosed conservative allowance; it is distinct from
centerline contact. Original source fields and timestamps remain available.

The endpoint uses existing public data providers and terrain configuration; it
does not require or provision FAA NOTAM credentials. Identical profile snapshots
are cached for 60 seconds in the bounded shared data cache, and there are two
concurrent assessment slots per process. Cached times remain original. No background
polling, persistent route storage or new private provider credentials are added.

`AIRCRAFT_LIBRARY_DISTILL_BATCH_CHARS` accepts 2000–18000 (default 18000).
Use a smaller value for limited provider contexts/token quotas. All readable
passages are still processed; changing the batch budget invalidates resumable
progress from incompatible batch identities. Partial or unresolved batches never
claim complete document distillation.

`AIRCRAFT_LIBRARY_LLM_MIN_INTERVAL_SECONDS` accepts 0–120 (default 0) to pace
chat-completion starts across the process's questions and background work. Set it
for the provider's quota alongside the batch budget; a smaller batch can reduce
token pressure. This does not change the required evidence, and rate-limited
failures still preserve resumable partial progress.

`AIRCRAFT_LIBRARY_MODEL_READ_TIMEOUT_SECONDS` accepts 10–600 (default 120) for
slow model responses. Connect/pool waits are limited to 10 seconds and writes to
30 seconds. Timeout errors identify their category and configured read limit;
changing this setting adds no HTTP retries or citation exceptions. Interactive
query embedding requests have a single ten-second HTTP transport budget and
accept up to 8 MiB of an identity-encoded response. A transport failure falls
back to full-text search. The complete question can take longer because it
also includes answer generation. Passage indexing and chat use the configured
model limit.

For a compatible provider, explicitly set
`AIRCRAFT_LIBRARY_LLM_RESPONSE_FORMAT=json_schema` to request the bounded cited-answer
schema. Unset/empty or `json_object` preserves the existing request. Schema mode
never bypasses citation/numeric checks or silently downgrades after provider rejection;
changing the schema invalidates incompatible distillation prefixes, leaving embeddings
unchanged.

Compatible providers may use `AIRCRAFT_LIBRARY_LLM_REASONING_EFFORT=none|low|high`
with `AIRCRAFT_LIBRARY_LLM_MAX_TOKENS` (512–32768, default 4096). Leave the thinking
flag unset when selecting reasoning effort. Provider token budgets can include
reasoning; exhausting that budget never admits truncated output. Explicit effort
and nondefault budget changes invalidate incompatible partial distillations.

### Cached FAA NMS NOTAMs

The `/notams` workspace and typed `/api/notams` endpoints read one shared cache,
without FAA credentials or per-browser upstream calls. `/api/notams/capabilities`
reports the selected environment; `/api/notams?airport=KPAO,KSFO` returns bounded
source previews and `/api/notams/detail?id=<source-id>` returns the full notice
and source GeoJSON. Preserve snapshot identities for pages/details; HTTP 409 means
reload. `no_reports` means no matching cached source records, not a complete route
briefing. Staging/FIT data may contain test notices; source status, missing fields,
schedules, permanence and age remain visible. Text severity hints are advisory.

The separate worker runs `python -m app.services.nms_worker` with explicit
`FAA_NMS_ENVIRONMENT`, `FAA_NMS_CLIENT_ID` and `FAA_NMS_CLIENT_SECRET` in its private
environment/keystore. `--once` performs at most one cadence-reserved operation.
Set `FAA_NMS_CACHE_DIR` to the shared persistent directory. The web process needs
only the environment selection and cache path and supports a read-only mount;
it must not receive FAA credentials. The worker owns schema/ingestion writes.
See [the NMS contract](../../../../../docs/architecture/nms-notams.md).

Build the frontend and run its committed browser acceptance against an actual
configured cache using `pnpm --filter flight-planner-frontend run test:notams
<application-origin> <absolute-evidence-directory>` from the implementation root.
It verifies desktop/mobile source reads, original GeoJSON download, visible
non-production status, source invalidation, local input errors, qualified empty
results, accessibility structure and document overflow. It intercepts no provider
responses and needs no FAA credential. Browser dependencies must already exist.

## FAA charts and navigation cycles

Open **Charts / Navigation** at `/charts`. Search terminal charts by their published
ICAO/FAA airport identifier, or choose VFR/IFR and search chart names. Editions retain
UTC effective/end instants, source links, original SHA-256 and acquisition history.
Edition dates and catalog verification are displayed separately. A chart is current
only when its edition is effective and a successful catalog check is at most 24 hours
old. Failed or stale checks remain visible without removing cached originals.
PDF previews include paging/zoom; GeoTIFFs use their declared projection for map tiles.
Only the main chart body inside the FAA neatline is accurately georeferenced.

An operator first refreshes FAA catalogs and downloads selected originals. Enter
the central `AVIATION_CHARTS_TOKEN` in the management panel. If the chart token
has never been managed, the panel also accepts `AIRCRAFT_LIBRARY_TOKEN`. Revoking
the chart token blocks that alias too. It stays in page memory and mutation headers.
No periodic source polling runs on startup. Public readers can browse the synchronized
catalog and cached government reference files without the management credential.

`AVIATION_CHARTS_DIR` defaults to `/app/data/charts`. Back up the complete directory,
including `charts.sqlite3` and immutable `objects`, using a consistent SQLite backup
or stopping the service first. Schema version 1 is checked on startup. Restore the
whole directory at a compatible version for rollback. `AVIATION_CHARTS_CACHE_BYTES`
defaults to 4 GiB; writes preserve 2 GiB of free disk. Failed updates retain old copies.
An offline manifest pins member hashes across source updates; verify those hashes.

Current navigation browsing ingests real FAA CIFP ARINC 424-18 distributions; the
distribution readme determines cycle identity, since individual records retain older
amendment dates. The shared SDK owns catalog queries and freshness. Raw special legs,
continuations and constraints remain available; common legs are an incomplete reference,
not a flyable guidance model. The legacy procedure endpoint no longer defaults to samples.

## Local cockpit receiver bridge

The operator-run bridge accepts source-filtered GDL90 UDP and exposes typed,
authenticated status, telemetry and listener controls. It starts no UDP socket
when imported or during ordinary planner startup. Use the planner Python
environment with its declared dependencies. From the retained implementation root:

```bash
export AVIATION_COCKPIT_TOKEN="$(python -c 'import secrets; print(secrets.token_urlsafe(32))')"
PYTHONPATH=packages/g1000-avionics-sdk/python:packages/shared-sdk/python:apps/flight-planner/backend \
  python -m app.cockpit_bridge --source 192.168.10.1 \
  --allow-origin https://flight-planner.jordanhubbard.net
```

The receiver IP above is an example: configure the actual sender address or CIDR
with repeatable `--source` arguments. UDP binds to `0.0.0.0:4000`, while HTTP binds
to `127.0.0.1:18190` by default. `--udp-bind`, `--udp-port`, `--http-bind` and
`--http-port` change those addresses. Non-loopback browser access needs an
explicit reachable binding, trusted TLS via `--tls-cert`/`--tls-key`, and the exact
browser origin in `--allow-origin`. A desktop browser may also require TLS for
its local connection. Keep the token in environment/page memory, outside URLs,
command-line arguments and persistent browser storage.

Authenticated `POST /api/cockpit/start` explicitly opens the configured UDP
listener; `POST /api/cockpit/stop` releases it. CLI `--start` explicitly requests
start on launch. `GET /api/cockpit/status` and `/api/cockpit/state` require the same
bearer token. OpenAPI is at `/api/openapi.json`. A listening socket and a recent
receiver report are separate states; GPS requires fresh source-specific validity.
Traffic/ownship ages, unknown values, saturation bounds and pressure/geometric
altitude references remain visible. Weather decoding is currently unavailable;
capabilities expose that limitation rather than labelling raw bytes as weather.
No compatibility with a physical receiver is established by loopback tests.

Report ages include observed suspend gaps and never decrease after a clock
correction. Only newly received reports can restore freshness. Clock disagreements
over one second increment the `clock_discontinuities` diagnostic counter.

Optional local HTTP/MCP access reuses the Meta gateway engine:

```bash
node apps/meta-app/cockpit-gateway.mjs
```

It binds `127.0.0.1:18191`, publishes only the cockpit service at
`/api/v1/cockpit`, and exposes `/mcp`, `v1.cockpit.request`,
`v1.cockpit.describe` and `aviation://v1/cockpit/openapi`. Callers pass bridge
credentials explicitly in service request headers; the gateway does not store
them. `AVIATION_COCKPIT_BRIDGE_ORIGIN`, `AVIATION_COCKPIT_GATEWAY_BIND` and
`AVIATION_COCKPIT_GATEWAY_PORT` configure this explicitly launched profile.
The normal hosted gateway keeps its existing service list.

## Offline flight packages

Open **Offline packages**, or use **Prepare offline flight package** on a planned
route. Select airport codes or an existing saved route, and choose already acquired
chart members. Prepare the package to review its exact byte count, selected PDF
pages and raster bounds/zoom before downloading. Charts must be acquired through
the existing chart operator flow first; package preparation cannot use private
library documents or bypass chart acquisition.

An explicitly selected saved plan retains all serialized flight data, metadata and
authored notes in the private manifest/browser package. Those bytes never enter
the public chart object store.

Downloaded packages stay in IndexedDB in that browser. Installation verifies every
asset before publishing a complete package record, and opening verifies retained
bytes again. The production build includes a hash-inventoried service worker for
reopening `/offline` after a browser restart without a connection. API responses,
credentials and private aircraft documents are excluded from the shell cache.
HTTPS or localhost, IndexedDB, Web Crypto, service workers and browser writer locks
are required. Development-mode Vite does not generate the production shell.

PDF originals and selected page images remain available; GeoTIFF packages include
the original and their declared tiles. Requested bounds and actual tile-grid
extent are separate. Tiles outside the declared zoom/coverage are unavailable.
Station METARs/TAFs retain original text, observation/issue/validity times, provider
retrieval times, missing-report and partial-coverage states. Airport references
retain the suite catalog snapshot with explicitly unknown source revision.
Opening offline does not refresh any source or establish current chart/weather
coverage. Stale/expired/future and unverified source states remain visible.

Limits are 128 MiB per package, 512 MiB/32 complete packages per browser, four chart
members, 128 PDF previews and 512 raster tiles. The browser reports storage estimates
and download progress; cancellation, interrupted installs and failed integrity/quota
checks cannot publish a partial package. A refreshed revision keeps selected chart
editions and creates a new package ID; select replacement members to change editions.
The old package remains until explicitly deleted. Browser data clearing or eviction
can remove saved material, so verify it before relying on it disconnected.

`POST /api/offline/prepare` exposes the typed manifest over native HTTP and the
normal planning gateway/MCP discovery. Rendered PNG transfer uses
`GET /api/offline/assets/{sha256}`; original members keep their hash-pinned chart
URLs. PNG content hashes identify PNG bytes, with original-source identity retained
separately. Provider URLs and retrieval times remain bound to the matching
acquisition receipt even after a forced refresh changes the current original.
Inline route/airport/weather snapshots are returned privately and never
written into the public chart object store. The object store's existing disk quota
and reserve apply to derived chart bytes as well as originals.

Repeatable browser acceptance lives in `frontend/e2e/offline-acceptance.mjs` and
`offline-failures.mjs`. Use an isolated running production build with the FAA KSFO
airport diagram and San Francisco TAC already acquired. From `frontend`, run:

```bash
AVIATION_OFFLINE_BASE_URL=http://127.0.0.1:8769 npm run test:offline
```

The runner prints its evidence directory and writes screenshots, accessible page
structure, source manifests and desktop/mobile restart results. It creates new,
isolated browser profiles and retains them for diagnosis. It never files or saves
a flight plan. For controlled corruption/quota/cancellation/concurrency tests,
reuse its `desktop-manifest.json`:

```bash
AVIATION_OFFLINE_BASE_URL=http://127.0.0.1:8769 \
AVIATION_OFFLINE_FIXTURE_MANIFEST=/path/to/evidence/desktop-manifest.json \
  npm run test:offline-failures
```

Set `AVIATION_OFFLINE_EVIDENCE_DIR` to choose the retained output location. These
runners require the installed Playwright Chromium build; they do not install or
launch a system browser. Source acquisition/availability and controlled failure
injection are recorded as separate evidence, and neither proves receiver hardware.

The **Cockpit receiver** page connects explicitly to the operator-run bridge.
Opening the page makes no receiver requests. Enter the bridge origin and operator
token, then connect for one snapshot; monitoring every two seconds is opt-in.
Start/stop controls use the listener's existing source restrictions. Disconnecting
clears page credentials and telemetry. Reports keep separate sources, receipt age,
ownship GPS validity, pressure altitude and geometric datum; a failed refresh or
aging snapshot is shown as last known. Tokens and receiver telemetry are excluded
from persistent browser storage and general AI explanations. Receiver weather
products and actual hardware qualification remain incomplete.

`npm run test:cockpit` is a desktop/mobile native-bridge acceptance runner. Set
`AVIATION_COCKPIT_BASE_URL` to the served frontend, `AVIATION_COCKPIT_BRIDGE_URL`
to a fresh isolated IPv4 loopback bridge and `AVIATION_COCKPIT_TOKEN` to its operator
credential; optionally set `AVIATION_COCKPIT_EVIDENCE_DIR`. The bridge must allow
that frontend origin and use UDP bind/source `127.0.0.1`; start with no UDP listener.
The runner refuses an already running/populated bridge, explicitly controls its
listener and sends conformance packets from two local UDP sources. It verifies
GPS/datum/source separation, stale states, opt-in polling, private disconnection,
layout and browser errors. This is software integration evidence, not receiver
hardware evidence. Use an installed managed Chromium through Playwright.

## Source-reviewed aircraft performance API

The private `/api/aircraft-performance` API uses the aircraft-library operator token.
Datasets pin an original document hash, original-page quotations, exact source
variant/revision/configuration and type/tail associations. Upload transcriptions
with `POST /datasets`, then review separately through `POST /datasets/{id}/review`
with the expected content hash and explicit source/applicability attestation.
`GET /datasets?icao=...` returns bounded summaries; `GET /datasets/{id}` retains the
complete source table. Retirement is permanent for that content identity; create
and review a new content revision to replace it.

`POST /datasets/{id}/calculate` requires every declared condition. Unreviewed,
retired, corrupted or stale-source data cannot be calculated. Interpolation needs
separate reviewed axes/source evidence; otherwise only exact source coordinates
are accepted. No extrapolation, implicit weight/temperature/configuration change
or nearest-value substitution occurs. Atmosphere uses either absolute Celsius or
an explicit ISA deviation. Wind uses positive headwind and negative tailwind.
Percent corrections identify their own-metric basis; uncovered changes fail.
Combining corrections requires original-page evidence and an explicit order.
Other-metric/additive corrections are not yet represented and must not be
approximated as total-distance multipliers. Reviewed data and every numerical
result remain research references, not dispatch or current-aircraft approval.
Provider/LLM availability is not required for these calculations.

This API is an implementation checkpoint for #494. Planner, Preflight Check and
Analyzer UI/application handoffs, linked-basis/additive correction rules, broader
original-manual examples, actual MCP parity, reviewed deployment and hosted
acceptance remain unfinished. The legacy caller-supplied table endpoint retains
its existing PA/OAT bounds, minimum rectangular grid and no-extrapolation behavior.

### Installed equipment

In **Aircraft document library**, open the library with your existing access key,
enter the aircraft registration and select **Load equipment**. Add columns, add
or edit equipment rows, and select **Save inventory** to commit that revision.

For an existing XLSX list, convert it offline with `uv run --with openpyxl python
scripts/equipment_inventory_import.py WORKBOOK REGISTRATION --sheet SHEET
--registration-cell CELL --header-row ROW` from the Flight Planner directory.
Add `--description-cell CELL` to retain the workbook's aircraft description,
or `--expected-revision REVISION` when preparing a deliberate replacement.
Send the resulting JSON securely to the equipment PUT documented in Flight
Planner's OpenAPI. The importer only prepares JSON and makes no API calls.
