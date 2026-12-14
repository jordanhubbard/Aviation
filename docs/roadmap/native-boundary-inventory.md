# Native boundary inventory

- **Status:** partial
- **Current scope:** every retained top-level boundary is classified; regenerative replacement and wrapper retirement remain open
- **Owning queue item:** [ADOPT-002](active-work.md#adopt-002)
- **Completion / archival evidence:** pending while ADOPT-002 remains open

This is the source-evidence inventory for ADR 0002. Paths below are relative to
`components/legacy-project-wrapper/implementation` (called **R**). The retained
source remains release authority. A row being listed does not transfer it to a
native Component or prove its acceptance contract is complete.

The pre-adoption revision `f68efb8273508c74fbc3cd710e8f0ae1bc4a8d39` had
1,409 tracked files. The original first pass preserved those paths and established
the wrapper baseline. The historical promoted-contract baseline is main revision
`48eef19044ef49d4eb88bae731c2d63f2731475a`, with 20 committed parent Component
locks and 644 retained qualification checks. Its receipt identity is
`sha256:45699a54c0ce002480725333dbec74c48c029295c245e4d45037a315f3cae261`.
It maps the 12 application directories and 10 shared package directories at that revision.
The [18-Component evidence matrix](../../verification/qualifications/promoted-components-20261116.json)
binds every promoted aviation Component's lock and independent oracle bytes at that baseline to its
realization adapters. Exact-main Common Aviation SDK run
[43812548093](https://github.com/jordanhubbard/Aviation/actions/runs/43812548093)
passed TypeScript, Python, JVM and Go jobs for this baseline. This proves the retained
contracts and tested realizations at that revision; it does not establish native
regeneration or authorize retiring the wrapper.

The separately registered service-health child has a historical Standard rebuild
and two clean regenerative runs in its [native qualification record](../native-service-health-qualification.md).
The released Standard 1.5.0 planner can bind those archived providers. The
[latest review evidence](https://github.com/jordanhubbard/Aviation/issues/442#issuecomment-7680743598)
keeps corrected source admission, clean regeneration, composed packaging and
installed consumer acceptance open. The parent SDK and deployed applications
continue to use the retained compatibility exports.

The later [route-segment navigation boundary](../navigation-segment-boundary.md)
adds common segment projection and application delegation. Its own source/lock and
acceptance evidence must qualify that increment; the earlier matrix does not qualify
new operations automatically. The full duplication inventory remains open.

## Application boundaries

The inventory below was checked against main at
[`805f4017`](https://github.com/jordanhubbard/Aviation/commit/805f4017496535f9787ee21f3106ba48b997fd8e).
Each row identifies a retained application and a source path that uses shared code.
Public contracts, storage, target variance, and acceptance require their own
review before source promotion.

| Boundary and owner | Common SDK / Component consumption evidence | Application-unique responsibility retained | Test evidence |
| --- | --- | --- | --- |
| Accident Tracker — `apps/aviation-accident-tracker` | [`airportLookup.ts`](../../components/legacy-project-wrapper/implementation/apps/aviation-accident-tracker/backend/src/geo/airportLookup.ts) consumes `aviation.airports` and `aviation.navigation`; `backend/src/e2e/manager.ts` consumes `aviation.testing.e2e` | feed ingestion, accident classification, repository schema, scheduler, export, GraphQL/REST, and map presentation | backend and frontend test trees, including E2E isolation |
| Aviation Chat — `apps/aviation-chat` | [`index.ts`](../../components/legacy-project-wrapper/implementation/apps/aviation-chat/src/index.ts) consumes shared health, the OpenClaw client and E2E helpers | chat/OpenClaw composition, conversation policy, and HTTP surface | production build plus retained lifecycle |
| Aviation Missions — `apps/aviation-missions-app` | [`credentials.clj`](../../components/legacy-project-wrapper/implementation/apps/aviation-missions-app/backend/src/aviation_missions/credentials.clj) uses the shared JVM credential binding supplied by the application’s Leiningen source path | Clojure mission catalog CRUD, submissions, moderation, ratings, completion records, authentication, and presentation | `backend/test/aviation_missions/`; mission workflows and credentialed administrator access |
| Flight Planner — `apps/flight-planner` | [`navmath.py`](../../components/legacy-project-wrapper/implementation/apps/flight-planner/backend/app/navmath.py) and [`geo.ts`](../../components/legacy-project-wrapper/implementation/apps/flight-planner/frontend/src/utils/geo.ts) delegate navigation. Other adapters use shared aircraft, airports, alerts, avionics, flight dynamics, nav-data, service health, E2E and weather | route choice, planning floors, HTTP schemas, streaming, persistence, scenario orchestration, and UI | backend, root integration, and frontend tests plus production build |
| Flight Track Analyzer — `apps/flight-track-analyzer` | [`track.py`](../../components/legacy-project-wrapper/implementation/apps/flight-track-analyzer/app/flightlab/track.py) uses shared navigation and flight dynamics. Other paths consume SDK airport data and E2E helpers | measured-track inference, sorted greedy heading clustering and confidence thresholds, signal processing, KD-tree search, POH interpolation, reports, and storage | `app/tests/`, including SDK-wiring, wind-heading clustering and isolation tests |
| Flight Tracker — `apps/flight-tracker` | [`index.ts`](../../components/legacy-project-wrapper/implementation/apps/flight-tracker/src/index.ts) and [`service.ts`](../../components/legacy-project-wrapper/implementation/apps/flight-tracker/src/service.ts) consume shared service health, credentials, lifecycle, navigation and weather | live tracking ingestion, WebSocket/API orchestration, tracked-flight state, and presentation | `tests/service.test.ts` and production build |
| ForeFlight Dashboard — `apps/foreflight-dashboard` | [`models.py`](../../components/legacy-project-wrapper/implementation/apps/foreflight-dashboard/src/core/models.py) delegates logbook time validation. Aircraft type-designator matching uses `aviation.aircraft` | provider CSV repair, registration/route heuristics, certificate advice, accounts, persistence, and dashboard presentation | `tests/`, including structural SDK-boundary checks |
| G1000 Simulator — `apps/g1000-simulator` | [`routing.py`](../../components/legacy-project-wrapper/implementation/apps/g1000-simulator/backend/app/services/routing.py) delegates distance and initial bearing. The retained simulator also consumes aircraft, airports, alerts, avionics, flight dynamics, nav-data, service health and shared UI | simulator stepping, telemetry/session state, transports, capture thresholds, tuning, annunciation, gauge/page composition, and physical-I/O boundary | root, backend, frontend, protocol, rendering, and SDK-wiring tests |
| Meta App — `apps/meta-app` | [`App.tsx`](../../components/legacy-project-wrapper/implementation/apps/meta-app/src/App.tsx) imports the shared UI framework and explanation context | application catalog, URLs, launcher composition, feedback integration, and styling | gateway HTTP and MCP tests, frontend checks, and production build |
| Pilot Ride Requests — `apps/pilot-rides` | The [`Dockerfile`](../../components/legacy-project-wrapper/implementation/apps/pilot-rides/Dockerfile) launches the shared AI Explainer broker. Meta App publishes the app-owned rides contract through the common edge gateway | ride board, request/offer lifecycle, capability-key authorization, contact projections and file-backed state | `apps/pilot-rides/server.test.mjs` and [isolated HTTP/MCP evidence](https://github.com/jordanhubbard/Aviation/issues/892#issuecomment-7679643372) |
| Preflight Check — `apps/preflight-check` | [`calculations.js`](../../components/legacy-project-wrapper/implementation/apps/preflight-check/public/calculations.js) directly re-exports built `aviation.weight-balance`; its image also ships the linked aircraft module | user-entered POH/AFM profile, browser persistence, risk checklist, and presentation | `calculations.test.mjs` exercises the built SDK realization |
| Weather Briefing — `apps/weather-briefing` | [`service.ts`](../../components/legacy-project-wrapper/implementation/apps/weather-briefing/src/service.ts) consumes shared weather, NOTAM, airports and service-lifecycle contracts | briefing composition, scheduled refresh, HTTP surface, cache cleanup timing, and presentation | `tests/service.test.ts` and production build |
| Weight & Balance — `apps/weight-balance` | [`vite.weight-balance.config.ts`](../../components/legacy-project-wrapper/implementation/apps/flight-planner/frontend/vite.weight-balance.config.ts) builds the maintained Flight Planner W&B page and its shared aircraft-library SDK client. [`server.mjs`](../../components/legacy-project-wrapper/implementation/apps/weight-balance/server.mjs) reuses Meta App’s gateway transport. Its image includes the shared explanation launcher. Flight Planner's private aircraft-library service owns the catalog, review and calculation. | independent browser entry, shell and bounded facade; memory-only caller key, upstream authorization and no local durable aircraft store | `apps/weight-balance/server.test.mjs`, `WeightBalanceApp.test.tsx`, maintained page tests, and [standalone deployment evidence](https://github.com/jordanhubbard/Aviation/issues/803) |

All thirteen retained applications have a verified source path to a shared
capability or service. Missions and Pilot Ride Requests use shared infrastructure
for credentials or explanations while retaining their own workflow rules. The
function-level duplication audit across these applications remains open under
[#442](https://github.com/jordanhubbard/Aviation/issues/442).

The standalone Weight & Balance image packages the maintained page under a
separate entry and forwards manifest-declared operations to the canonical service.
The service retains authority over record revisions, review, calculator execution
and caller authorization. The facade owns transport and presentation. See the
[catalog architecture](../architecture/aircraft-library.md#weight-and-balance-catalog)
and the [application state inventory](application-state-contracts.json).

## Shared package boundaries

Each package is a provisional Component or library contract. The package
manifest names its build and export surface; its README, where present, is the
current human description.

| Boundary and owner | Source and contract evidence | Existing test evidence |
| --- | --- | --- |
| AI Explainer — `packages/ai-explainer` | `packages/ai-explainer/package.json`; `packages/ai-explainer/README.md` | `packages/ai-explainer/tests/` |
| Aviation Config — `packages/aviation-config` | `packages/aviation-config/package.json`; `packages/aviation-config/src/` | 14 package-owned conformance tests under `packages/aviation-config/tests/`; now required by Common Aviation SDK CI |
| Flight Dynamics — `packages/flight-dynamics` | `packages/flight-dynamics/package.json`; `packages/flight-dynamics/README.md`; `packages/flight-dynamics/requirements.txt` | Component-owned conformance vectors, package physics/model tests, and retained API tests |
| G1000 Avionics SDK — `packages/g1000-avionics-sdk` | `packages/g1000-avionics-sdk/package.json`; `packages/g1000-avionics-sdk/README.md`; Python package under `packages/g1000-avionics-sdk/python/` | Component-owned cross-language AHRS/ADC/GPS vectors and invalid-input tests |
| G1000 Protocols — `packages/g1000-protocols` | `packages/g1000-protocols/package.json`; `packages/g1000-protocols/README.md`; Go package under `packages/g1000-protocols/` | Component-owned telemetry/command/flight-plan conformance vectors and TypeScript package tests; the Go protocol packages compile in the SDK job but have no package-owned conformance tests; their behavioral qualification remains provisional |
| G1000 Rendering — `packages/g1000-rendering` | `packages/g1000-rendering/package.json`; `packages/g1000-rendering/README.md` | Component-owned layout/pipeline/primitive conformance vectors and TypeScript package tests |
| Keystore — `packages/keystore` | `packages/keystore/package.json`; `packages/keystore/README.md`; Python package under `packages/keystore/python/` | `packages/keystore/src/keystore.test.ts`; `packages/keystore/src/cli.test.ts` |
| Navigation Data providers — `packages/nav-data` | `packages/nav-data/package.json`; `packages/nav-data/src/ingestion/` | Component-owned synthetic provider vectors and package tests |
| Shared SDK — `packages/shared-sdk` | `packages/shared-sdk/package.json`; `packages/shared-sdk/README.md`; Python package under `packages/shared-sdk/python/`; Go package under `packages/shared-sdk/` | `packages/shared-sdk/tests/`; Python tests; Go tests |
| UI Framework — `packages/ui-framework` | `packages/ui-framework/package.json`; `packages/ui-framework/README.md` | `packages/ui-framework/src/` tests |

## Workspace package and build graph

The machine-checked [workspace package graph](workspace-package-graph.json) covers all
10 retained shared package manifests, 12 retained application package manifests
and the separate native service-health package. It records build authority for all
13 retained application directories. Its checker rejects an unclassified workspace
member, package-name or script drift, stale `workspace:` dependency edges, missing
build authorities, and application packages assigned to the wrong owner.

The graph deliberately separates package placement from Component authority:

| Classification | Retained packages | Disposition |
| --- | --- | --- |
| Native Component realization | shared SDK, Aviation Config, Flight Dynamics, G1000 avionics/protocol/rendering | Common behavior is owned by the named qualified Components and independently gated in Common Aviation SDK CI. |
| Shared Component adapter | Navigation Data and UI Framework | Provider ingestion and UI bindings consume qualified contracts but retain adapter and rendering policy. |
| Repository infrastructure | Keystore | Credential acquisition is shared infrastructure, not aviation-domain behavior; both language bindings remain independently tested. |
| Shared application service | AI Explainer | Reusable provider orchestration without a portable aviation contract; retain as a tested library without manufacturing a Component. |
| Application package | all manifests beneath `apps/` | Composition, transports, persistence, provider policy, and presentation remain with the owning application. |

The pnpm graph covers JavaScript and TypeScript only. Python, Go, and Clojure build
edges remain explicit in Make, Docker, and CI; the inventory names their application
build authorities rather than pretending they are pnpm dependencies. Common SDK CI
now validates this graph and runs the previously omitted Aviation Config package tests.
Known application-package test omissions remain recorded as gaps, not hidden behind a
successful workspace build.

## Retained-wrapper remainder boundary

The machine-checked
[remainder inventory](retained-wrapper-remainder-inventory.json) accounts for every
top-level directory and file beneath **R**. Application and shared-package trees are
owned by the application-state and workspace-package inventories; deployment,
monitoring, scripts, and integration tests are owned by the repository-harness
inventory. Path manifests cover Component conformance
vectors, documentation, examples, and historical plans. Every root configuration,
lock, legal, state-seed, and historical file has an explicit classification.

The audit removes the nested `.github` copy because GitHub executes only the repository
root workflows and the retained copies had materially drifted from them. It also
removes obsolete Cursor npm bootstrap, Loom environment, responsible-vibe MCP/settings,
and stale Claude-template guidance. Those files contradicted the pinned pnpm workspace,
current AGENTS.md, GitHub, and Literate AI authorities; they are conversion residue, not
an SDK capability. The retained avionics vector remains Component conformance evidence
consumed by four independent package test adapters. Documentation and plans remain
provenance or operator material and explicitly do not claim current Component authority.

## Repository orchestration and deployment harness

The machine-checked [repository harness inventory](repository-harness-inventory.json)
covers every retained file beneath `deploy`, `k8s`, `monitoring`, `scripts`, and
`tests`, and records the removal of obsolete `root` conversion residue. These paths
are deployment policy, repository acceptance/orchestration, operator tooling, or
immutable test fixtures. None is portable aviation-domain behavior and none claims a
Component interface.

The audit removed an unused placeholder Playwright file and a stale application
validation shell script that duplicated current Make/CI authority while using npm and
skipping material suites. It also removed the retained Loom marker. The deployment
manifest/orchestrator and its isolated E2E adapters remain repository acceptance
infrastructure, with `deploy/test_deploy.py` enforced by the deployment workflow.
Kubernetes remains a dormant Accident Tracker-only policy. The deployment manifest
owns the thirteen-application image inventory.

The keystore CLI and migration tool remain repository operator adapters over the
shared keystore library. Root commands now execute those real TypeScript sources;
`keystore:init` persists an empty encrypted store through the same implementation used
for ordinary writes, and package-owned tests cover initialization plus set/get/list/
delete behavior. This repairs repository infrastructure without manufacturing an
aviation SDK Component.

### First selected boundary: aviation navigation

`aviation.navigation` is the first native boundary because its calculations are pure,
already have TypeScript and Python realizations, and are consumed by multiple
applications. Its classification is:

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/shared-sdk/src/aviation/navigation/` | retained TypeScript realization | `component://aviation/aviation-navigation`; keep until regenerative qualification |
| `packages/shared-sdk/python/aviation/navigation.py` | retained Python realization | same capability; keep until shared-vector parity and replacement qualification |
| `packages/shared-sdk/src/aviation/__tests__/navigation.test.ts` | retained implementation tests | preserve; supplement with Component-owned cross-language vectors |
| `packages/shared-sdk/python/tests/test_navigation_conformance.py` | retained realization adapter | evaluates the Component-owned vectors; removable with the retained realization |
| `components/aviation-navigation/` | Component intent, interface, and acceptance | native authority for observable navigation behavior |
| `.github/workflows/sdk-ci.yml` | repository acceptance workflow | required-style CI gate for common SDK realizations |
| app-local distance, bearing, wind, fuel, procedure, and performance code | candidate duplication | classify against the interface, migrate consumers, then remove only after parity |

Target language, package manager, compiler, and operating-system details remain Flavor
or workflow authority. Airport datasets, magnetic models, and procedure databases are
separate assets/components and are not folded into the navigation arithmetic boundary.

### Second selected boundary: aviation airports

`aviation.airports` owns the normalized airport record, query behavior, and immutable
snapshot declaration. The Component lock pins the snapshot and provenance.
Regenerative qualification of the native implementation remains open.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/shared-sdk/src/aviation/airports/` | retained TypeScript realization | `component://aviation/aviation-airports`; shared-vector adapter required |
| `packages/shared-sdk/python/aviation/airports.py` | retained Python realization | same capability; normalization is the common ingestion boundary |
| `packages/shared-sdk/data/airports_cache.json` and `provenance.json` | byte-identical retained runtime inputs | the Airports Component lock binds both assets for native assembly |
| `apps/flight-planner/backend/app/models/airport.py` | compatibility adapter | already delegates to the Python SDK; remove after app import packaging no longer needs it |
| `apps/aviation-accident-tracker/backend/src/geo/airportLookup.ts` | application adapter | already delegates to the TypeScript SDK; retain only unit conversion/orchestration |
| `apps/flight-track-analyzer/app/flightlab/airports.py` | application-specific acceleration | consume SDK-normalized records; retain KD-tree batch lookup and touchdown radius policy |
| `packages/nav-data/src/ingestion/ourairports.ts` | provider compatibility adapter | emits `aviation.airports` records and delegates normalization to the common SDK |
| G1000 simulator sample nav database | simulated avionics fixture | retain as explicit simulator test/runtime data, not as the common airport database |

### Third selected boundary: aviation weather

`aviation.weather` owns provider-neutral observations and forecasts, METAR parsing,
flight-category classification, warnings, provider normalization, caching policy, and
departure-window scoring. Route sampling and pilot-facing presentation remain with
their applications.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/shared-sdk/src/aviation/weather/` | retained TypeScript realization | `component://aviation/aviation-weather`; shared-vector adapter required |
| `packages/shared-sdk/python/aviation/weather/` | retained Python realization | same capability; common cache and provider adapters live here |
| `apps/weather-briefing/src/service.ts` | application composition | already consumes the TypeScript SDK; retain briefing/NOTAM presentation orchestration |
| `apps/flight-planner/backend/app/services/metar.py` | compatibility adapter | delegates to the Python SDK; remove when direct SDK imports fit app packaging |
| `apps/flight-planner/backend/app/services/ga_data.py` AWC JSON reports | compatibility adapter plus generic HTTP/cache/provenance | six-product acquisition delegates to `aviation.weather`; application retains five-minute bounded cache, HTTP transport, status/source envelopes and route batching |
| `apps/flight-planner/backend/app/services/aviation_sources.py` pressure-level winds | compatibility adapter plus cache/provenance | fixed request planning, level normalization and response/unit validation delegate to shared weather; retain bounded cache, source/license/limitations and raw response composition |
| `apps/flight-planner/backend/app/services/open_meteo.py` | compatibility adapter | delegates to the Python SDK; no private provider implementation remains |
| `apps/flight-planner/backend/app/services/openweathermap.py` | compatibility adapter | delegates to the Python SDK; no private provider implementation remains |
| `apps/flight-planner/backend/app/services/flight_recommendations.py` | compatibility adapter | delegates classification, warning, and scoring behavior to the Python SDK |
| `apps/flight-planner/backend/app/routers/weather.py` | application orchestration | retain airport lookup, route sampling, HTTP schemas, and response composition |

### Fourth selected boundary: aviation navigation data

`aviation.nav-data` owns provider-neutral navaid, procedure, and airspace records,
normalization and ingestion validation, catalog query behavior, source provenance, and
effective-date freshness. Airport identity remains with `aviation.airports`; geodesy
remains with `aviation.navigation`; spatial indexes and avionics state remain private
to their applications.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/shared-sdk/src/aviation/nav-data/` | retained TypeScript realization | `component://aviation/aviation-nav-data`; shared-vector adapter required |
| `packages/shared-sdk/python/aviation/nav_data/` | retained Python realization | same capability; owns validated catalog ingestion and queries |
| `apps/flight-planner/backend/app/services/nav_database.py` | compatibility adapter | combines `aviation.airports` with SDK navaids/procedures and retains Pydantic response mapping only |
| `apps/flight-planner/backend/app/services/procedures.py` | compatibility adapter | delegates common procedure selection and retains the planner UI response shape |
| `apps/flight-planner/backend/app/utils/data_loader.py` | application asset loader | delegates GeoJSON validation to the SDK; retains file location, logging, and cache policy |
| `apps/flight-planner/backend/app/routers/airspace.py` | application-specific acceleration | retain GeoPandas projection, spatial indexing, radius policy, and HTTP serialization |
| `apps/flight-planner/frontend/src/components/{AirportAirspaceMap,LocalMap}.tsx` | application map presentation | use the TypeScript navigation SDK for nautical-mile and meter conversion. The maps own Leaflet rendering and fit policy (#849). |
| `apps/g1000-simulator/backend/app/services/nav_database.py` | compatibility adapter | combines common airports/nav-data and retains the simulator API response shape |
| `apps/g1000-simulator/backend/app/services/procedures.py` | compatibility adapter | delegates selection/filtering and retains legacy simulator method names |
| `packages/nav-data/src/` | retained provider-ingestion package | CIFP, openAIP, and OurAirports adapters emit common SDK contracts; duplicate database, cache, search, proximity, and procedure-selection surfaces are removed and Component-owned adapter vectors run in package CI |
| retained airport/airspace caches | retained datasets | provenance, license, revision, and refresh evidence remain required before asset promotion |

### Fifth selected boundary: aviation flight dynamics

`aviation.flight-dynamics` owns deterministic atmosphere and wind models, common
force and integration primitives, aircraft performance/model validation, and
autopilot-control primitives. Avionics display state, HTTP schemas, alert routing,
recorded-flight analytics, and application simulation orchestration remain private.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/flight-dynamics/aviation_flight_dynamics/` | retained Python realization | `component://aviation/aviation-flight-dynamics`; Component-vector adapter required |
| `packages/flight-dynamics/aviation_flight_dynamics/aircraft/models/` | validated model assets | retain C172, C182, and SR22 configurations with explicit validation counts |
| `packages/flight-dynamics/tests/` | independent realization adapter | evaluates Component-owned vectors without application or network dependencies |
| `apps/flight-planner/backend/app/services/flight_dynamics.py` | compatibility adapter plus application orchestration | delegates scalar physics and environmental calculations, instantiates common axis controllers directly with planner-specific gains and fixed-step policy, and retains planner state and alert orchestration |
| `apps/g1000-simulator/backend/app/services/autopilot.py` | compatibility adapter plus app-private avionics state | delegates bounded PID behavior and flight-director state transitions; retains aircraft tuning selection and limit annunciation fields |
| `apps/g1000-simulator/backend/app/models/aircraft_state.py` | compatibility adapter plus app-private telemetry state | maps common C172 performance, limits, fuel, mass, and wing data; retains live engine/position/attitude telemetry and display-only dimensions |
| `apps/g1000-simulator/backend/app/services/flight_dynamics.py` | application simulator orchestration | retains capture thresholds, PID reset timing, limit annunciation, sensor/radio/audio/transponder state, geographic stepping, and telemetry snapshots; consumes common PID/model and flight-director transitions |
| `apps/flight-track-analyzer/app/flightlab/` | recorded-flight analytics | retain signal processing, measurement calibration, POH comparison, and observed-flight inference; consume common primitives only where semantics match |

### Sixth selected boundary: aviation avionics protocols and rendering

`aviation.avionics` owns runtime-validated telemetry and command records, flight-plan
exchange formats, deterministic display layout, functional canvas primitives, and
PFD/MFD pipeline contracts. Simulator stepping, WebSocket reconnection, frontend
stores, page composition, alerts, and physical device I/O remain application-private.
Unqualified radio behavior remains outside this boundary.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/g1000-protocols/src/` | retained TypeScript realization | `component://aviation/aviation-avionics`; Component-vector adapter required |
| `packages/g1000-rendering/src/` | retained TypeScript realization | same capability; layout, pipeline ordering, and drawing operations are independently tested |
| `packages/g1000-protocols/src/__tests__/` | independent realization adapter | evaluates protocol and flight-plan vectors without an application or network |
| `packages/g1000-rendering/src/__tests__/` | independent realization adapter | evaluates layout, one-shot rendering, layer ordering, and canvas-operation traces without a browser |
| `apps/g1000-simulator/frontend/src/types/telemetry.ts` | compatibility re-export | contains no private schema; re-exports the common protocol types |
| `apps/g1000-simulator/frontend/src/stores/flightStore.ts` | application state adapter | delegates full-snapshot classification; retains merge policy and Zustand state |
| `apps/g1000-simulator/frontend/src/hooks/useTelemetrySocket.ts` | application transport adapter | delegates snapshot/delta validation; retains URL, reconnect, ping, and invalid-session policy |
| `packages/g1000-avionics-sdk/` | retained cross-language realization | AHRS/ADC/GPS, ADF/DME, marker/audio, transponder and radio transitions are covered by current Component vectors; simulator station state remains application policy |

### Seventh selected boundary: aviation avionics sensor models

The device-model extension of `aviation.avionics` owns pure AHRS, ADC, and GPS
solutions with unit-explicit inputs and fail-closed validation. It deliberately does
not own application stepping, stores, transport, physical I/O, or unqualified radio
station state.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/g1000-avionics-sdk/src/devices.ts` | retained TypeScript realization | evaluates Component-owned AHRS/ADC/GPS vectors |
| `packages/g1000-avionics-sdk/python/aviation_avionics/` | retained Python realization | same vector and invalid-input contract |
| `apps/g1000-simulator/backend/app/services/{ahrs,adc,gps}.py` | compatibility exports | contain no private sensor algorithms |
| `apps/flight-planner/backend/app/services/ahrs_adc_simulation.py` | compatibility exports | replaces the former `None`-return stubs with common SDK delegation |

### Airspeed and aircraft-configuration inventory conclusion

Planning IAS/TAS and ISA Mach conversion belongs to `aviation.navigation`; its public
TypeScript and Python surfaces now run the same Component-owned valid and invalid
vectors. Calibrated sensor air data remains with `aviation.avionics`: Flight Planner's
`ahrs_adc_simulation.py` and G1000's `adc.py` are compatibility exports with no private
formula, and G1000 telemetry supplies the common ADC result directly to the PFD.

G1000's backend `aircraft_state.py` is also already a compatibility projection over
the `aviation.flight-dynamics` C172 model. Its live position, attitude, engine, and
telemetry records plus display-only length/height remain application state. The
frontend Airspeed Tape now derives its C172 arcs and Vne marker from the qualified
`aviation.aircraft` operating profile; scale, trend, styling, and presentation remain
application code.

## Cross-cutting authority to classify

| Boundary and proposed owner | Evidence | Provisional classification and open question |
| --- | --- | --- |
| Airport data — shared navigation asset | Byte-identical `apps/flight-planner/backend/data/airports_cache.json` and `packages/shared-sdk/data/airports_cache.json`; both are bound by tested provenance manifests to SHA-256 `2ea6613e...54d3`, 82,870 records, the OurAirports public-domain declaration, and the `elevation_ft` MSL contract. | Redistributable derived snapshot. The May 25, 2025 OurAirports revision and recovered input digest reproduce both files byte for byte. The original acquisition time and operational freshness remain unknown. Shared asset qualification remains open. |
| Airspace data — Flight Planner retained third-party data | Tested `apps/flight-planner/backend/data/provenance.json` binds `airspaces_us.json` (23,872 records) and `airspace_cache.json` (24,232 features) to exact digests. The generator identifies openAIP, whose live API schema declared CC BY-NC 4.0 and requested attribution on 2026-10-31; the combined cache has 360 features from an unretained legacy input. | Intentionally retained app data, not a Component asset. Historical acquisition terms, dates, input digests, freshness, and the legacy additions' provenance are unresolved. Visible attribution is present, but recorded evidence does not authorize commercial use or promotion; a refresh must retain all source evidence. |
| Accident feeds and demo seeds — Accident Tracker | ASN and AVHerald parser examples are constructed inside their adapter tests. Both live adapters return no records when their external source is unavailable or empty. The former bundled XML feeds, 18 fabricated seed records, ineffective in-memory seed command, and obsolete 20-airport private list are absent. Airport enrichment uses the common SDK catalog. | Intentionally retained application-private provider adapters, not a Component or immutable data asset. Runtime records enter the app-owned SQLite store only from named live sources or authenticated isolated E2E fixtures. A second real consumer and a provider-neutral contract would be required before promoting feed parsing into the common SDK. |
| Application persistence and credentials — each owning app/package | `docs/roadmap/application-state-contracts.json` covers every `apps/*` directory and binds each entry to current source fragments; `scripts/check_application_state_contracts.py` rejects missing apps, stale evidence, incomplete lifecycle fields, or invalid ownership classifications. Shared keystore bindings have independent TypeScript and Python tests. | Intentionally retained application runtime state and credential adapters, plus repository-infrastructure keystore code. These are not aviation-domain SDK behavior. Known default credentials, unversioned stores, and missing restore or migration oracles remain explicit gaps rather than silently becoming Component authority. |
| Workspace build and package graph — repository harness | `Makefile`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `go.mod`, application/package manifests, and `apps/*/Makefile` | Repository-only harness plus target Flavors; each promoted boundary must keep a reproducible build and package oracle. |
| CI, delivery, and release — repository workflow | Root `.github/workflows/ci.yml`, `dependency-scan.yml`, `deploy.yml`, `integration-tests.yml`, `performance_regression.yml`; R `scripts/release.sh` | Workflow and acceptance oracle; all six exact-main workflows at `3eb6b597e3cd15485847f31905713508341c3d89` passed, including the 12-application deployment-image matrix (run 41194894882). |
| Target variance — Flavor authority | App Dockerfiles, Python requirements, `pnpm-workspace.yaml`, Clojure `project.clj`, Go `go.mod`, `k8s/`, `monitoring/` | Move OS, package, container, and toolchain requirements into Flavors only when each boundary is promoted. |
| Retained parity — adoption harness | `.literate/harness-inventory.json`, `.literate/legacy-harness-baseline.json`, `.literate/legacy-wrapper-parity.json`, `verification/current.json` at project root | Baseline and independent acceptance evidence; current project receipt does not prove native source equivalence. |

## Application persistence and credential conclusion

The machine-readable
[`application-state-contracts.json`](application-state-contracts.json) distinguishes
durable databases and JSON files, browser-local preferences, disposable caches, dormant
retained models, and credentials for all 13 applications. The inventory records each
store's location, schema boundary, migration, backup, rollback, test oracle, and source
evidence. Its credential entries record key names and resolution order only; no secret
values belong in repository evidence.

This review does not create an `aviation.persistence` or `aviation.credentials`
Component. Database schemas, browser keys, OpenClaw/LLM/provider tokens, and deployment
secrets do not share portable aviation semantics. The encrypted keystore is shared
repository infrastructure: Common Aviation SDK CI now runs its TypeScript suite, and
its Python adapter has independent tests for explicit store selection, environment
fallback, required-value failure, caching, and key listing.

Accident Tracker still needs a versioned database migration and tested restore
contract. Missions still uses H2 and a separate mission JSON store without a shared
snapshot boundary. Pilot Ride Requests lacks qualified backup, restore and browser
capability recovery. ForeFlight retains dormant database and authentication modules
beside its stateless live composition. [Deployed Flight School retirement](https://github.com/jordanhubbard/Aviation/issues/792#issuecomment-7505380523)
removed that application from the current inventory.

## Next review

Continue at file-level granularity: name public inputs and outputs, schema versions,
persistent state, test oracle, runtime target, and dependencies for each retained
package and cross-cutting asset. The workspace package graph is classified; complete
a function-level audit of application-owned algorithms next.
Accident Tracker feed/demo data, application persistence and credentials, airports,
and airspace now have explicit boundaries. The project remains at the `retained`
conversion stage;
20 parent Component locks and the current receipt are evidence for the migrated boundaries,
not authority to retire unclassified retained source.


### Function-level audit: Pilot Ride Requests

`apps/pilot-rides/rides.mjs` owns request and offer validation, public projections,
and the contact rules for the ride workflow. Its airport and registration checks
constrain the submitted field format. Catalog lookup, registry validation and route computation are outside those field
checks. The Flight Planner saved-aircraft
registration field accepts a different format and length, so consolidation would
need a shared contract that preserves both caller policies.

`apps/pilot-rides/server.mjs` owns the persisted request lifecycle, per-peer write
budget, bearer capabilities, static shell, and the route to the loopback
explanation broker. Its Dockerfile starts the shared explainer with the
`pilot-rides` service identity. The app-owned OpenAPI document and the Meta App
gateway contract establish the public HTTP and MCP discovery paths.
[#931](https://github.com/jordanhubbard/Aviation/issues/931) tracks storage commit
and recovery. [#892](https://github.com/jordanhubbard/Aviation/issues/892) owns the
deployed API acceptance.

### Function-level audit: Aviation Chat

The complete production TypeScript surface is inspected: `src/index.ts`
(154 lines), `src/context.ts` (37), and `src/memory.ts` (39). The package manifest,
TypeScript configuration, Makefile and Dockerfile establish its build and runtime
entry points. This is source ownership evidence, not a deployed-service probe.

| Source/functions | Ownership and public boundaries | Remaining evidence |
| --- | --- | --- |
| `index.ts`: `resolveBaseUrl`, `resolveApiKey`, request middleware, root/chat/health handlers and server lifetime callbacks | Application configuration precedence, chat orchestration and informational HTML. Health and signed-test verification delegate to shared SDK exports; OpenClaw request construction delegates to `createOpenClawClient`; explanation behavior delegates to the shared runtime. | Ordinary startup resolves environment/keystore configuration and listens on a port. No app import or service startup was used in this audit. Gateway, explanation and lifecycle qualification remain separate. |
| `context.ts`: `getAppRoot`, `loadAppContext` | Application context selection: lowercase alphanumeric/hyphen app IDs, operator-controlled root, first readable CLAUDE/AI_CONTEXT file and empty result on read failure. | Reads are synchronous and have no explicit byte bound or canonical symlink-containment proof. Context-file contents and actual deployment roots were not read. |
| `memory.ts`: `key`, `getHistory`, `appendTurn` | Process-local application conversation state; no common aviation calculation. The key must preserve an ordered user/app/conversation tuple and the existing default alias. History keeps twenty messages per tuple and disappears on restart. | Total tuple count and message sizes are not bounded here; getters retain the existing array-reference behavior. This indexing correction does not establish identity authentication or broader storage/security acceptance. |

No app-owned flight-domain algorithm is found in these seven named functions or
the inline routing/lifetime callbacks. The shared gateway client remains a retained
SDK integration; this inspection does not promote it to a new native Component.
This completes the Aviation Chat function-ownership inspection only. The broader
application and shared-package duplication inventory remains open under #442.

The audit exposes a reproducible memory identity defect: delimiter concatenation
can alias different tuples. Two prospective regression cases fail against the
original code; four compatibility controls pass. The corrected key uses a JSON
array encoding, preserving exact Unicode, the existing omitted/empty/literal
`default` alias and twenty-message retention. All six direct memory-module Vitest
checks pass on Node24.21.0/Vitest4.1.12; TypeScript no-emit checking and the complete
12-application/10-shared-package graph validator pass with their recorded source
inputs unchanged. No HTTP app, secret loader, model/provider, browser or native
target is executed by these checks.

The package now declares the common Vitest test command and exact existing runner
version, with a matching package-graph row and an Ubuntu CI job. The retained
Makefile also includes this suite and fails on a missing runner or empty test
collection. The isolated exact-version lockfile-only update succeeds with install
scripts disabled; existing peer warnings and peer-resolution changes remain in
the private record. The broader audit candidate remains separate. The local
module results above do not establish full retained/root admission, independent
review or deployed acceptance. Use the current verification receipt and forge
checks for the delivery state; this inventory does not close #442.
