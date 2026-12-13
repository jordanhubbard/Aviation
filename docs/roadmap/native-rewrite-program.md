# Native rewrite program

- **Status:** active
- **Owning queue item:** [ADOPT-002](active-work.md#adopt-002)
- **Completion / archival evidence:** pending while ADOPT-002 remains open

The retained implementation at `components/legacy-project-wrapper/implementation` remains source-authority
until each boundary earns transfer under ADR 0002.

The application, package, asset, harness, and top-level ownership map is in the
[native boundary inventory](native-boundary-inventory.md). Classification is complete;
the retained implementation remains release authority until each public boundary is
regeneratively qualified and transferred.

## Current owner scope

G1000-specific development, simulator/native/physical qualification and deployment
are frozen. General-purpose SDKs, trip planning, W&B planning and capabilities
applicable across aircraft remain the active priority. Preserve the retained G1000
consumer and the compatibility checks required by shared changes; its unfinished
feature or platform acceptance must not become a new dependency for those priorities.
Frozen work remains deferred, not completed.

The owner has also retired School as an unused experiment with no users; removal
and deployed acceptance are tracked in
[#792](https://github.com/jordanhubbard/Aviation/issues/792). Current application
membership comes from the deployment catalog, rather than historical counts below.

## Target architecture

`aviation-sdk` is the distribution and compatibility surface, not one monolithic
Component. Domain Components own airports, navigation, weather, procedures/navigation
data, flight dynamics, avionics protocols/rendering, reusable UI, configuration, and
integration infrastructure. Each Component owns one public capability and an independent
acceptance contract. TypeScript, Python, Go, and future bindings are realizations of the
same capability and must pass shared behavioral vectors where their surfaces overlap.

Applications may own presentation, persistence, orchestration, and genuinely unique
workflows. They must not privately reimplement a common aviation capability. Temporary
compatibility wrappers are allowed only while they delegate to a promoted Component and
carry an explicit removal checkpoint.

## Ordered work

1. [x] Produce a boundary inventory: deployables, public interfaces, data schemas,
   runtime state, build targets, tests, packages, CI/release jobs, assets, and target
   variance. Every row names source/test/document evidence and an owner.
2. [x] Classify each row as Component intent, Flavor requirement, conversion skill,
   immutable asset, repository-only harness, or intentionally retained source.
3. [ ] Establish `aviation.service.health` as the first independently
   buildable/testable boundary: Component-own and independently lock the TypeScript
   qualification candidate first, retain the release-authoritative shared-SDK
   realization until qualification, then transfer Python without broadening the
   application adapters.
4. [ ] Generate, build, test, execute, and package the candidate through the ordinary
   lifecycle; compare observable results with the Phase 1.2 parity record.
5. [ ] Independently accept and regeneratively qualify the candidate before authority
   transfer.
6. [ ] Remove only the replaced retained files (`git rm`/`rm`), rerun the full E2E
   workflow, record evidence, then repeat from step 3.
7. [ ] Prove no unclassified retained file remains; archive this program only after
   full parity and current project verification.

## Promotion sequence

1. [x] `aviation.navigation`: pure geodesy, bearings, coordinates, wind, fuel,
   time/speed/distance, and performance-altitude contracts; shared TypeScript/Python
   vectors; required SDK CI.
2. [ ] `aviation.airports`: airport identity, normalization, lookup/search, and cache
   behavior are promoted. The retained airport cache reproduces byte for byte from
   its pinned OurAirports source. The Component lock binds the shared snapshot and
   provenance. Hosted package CI and regenerative qualification remain open.
3. [x] `aviation.weather`: provider-neutral observations/forecasts, METAR parsing,
   flight categories, and provider adapters have shared vectors, Flight Planner
   delegation, and exact-main qualification.
4. [x] `aviation.nav-data`: navaids, procedures, approaches, airspace, ingestion, and
   provenance/freshness contracts have shared vectors, Flight Planner/G1000
   delegation, exact-main core qualification, and an exact-main provider-ingestion
   package with no duplicate catalog/search implementation.
5. [x] `aviation.flight-dynamics`: atmosphere, aircraft performance, wind, autopilot,
   and validated aircraft models have Component-owned vectors plus exact-main Flight
   Planner and G1000 qualification.
6. [ ] `aviation.avionics`: protocols, telemetry schemas, rendering primitives, and
   AHRS/ADC/GPS models have shared contracts; qualify radio models and remaining
   application consumers before closing this boundary.
7. [ ] `aviation.ui`, `aviation.config`, and integration infrastructure: reusable UI,
   configuration, secrets, explanation, E2E isolation, and external-service adapters.
8. [ ] Migrate the active application scope, respecting the frozen G1000 boundary, delete superseded local implementations, and
   prove dependency and behavior parity before retiring the legacy wrapper.
