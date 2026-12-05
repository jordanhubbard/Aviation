# Design traceability

<!-- literate-ai:authority-reviewed sha256:6abd4bc83363e223c4070dbcb2bc2db985c91f9b21e08c7d804d3a3a029bf2d5 -->

[Project guide](../README.md) → design traceability

Behavior belongs in Component specifications; target variance belongs in Flavors;
conversion technique belongs in exact skills; execution order belongs in workflows;
model eligibility belongs in routing; validation and authorization remain framework
policy. The manifest selects the source-intelligence provider, while its local database
remains
derived evidence outside source authority. Changes should update the owning artifact,
its nearby explanation or diagram,
and an end-to-end test. Illustrations aid understanding; prose requirements and
acceptance scenarios remain normative. See the [project map](../user/project-layout.md).

The retained wrapper owns the shared React settings layout in `components/legacy-project-wrapper/specs/configuration-panel-layout.md`. G1000 renders the panel; Meta App uses its registry. Complete literal names, summaries and environment hints wrap inside 320px cards, with keyboard expansion and labelled inputs. Built-consumer fixtures check internal clipping and preserve secret masking, confirmation, pending and token/read-only behavior. This does not extend the portable configuration Component to own React rendering or add a delete API.

Portable COM/NAV tuning, PTT state, auxiliary audio controls, and marker-input
priority belong to the `aviation.avionics` Component contract.
Its TypeScript and Python bindings evaluate the same authored vectors independently.
Flight Planner composes those models and supplies elapsed time and an optional
simulated-ATC callback. Accident Tracker's exact-first/fuzzy-fallback persistence
policy remains an application adapter: it chooses database candidates, preserves
canonical event identities and provenance, and rejects ambiguous or contradictory
matches. Its tests drive both SQLite and the actual ingest pipeline.
Provider record IDs distinguish events that share an archive URL. Placeholder
registrations never establish identity. The one-time SQLite constraint migration
preserves IDs and dependent records and rolls back on unexpected schema rather
than discarding application data.

Bounded run leases and their active/expired/unowned classification belong to the
`aviation.testing.e2e` Component. TypeScript and Python evaluate the same numeric,
identity and expiry vectors. SDK foreground-command deadlines, Docker ownership
labels and cleanup, and dedicated SSH forwarding remain runtime adapters. They
must survive controller loss and must not derive cleanup authority from a name
or a partial label alone. Docker recovery tests write real isolated service state,
kill their controller, and verify expiry and preservation of unrelated resources.

Bounded decision inputs, follow-up history, queued provider acceptance and callback
correlation belong to `aviation.ai.explanation`. Its authored vectors distinguish
RCC queue acceptance from a completed explanation. The retained common SDK owns
credentials, clocks, random capabilities, HTTP routing and request cleanup. App
adapters supply actual decision facts and retain their own access policy. Provider
model selection and fallback remain RCC-owned. SDK tests exercise real local HTTP
submission/callback behavior; they do not attest native generation or all-app
deployment acceptance.

General aviation domain APIs are owned by the retained planner application under
[the GA API contract](general-aviation-api.md). It composes
`aviation.aircraft`, `aviation.navigation`, and `aviation.weight-balance` rather than
copying operating figures or calculation formulas. FAA/NOAA/OurAirports requests,
source dates, bounded caches and GeoJSON responses remain application adapters.
`aviation.weather` owns optional METAR/SPECI prefix handling. Meta App exposes the
planner's operation schema through HTTP, an MCP resource and a discovery tool;
simulator placeholders are excluded from that schema. Domain qualification calls
real MCP operations and validates payloads and unknown/error behavior, rather than
using process health as evidence of usable aviation data.

The retained Flight Tracker owns the [registration lookup contract](registration-tracking.md),
including exact aircraft identity, provider suppression, a private credential and source
timestamp admission. Meta App publishes the additive v1 schema and request path. The
companion bridge pins that operation and its credential scope in its own reviewed package.
The shared browser-safe tracking client and Flight Tracker /track map consume that same
contract; response identity, freshness and cancelled selections are admitted before plotting.
Synthetic-provider qualification covers these boundaries separately from live access.

The [application data review contract](aviation-app-data.md) defines the planning,
weather, preflight, school dispatch and mission consumers. Its shared browser presentation belongs
to Meta App and uses the public gateway; provider adapters remain in the planner.
Browser fixtures and cross-application lifecycle assertions are repository harness
code, not portable SDK contracts or evidence of live provider availability.

Browser deployment qualification owns its launched browser server. After trace,
context, and run-data cleanup, graceful browser shutdown has a five-second budget;
a timeout kills only that server's process tree and must await confirmed exit.
Failed process cleanup or a nonzero browser exit fails qualification. On macOS,
the default uses regular managed Chromium and its owned native orderly termination
request, with observed zero exit and SDK cleanup inside the same bound. Driver
interruption signals retain a nonzero exit and close the owned server. Phase timings distinguish trace, context, native process,
and driver boundaries. The enclosing 180-second isolated-run deadline and lease
ownership checks remain required. Browser workers select tested Node 22/24 LTS
runtimes before creating leases or fixtures and preserve interruption status
when delegating. These are retained runtime adapters, outside
the portable E2E Component. Ingress policy and cold-navigation acceptance are
documented in `components/legacy-project-wrapper/implementation/deploy/README.md`.

Flight Planner owns private browser-local aircraft planning preferences and their
cross-window write serialization; those inputs do not replace sourced aircraft
performance or POH authority. The shared Meta App feedback widget owns submission
completion, duplicate prevention and draft-preserving retry across applications.

Dependency automation follows the real retained workspace manifests and shared pnpm lockfile. The remaining service/model suites share Vitest while preserving hermetic provider isolation and signed loopback HTTP assertions; this removes the unsupported Jest/deepmerge development chain without changing production service behavior.

Flight Planner owns the private [Flight Service filing workflow](flight-service-filing.md),
provider transport, ICAO drafts, revision-bound confirmations and durable uncertain
outcomes. Meta discovers and forwards those typed operations with explicit client
authentication; its public aviation CORS list excludes private filing. Contract
fixtures establish deterministic behavior, while actual vendor lab and operational
approval remain separate admission requirements.

Flight Planner owns the private [aircraft-library source channels](aircraft-library.md).
Native PDF extraction, unchanged reviewed machine OCR and explicitly reviewed
page transcriptions remain distinct evidence with retained original images and
reviewer attribution. Source changes archive prior summaries; explicit recovery
admits only fully validated unchanged scopes. Operator transcriptions, including
identified agent reviews, do not confer independent human or performance-data
approval. Typed HTTP/MCP, private SDK transports and desktop/mobile review controls
share those source, privacy, history and failure semantics. Complete copied catalog
titles require selected original-manual support under the versioned title guard.

Flight Planner also owns reviewed source-use restrictions for layout-dependent
native extraction. Immutable image/reviewer receipts and document anchors survive
reindexing and metadata edits. Original/search text remains available, while
restricted native excerpts cannot support model claims. Literal reviewed text is
independent evidence; numeric presence alone never establishes a diagram
relationship. Coverage and typed HTTP/MCP/SDK/browser views expose unresolved
pages, and explicit unchanged-scope recovery stops before affected evidence.


Aviation Chat owns process-local conversation memory. Its retained wrapper
requirement keeps the ordered user/application/conversation tuple distinct even
when IDs contain separators, preserving the existing default alias and twenty
messages per tuple. `apps/aviation-chat/tests/memory.test.ts` supplies the direct
collision, exact-Unicode, default-compatibility and retention controls. The
application delegates health, signed-test policy and gateway request construction
to shared adapters. Tuple encoding does not authenticate request identities or
qualify HTTP/provider behavior; those remain separate runtime obligations.


The Chat request contract in `components/legacy-project-wrapper/specs/aviation-chat-request.md`
owns bounded actual-string admission and fixed parser/dependency errors. Actual
Express and Meta gateway fixtures in `apps/aviation-chat/tests/request.test.ts`
exercise direct HTTP, gateway HTTP and MCP discovery/request behavior with
synthetic dependencies. The schema is owned by `src/openapi.ts`, registered in
Meta's canonical gateway manifest and verified without provider effects. These
controls preserve the current per-request credential adapter; they do not admit
context confinement, concurrent history, strict provider responses or real
consumer/provider/runtime compatibility (#641–#645).


Planner's private Flight Service bearer is specified in
`components/legacy-project-wrapper/specs/filing-credentials.md` and the credential
authority contract. Actual mounted guard/common-loader controls exercise current
rotation/revocation, private fixed failures before body/dependency effects,
never-managed compatibility, redacted readiness and event-loop progress during
credential IPC. An owned synthetic FastAPI/Meta gateway fixture checks identical
direct HTTP, gateway HTTP and MCP auth/error behavior plus shared schema/resource/
describe discovery. These controls do not admit real vendor access, pilot
account actions, production approval or operational filing.


Chat context selection is owned by
`components/legacy-project-wrapper/specs/aviation-chat-context.md`. The visible
packaged Python helper and async Node adapter bound and confine inert context
reads; fixed context refusal precedes history/provider effects and remains in
common operation discovery. Packaged controls, disposable-file races and actual
HTTP/MCP composition establish the retained boundary; production-image checks
use isolated synthetic context and loopback consumers with external networking
disabled. Sequential fences and timeout signals do not establish atomic
snapshots or arbitrary descendant settlement. Historical unpublished static-audit
packets and original native/owner/runtime acceptance remain separate.


Flight Tracker owns the cached display and literal-label boundary specified in
`components/legacy-project-wrapper/specs/flight-tracker-view.md` (#631/#634/#635).
The HTTP adapter delegates SI-to-display projection to public shared navigation;
browser tooltips and tracked rows format that one projection and preserve literal,
complete labels within desktop/mobile containers. The owning public
`apps/flight-tracker/tracking-openapi.json` extends the existing tracking service
schema/resource/describe/request discovery while preserving the independently
authorized registration lookup. Cached reads do not start providers or change
history. Synthetic direct HTTP/gateway/MCP, shared-SDK sentinel and real Leaflet
controls establish this retained boundary. Compatible Linux browser acceptance
does not diagnose native Mac custody/manager failures, complete native Component
generation, or establish full provider/application rewrite acceptance (#442).


Flight Tracker owns provider record admission and trusted in-process plugin
lifecycle in `components/legacy-project-wrapper/specs/flight-tracker-backend.md`
(#632/#633). Provider rows use shared coordinate admission, finite-or-null numeric
observations, normalized ICAO24/boolean ground state and bounded literal labels.
Successful empty snapshots remain distinct from malformed/refused responses.
The existing tracking service schema describes these cached-read semantics and
keeps private plugin status outside HTTP/MCP discovery. Actual service/HTTP/
gateway/MCP fixtures preserve public cache/auth/schema behavior without provider
effects or service polling startup. Ordered plugin ownership composes with the
current timer fences and pending-poll settlement before state clearing/reverse
cleanup; fixed failures preserve unresolved-owner quarantine. These boundaries
do not force hanging promises, establish external plugin compatibility, qualify
full feed lifetime/vendor schema, activate plugins/providers, or complete wider
#442 native Component generation/acceptance.


Meta App's maintained shared ChatPanel adapter is specified by
`components/legacy-project-wrapper/specs/chat-panel-recovery.md` (#645). The
public panel owns protected state and request admission; Meta App owns an
initially closed disclosure, anonymous loaded-page scope and same-origin
registered chat base. No new service API, credentials or provider selection
is introduced. Actual built launcher/tabs and desktop/mobile fixtures use the
real gateway with a disposable synthetic chat upstream, preserving separate
provider/native/review/delivery and broader #442 gates.


The local Meta App draft qualifier has one private owned interception shared by
maintained-browser and native packaged procedures. It aborts prohibited chat
attempts before routing, refuses any attempt and proves that boundary with an
actual injected browser request and zero upstream traffic. It is an internal
qualification interface, not a new application endpoint or provider permission.


Shared browser utilities (#739) reuse the explanation Component's private browser
host contract and the retained hosted feedback asset as a participant. The existing SDK browser renderer owns the shared toolbar. The owning wrapper contract
in `specs/shared-utility-layout.md` requires normal-flow tool placement, original
modal state/focus, explicit transport and twelve-consumer qualification. Layout
remains rendering-adapter policy; aviation.ui.panes does not acquire it.

The shared utility modal follow-up in #739 reuses the existing public browser
explainDecision API in Accident Tracker event detail. The common SDK retains its
host/dialog, provider scope and request limits. Private availability qualification
distinguishes a genuinely hidden context-free trigger from covered controls;
visible-tool hit testing remains mandatory. No public operation is added.


### Preflight persistence and loading publication (#637/#638)

The owning `components/legacy-project-wrapper/specs/preflight-check.md` contract
requires bounded exact v1 profile/review admission, non-destructive restoration,
strict review booleans and visible explicit save/clear failures. It retains the
browser keys and cross-tab last-writer-wins behavior. Aircraft/loading edits revoke
published results, blank loads remain unknown, and only Calculate publishes a
current input snapshot. Profile validation delegates to the unchanged shared SDK;
it neither duplicates loading mathematics nor publishes a zero-load flight.
The [project map](../user/project-layout.md) describes the owning wrapper boundary.

The private browser-state module and fixed-file isolated browser fixture introduce
no new service operation. Synthetic storage faults target only the two declared
keys/accessor, and provider/explanation submissions are refused before routing.
The preserved predecessor has37 source controls and24 isolated browser cases;
this fresh graph requires its own source, mixed-asset census, browser/custody,
caller narrative, retained receipt and hosted CI admission. Earlier refused
packets and failed controls remain retained. No old review is applied here.
Independent state/security review, packaged/native/deployed acceptance and broader
semantic/generated/whole-application requirements remain open under #442/#462.
