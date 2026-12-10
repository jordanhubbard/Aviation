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
It maps all 12 application directories and 10 shared package directories.
The [18-Component evidence matrix](../../verification/qualifications/promoted-components-20261116.json)
binds every promoted aviation Component's lock and independent oracle bytes at that baseline to its
realization adapters. Exact-main Common Aviation SDK run
[43812548093](https://github.com/jordanhubbard/Aviation/actions/runs/43812548093)
passed TypeScript, Python, JVM and Go jobs for this baseline. This proves the retained
contracts and tested realizations at that revision; it does not establish native
regeneration or authorize retiring the wrapper.

The separately registered native service-health child has fresh Standard rebuild
and two-clean-run regenerative recertification evidence. Its release-authority
projection is scoped to that child; the parent SDK and deployed applications still
use retained compatibility exports. Consumer qualification and cutover are separate. The
[native qualification record](../native-service-health-qualification.md) records
actual results and the upstream importer prerequisite.

The later [route-segment navigation boundary](../navigation-segment-boundary.md)
adds common segment projection and application delegation. Its own source/lock and
acceptance evidence must qualify that increment; the earlier matrix does not qualify
new operations automatically. The full duplication inventory remains open.

## Application boundaries

Each row is a provisional Component candidate. Public contracts, storage, target
variance, and acceptance need a separate review before source promotion. `none`
means this pass found no owned test suite; it is an evidence gap.

| Boundary and owner | Common SDK / Component consumption evidence | Application-unique responsibility retained | Test evidence |
| --- | --- | --- | --- |
| Accident Tracker — `apps/aviation-accident-tracker` | `backend/src/geo/airportLookup.ts` consumes `aviation.airports` and `aviation.navigation`; `backend/src/e2e/manager.ts` consumes `aviation.testing.e2e` | feed ingestion, accident classification, repository schema, scheduler, export, GraphQL/REST, and map presentation | backend and frontend test trees, including E2E isolation |
| Aviation Chat — `apps/aviation-chat` | `src/index.ts` consumes `aviation.service.health` and `aviation.testing.e2e` | chat/OpenClaw composition, conversation policy, and HTTP surface | production build plus six memory-scope/retention checks under the retained Node lifecycle (#630) |
| Aviation Missions — `apps/aviation-missions-app` | no common-domain import is required: source inspection finds mission records and workflow, not airport lookup, weather, flight math, aircraft performance, or avionics algorithms | Clojure mission catalog CRUD, submissions, moderation, ratings, completion records, authentication, and presentation | `backend/test/aviation_missions/`; a zero-domain-consumer classification is intentional, not an SDK gap |
| Flight Planner — `apps/flight-planner` | Python and TypeScript adapters consume aircraft, airports, alerts, avionics, flight dynamics, navigation, nav-data, service health, testing E2E, and weather Components | route choice, planning floors, HTTP schemas, streaming, persistence, scenario orchestration, and UI | backend, root integration, and frontend tests plus production build |
| Flight Track Analyzer — `apps/flight-track-analyzer` | consumes airports-normalized data, flight-dynamics turn physics, navigation/geodesy/wind (including shortest separation of wind-fit leg headings), and testing E2E | measured-track inference, sorted greedy heading clustering and confidence thresholds, signal processing, KD-tree search, POH interpolation, reports, and storage | `app/tests/`, including SDK-wiring, wind-heading clustering and isolation tests |
| Flight Tracker — `apps/flight-tracker` | `src/index.ts` and `src/service.ts` consume shared service health, lifecycle, and weather contracts | live tracking ingestion, WebSocket/API orchestration, tracked-flight state, and presentation | `tests/service.test.ts` and production build |
| Flight School — `apps/flightschool` | consumes `aviation.aircraft`, shared Google integration adapters, and testing E2E isolation | fleet registration/rates/equipment, bookings, maintenance scheduling, accounts, and pages | `tests/` and retained lifecycle |
| ForeFlight Dashboard — `apps/foreflight-dashboard` | consumes `aviation.aircraft` type-designator matching and `aviation.logbook` accounting/validation | provider CSV repair, registration/route heuristics, certificate advice, accounts, persistence, and dashboard presentation | `tests/`, including structural SDK-boundary checks |
| G1000 Simulator — `apps/g1000-simulator` | consumes aircraft, airports, alerts, avionics protocols/devices/rendering, flight dynamics, navigation, nav-data, service health/lifecycle, and shared UI panes/plugins | simulator stepping, telemetry/session state, transports, capture thresholds, tuning, annunciation, gauge/page composition, and physical-I/O boundary | root, backend, frontend, protocol, rendering, and SDK-wiring tests |
| Meta App — `apps/meta-app` | `src/App.tsx` consumes qualified shared pane default-selection and the UI framework | application catalog, URLs, launcher composition, feedback integration, and styling | three application tests and production build |
| Preflight Check — `apps/preflight-check` | `public/calculations.js` directly re-exports built `aviation.weight-balance`; its image also ships the linked aircraft module | user-entered POH/AFM profile, browser persistence, risk checklist, and presentation | `calculations.test.mjs` exercises the built SDK realization |
| Weather Briefing — `apps/weather-briefing` | `src/service.ts` consumes weather, NOTAM, service lifecycle, and shared health behavior | briefing composition, scheduled refresh, HTTP surface, cache cleanup timing, and presentation | `tests/service.test.ts` and production build |

Eleven applications therefore consume common SDK capabilities directly. Aviation
Missions is the deliberate exception because its retained aviation-themed content is
mission catalog data, not a second implementation of a portable aviation capability.
The audit does not require a decorative dependency where no shared behavior exists.
Any future common-domain behavior added there must first use an existing Component or
open a new boundary review.

### Aviation Chat source audit — #630

The three current production TypeScript modules have been reviewed as a complete
application slice: `context.ts` resolves the app-owned context files, `memory.ts`
retains ephemeral conversation turns, and `index.ts` validates/forwards chat,
composes shared health/E2E/explanation adapters and serves its informational page.
They introduce no independent airport/weather/navigation/aircraft algorithm.
This is application-private orchestration/state, rather than a missing common
aviation Component.

That review reproduced an internal history-key collision between distinct complete
user/app/conversation tuples. [#630](https://github.com/jordanhubbard/Aviation/issues/630)
tracks its unambiguous tuple encoding and retention checks. The isolated preceding
module fails three collision cases; the correction passes all six cases with the
same default-conversation aliases and twenty-turn bound. Tests import only the
production memory module and contact no gateway or credential store. This slice
contributes evidence to #442; the remaining application function-level review,
full retained/deployment/native acceptance and wrapper retirement stay open.

### Weather Briefing static function audit — #442

The November 25 audit reads all four production TypeScript modules and the two
literal inline browser scripts in `index.ts`. Its syntax census counts implemented
function bodies, including nested callbacks: **52 TypeScript bodies and 38 inline
browser bodies**, rather than ninety exported operations or tests. Three external
script tags and the shared explanation-widget import remain separate dependencies;
their implementations are outside this application slice.

| Source | TypeScript bodies | Inline browser bodies | Application-owned responsibility |
| --- | ---: | ---: | --- |
| `apps/weather-briefing/src/api.ts` | 3 | 0 | HTTP response shape, station input and requested forecast-range handling |
| `apps/weather-briefing/src/regions.ts` | 3 | 0 | Display regions, station lists and region selection |
| `apps/weather-briefing/src/index.ts` | 10 | 38 | Startup/shutdown, HTTP composition, HTML, station selection, local storage, map and briefing presentation, request ownership and explanation context |
| `apps/weather-briefing/src/service.ts` | 36 | 0 | Gateway-envelope adaptation, cache/coalescing/refresh policy, briefing text and source-provenance presentation |

The service delegates METAR parsing, category/recommendation/warning rules, airport
lookup, consistency assessment, NOTAM clients/order/text and lifecycle behavior to
the shared SDK. Browser code formats the returned observations, source times and
forecasts, manages selection/request state and maps supplied station locations;
it does not contain a second METAR parser or category-threshold implementation.
This is static ownership evidence for the inspected slice, not a repository-wide
absence-of-duplication claim.

All four source hashes and source membership remain unchanged during the census.
The initial prototype's twelve positive/refusal controls pass, including causal markers for unintended
source, inline-body and template-expression execution. Dynamic interpolation
values are replaced only for syntax parsing; no service, provider, browser or
external script is started. A plain TypeScript symbol census would omit the 38
inline bodies, so complete function audits must inventory embedded code explicitly
or retain that coverage as unknown. The maintained drift check below now binds
this declared slice; it does not qualify other applications or languages.
No new behavioral, installed, native,
deployment or wrapper-retirement acceptance is established; #442 remains open.
Fresh `litai verify` passes authority but fails locks and receipt; source-intelligence
and HTML checks are skipped. The audit does not repair those acceptance gates.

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
10 shared package manifests, all 12 application package manifests, and build authority
for all 12 application directories. Its checker rejects an unclassified workspace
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
Kubernetes remains a dormant Accident Tracker-only policy rather than the twelve-app
deployment authority, and that incompleteness stays explicit.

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

`aviation.airports` owns the normalized airport record and query behavior while the
large retained cache remains data pending provenance and license qualification.

| Retained path | Classification | Native owner / disposition |
| --- | --- | --- |
| `packages/shared-sdk/src/aviation/airports/` | retained TypeScript realization | `component://aviation/aviation-airports`; shared-vector adapter required |
| `packages/shared-sdk/python/aviation/airports.py` | retained Python realization | same capability; normalization is the common ingestion boundary |
| `packages/shared-sdk/data/airports_cache.json` | retained dataset | do not promote as an asset until source, license, revision, and refresh evidence are explicit |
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
| Airport data — shared navigation asset | Byte-identical `apps/flight-planner/backend/data/airports_cache.json` and `packages/shared-sdk/data/airports_cache.json`; both are bound by tested provenance manifests to SHA-256 `2ea6613e...54d3`, 82,870 records, the OurAirports public-domain declaration, and the `elevation_ft` MSL contract. | Redistributable derived snapshot. Its acquisition time and input digest were not retained, so freshness remains unknown; retain the generated asset and do not claim it is current or navigation-authoritative. |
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
retained models, and credentials for all 12 applications. The inventory records each
store's location, schema boundary, migration, backup, rollback, test oracle, and source
evidence. Its credential entries record key names and resolution order only; no secret
values belong in repository evidence.

This review does not create an `aviation.persistence` or `aviation.credentials`
Component. Database schemas, browser keys, OpenClaw/LLM/provider tokens, and deployment
secrets do not share portable aviation semantics. The encrypted keystore is shared
repository infrastructure: Common Aviation SDK CI now runs its TypeScript suite, and
its Python adapter has independent tests for explicit store selection, environment
fallback, required-value failure, caching, and key listing.

The review also keeps shortcomings visible. Accident Tracker and Aviation Missions use
known fallback administrator credentials; Flight School retains known development
session/CSRF defaults; several JSON and database stores lack versioned migration,
atomic snapshot, or tested restore contracts; and ForeFlight retains dormant database
and authentication modules beside the live stateless application. Classification is
not production approval, so these remain app-owned remediation work.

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


## Function-audit drift check

The read-only [maintained checker](../../components/legacy-project-wrapper/implementation/scripts/check_application_function_audit.cjs)
validates the [authored audit packet](application-function-audit.json) under existing
#442. It binds source-root membership, exact bytes, the workspace TypeScript version
and source/inline function-body counts. It refuses links, unsupported source,
duplicate or unknown fields, changed inputs and parser failures. Final reads
recheck earlier source files, membership and packet bytes before reporting success.

The focused target runs 36 maintained controls and the real packet check:

```sh
# After the normal workspace dependency bootstrap, from the repository root:
make -C components/legacy-project-wrapper/implementation test-function-audit
```

The retained `test-node` lifecycle invokes this target after frozen dependency
installation and before SDK builds. The focused target and both repository
inventory validators pass. Four deliberate weakened variants fail their targeted
late-source, late-packet, rehashed-inline-count or streaming-directory controls;
they are failure witnesses, not additional passing product tests. The directory
controls also verify that discovery stops at its bound and closes the handle.
The same 36 cases produce checker coverage of 99.66% lines, 85.98% branches and
93.33% functions on local Node 22; these are checker metrics, not application
coverage. Monorepo CI's existing Build Check job is configured to run the target
after frozen installation and before workspace builds. Its YAML, working directory
and command ordering are checked locally; hosted CI and native Node 20 acceptance
have not run for this change.

Eleven applications remain outside this packet, without erasing earlier audits
or behavioral evidence. The result explicitly leaves repository-wide review,
semantic duplication proof and behavioral acceptance false. Packet consistency
cannot establish those claims or wrapper retirement. Other languages, computed
code and separate external/shared scripts need explicit coverage. No application
code, template expression, provider or external script is executed, and no new
dependency is installed by the check.


### Weather Briefing integration follow-up — November 25

The previously isolated #442 Weather Briefing correction is now integrated in the
primary source candidate. Missing parsed ceilings reach the shared classifier as
`null`, preserving its `UNKNOWN` contract; no 10,000-foot observation is invented.
The four-file source/test integration was guarded against unchanged primary Git
preimages, and only the reviewed service hash was renewed in the audit packet.
Function counts remain 52 TypeScript and 38 inline browser bodies.

The app's existing `npm test` command builds successfully and passes all 21
service, HTTP/MCP and browser cases without skips. These include missing/zero
observations, unknown recommendations, direct/gateway/MCP agreement and desktop/
mobile rendering. External map/widget scripts are stubbed by the existing browser
fixture; synthetic weather results do not establish live provider acceptance.
The maintained `test-function-audit` target also passes all 36 controls and the
renewed real packet. Both original children exit zero and are reaped, stderr is
empty, and the five declared integration inputs retain their hashes. Tests use
local Node 22 and installed Chrome, with private temporary/screenshots on the
external build volume. No dependencies are installed.

This is local uncommitted source integration. Independent review, a current full
retained lifecycle and authenticated receipt, hosted CI and deployment remain
open. Earlier full-lifecycle evidence predates this integration.


### Flight Tracker weather integration follow-up — November 25

The corresponding #442 Flight Tracker weather correction is integrated in the
primary source candidate. Its adapter passes zero visibility, ceiling and calm
wind through to the common weather functions, and maps missing observations to
`null`. The previous `||` defaults discarded those zeros and supplied an invented
10,000-foot ceiling. The integration includes the existing isolated six-case
regression and a credential-store mock for the lifecycle fixture; the candidate's
separate navigation refactor is preserved outside this integration.

The current app builds and all 55 Vitest cases pass without skips. The six new
cases exercise the real parse/category/warnings/cache path with intercepted METAR
fetching, and assert no global fetch or credential access. All six fail against
the preceding service in a disposable copy, including the ordinary VFR case that
exposes loss of calm-wind zero. Both repository inventory checks also pass. The
original build/test/countercheck children are reaped and all 17 declared app/test/
configuration inputs retain their hashes. Temporary evidence uses the external
volume; no dependencies are installed.

This source candidate is uncommitted and unpublished. The maintained static audit
packet still covers only Weather Briefing; these regressions do not expand it to
Flight Tracker or prove absence of common-domain duplication. Independent review,
current full retained lifecycle/receipt, hosted CI and deployment remain open.


### Protocol navigation integration follow-up — November 25

The existing isolated #442 protocol correction is integrated in primary source.
`g1000-protocols` delegates route distance, initial bearing and altitude conversion
to the public `aviation.navigation` subpath. Avionics retains flight-plan format
conversion, segment/leg ordering and missing-coordinate behavior; no shortcut leg
is invented across a gap. Complete non-finite/out-of-range coordinates fail
explicitly through common navigation. Component specification, public interface,
acceptance scenarios, package dependency and workspace graph record that boundary.
The owning CLI generates and checks the avionics lock with one runtime navigation
edge; unrelated existing pnpm/Chat edits are preserved.

All ten protocol tests pass without skips; the preceding adapter fails the four
invalid-coordinate cases in a disposable copy. New cases also cover segment
ordering, absent coordinates and an independent antipodal-roundoff vector. Fresh
external-volume SDK CJS/ESM builds each produce ten navigation JavaScript files
byte-identical to the current workspace outputs used by this qualification. The
current protocol build, G1000 production browser build, frozen offline lock-only
check, workspace graph and generated avionics lock check all pass. The lock-only
check validates dependency resolution without installing packages; hosted clean
bootstrap remains separate.

Flight Tracker's remaining duplicate `FlightState` declarations now re-export the
service-owned type. Its build and all 55 app tests pass; all eight current top-level
JavaScript outputs remain byte-identical. This removes independent type definitions
without making application feed state a portable aviation capability.

Original children are reaped. All 241 declared inputs retain their hashes except
the declared documentation marker and graph-description amendments; source membership is unchanged.
Documentation self-review renews the authority gate, which passes, and remains
distinct from independent code review. Keep the initial stale-marker refusal,
the historical nine-versus-current-eight output-count preparation refusal and
the Path/string membership ordering mistake as separate retained diagnostics.
Neither ordering nor count correction changes a product assertion.

This is uncommitted/unpublished integration. Independent review, current full
retained lifecycle/authenticated receipt, hosted CI and deployment remain open.
The application function packet still covers only Weather Briefing and provides
no whole-program semantic-duplication or behavioral completion claim.


The final graph-description check also removes its stale claim that Aviation Chat
has no package test command; the actual command and dependency data are unchanged.
The graph validator passes again. Current read-only `litai verify` still exits one:
authority passes, other locks and the authenticated receipt fail, and source-
intelligence/HTML are skipped. The regenerated avionics lock itself passes its
focused check. No overall project-green or current release receipt is claimed.


### Flight Tracker transport finding — November 25

Under existing Aviation #442, a controlled production-handler witness confirms
that malformed JSON escapes as a SyntaxError. The local source correction
contains syntax/structural failures to the sending client, removes raw incoming
frames/unknown type values from diagnostics and adds owned listener cleanup.
Actual loopback fixtures cover six invalid forms, healthy-peer continuity,
compatible known/unknown string types, fixed diagnostics and idempotent closure.
The current app build and all63 Vitest cases pass with no skips (eight new cases).
The entry point now stops its publisher and closes its WebSocket listener during
shutdown; entry-point signal/process behavior has not been exercised live.

The same source inspection identifies further #442 review obligations: the
non-test entry point actively publishes constant demo aircraft/status alongside
the live HTTP service without source/demo tags; repeated publisher starts can
leave earlier timers running; inline browser altitude/speed conversions remain
application-local; the alternate serializer parses without structural envelope
validation; and retained src/index.js references an absent React App scaffold.
These observations require ownership/behavior decisions and regression evidence,
not silent classification as common aviation capability or harmless dormant code.
The maintained packet remains Weather Briefing-only with eleven apps pending.
Independent review, full retained lifecycle/receipt, hosted CI and deployment
remain open. No installed service, daemon, app or credential state changes.


### Flight Tracker publisher timer ownership — November 25

The preceding publisher fails two of four maintained lifecycle cases: a second
start doubles each frame cadence and stop leaves the earlier timers publishing.
The local #442 correction makes start idempotent and clears/nulls all five owned
timers on stop. Stop-before-start, repeated stop, fresh restart and independent
publisher ownership are covered with deterministic clocks. The current app build
and all67 cases pass without skips, including the four new timer cases. These
fixtures invoke the real publisher and synthetic broadcast sink; they do not
qualify real-time scheduling or live feed identity. Constant demo-source labeling,
other application audit findings and independent/full-lifecycle/delivery gates
remain open. An accidental workspace-wide build was explicitly terminated (143),
its owned children are absent, and it is not counted as a successful build.


### Maintained Aviation Chat function slice — November 25

The packet now binds the complete current three-file Chat source tree in addition
to Weather Briefing. All12 applications remain enumerated: two self-reviewed
static slices and ten pending applications. Chat has13 TypeScript function bodies
and one inline callback in one literal module script, plus one external script
tag. The inline import remains an external dependency; its source is not included
or loaded. Template interpolation is parsed as outer TypeScript, replaced with
`null` for the inline census and never evaluated.

| Source | Bodies | Reviewed responsibility |
| --- | ---: | --- |
| context.ts | 2 | App-ID lexical filter, configured context root and ordered local context-file reads |
| memory.ts | 3 | Complete tuple key, per-scope history lookup and bounded turn append |
| index.ts | 8 | E2E middleware, informational/health/chat routes, gateway URL/key resolution, listener callback and explanation cleanup |
| index.ts literal script | 1 | Explanation-context callback; shared widget import stays external |

No aviation algorithm is implemented in these bodies. The production entry point
composes shared health, E2E, explanation, keystore and OpenClaw client adapters.
This static ownership conclusion does not establish complete input validation or
caller identity. The route checks truthiness for userId/appId, rather than their
string type, and its normal request path derives scope from supplied IDs. It
returns/logs raw caught error messages. Context loading has an app-ID lexical
filter but no source byte bound or symlink confinement. History caps turns per
scope but has no global scope/byte/expiry bound and exposes stored arrays to
module callers. These are unresolved application-boundary findings under #442;
provider errors, adversarial requests, filesystem substitutions and concurrent
history behavior have not been qualified by this static slice.

The maintained target passes38 cases and the real two-slice packet. Two added
controls keep global semantic/behavioral flags false even when a fixture has no
pending apps, and reject an earlier-slice edit while a later app is read. A private
variant removing only final source rereads fails the latter control with a missing
expected refusal; it is not a passing product test. Chat's actual build/six memory
cases also pass without skips. All13 declared source/checker/test/packet/config
inputs remain unchanged across these runs. These memory tests do not execute the
HTTP entry point or contact credentials/providers. Independent review, remaining
languages/apps, full retained lifecycle/receipt, hosted CI and delivery stay open.


### Maintained Flight Tracker function slice — November 25

The current ten-file source tree is now the third self-reviewed static slice in
the exact-source packet, with nine of twelve applications still pending. It
contributes111 source bodies and22 inline browser bodies across two literal
scripts, with two external script tags. The checker uses its pinned TypeScript
5.9.3 parser; this does not substitute for the application's own compiler/build.
External Leaflet, feedback and explanation-widget code is outside this slice and
is not loaded. The source tree includes the legacy JSX-bearing index.js even
though the app's TypeScript configuration does not enable JavaScript compilation.
Zero function bodies do not imply zero module side effects.

| Source | Source bodies | Reviewed responsibility |
| --- | ---: | --- |
| data-publisher.ts | 13 | Owned cadence timers and constant demonstration frame construction |
| demo/types.ts | 0 | Scenario, recording and playback type declarations |
| example-plugin.ts | 6 | Demonstration plugin lifecycle, display/log and menu callback |
| index.js | 0 | Legacy React render side effect importing an absent App module |
| index.ts | 22 | HTTP routing, signed fixture ownership, inline page and process startup/shutdown |
| message-serializer.ts | 10 | JSON envelope helpers, type names and publication frequency table |
| plugin-interface.ts | 0 | Plugin/menu contracts and service-owned FlightState re-export |
| service.ts | 34 | Shared weather composition, OpenSky transport/mapping, transient feed/track state, local presentation and plugin hooks |
| subscriber-manager.ts | 15 | Subscriber/group maps, activity and idle removal |
| websocket-server.ts | 11 | Peer framing, diagnostics, broadcast and owned listener cleanup |

The22 inline bodies handle map/table rendering, tracking requests, polling and
explanation context. Weather parsing/category/recommendations/warnings delegate
to the common SDK. OpenSky record mapping, Retry-After/backoff, history admission,
HTTP/WS lifetimes and subscriber policy are application adapters. Constant PFD/NAV
frames are sample values rather than implementations of navigation algorithms.
The browser's meters-to-feet and m/s-to-knots calculations remain a concrete
common-conversion ownership finding, so this slice does not prove duplication
removal or application compliance.

The same review leaves further #442 source findings unresolved. A successful empty
OpenSky snapshot is discarded by the same early return used for unavailable data,
leaving earlier flights visible; the HTTP response stamps a fresh response time.
Stopping the service clears timers/maps but does not fence or cancel in-flight
weather/feed responses before later writes. Provider coordinates receive numeric
type checks without finite/range admission, and environment-derived history/poll/
backoff values have no finite positive bound validation. The normal tracking POST
uses an unbounded body accumulator and a JSON type assertion without structural
validation, unlike the separately bounded fixture reader. These observations need
disposable regressions and explicit failure/freshness contracts; no live provider
or adversarial HTTP replay has been performed here.

Previously recorded demo labeling, alternate serializer validation and legacy
React scaffold findings remain open. The service's private initialize/destroy
plugin loops are not called from its lifecycle; registration invokes initialize
without awaiting its promise. Subscriber/serializer/example-plugin modules are
not composed by this entry point. Those source facts do not establish how external
consumers use them or authorize removing them.

The maintained target passes all38 controls and the real three-slice packet.
All20 declared packet/checker/source hashes remain unchanged across this run.
Separately, all19 input hashes and complete membership from the prior publisher
qualification still match: that recorded app build and67-test result remain
applicable to those identical bytes. They were not rerun or added to this run's
case count, and they do not cover the newly identified failure paths. Independent
review, remaining apps/languages, full retained lifecycle/receipt, hosted CI and
delivery remain open. No application process, provider, credential or runtime is
started or changed by the static audit.


### Flight Tracker tracking-request admission correction — November 25

The ordinary tracking POST now retains at most65536 raw body bytes, rejects
byte65537 with413 and connection closure, and settles partial abort/error reads.
It accepts only a non-array JSON object with a string ICAO24 that trims to six
hexadecimal characters before calling tracking state. Invalid input gets fixed400
errors without raw parser diagnostics; existing case/whitespace normalization and
valid-but-absent404 behavior remain. Signed fixture admission still precedes body
handling. This bounds one request's raw accumulation, not total server concurrency,
all HTTP endpoints, request duration or the separately retained fixture reader.

A controlled transpiled preceding-handler witness stubs every application adapter
and never listens: null escapes as TypeError, while oversized valid JSON returns200
and calls tracking once. Both desired-refusal conditions fail (exit1). The first
Vitest preparation attempts accidentally selected the JSX-bearing legacy index.js
through an extensionless import and collect zero cases; those setup failures are
preserved separately and are not counted as product regressions. The test now
imports index.ts explicitly.

All22 new cases pass: two controlled handler checks and20 actual loopback cases,
covering invalid envelopes/ICAO24, UTF-8 byte65536 acceptance and65537 refusal,
chunked overflow before the sender ends, partial abort settlement, normalization,
absent-flight404 and a healthy subsequent client. The app build and all89 app cases
pass without skips. The renewed packet passes the maintained target's38 controls;
Flight Tracker now has116 source bodies (index.ts27) and22 inline bodies. Earlier
111-body tracker entries bind their preceding source and remain historical. Scope
stays three self-reviewed slices and nine pending applications.

All32 declared source/test/configuration/specification/packet inputs retain hashes
across the tests. A subsequent declared traceability review-marker amendment is
recorded separately; documentation authority then passes. This self-review does
not replace independent review. Other input/provider/freshness/lifecycle findings,
full retained lifecycle/receipt, hosted CI, entry-point/native/physical acceptance
and delivery stay open under #442. No main process, installed service, live feed,
credential store, daemon or app is started or changed.


### Flight Tracker receipt and lifetime correction — November 25

Successful empty arrays and explicit provider-null states now replace the current
position snapshot and mark absent tracked aircraft inactive without adding history
points. Failed/malformed/rate-limited attempts retain the previous snapshot and
receipt with unavailable/throttled status and do not advance track history. A
receipt is recorded after JSON admission, not at HTTP read time. Explicit snapshot
admission clears old provider metadata. HTTP now exposes feed.status/receivedAt;
legacy updatedAt is that nullable receipt. The inline status labels last receipt
or retained data rather than claiming every response contains live observations.
This is a client-visible timestamp semantic change; downstream/current full
lifecycle compatibility and actual browser rendering remain unqualified.

Per-instance operation identity fences old response, JSON, backoff and completion
writes across clear/stop/restart. The owned OpenSky signal is aborted at lifetime
invalidation; fixtures also deliver replies despite that signal to test the write
fence independently. Separate timer lifetime preserves future polling after clear
and rejects captured old callbacks after actual stop/restart. Shared weather
requests may finish but cannot repopulate the application cache or continue their
old airport sequence. Shared SDK cache effects/vendor transport quiescence are
not attested by those application fences; provider timeouts remain separate.

The original source fails three selected regressions for empty snapshots, late
feed after actual stop and late weather after clear. The first correction passes
104 app cases at its own recorded input boundary. Review then reproduces one
additional receipt-attribution failure for explicit snapshots; the final correction
passes all105 app cases with no skips, including16 new lifecycle/receipt cases.
Two existing low-level cases now assert the explicit unavailable sentinel rather
than conflating rate limits/missing states with successful empty arrays; their
throttle and decoding assertions remain. The final app build, maintained38-case
target/real packet and documentation authority pass. All33 final declared input
hashes remain unchanged; first-pass104 evidence is retained separately.
The tracker census is now117 source bodies/22 inline bodies; three slices are
self-reviewed and nine apps remain pending. Independent review, observation age,
other source findings, full retained lifecycle/receipt, hosted CI and delivery
remain open. No entry point, live provider, credential store, installed service,
Codex daemon or physical phone is activated.

Protocol inspection also finds a concrete access migration obligation under #442.
The current credentialed adapter emits Basic authentication, while
[OpenSky's current official contract](https://openskynetwork.github.io/opensky-api/rest.html#authentication)
requires OAuth2 client credentials and says Basic is no longer accepted. Its
[official client](https://github.com/openskynetwork/opensky-api/blob/master/python/opensky_api.py)
also treats null states as empty, which this correction preserves. No credentials
or authentication behavior are changed here; the source mismatch is documented
without claiming an actual credentialed provider probe. A live issue search for
OpenSky OAuth returns no match before retaining this obligation under #442.


### Flight Tracker local OpenSky OAuth migration — November 25

The credentialed adapter now uses the official OAuth client-credentials exchange
and Bearer GET instead of Basic. Fixed HTTPS token/state origins refuse redirects;
credentials are form-encoded and never placed in URLs. Existing per-field
keystore/environment precedence remains. A complete OAuth pair takes precedence
above retained legacy fields; partial or legacy-only configuration fails explicitly.
Anonymous mode remains only when no credentials are configured. No actual account,
stored credential, enrollment or anonymous-access setting is changed.

The application-owned helper has one runtime-private token record, monotonic early
renewal,65536-byte token response admission, safe Bearer/type/finite-expiry checks,
a15-second cancellation signal and lifecycle/configuration cache fences. Caller
cancellation cannot publish a late token or launch a subsequent feed request.
A confirmed authenticated401 permits one refresh/GET retry, and a second rejection
invalidates the cache; token exchange failures do not retry within that poll or
silently downgrade. Service operation ownership remains the serialization boundary;
this helper is not a general concurrent OAuth client. Ignored cancellation can
still require underlying transport settlement; vendor quiescence is not proved.

The preceding adapter fails two selected OAuth/legacy-refusal cases. The initial
increment passes131 cases at its retained source boundary. A further diagnostic
regression exposes the new TypeScript-private cache through object inspection;
it fails before runtime-private fields replace those fields. Final build and all132
app cases pass without skips, including27 new OAuth/helper cases. They cover fixed
endpoints, encoding, expiry, cache/config changes, byte limits, malformed responses,
provider-error redaction, deadline/cancel/reset, bounded401 handling, anonymous
policy and default object inspection/serialization. All38 final declared inputs
retain their hashes. The earlier131 result and diagnostic failure remain separate.

Race fixtures now wait for actual mocked request admission before clear/stop rather
than assuming synchronous dispatch through async auth. The test policy clears
operator OpenSky environment values before fixtures; all supplied values are
synthetic. The existing Basic-header case becomes an explicit legacy-refusal case
with environment restoration. App-owned credential/state inventory and README
record new keys, private cache and operator migration. The maintained38-control
packet,12-app state validator and renewed documentation authority pass. Flight
Tracker now binds11 source files/126 source bodies/22 inline bodies; three slices
remain self-reviewed and nine apps pending. Independent review, real account/vendor
acceptance, broader lifecycle/receipt/CI, browser/native/physical and delivery gates
stay open; no main or installed runtime is activated.

The official rate-limit contract also names
`X-Rate-Limit-Retry-After-Seconds`, while the retained adapter currently reads only
`Retry-After`. This is a further provider-admission obligation under #442 alongside
existing finite/range/configuration and observation-age work; no real rate-limit
probe is claimed. Source protocol reference remains the
[official OpenSky API contract](https://openskynetwork.github.io/opensky-api/rest.html).


During the final issue-update preparation, Extra becomes unmounted and the artifact
path raises ENOENT; disk7s1 remains listed with an empty mountpoint, and /Volumes/Extra
has the underlying system-volume device. The write never launches. Original build/
test/audit children have already exited zero and the last38-input readback matches,
but current external-artifact readback is unknown. A small explicitly local private
recovery note retains terminal outcomes; no mount/repair, write through the empty
mountpoint or test replay occurs. The volume admission/recovery obligation remains
open separately from source OAuth qualification.


The volume subsequently returns without a mount/repair command. All38 original
input hashes match the explicit local recovery snapshot/current source, and the
132-test/audit/state/authority reports match. The expected compiled-privacy JSON
result is missing despite its recorded zero exit; its original artifact binding
remains unknown. This is bounded readback, not whole-volume identity/custody
acceptance. Keep the original missing result and qualify any future artifact proof
with supported capture as new evidence rather than historical recovery.


### Fresh emitted OAuth contract with owned capture — November25

A new private non-native qualification composes Codex's existing profile/stage APIs
for an isolated current TypeScript build and emitted helper contract. All44 selected
inputs and four Node/compiler executable/core observations match before/after.
The fresh helper equals the current workspace bytes. Nine assertion groups pass
for source/module pins, anonymous/form/endpoint policy, cache/privacy, rotation,
reset/cancellation and legacy refusal. The final controller and both original
children exit zero; four full original streams have exact size/hash/EOF bindings.
The780-byte summary hashes persisted results and stays below the unchanged2KiB
cap. Historical metadata readback gives12 rows/zero unavailable; four private
streams remain outside metadata projection and no liveness is inferred.

Preserve the first caller's record-limit exit1 after successful children, and the
second compact caller's failed live-observation digest readback. Corrected caller
attempts have distinct immutable plans; prior plans/evidence remain intact. This
is separate current emitted acceptance, not recovery of the missing old privacy
result. Existing132 app/38 audit results retain their source boundaries and are
not rerun or combined with these nine groups. The composition is private/scoped;
continuous or transitive source/tool custody, broader runner/volume adoption,
independent review, real provider/CI/native/runtime and delivery stay open under#442.


### Flight Tracker provider admission and named specification — November25

The adapter now reads provider-specific retry seconds and standard Retry-After,
uses the longest valid server wait/local backoff floor and does not shorten server
cooldown to the local exponential cap. Finite safe delays are rounded upward;
invalid signals use local backoff. A monotonic guard prevents forward wall-clock
adjustment from allowing an early retry. Coordinates delegate to the existing
public shared navigation validator, dropping invalid positions without normalizing
them. Non-finite optional numbers become null while zero remains observed.
Decimal safe-integer settings bound history capacity1..10000, poll/backoff windows
1..2147483647ms and fetch spacing0..2147483647ms, with ordered backoff bounds.
This is per-request/provider and per-aircraft policy, not full schema/age/global
memory or live vendor acceptance. Runtime values are not changed on an installed service.

The preceding adapter fails all four selected regressions. The owned observer
retains that original nonzero exit and unsuccessful sequence separately. The
current six-stage qualification passes build, all172 app cases (40 new),38 audit
controls, real packet,12-app state inventory and documentation authority. All94
selected inputs, both source memberships and eight selected tool/core observations
match; all12 original streams have exact count/hash/EOF bindings. The compact
summary hashes persisted results, and source profiles match before/after.
These observations do not establish continuous/transitive source/tool custody.
Tracker census is11 files/128 source bodies/22 inline; three slices/nine apps remain.

The first authority gate correctly refuses the wrapper's accumulated prose above
16384 characters. Six genuinely named Flight Tracker requirements/scenarios move
byte-for-byte into specs/flight-tracker.md, declared alongside component.md in
explicit specification_roots. Other wrapper intent and its canonical baseline
paragraph remain. The normal authority gate then passes after documentation
self-review; no cap, CLI, generated lock, baseline or retained receipt is rewritten
to hide the refusal. Full lock/readmission/receipt and independent review stay open.
Private capture remains local; no account, provider, main, installed runtime, native
app, phone or Codex daemon is activated. Existing other findings and complete
retained/hosted delivery gates remain open under#442.


### Flight Tracker explicit demo admission and source labels — November25

The preceding entry point opens the constant-data WebSocket publisher on ordinary
launch, while service startup always seeds two sample weather routes and claims
“demo mode” from unrelated legacy API keys. Twelve of13 new desired assertions
fail against that preceding source (original child exit1 retained); the signed
fixture exclusion already passes. All29 selected negative source preimages are
reconstructed only after matching their captured hashes, without replay.

Normal startup now creates neither sample routes nor demo listener/publisher.
FLIGHT_TRACK_DEMO=1 explicitly opts in; absent/0 disables and other values fail
before startup with a fixed diagnostic. All five demo frame types carry source
and synthetic labels, route records/logs identify DEMO, and the connection greeting
uses CONNECTION_STATUS for transport only. This changes the old greeting type;
consumers must handle the new type. HTTP OpenSky snapshots/tracked aircraft stay
separate, and optional samples do not turn off provider polling. Signed E2E
instances never start the demo listener.

Six captured stages pass: app build/all186 tests (14 new),38 audit controls, real
packet,12-app state inventory and normal authority after documentation self-review.
Independent readback matches95 selected inputs, both app source/test memberships,
nine selected tools/core observations, all12 original streams by EOF/hash/size and
the persisted-result digest. Metadata status exposes32 historical rows/zero
unavailable;12 private streams remain outside projection. Tracker census is11
files/129 source bodies/22 inline, still three slices and nine pending apps.
These are selected before/after observations, not continuous/transitive custody or
arbitrary descendant settlement. Entry-point control flow is evaluated with stubbed
process/network owners; it is not real process signal/shutdown or provider evidence.

Keep independent review, serializer/plugin/conversion/scaffold and other provider/
age/global-memory/browser findings, normal lock/readmission/full retained receipt,
hosted CI and delivery open under#442. No installed/runtime/provider/account/native/
phone or Codex daemon action occurs. Private evidence remains local.


### Flight Tracker legacy serializer admission — November25

The retained MessageSerializer previously cast arbitrary parsed JSON into its
claimed envelope/type and logged raw parser exceptions. Current retained source
contains no production caller of this helper; its timestamped envelope differs
from the actual listener/demo frames. The inspected common G1000 envelope also
has different version/id/channel/topic semantics. This correction does not compose
or merge them and does not establish external consumer compatibility.

The helper now admits at most65536 UTF-8 bytes, a non-null/non-array object, one
of its five existing types, nonnegative safe-integer timestamp and own payload.
Opaque null/false/zero payloads remain valid, extra envelope fields are discarded,
and parser/validator failures return null silently. Without a caller validator,
payload type remains unknown; generic-only typed claims now require a validator.
Serialization passes through the same envelope/output bound with a fixed error.
Payload JSON semantics remain ordinary; payload/domain validation, freshness and
allocation before encoding are outside this envelope guarantee.

The preceding helper fails23 of34 desired assertions, with11 passing; original
exit1/unsuccessful sequence and all30 selected source preimages remain separately
hash-bound. A virtual source file tests the public TypeScript overload contract
without writing a fixture into the application tree. The current six-stage owned
capture passes build/all220 app cases (34 new),38 audit controls, real packet,
12-app state inventory and normal authority after documentation self-review.
Readback matches96 selected inputs, source/test memberships, nine selected tool/
core observations, all12 original streams by EOF/hash/size and persisted-result
digest. Metadata status has34 historical rows/zero unavailable, with12 private
streams outside projection. Tracker census remains11 files/129 source/22 inline
bodies; three self-reviewed slices and nine pending apps. Selected before/after
observations do not establish continuous/transitive custody or arbitrary descendant
settlement. A temporary resource dispatch hold cleared after three native memory
pressure samples showed73% free and no swap; no other job or data was changed.

Aviation#442 retains external caller/protocol migration, independent review,
plugin/conversion/scaffold/provider/age/global-memory/browser findings, generated
lock/readmission/full retained receipt, hosted CI and delivery. No entry-point,
provider/account/credential, installed/native/phone or Codex daemon action occurs.


### Flight Tracker shared display units — November25

Aviation#631 tracks the existing #442 inline-conversion finding without discarding
that near-cap parent body. The HTTP adapter now projects additive display altitude
feet/speed knots through the existing public navigation convert/speedConvert APIs.
Raw SI observations, fixture tags, nullish geometric-over-barometric preference and
track history remain. Null/nonfinite inputs and conversion overflow become unknown;
zero and negative altitude remain values. Tooltip/table formatting consumes display
fields with no local conversion or raw-SI fallback. No shared SDK or lock is changed.

The preceding adapter/view fails all12 desired assertions. Current six-stage owned
capture passes build/all232 app cases (12 new),38 audit controls, real packet,
12-app inventory and normal authority after documentation self-review. Actual
loopback GETs plus the served main inline script, executed with controlled DOM/map/
network adapters, verify SDK substitution, zero, unknown, negative altitude,
overflow, missing display and source-state/history preservation. This is VM source
composition, not actual browser/layout, provider, native or physical acceptance.

Readback matches97 selected inputs and source/test memberships, nine selected
executable/core observations, all12 original streams by EOF/hash/size and saved-
result digest. Metadata status:31 historical rows/zero unavailable/12 private
streams outside projection. Tracker census is11 files/132 source/22 inline bodies;
three self-reviewed slices/nine pending apps. Selected before/after observations
do not establish continuous/transitive custody or arbitrary descendant settlement.
Independent review and full retained/readmission/receipt/CI/delivery remain open,
as do other #442 plugin/scaffold/provider/age/global-memory/browser findings.
No installed/runtime/account/provider/native/phone or Codex daemon action occurs.


### Flight Tracker plugin owners — November25

Aviation#632 carries #442's existing dropped-initializer/dead cleanup-loop finding.
Registration remains synchronous/void but stores unique stable identity only while
cleanly stopped, without initialization. Startup awaits attempted owners in order
before timers/provider work. Startup rollback and stop fence/clear polling before
awaited reverse cleanup; one failure does not skip other owners. Only successful
cleanup releases ownership. Fresh registered/owned/failure status exposes unresolved
cleanup, which blocks reset/reinitialization without automatic retry/recovery.
Shared service transitions remain unchanged. Trusted plugins are not isolated,
hanging promises are not forcibly settled and optional callbacks/main stay uncomposed.

The preceding source fails all20 desired cases. Current six-stage capture passes
build/all252 app cases (20 new),38 audit controls, real packet,12-app inventory and
normal authority after documentation self-review. Synthetic controls exercise
ordered delayed initialization, delayed reverse destruction, sync/async partial
failures, later startup failure, retained failed cleanup, duplicate/mutating IDs,
reentrant registration, restart, defensive status and separate instances. All108
negative preimages match their captured hashes. This does not activate real plugins,
prove external compatibility, settle uncertain plugin effects or authorize recovery.

Readback matches108 selected inputs (including selected common lifecycle source/
output), source/test memberships, nine tool/core observations, all12 original
streams by EOF/hash/size and saved-result digest. Metadata:31 historical rows/zero
unavailable,12 private streams outside projection. Tracker census:11 files/135
source/22 inline bodies; three self-reviewed slices/nine pending apps. Selected
before/after observations do not establish continuous/transitive custody or
arbitrary descendant settlement. Independent review, external/owner recovery,
remaining scaffold/provider/age/global-memory/browser findings and full retained/
readmission/receipt/CI/delivery stay open. No installed/runtime/provider/account/
native/phone or Codex daemon action occurs.


### Flight Tracker provider identity/type admission — November 25

[#633](https://github.com/jordanhubbard/Aviation/issues/633) now owns the local source
correction for malformed provider IDs and truthy ground-state coercion. Valid IDs
are bounded before trimming, checked as six hex characters and stored lowercase.
Ground state requires an actual boolean. Optional callsign/country text is bounded
to 64/128 UTF-16 code units, trimmed and checked for controls/line separators;
invalid labels become the existing empty/Unknown sentinels without logging input.
Shared coordinate and finite-number admission retains false/zero/null semantics.

The preceding source fails both selected provider regressions. Corrected source
passes all 266 app tests (14 new), TypeScript build, 38 audit controls and the
function/state inventories. Documentation authority passes separately after the
authored contract and explanatory review are reconciled. Current readback matches
109 selected inputs and nine selected tool observations. All 11 original stage
outcomes and 22 complete stream size/hash/EOF bindings are retained. This is
guarded selected-source/direct-child evidence, not transitive execution custody.
The only later changes to the test-qualified input set are documentation explanation
and its review marker; application tests are not presented as a fresh lifecycle run.

Retain the first full run's 260 passes/six failures: five unrelated tests used
non-hex/short placeholder IDs, and the new undefined fixture selected its helper's
default false. Correct those fixtures without weakening validation or assertions.
Two authority-marker refusals remain separate, including one caused by adding
review prose after capturing the earlier fingerprint. The census is now 136 source
bodies/22 inline bodies, with three static slices reviewed and nine apps pending.

[#634](https://github.com/jordanhubbard/Aviation/issues/634) records the separately
observed provider-text/Leaflet tooltip sink. Static source passes a concatenated
provider label to bindTooltip; safe text/DOM rendering and browser regression remain
open. Bounded labels alone do not make HTML safe. Independent review, observation
age, full provider schema/duplicates, global memory, actual vendor/browser/native
acceptance and full retained lifecycle/receipt/CI/delivery remain open. Source is
local/unpublished; no main, provider account or installed service is activated.


### Flight Tracker literal tooltip, label layout and custody boundary — November 25

[#634](https://github.com/jordanhubbard/Aviation/issues/634) now has a local source
correction using a fresh textContent-populated span and reuse of the existing
Leaflet tooltip owner on update. Provider markup remains literal, fallback and
unit projection are preserved, and repeated updates retain one tooltip.
[#635](https://github.com/jordanhubbard/Aviation/issues/635) retains a newly measured
layout failure: document widths 1375/452 at desktop/mobile widths 1280/390. Sidebar
containment and wrapping fix that overflow; a later explicit bounded tooltip width
fixes a one-character column and clipping found by screenshot review after the
initial geometry assertions passed. The stronger checks require a readable width
and the complete tooltip box inside the map.

The complete 268-test application suite, build, 38 audit controls and function/
state/authority children pass at the recorded pre-width source boundary. The later
product change is one CSS width declaration, qualified separately by fresh build,
static packet, two reported-passing real-Leaflet desktop/mobile cases and accepted
screenshots. This is not a fresh complete application regression. The fixture uses
page-SRI-pinned local Leaflet assets, synthetic service/local tiles, the actual
local explanation widget and one exact feedback-script stub. Other unexpected
requests, HTTP errors and console/page errors remain failures. No provider/account
call or application main is activated.

Final browser qualification is refused under
[#636](https://github.com/jordanhubbard/Aviation/issues/636). Three retained attempts,
including the changed-CSS follow-up, report both browser cases passed and normal
owned Chrome exit 0/no signal/no recovery, then fail the final executable observation.
Only Chrome change-time differs; its content SHA256, device/inode, size, mode and
modification time match. The cause is unknown. A names-only probe observes
com.apple.provenance; no values or attributes are changed, and its presence is not
causal evidence. The final caller persists explicit refused state and exits 2.
Do not replace custody admission with process success or weaken the guard.

Readback matches 116 selected source pins, nine other selected tool observations,
29 original stage outcomes and 58 complete stream size/hash/EOF bindings. Retain
the preceding string-sink failure, wrong private recipe count 166 versus 268 actual
passes, missing isolated CommonJS package context, browser layout/tooltip-owner
failures, omitted shared-widget routes and rejected visual result. The script now
requires an isolated build's exact application package context and captures failed
layouts/screenshots. Both full prior view requirements moved intact to the declared
view specification root before the explicit owner amendment; the canonical wrapper
baseline matches HEAD byte-for-byte. No prose bound is raised or intent dropped.

The census remains 136 source bodies/22 inline bodies, three static slices reviewed
and nine apps pending. #634/#635 implementation items are checked, but local full
acceptance and independent security review/lifecycle/current receipt/CI/delivery
remain open. #636 is the next admission question; no further unchanged repeat is
planned. Other provider/schema/age/global-memory, native/owner/runtime and whole
program acceptance remains open. Source stays local/unpublished.


### Preflight Check source/state inspection — November 25

Complete inspection reads app.js, calculations.js, HTML/CSS, Dockerfile and retained
nginx configuration. The application composes the shared loading module, local
profile/risk input, reference links/widgets and presentation. Its domain model is
the built public weight-balance realization; Docker copies that module and aircraft
module to the existing browser adapter URL. The app's duplicate envelope-sort/limit
check is removed, leaving common calculation validation authoritative.

[#637](https://github.com/jordanhubbard/Aviation/issues/637) now has bounded exact
legacy-compatible record admission, strict boolean risk flags, no automatic restore
write/delete and visible profile/risk save/clear errors beside editable state. SDK
validation precedes profile restoration; resources are bounded before creating rows.
The state inventory replaces destructive fallback with preserve-and-report semantics
and retains cross-tab last-writer-wins and older-client rollback limits.

Two selected preceding-source controls fail. Final source passes23 Node loading/
state/UI methods and the new maintained Make target; root test-node includes that
target after SDK builds. The UI fixture transpiles the actual app module against
controlled DOM/storage adapters and the real built SDK. It is not real-browser
acceptance. The initial20-method scope remains separate. The38 existing audit
controls,12-app state inventory and documentation authority pass. Final47 selected
source/tool pins, nine original stage outcomes and18 full stream size/hash/EOF
bindings match; no private browser storage, account or application main is accessed.

The mixed public-root audit candidate is refused by complete-membership admission:
it listed three JS modules but omitted adjacent HTML/CSS, while packet entries only
support JS/TS. Retain the original source_membership_changed exit1 and candidate.
[#639](https://github.com/jordanhubbard/Aviation/issues/639) owns a proper mixed-root/
executable-content contract; no membership filter, code relocation or bound weakening
is substituted. The public packet remains three static slices/nine pending apps.
The private candidate census of59 bodies is not maintained admission or a whole-
program duplication proof. External widgets and source/provider behavior stay
separate.

[#638](https://github.com/jordanhubbard/Aviation/issues/638) records two additional
source findings: old results persist after loading/profile edits/removals, and
blank flight inputs become zero. They remain unimplemented. Actual browser custody
#636, independent state/security review, full lifecycle/current receipt/CI and
authorized delivery remain open. New source is local/unpublished; native holds,
provider/account state and installed services are unchanged.

Read-only #636 investigation narrows retained change-time updates to startup and
observes stable identity across three no-launch reads. The four-second filtered
security-log query has no matching events; cause remains unknown. Two cached image
probes reveal no usable browser at the named accessible paths, with one root cache
inaccessible rather than absent. Both containers exit0 and exact removal is verified.
No browser, tool/image installation, security-attribute change or guard weakening
occurs in those probes; no alternate carrier or browser acceptance is established.


### Preflight current-loading publication source checkpoint — November 25

[#638](https://github.com/jordanhubbard/Aviation/issues/638) now has local source
that requires explicit station loads, takeoff fuel and burn, preserving entered
zero. Restored profiles leave flight loading unknown. Relevant input events and
successful station/envelope row changes revoke the table/reference and ask for
Calculate; unrelated risk/chart edits and refused capacity additions preserve an
unchanged result. Explanation and late widget initialization check a captured
input snapshot without recomputing. Profile-save zero-load validation neither
publishes a flight nor replaces a current table. Shared SDK math is unchanged.

Four selected preceding-source controls fail. The initial35-method pass is retained
separately from the final maintained37-method shared-SDK/state/controlled-DOM pass.
The38 audit controls, three-slice/nine-pending packet and12-app state inventory pass.
The first authority child exits2 for the stale documentation review marker; after
reviewing the current specification/implementation boundary, the corrected authority
child exits0. Final48 selected source/tool pins and eight original child records/
16 complete streams match. The only change after the four successful maintained
checks is the reviewed documentation marker. Original failures are retained.

This is source qualification, not actual-browser/provider acceptance. #638 remains
open for #639 mixed-root admission, #636 browser custody, independent state/security
review, full lifecycle/current receipt/CI and authorized delivery. All original
roadmap, session-log, native/owner/provider and runtime requirements remain open
where previously recorded. Source stays local; no browser, phone, account,
installed service, daemon or publication is changed by this checkpoint.


### Mixed-root function-audit admission — November 25

[#639](https://github.com/jordanhubbard/Aviation/issues/639) now has a separate v2
packet with pinned TypeScript/parse5 identities and script/HTML/opaque-CSS entries.
V1 compatibility remains. Complete directory membership, byte/path/link bounds,
source hashes and final input fences remain enforced. HTML declarations distinguish
inline/module/external scripts, decoded on* handlers and inert template contents;
unknown/dynamic/unsupported active-document constructs refuse. CSS is explicitly
not analyzed, with no zero-body or non-executability proof. External resources,
generated/runtime behavior, semantic duplication and behavioral acceptance remain
unproved; no application source or browser is executed by the checker.

The maintained target passes71 controls and the real v2 packet; the initial68 pass
and four preceding-source failures remain separate. Two deliberately weakened
HTML-count/CSS-final-fence variants each fail their targeted control. Preflight's
complete five-file public root is now admitted:69 JS bodies, one HTML document,
four external script tags (one module), zero inline/handler declarations and one
opaque CSS asset. Static coverage advances to four slices/eight pending apps. This
is complete member admission for that root, not complete executable-content or
whole-program proof.

The37 Preflight regression methods,12-app state inventory,38-file harness inventory
and GitHub tracking checks pass. Documentation authority initially refuses the stale
review marker with exit2, then passes after review of the current specification and
implementation. Final107 selected source/tool/parser inputs and14 original child
records/28 full streams match; only the reviewed marker changes after the five
successful maintained checks. Frozen offline installation admits the already locked
parser after retaining an offline registry-metadata failure that changed no package
files. The first two-mutant wrapper stops after its expected first failing child;
the distinct asset-fence control runs in its own sequence, without replaying it.

#639 remains open for independent review and broader semantic/behavior/lifecycle/
receipt/CI/delivery gates. #637/#638 still require actual-browser #636 custody and
broader acceptance. No custody guard, OS policy, native hold, provider/account,
phone, installed service, daemon or source-publication boundary is weakened.


### Flight Tracker stale React scaffold retirement — November 25

The declared TypeScript configuration includes src/index.ts and excludes the old
src/index.js. The latter imports an unresolved ./App and undeclared React packages.
The package main/start and both container launch paths use emitted dist/index.js;
existing HTTP/view tests explicitly import src/index.ts. A bounded complete literal
reference scan over the app, deployment and workflows finds no src/index.js caller
(exit1 with empty streams). This scoped result does not prove absence of external
consumers. The146-byte scaffold is retained privately and removed from source,
without changing implemented entry bytes, handlers, dependencies or launch paths.
The authored view requirement and exact audit packet membership reflect retirement.

The app-only build and all268 Vitest tests in14 files pass. Maintained71 audit
controls and the real packet pass: Tracker has10 source files,136 source bodies
and22 inline bodies; program static coverage remains four slices/eight pending apps.
The12-app state and38-file harness inventories and tracking validation pass.
Authority first refuses a stale review marker (exit2), then passes after reviewing
the current specification/implementation boundary. Final131 selected source/tool
pins and12 original child records/24 full streams match, with only the reviewed
marker changing after the five successful maintained checks. Installed/runtime,
actual browser, independent review and full lifecycle/current receipt/CI/delivery
acceptance remain open. No app main, vendor, account, phone or daemon is activated.

A syntax-only preparation exposes a separate visibility blocker:
[#640](https://github.com/jordanhubbard/Aviation/issues/640). Selected Node22.23.5
returns0 with empty streams for the ambiguous legacy .js containing ESM and JSX.
The same bytes in .mjs return1 with the JSX SyntaxError; a valid explicit-module
control containing an unexecuted throw returns0. The shape matches the reported
condition in [Node#65202](https://github.com/nodejs/node/issues/65202), whose upstream
closure does not qualify this installed carrier. No general dispatch failure is
inferred. A scoped literal caller search finds the host recording-origin fixture
already selecting module grammar explicitly, without proving wider/historical
adoption. Preserve the original wrong expected-exit assertion and the pre-dispatch
52-character label refusal; no label bound or syntax guard is weakened.


### #640 maintained module-caller checkpoint — November 25

The Omni recording-origin source test now qualifies its existing explicit stdin
module parser before accepting the real extracted inspector. It checks a valid
module with an unexecuted throw, the actual inspector plus an invalid declaration,
and the unchanged actual inspector. Spawn errors/signals, unexpected status or
unexpected valid-source output refuse within the existing10s/4096-byte bounds.
Only test admission changes; production inspector/runtime code is unchanged.

All six maintained methods pass on the selected Node22 and installed default Node
carriers. A synthetic always-success carrier passes the preceding selected test
but fails the strengthened invalid-module control. Separately, the preceding test
already rejects omission of the module flag for stdin with a CommonJS import
SyntaxError. That is not the ambiguous .js filename case and is not evidence of a
missing-grammar production bug. The two grammar contexts remain distinct.

Nine selected current source/tool pins, five original test-process outcomes and
ten complete streams match. The first private wrapper expected the wrong outcome
for the missing-grammar control. Its outer shell ended0 after a later disk query;
the Python wrapper exit was not separately observed and a metadata correction
retains that unknown. The test child's original exit1 is retained. Counts remain
six methods per carrier; the three parser probes are not additional test methods.

[#640](https://github.com/jordanhubbard/Aviation/issues/640) stays open for remaining
caller/context inventory, wider/historical adoption, independent review and full
lifecycle/current receipt/CI/delivery. This neither fixes the installed ambiguous-
file carrier nor requalifies previous logs, native/physical/runtime behavior,
browser custody or the whole roadmap. Source remains local and unpublished.


### Aviation Chat request/error source checkpoint — November 25

[#641](https://github.com/jordanhubbard/Aviation/issues/641) now has bounded actual
string request admission before context/history/gateway effects. Decoded identity
code units remain unchanged; non-string/blank/oversized identities or invalid
optional conversation IDs no longer coerce or silently select a default. Message
and decoded JSON resource bounds are explicit. Parser errors return fixed JSON
400/413/415 categories; caught dependency failures return fixed500 diagnostics
without reading/stringifying the thrown value or replaying uncertain operations.
Signed E2E/run/route gates and the synthetic no-gateway/no-memory path remain.
The state inventory now exposes context-file, global/concurrent history and provider
schema gaps instead of an empty Chat gap list.

Four preceding real-Express HTTP controls fail (non-string identity, null-root JSON
response, private exception exposure and malformed JSON). The first compile exits2
on Object.hasOwn under ES2020; the source is corrected without changing the target.
Retain the separate initial45-method pass. Final app build/all51 methods pass
(45 request/6 memory), with actual request handlers, SDK E2E verifier and controlled
context/memory/credential/gateway/explanation dependencies. Importing the module
captures its boot listener; only disposable loopback fixture listeners run. No live
service, private context/credential store, provider/account or browser is probed.

The71 audit controls and real packet pass: Chat remains a complete three-file
slice with17 source bodies/one inline body. Coverage stays four slices/eight pending
apps. The12-app state/38-file harness inventories and tracking checks pass.
Documentation authority first exits2 for a stale review marker, then passes after
review of current specifications and implementation. Final115 selected source/tool
pins and11 original child records/22 full streams match; only the reviewed marker
changes after the five successful maintained checks. These observations are not
continuous/transitive custody or whole-program behavior proof.

#641 and #442 remain open for independent state/security review, real consumer/
provider/browser and full lifecycle/current receipt/CI/delivery. Context confinement,
global/expiring/concurrent history and response schema remain separate open work.
Native ownership holds, #636 custody, original session-log/owner/runtime requirements
and publication limits are unchanged. Source stays local and unpublished.


### Aviation Chat descriptor-based context reader — November 25

[#642](https://github.com/jordanhubbard/Aviation/issues/642) now delegates context
selection to a fixed Python3.9+ standard-library helper. An operator-selected root
alias resolves once; held root/app directories and relative no-follow opens confine
descendants. Only regular single-link files up to65536 bytes and strict UTF-8 are
admitted. Bounded reads, file stamps and root/app/file publication fences reject
change; descriptors close on success/failure. Confirmed absence permits fallback;
unsafe/unavailable sources never silently become optional context. The Node adapter
validates exact bounded JSON and requests a2s SIGKILL timeout without claiming hard
kernel/descendant settlement. Its child gets a minimal environment and no gateway
credentials. Context failure now has fixed500 App context unavailable response and
fixed diagnostic; gateway exceptions retain their separate fixed category.

The existing root/priority contract is preserved, including empty primary files and
non-path identities. Build packages the helper beside the emitted module. Docker
source declares Python3; no global tool is installed and the production image is
not built/qualified here. Only disposable contexts/loopback fixtures are accessed.

Four selected preceding controls fail for file/app symlinks, oversized input and
invalid UTF-8. Mac admission rejects both directory-fd proxy path candidates with
ENOENT, so no lexical-only downgrade is substituted. Final maintained host target
passes53 Vitest methods (including real-helper HTTP composition),14 Node wrapper
checks and9 Python race/cleanup methods. A cached Linux Node20.19.2/Python3.15.2
carrier independently passes the same14 wrapper/nine reader methods. That carrier
is not the production Docker image; its read-only mount contains only selected
source/fixtures and its network is disabled. Both exact owned containers are absent.

The first Python fixture records five failures/three errors because its interposed
open was not declared in the capability set; the fixture is corrected without
weakening production checks. The first Linux run retains11 passes/three fake-carrier
failures. The corrected fixture removes PATH fallback, requires execution markers
and uses an explicit executable temporary mount; no unverified cause is promoted
to product failure. Earlier successful scopes and both stale authority exits remain
separate. The exact preceding compiled artifact is recovered by hash, not passed
off as an originally retained copy.

Current71 audit controls,12-app state/38-file harness inventories, tracking and
reviewed authority pass. Final120 selected pins and22 original child records/44
complete streams match; only the reviewed marker changes after the final five
successful checks. Packaged helper bytes and the compiled wrapper match the Linux
inputs. This remains selected observation, not continuous/transitive custody.

Chat is now explicitly pending in the static packet: its new executable Python is
unsupported by the JS/HTML/CSS-only auditor. Coverage is three slices/nine pending
apps; no helper is hidden outside src or called an opaque asset. #642 stays open
for Python static admission, independent review, production image/consumer/runtime
and full lifecycle/receipt/CI/delivery. Global/concurrent history, response schema,
#640 wider adoption, #636 custody and every prior original roadmap/native/owner/
session-log/runtime gate remain open. Source is local and unpublished.


### Python static admission for complete Chat source — November 25

[#642](https://github.com/jordanhubbard/Aviation/issues/642) now has v3 static
admission for all four source members, retaining v1/v2 behavior. Exact CPython3.15.2
AST parsing counts def/async-def/lambda bodies without target imports/evaluation;
class/module/comprehension/generated execution remains unproved. Source byte hashes
include BOMs, and the total source budget now counts raw bytes. Python parser/
protocol/source/count mismatches and bounds refuse; previous complete membership,
link/path and final source/packet/catalog fences remain. This is explicit syntax
inventory, not executable validity, ownership, semantic duplication or behavior.

Four preceding controls fail. Retain the initial90-method pass and the expanded
97-pass/two-failure scope where shebang carriers had no execution markers before
timeout. Protocol fixtures now invoke the selected Node binary directly, preserving
production selection/limits and requiring actual execution. Final99 controls and
the real packet pass on the host and copied Linux source tree. Actual Python3.12.16
is refused by the exact parser contract. The Linux run uses the cached Node20/
CPython3.15.2 carrier with selected source/pure-JS dependencies, read-only mounts,
network disabled and explicit temporary execution; its exact container is absent.

The complete Chat slice has21 explicit source bodies (five Python) and one inline
browser body. Coverage returns to four slices/eight pending apps without relocation
or opaque Python classification. The12-app state/40-file harness inventories,
tracking and reviewed authority pass. CI source parsing verifies a separate exact
audit interpreter with update-environment=false and explicit executable output;
the native-build Python3.11 environment remains unchanged. Hosted CI has not run.
The first CI probe's missing-PyYAML refusal remains; an existing workspace YAML
module completes source validation without installation or a dependent launch
after refusal.

Final128 selected source/tool inputs,89 Linux inputs and15 original children/30
full streams match. Only the reviewed documentation marker changes after the four
successful maintained checks; the stale review exit2 remains. All four runtime
source hashes match the prior context checkpoint; its53/14/9 app checks are read
back, not rerun or counted as new AST tests. Source observations are not continuous/
transitive custody. Independent state/security review, actual production image/
consumer/runtime and full lifecycle/receipt/CI/delivery remain open, alongside
all original native/owner/session-log/browser/provider/global-history requirements.
No global tool, account, installed service or daemon is changed; no push/publication.


## Chat bounded ephemeral history source checkpoint (#643)

[#643](https://github.com/jordanhubbard/Aviation/issues/643) implements authored
128-scope/8MiB charged global bounds,3MiB per scope, twenty turns and30-minute idle
expiry. Detached arrays/turns, one active token per tuple, worst-case reply capacity
reservation and synchronous pair publication preserve tuple/default compatibility.
Unexpired state is never evicted to admit growth. Fixed409/503/502 categories and
CORS-exposed ephemeral/empty-or-retained headers make refusal/policy explicit.
Active operations retain bounded capacity through expiry/disconnect until actual
promise settlement; no provider deadline, abort, auto-replay, durable-memory or
hard JavaScript heap claim is made. Full provider response admission stays open.

Four preceding memory regressions fail. Initial76-method app scope passes;
expanded78 first passes77 and fails its deliberate-disconnect fixture because
Node events.once rejects the expected socket error. The fixture now waits for the
owned close event directly, with production unchanged. Final build/all78 Vitest
methods (20 memory/58 HTTP),14 Node wrapper and9 Python reader methods pass. Tests
use actual store/Express composition with controlled gateways and disposable
loopback only, never real histories/accounts. Independent state/security review,
real consumers/runtime, full retained lifecycle/current receipt, hosted CI and
source delivery remain open. No service/native/device/daemon action or push occurs.


## OpenClaw SDK transport source checkpoint (#644/#645)

[#644](https://github.com/jordanhubbard/Aviation/issues/644) owns retained SDK
transport policy: finite request inputs/4MiB serialization, credentialed redirects
disabled,256KiB streamed UTF8 JSON/8192 reads, strict consumed fields and fixed
safe errors. A module-wide32-send budget includes unsettled fetch/read/cancel
operations. A30s abort request (optional shorter bounded timeoutMs) fences late
publication, without a hard settlement or remote-side quiescence guarantee.

Five preceding regressions fail. Initial dual CJS/ESM build and73 SDK methods pass;
review tightens empty query/fragment delimiters and balanced charset quotes with
four more controls. One45s qualification budget requests termination before a
zero build exit at48.78s; that attempt remains unqualified, and its dependent SDK
methods never launch. Selected direct-child/parent/group readback is empty before
the separate90s-budget rerun, which passes both builds and all77 SDK methods.
Final actual Chat composition passes86 Vitest (20 memory/66 HTTP),14 Node wrapper
and9 Python reader methods. Owned loopback fixtures use the actual emitted SDK,
fixed synthetic credentials and native fetch for valid/schema/size/error/redirect
and stalled-header/body cancellation. Emitted CommonJS/ESM files separately pass
14 assertion groups/12 owned gateway requests, with zero redirect-target requests.
These are local source observations; no real provider, history or account is used.

[#645](https://github.com/jordanhubbard/Aviation/issues/645) records newly observed
ChatPanel draft loss on uncertain failure, unchecked/unbounded local state and
missing prop/unmount completion fences/ephemeral-history UI. Its implementation
and browser/independent acceptance remain open, separately from the transport.
SDK source is outside the application-only static packet; its build/tests do not
expand the four admitted application slices or establish domain duplication proof.
Independent state/security review, real consumers/provider/runtime, full retained
lifecycle/current receipt, hosted CI and authorized delivery remain open for #644.


## ChatPanel protected state source checkpoint (#645)

[#645](https://github.com/jordanhubbard/Aviation/issues/645) now specifies and
implements bounded in-page scope/draft/uncertainty/visible-history state. Exact
origin tokens, owned abort/settlement fences and fresh-version confirmed local
clear protect against prop/unmount, late completion and newer-draft deletion.
The selected app/user/proxy saved list exposes recovery without enumerating other
groups. Typed, bounded UTF8/JSON own-content admission and fixed errors keep raw
provider diagnostics out. Explicit empty/retained/unknown context status avoids
claiming durable memory or replaying local history. No disk persistence is added;
page reload/close still loses drafts and is disclosed.

Initial DOM setup fails four times because jsdom lacks the existing scrollTo;
the corrected shim then confirms all four preceding recovery regressions. Retain
ES2020 Array.at and typed Headers fixture compile refusals, the74-pass/seven-fail
scope and later99/101/102 source increments separately. Cross-realm response bytes
require native view/width admission rather than instanceof; two erroneous fixture
scope assertions are corrected without narrowing the authored recovery contract.
Final exact compiler/all102 UI methods pass (34 state,16 ChatPanel DOM,52 existing
UI regressions). Emitted public ESM entry passes six static-render groups without
network. This does not qualify actual browser rendering, layout, accessibility,
independent review or real consumers/provider/runtime. The unchanged #636 custody
hold is not bypassed or retried. UI package source lies outside the application-
only static packet and does not expand its four slices/eight pending apps.

The first package-wrapper build prints compiler failure, exceeds90s and settles
at218.5s with direct exit2/termRequested=true; dependent tests never start. No force
signal is sent: two external guards refuse before signaling. The owning Omni
[issue #15](https://github.com/jordanhubbard/codex-ios/issues/15) records supported
original-Popen bounded termination follow-up. Direct selected compiler/test entry
points qualify the final UI source separately. Full lifecycle/current receipt,
hosted CI, independent review/browser/real runtime and authorized delivery stay open.
