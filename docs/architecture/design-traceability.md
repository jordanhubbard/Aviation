# Design traceability

FlightSchool's audit adapter (#654) follows `specs/flightschool-audit-log.md`:
login/admin checks protect both bounded summary pages and separate change reads.
Record-ID cursors avoid growing offsets, selected projections omit credential and
large JSON hydration, and bounded SQL text/JSON admission preserves stored data
when this viewer refuses it. The page binds URLs separately from executable
attributes, uses text output and fences selection/close against a single
unsettled read. Disposable SQLite/route/template and controlled-DOM evidence is
separate from real database/browser/runtime and independent review. Producer
output, source-hash agreement and a passing consumer do not establish producer
exit or five-second startup acceptance.

FlightSchool owns its booking-data boundary (#653) under
`specs/flightschool-booking-data.md`: structured route blocks retain explicit
resource type/id, selected-resource changes repaint the current calendar, and
Jinja's HTML-safe JSON serializer keeps names out of executable markup. Isolated
route-statement, selected-expression and concrete-fragment/DOM checks remain
separate from Flask/database startup, real browser acceptance and the full
generated/template inventory. This is an application adapter, not a portable
aviation-domain capability. Audit-record retrieval and safe change viewing remain
separate unfinished work under #654.

<!-- literate-ai:authority-reviewed sha256:f6f85ca4b0dd8ae472d9c6be5c3583423c75915d98e305eb8f70c8a26e39d98b -->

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

Portable COM/NAV tuning, PTT state, auxiliary audio controls, and marker-input
priority belong to the `aviation.avionics` Component contract.
Its TypeScript and Python bindings evaluate the same authored vectors independently.

Flight-plan distance, initial bearing and altitude-unit conversion delegate to
`aviation.navigation`; avionics retains import/export, segment ordering and absent-
coordinate behavior. The avionics runtime dependency and retained protocol package
use the public navigation capability instead of independent geodesy. Complete
invalid coordinate pairs fail through common navigation; missing coordinates do
not create shortcut legs. Current qualification and remaining review gates are
recorded in the [native boundary inventory](../roadmap/native-boundary-inventory.md).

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


Aviation Chat owns its ephemeral user/application/conversation history. Complete
scope tuples remain unambiguous when identifiers contain separators, with the
existing default-conversation aliases and twenty-turn retention. The package's
memory fixtures run through the common Vitest runner and the retained Node
lifecycle. This application-private identity boundary does not establish trusted
ownership of caller-supplied IDs or promote chat orchestration into an aviation
Component. The existing private state inventory records the scope and its oracle.


Flight Tracker owns its WebSocket envelope and listener lifecycle under Aviation
#442. Invalid JSON/structural envelopes close the offending peer with code1003;
loopback transport fixtures preserve healthy-peer broadcasts, fixed diagnostics,
compatible string types and idempotent listener cleanup. The entry point stops
its publisher before closing that listener during shutdown. Payload validation,
source/demo labeling and aviation conversion ownership remain separate work;
this transport correction does not promote the feed to a portable capability.


Flight Tracker's DataPublisher owns one timer set per instance. Deterministic
clock fixtures check unchanged per-frame cadence, repeated start/stop, restart
and preservation of another instance's timers. These application lifecycle
controls do not establish live-source identity for demonstration payloads.


Flight Tracker owns bounded tracking POST admission. Raw accumulation stops at
65536 bytes, overflow closes that connection with413, and fixed400 errors reject
malformed/structurally invalid JSON and non-hexadecimal ICAO24 values before state
access. Partial aborts settle without mutation; existing normalization, absent
flight404 and signed-fixture ordering remain. Owned loopback and controlled-handler
fixtures qualify these boundaries without starting the application entry point,
process error reporter, credential store or live feed.


Flight Tracker owns feed receipt and in-flight lifetime admission. Shared weather
algorithms remain unchanged. Empty array/provider-null snapshots clear current
positions, while unavailable/throttled attempts preserve prior data and receipt
metadata. HTTP updatedAt uses that receipt rather than read time; it is not an
aircraft observation timestamp. Per-instance identities fence delayed feed/weather
writes and old completion cleanup, with separate timer lifetime to preserve polling
after clear and reject queued callbacks after stop. Owned OpenSky cancellation is
signaled; shared weather requests are fenced at the application cache boundary.


Flight Tracker owns its OpenSky OAuth transport adapter and private single-record
cache, composing the existing keystore/environment reader. The official provider's
client-credentials contract replaces Basic; token/form exchange and Bearer GET
use fixed HTTPS endpoints with redirects refused. Lifecycle/configuration fences,
monotonic renewal, bounded token responses, deadline signaling and one confirmed401
GET retry preserve explicit failure and anonymous-access policy. Synthetic request
fixtures prove source behavior; real credential enrollment/provider access, vendor
quiescence and independent security review remain separate admission requirements.


Flight Tracker's provider adapter composes the public navigation coordinate
validator, preserving accepted positions rather than normalizing invalid data.
Optional finite/null admission preserves zero observations. Decimal runtime
capacity/timer limits and ordered local backoff bounds are application resource
policy. Provider/standard retry signals use the longest valid delay and local
floor, independently of the local cap, with an elapsed-time guard against early
retry after clock adjustment. These source fixtures do not attest complete
provider schemas, observation age, global memory bounds or live vendor behavior.


The retained wrapper declares component.md, specs/flight-tracker.md and
specs/flight-tracker-view.md as specification roots. The named Flight Tracker boundary retains its six complete
requirements/scenarios byte-for-byte during the split; the wrapper retains its
other intent and canonical baseline paragraph. This follows the existing bounded
Component authoring mechanism rather than raising the prose cap or dropping intent.


Flight Tracker owns explicit sample admission: FLIGHT_TRACK_DEMO=1 enables
synthetic route examples and the constant WebSocket publisher; ordinary startup
creates neither. Demo route records/logs and every published frame identify their
source, including simulated system status. Transport connection status is a
separate CONNECTION_STATUS greeting. Signed fixtures never open the demo listener;
HTTP provider snapshots remain separate. These controls do not attest provider
health, entry-point signals, physical/runtime behavior or independent review.


Flight Tracker's retained timestamped MessageSerializer owns its five legacy
message types and envelope boundary: bounded UTF-8 input, nonnegative safe integer
timestamp and own payload presence. Opaque payloads remain unknown unless a caller
validator accepts them; refusal and parser/validator failures emit no input-bearing
diagnostics. Encoded output must pass that same envelope gate, with fixed errors
for failures. This does not validate domain payloads, freshness or pre-encoding
allocation, and does not compose the unused helper into the actual listener or
migrate between distinct timestamped/untimestamped protocols. No retained production
caller is found; external callers and independent review remain unqualified.


Flight Tracker's HTTP presentation projection delegates meters-to-feet and m/s-to-
knots to the public navigation convert/speedConvert functions. Live/tracked DTOs
add explicit display fields while preserving raw SI snapshots, fixture tags and
history. Nullish altitude preference and finite/null admission remain application
policy; view rounding/formatting stays inline without duplicate conversion factors.
Loopback HTTP plus served-script VM composition qualifies this source boundary;
provider/actual browser layout, independent review and full delivery remain open.


Flight Tracker owns its plugin-to-service lifecycle adapter, preserving the shared
BackgroundService transitions. Registration stores stable identity without running
initializers; startup awaits attempted owners before timers/provider work. Reverse
cleanup releases only confirmed successful owners and continues across failures.
Polling fences/state clearing precede destruction, and unresolved cleanup blocks
reset/reinitialization. Fresh count/failure status exposes ownership without raw
plugin errors. This does not isolate trusted in-process effects, settle hanging
promises, activate plugins/optional hooks or supply failed-cleanup recovery authority.

Flight Tracker owns provider record admission: normalized six-hex aircraft IDs,
actual boolean ground state and bounded optional callsign/country text. Invalid
identity/ground fields drop rows; malformed labels become existing unknown values,
without logging provider contents. Shared navigation retains coordinate admission.
The reviewed specification and synthetic regressions preserve false/zero/null;
they do not establish complete provider schemas, observation age, global memory
bounds or safe HTML rendering. The separate tooltip sink finding remains #634.
This documentation authority review is separate from independent security review.


Flight Tracker's tooltip presentation supplies a fresh textContent-populated DOM
node to Leaflet, reusing each existing tooltip owner while preserving identity
fallback, projected altitude, marker options and interactions. Literal provider markup does not become tooltip elements or
handlers. Served-script VM controls and the isolated real-Leaflet browser fixture
exercise the boundary; the latter uses integrity-pinned local assets, synthetic
service data and local tile fixtures with external requests blocked. This is not
live-provider, installed-service or independent security-review acceptance.


The view specification split preserves both complete display-conversion and
text-tooltip requirements byte-for-byte. Provider/transport rules retain their
separate bounded specification root; the canonical wrapper baseline remains
unchanged. View layout owns wrapping long tooltip/table labels and sidebar
containment without truncation, preserving controls and shared unit projection.
The real browser regression covers 64/128-code-unit labels at desktop/mobile
widths; provider source/schema and independent review remain separate boundaries.


Preflight Check owns its browser profile/risk storage schema and UI resource
limits, retaining v1 keys and valid legacy values. Read/parse failure never deletes
records, restore never writes risk defaults, and failures remain visible beside
editable form state. Strict booleans prevent fabricated review assertions. Profile
shape/size admission precedes DOM restoration and delegates domain validation to
shared calculateLoad; the app's duplicate envelope sorting/limit check is removed.
Clear and successful saves remain explicit; cross-tab writes remain last-writer-wins.
The bounded Node/VM source controls use synthetic storage and the real built SDK;
actual browser, source-provider, independent review and delivery stay separate.

Preflight flight-loading publication is also app-owned (#638): input/row changes
revoke rendered/reference results; the explicit Calculate operation alone publishes
a snapshot-bound shared-SDK result. Explanation and late widget initialization
check that publication against the current form. Blank flight loads are unknown,
not implicit zero; profile persistence omits them. This local UI fence adds no
provider, authority, cross-tab or authentication guarantee. Controlled-DOM tests
are separate from actual-browser and independent review acceptance.


The retained function-audit checker owns static packet admission (#639), adding a
separate v2 mixed-root format while retaining v1 JavaScript/TypeScript compatibility.
Every member stays hash-bound with unchanged filesystem, byte, membership and final
read fences. Pinned parse5 HTML declarations distinguish inline/module/external
scripts, event handlers and inert template content; unsupported or dynamic document
constructs refuse. CSS assets remain explicitly not analyzed, without zero-body or
non-executability proof. The syntax census does not establish reachable behavior,
complete runtime/generated source, external resources, semantic duplication,
independent review or browser custody. It never evaluates application source.


Flight Tracker's implemented application path remains src/index.ts to dist/index.js,
with the HTTP-generated browser view. The excluded src/index.js React bootstrap
has no ./App realization or declared React dependency and no caller in the scoped
app/deployment/workflow reference scan; it is retired without an alias to server
code or changes to implemented handlers/launch configuration. Complete audit member
admission reflects that removal. This local source/build classification does not
prove absence of external consumers, browser/runtime acceptance or delivery.


Aviation Chat owns bounded HTTP request admission (#641), preserving decoded
string identity without coercion or canonicalization. Invalid fields fail before
context/history/gateway effects; parser failures use fixed JSON status categories
and caught request failures use fixed responses/diagnostics without reading the
thrown value. The existing signed synthetic route remains isolated from gateway
and memory. These are application input/privacy rules, not authenticated ownership,
context-file confinement, global/concurrent history or provider response-schema
proof. Real-Express fixture handlers compose controlled dependencies without
starting the service entry's listener, reading credentials or reaching a gateway.


Aviation Chat's context adapter (#642) delegates filesystem selection to a fixed
isolated Python standard-library reader packaged with the app. Root aliases are
operator-selected; held root/app descriptors and no-follow relative opens confine
descendants, while regular/single-link/size/UTF-8 checks and final publication
fences reject unsafe or changed inputs. Only confirmed absence permits fallback;
refusal propagates through the fixed Chat failure boundary. The Node adapter bounds
protocol/timeout requests and passes no gateway credentials. This adds an explicit
Python runtime prerequisite, not a general file service or hard kernel/descendant
settlement guarantee. At that original checkpoint its executable source remained pending; the v3
admission below later includes it without classifying it as an opaque asset.


The static auditor's v3 packet adds exact CPython3.15.2 AST admission without
importing/evaluating Python source (#642). Complete membership and raw byte hashes
include Python and UTF8 BOMs; final reads still fence earlier source/packet/catalog
inputs. Explicit def/async-def/lambda bodies have bounded UTF8-byte locations;
module/class/comprehension and embedded/generated execution remain unproved.
Strict source/version/protocol/count admission and timeout requests refuse unknown
parser outcomes. AST parsing is not executable validity or behavior proof.
CI selects the separate exact audit interpreter without changing the native-build
Python environment. The four-file Chat source root is declared rather than moving
or misclassifying the executable reader; runtime/independent review remain separate.


Aviation Chat's #643 ephemeral store owns128-scope/8MiB charged admission and
30-minute inactive expiry, with explicit byte charges and detached turn snapshots.
Current-scope tokens reserve worst-case reply capacity before gateway admission;
one synchronous publication replaces both turns, while fixed409/503 refusal,
fixed502 content admission and finally cleanup avoid queues, overlap and replay.
Active work stays reserved past TTL and disconnect, without claiming provider
cancellation, deadlines or hard heap limits. Fixed policy/input-state headers are
available to CORS consumers. Provider response schema/transport, authenticated
identity and real consumer/runtime/independent acceptance remain separate.


The retained shared-sdk OpenClaw adapter (#644) owns server transport admission,
not common aviation-domain logic. Finite identity/context/history/request inputs,
256KiB streamed UTF8 JSON and8192 read attempts precede strict consumed-field
completion/content/model/finish checks. Redirect following is disabled; HTTP error
bodies are canceled unread and dependency diagnostics are never inspected. One
fixed body buffer and a module-wide32-send budget bound local admission across
client instances. Deadline cancellation remains active through fetch/read, without
releasing unsettled fetch/read/cancel promises or publishing late results. Cleanup
clears owned readers/timers; no hard settlement/remote-quiescence or replay claim.
Native-fetch loopback fixtures compose emitted SDK and actual Chat memory/handlers;
real provider compatibility, independent review and installed consumers/runtime
remain open. ChatPanel draft/state/identity/expiry visibility is separately #645.


ChatPanel's #645 state adapter owns bounded page-lifetime proxy/user/app/
conversation scopes, separate protected draft/uncertainty and active settlement
reservations. Immutable snapshots and origin tokens isolate prop/unmount races;
abort requests do not abandon unsettled transports or authorize replay. Explicit
restore/discard and exact-version local clear controls preserve newer protected
work. Scoped recovery lists cannot enumerate other supplied user/app/proxy groups.
Native byte-view admission avoids cross-realm instanceof identity assumptions;
strict own-field/UTF8/stream/schema guards never display dependency diagnostics.
Empty/retained/unknown server context is visible without rebuilding remote memory
from local history. No disk/browser persistence, authenticated ownership, hard
heap/settlement/remote-quiescence or real browser acceptance is inferred. Source
DOM and emitted ESM static rendering remain separate from actual consumers/runtime.


The retained audit adapter owns v4 explicit directory/file roots (#646), under
the declared `specs/multi-root-audit.md` Component specification.
Disjoint selectors share the existing per-app file/directory limits; complete
member/hash/count admission and final reads cover every declared root. SQL,
GraphQL and YAML contracts are retained as separately counted, unanalyzed bytes,
without zero-function, syntax-validity or non-executability claims. The Accident
Tracker packet includes both source trees, source-local tests and the separate
HTML entry. External resources remain unloaded; this explicit scope is not
proof that every runtime entry or generated dependency has been discovered.
Domain duplication, behavior, independent review and real consumer/runtime
acceptance remain separate from parser/membership evidence.


Accident Tracker owns browser read publication and target lifetimes (#647) in
its declared `specs/accident-request-lifecycle.md` contract. New list scopes clear
old rows/selection/errors and retire prior fetch publication; each airport input
revokes suggestions and its debounce. Citation and modal entrypoints explicitly
hand over one detail presentation, binding the requested event and current list
scope before body completion or state publication. Poll refresh and unmount
revoke owned callbacks/timers/signals, without claiming remote settlement or
automatic replay. Controlled App fixtures deliberately ignore cancellation and
delay response bodies; map/provider/actual browser and full lifecycle acceptance
remain separate. Domain calculations and application persistence are unchanged.


The static application auditor owns v5 Clojure reader admission (#648), under
the declared `specs/clojure-function-audit.md` contract. Checksum-bound parser
artifacts, an explicit Java runtime, minimal classpath/environment and disabled
reader eval/constructors/tags keep target namespaces and macros unevaluated.
A lexical guard rejects syntax-quote/unquote before reader special-form expansion;
quoted/metadata forms and unknown source locations remain separate. Maximal
literal string HTML candidates pass through the existing HTML guard, retaining
the Missions Swagger inline code instead of claiming it has zero functions.
Missions backend and both browser-resource roots remain in place; CSS stays
opaque and external scripts are unloaded. This source inventory does not prove
all macro/generated/runtime bodies, complete dependency discovery or domain
deduplication. Local parser evidence is separate from app/database/browser/
provider execution, independent review and hosted lifecycle/receipt/CI/delivery.


The static auditor owns bounded v6 page composition and separate opaque cache
observations (#649), under `specs/paged-function-audit.md`. Each complete authored
union is composed before success; legacy schemas retain their limits. Paired
cache-shaped candidates have current bounded metadata only, with origin,
derivation and executable coverage unproved. Source/opaque binary reads remain
separate, sharing aggregate bytes and sequential final-read membership fences.
This is not atomic checkout custody, runtime or semantic/domain acceptance.


Flight Track Analyzer's browser route and selection owner (#651) follows
`specs/analyzer-navigation.md`. Initial fragments, explicit navigation and history
share bounded route parsing, while duplicate notifications preserve editable
content. Flight changes revoke the prior target altitude. Bootstrap and delayed
fleet reads respect the newer render/selection owner before changing state or
starting dependent reads. Controlled module/DOM fixtures do not qualify actual
browser execution, complete request lifetimes or remote mutation settlement.


The preparatory template reader (#652) follows `specs/template-source-audit.md`.
Exact zipped parser dependencies, isolated/no-site/no-bytecode Python, no loader
or extensions and the grammar-only API keep application context and target
expressions unevaluated. Forms and nearest-form ancestry retain normalized
literal fragments, string constants and unresolved outputs/references without
claiming executable-fragment classification. Artifact and source fences are
sequential observations. This worker is not yet a v6 packet kind: FlightSchool
remains pending until complete membership, opaque images and literal/unknown
executable distinctions are integrated and qualified. Generated/semantic/domain,
independent review, actual browser/provider/runtime and full lifecycle/CI/delivery
gates remain separate from grammar success.


The #652 v7 source candidate integrates the ordered Jinja wire and complete
FlightSchool139-file union with opaque image identities. Direct Output slots and
nearest-form ancestry support source observations without synthesizing rendered
streams. Independent HTML fragment/JS syntax candidates remain separate from
ordinary function totals; every normalized fragment/context and output/reference
uncertainty remains visible. The full677-file packet has twelve declared source
slices but pendingTemplateApplications still names FlightSchool. Complete source
membership does not close generated/template function, semantic/domain, behavioral,
independent review or runtime/lifecycle/current-receipt/CI/delivery requirements.
