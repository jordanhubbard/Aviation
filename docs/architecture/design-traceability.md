# Design traceability

<!-- literate-ai:authority-reviewed sha256:e2440d6b36b3602539ef6a237b20c57b3b1414cf9f31cbe203da6bfa0a68ab37 -->

[Project guide](../README.md) → design traceability

[ADR 0002](../decisions/0002-native-literate-ai-rewrite.md) and
[ADR 0003](../decisions/0003-school-form-payload-policy.md) have project-owner
architecture approval under the direction recorded on
[#442](https://github.com/jordanhubbard/Aviation/issues/442#issuecomment-7452450379).
Each boundary still requires independent acceptance and regenerative qualification
before release authority transfers. Publication, deletion authorization, protected delivery and native cutover retain
their owning contracts. Aviation release gates follow the
[owner-directed gate policy](../development/release-gates.md); an extra human
narrative sign-off is not an Aviation release requirement.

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


Recurring schedule management (#758) is owned by
`components/legacy-project-wrapper/specs/flightschool-recurring-management.md`.
Selected owner/admin controls edit or delete real recurring rows through bounded,
conditional session/CSRF operations. Literal weekly clocks and dates retain the
model's absent time-zone contract; no expansion, linked-booking cancellation or
provider effect is invented. All actual stored columns participate in the current
revision; this is a state comparison, not a historical version or ABA guarantee.
The candidate explicitly overlays the selected School #756/#759 dependencies while
their original combined packet stays frozen. Normal factory, other engines, native
packages and deployed acceptance remain independent. The editor keeps keyboard
focus in enabled modal controls through refused writes and subsequent fresh reads.

Gateway body framing (#761) is owned by
`components/legacy-project-wrapper/specs/gateway-request-body-framing.md`.
Exact buffered byte lengths and outgoing streamed framing preserve application
body validation across existing v1 HTTP/MCP operations, including DELETE. No new
namespace, credentials, service binding or application body policy is introduced.
Failed transport/browser preimages and preparation failures remain failed. Current
selected source, synthetic transport and owned SQLite/browser fixtures do not
establish generated, semantic, template-function, independent/human review, full
retained receipt, hosted CI or protected delivery completeness.


Bounded School first-party forms (#760) are owned by
`components/legacy-project-wrapper/specs/flightschool-form-payload-policy.md`
and the prospective ADR0003. The additive v2 prefix, native-host ownership,
manifest bindings, schema/resource/tools, explicit session/CSRF and fixed form
limits are qualified separately from unchanged v1 raw-input policy and its
unresolved transition. Only saved201 after commit permits first-party navigation;
unknown results retain the draft and lock replay even when the row committed.

Selected booking instants (#762) are owned by
`components/legacy-project-wrapper/specs/flightschool-booking-time-authority.md`.
The calendar serializes UTC once; v2 attaches UTC before the existing runtime
conversion. Stored UTC dashboard timestamps keep that authority through filtering
and browser display. Existing v1 local-input semantics and all stored records
remain unchanged. The dashboard caption and invented totals remain #763. Selected
real-helper/browser/SQLite and actual HTTP/MCP evidence does not establish normal
factory/automatic zone discovery, other engines, semantic/generated/template
completeness, native packages, independent/human review, full retained/current
receipt, hosted CI or exact protected/deployed acceptance.


Owner dashboard metrics and selection (#763) are owned by
`components/legacy-project-wrapper/specs/flightschool-dashboard-evidence.md`.
The candidate counts actual FlightLog.user_id-owned entries across complete
stored history and sums only supported PIC values; it does not invent total
flight hours, persons, a distinct-flight count or completed-flight evidence.
Missing/invalid PIC leaves hours unavailable while a valid count remains usable.
One aggregate bounds result size, not database scan cost. All original upcoming
owner/status/end-cutoff records remain reachable through twenty-row cursor pages,
including ongoing and beyond-fourteen-day bookings. The caption describes that
actual selection. Signed owner-bound cursors freeze a time boundary, not a DB
snapshot. New list projections bound label transport and avoid unused bodies.
The existing aircraft-choice/image paths remain an inherited resource/provider
boundary. Selected SQLite/session/template, real HTTP/MCP and browser evidence
has not qualified normal factory, other databases, semantic/generated/template
completeness, independent/human review, full retained/current receipt, native/CI
or exact protected deployment. Long unbroken/markup-looking labels now remain literal and wrap with their
actions inside timeline cards at desktop/mobile widths; the cutoff caption is
readable against its header. Current authority and the remaining gates must still
be admitted. The separate owner flight-log page/actions are #764; the existing
dashboard cancellation GET/POST mismatch is #765 and is not qualified as working.

In the #763 integration graph, the copied #762 time-authority specification is
reconciled to point to the dashboard evidence contract for later row/render
bounds. The original #762-only graph introduced none; its frozen #760 packet and
all source hashes remain unchanged. Earlier narrative approval cannot silently
approve this changed specification/authority graph.

The #763 aggregate also counts numeric eligibility separately from null presence.
Numeric-looking binary PIC cells are not silently coerced into logged hours.
Ineligible data suppresses textual min/max/sum projections inside SQL before
Python hydration, preserving a valid log count for NUL/invalid-UTF8 input. SQL
substrings independently cap diagnostic transport; a text-length check alone is
not a bound on corrupt NUL-containing data. The one aggregate still has a
constant-size result and no claimed constant database scan/latency guarantee.


Owner flight-log history and complete selected exports (#764) are owned by
`components/legacy-project-wrapper/specs/flightschool-owner-flight-logs.md`.
This later integration graph also consolidates the selected #757 admin viewer
under its own owning specification. The earlier #763-only narrative above did
not repair owner flight-log pages. This new graph adds their actual owner-filtered
list/detail and CSV/PDF actions, rather than treating that earlier packet as
approval. Frozen #757/#763 and their predecessors are preserved unchanged.

Owner URLs enforce signed current_user.id even for administrators; only protected
admin callers choose the separate trusted admin scope. The list projects21 rows,
displays20 newest IDs and preserves date/ID filters and full-range decimal IDs.
Details use actual pilot/aircraft relations; PIC/SIC remain numeric hours, not
extra people. The shared dashboard/history aggregate rejects corrupt binary,
negative, nonfinite or incomplete categories without partial or fabricated totals.
Categories can overlap and are never added as total flight time. Supported zero
stays zero; missing/unsupported values and bounded display truncation are explicit.
Counts are only totalled where integer precision is exact; full supported stored
counts remain in individual detail/export. These result bounds do not promise
constant database scan cost, snapshot semantics or certified flight time.

Exports select every owner/date/ID-filtered row, independently of the visible
before cursor. A streamed projected SELECT admits at most1000 rows and512KiB
selection/output,8192UTF8 bytes per field, and200PDF pages; a witness or unsupported
value refuses the whole download instead of exporting a silent sample. SQL projects
bounded raw bytes before UTF8 decoding so embedded NUL cannot silently cut a field.
CSV preserves full admitted values with explicit unknown/unavailable metadata and
a declared reversible apostrophe guard for spreadsheet-sensitive cells. Supported
Unicode leading whitespace is guarded even before ordinary text, with each affected
column disclosed in guarded_fields; removing exactly one prefix restores its text.
Stored empty text remains distinct from SQL NULL and Unknown. PDF uses
ReportLab5.1.3 and unchanged bundled hash-identified licensed fonts in the owning
vendor boundary. It embeds qualified subsets, checks glyphs, wraps text literally,
keeps records together when they fit and repeats identity on continuation pages.
Unsupported Unicode shaping/combining/bidi/glyphs refuse422 rather than replacing
text. This first renderer does not claim arbitrary Unicode script support.

Existing v1 School discovery/schema/resource/describe/request surfaces publish
three owner and two admin GET operations. Native session/role/owner enforcement
remains separate from MCP transport auth. Private data/error responses retain
no-store/nosniff; public automatic OPTIONS reads no records. MCP independently
buffers at most4MiB; CSV is UTF8 and PDF is base64, without a streaming relay.
No new rate limiter, provider polling or Copy/edit/delete operation is admitted.
Selected owned SQLite/session/template/controller, desktop/mobile download and
actual gateway/MCP evidence is scoped progress. Normal factory/login, other DBs,
real concurrent writers, arbitrary font/shaping coverage, whole semantic/generated/
template-function acceptance, independent/human review, full retained/current
receipt, exact hosted CI and protected/native/deployed delivery remain open.
The dashboard cancellation repair remains the separate #765 gate. Neither #764,
#757, #652/#442 nor the overall roadmap is closed by this private candidate.


Documentation-review policy correction for this integration graph: earlier
pending-human-review wording in these private candidates overstated the framework
contract. The installed record_authority_review contract explicitly records the
caller's review: "Calling this method is the review acknowledgement." It does not
require that caller to be human. Current copied specifications now distinguish
explicit caller narrative review from independent code review. An agent review
must be recorded honestly as an agent review; it does not claim a human reviewed
the packet or satisfy a separately required independent reviewer. Frozen earlier
candidates and their exact packets remain unchanged. User/maintainer approvals
that are explicitly required elsewhere still retain their actual scope. This
correction removes an invented human-only hold, not any verified qualification,
CI, protected-delivery, real-provider, operator or physical acceptance gate.


Dashboard cancellation (#765) is owned by
`components/legacy-project-wrapper/specs/flightschool-dashboard-cancellation.md`,
declared in the Component specification roots. The
[project map](../user/project-layout.md) explains that authority boundary.

The original selected-source preimage rendered an anchor GET, while the real
cancellation route refused GET405 and required CSRF for POST. The current local
repair submits a named native POST/CSRF form with confirmation and a one-submission
guard. Pending guidance and its fresh-status link wrap inside the timeline card.
A lost response can follow a committed update; the client does not claim success
from dispatch, automatically replay or unlock on an arbitrary timeout. Native
navigation and a form without JavaScript retain the existing server boundary.

The controller is unchanged: student owner, assigned instructor or administrator
may assign cancelled from any existing status; the dashboard advertises only its
own pending records. Preserve other business fields, unrelated records and normal
model-owned updated_at metadata. No linked recurrence/calendar/provider effect,
idempotency key, compare-and-swap or concurrent-status guarantee is introduced.

School OpenAPI1.7.0 registers the existing operation through the unchanged v1
namespace, catalog/resource/describe/request tools and generic clients. Native
sessions/CSRF, ignored legacy body fields, existing parser/ingress limits and the
MCP4MiB buffer remain distinct from the separate strict v2 form policy. When the
application sees HTTPS with existing strict CSRF enabled, a same-origin HTTPS
Referer is also required. The gateway presents the registry's canonical service
host and preserves the caller's Referer; callers use that advertised origin,
not the private binding origin. No policy weakening or TLS binding is inferred.

Maintained evidence includes17 actual-controller/source methods and64 actual
direct/gateway/MCP cases with owned SQLite, sessions and CSRF. The private fixture
uses an ephemeral loopback listener, in-memory records and parent-owned stdin
controls. Its secure flag changes only the WSGI scheme to test strict-referrer
behavior; it does not qualify TLS handshakes or deployed proxy/native bindings.
Full-base browser cases at1280px and320px cover confirmation, keyboard/native
submission, locking, CSRF/precommit errors, lost-response status readback and the
form without JavaScript. Retained images and hosted/provider assets are read-only
or synthetic; no image-acquisition provider helper or real record is used.
Unexecuted navigation comes from actual route declarations and gains no behavior
acceptance. The normal application test suite passes its existing cases; that is
not new cancellation-path or production qualification.

Manual inspection found an existing #763 cutoff-caption/View All overlap at320px
that document-wide zero overflow had missed. Its owning dashboard specification
now requires separate readable header areas. The flex repair preserves cutoff,
record-selection and navigation semantics. Current browser checks compare actual
title/caption rectangles against the link before and after cancellation, and
pending guidance against its timeline card. Root inspected the current eight
initial/pending/success/error frames; those selected views do not establish whole
template, accessibility, generated or semantic acceptance. The static census
continues to declare the broader School template boundary pending.

Earlier preparation failures, a recovered attempt and the original pending-layout
failure remain retained. Only the successful current cohort contributes local
acceptance: normal browser/fixture completion, no recovery and unchanged carrier
inputs. Explicit caller narrative review remains separate from independent code
review; full retained/current receipt, exact CI and native/protected delivery are
issue-owned gates. Frozen predecessor graphs and their approval scopes remain
unchanged. No focused result closes #652/#442 or the broader roadmap.


School admin account fields, passwords, active-session/admin authority, reference-aware
deletion, v2 discovery and uncertain outcomes are owned by the
`components/legacy-project-wrapper/specs/flightschool-admin-accounts.md`
and [#770](https://github.com/jordanhubbard/Aviation/issues/770). Selected source
and isolated HTTP/MCP witnesses are distinct from the full-base browser boundary;
neither admits normal factory, concurrent LWW writers, legacy v1 retirement,
native/deployed or complete-template acceptance.


The #770 selected-source candidate registers all three account POST operations in
school-forms-v2, and the four changed admin HTML GET/HEAD pages in existing School
OpenAPI1.8.0. Public automatic OPTIONS, existing login/admin redirects and actual
unconstrained page/query semantics are declared without invented per-page limits.
Actual direct, gateway namespace, MCP and School Host-header consumer checks use
owned SQLite/session/CSRF; synthetic upstream429 and secure WSGI scheme do not
claim an application limiter or TLS.

The maintained full-base browser qualifier selects actual account/auth handlers,
shared base/static assets and locally supplied hosted assets. It exercises
instructor/student creation, pasted Unicode password/login round trip, optional
password edit, explicit status choice and preservation of role-unowned historical
fields, required deletion confirmation/reference refusal, rollback, postcommit
failure and lost-response locks, keyboard submission and native script-disabled
POST. A narrow table exposes a labeled focusable horizontal scroll region, visible
scroll guidance and keyboard arrows. Its long list stays within that scroll region;
zero document overflow alone is not a claim that every table column fits at once.

The observed password preimage silently truncated128 pasted emoji to64 because
HTML maxlength counts UTF16 units. The candidate instead preserves the complete
input and uses native Unicode-aware pattern validation. Explicit11/129-character
browser refusals and full128-character create/login are selected-browser evidence,
not a universal Unicode/password-manager guarantee. Native response and
password-history guidance is always visible because script execution disabled by
the browser did not expose noscript contents. Application-managed password clearing
requires JavaScript; no universal browser-history clearing is claimed.

The response reader cancels incomplete bodies while releasing fully consumed
bodies without unnecessary cancellation. Earlier browser preparation/qualifier
failures and the unexpected request-aborted observation remain retained separately;
only a fresh successful maintained cohort can support current qualification.
Normal browser/child shutdown, source/carrier custody, explicit caller narrative
review, full retained/current receipt and exact CI remain separate evidence gates.
Administrator profile parity and legacy v1 mutation/fallback-password retirement
remain open under #770/#442. No normal accounts, credentials, provider/calendar,
cutover, deployment, framework upgrade or Standard rebind occurred. The broader
#652 semantic/generated/platform boundary and #771 aircraft work remain open.


School aircraft editing and displayed maintenance semantics are owned by
`components/legacy-project-wrapper/specs/flightschool-aircraft-administration.md`
and [#771](https://github.com/jordanhubbard/Aviation/issues/771). The common aircraft
Component still owns reference profiles/limits, not School registrations, rates,
equipment, availability or maintenance records. The repair does not migrate
historical values, create maintenance events or declare airworthiness. It accepts
supported registration spellings and current/later/historical years under an
explicit policy; unchanged imported outliers/choices are preserved. Optional
omission, explicit clear and numeric zero have distinct semantics. Native list and
form actions target registered v2 operations; legacy v1 mutation retirement remains
separate.

Create/edit/delete and public opaque-name photo GET/HEAD/OPTIONS are registered in
the existing school-forms-v2 service, with additive School read-page OpenAPI1.9.0
metadata and the existing gateway/client request model. Administrator authorization,
session/CSRF, fixed errors and known/uncertain transaction outcomes remain
service-side. MCP transport identity is distinct from explicit School session and
CSRF. URL-encoded, multipart, file, text and decoded image limits are independent;
existing account/booking boundaries retain their own narrower limits.

PNG/JPEG uploads are decoded/re-encoded with orientation applied and metadata
removed. The owned immutable file root is separate from legacy photo/cache paths;
private pending files publish to exclusive opaque names only after complete writes.
Flush conflicts precede publication. Once commit is attempted, unexpected outcomes
stay unconfirmed and possibly referenced new files are retained. Replacement,
removal and aircraft deletion do not delete prior photo copies. Public photo
exposure and retained copies are visible before submission. The manifest and image
configuration place the new root under the existing persistent data mount; rendered
bindings are not deployed ownership, multihost atomicity, quota or persistence proof.

The complete MCP JSON envelope has its own4MiB limit; base64/tool/header overhead
reduces usable binary upload below3MiB before decoded-body limits apply. HTTP
supports separately bounded5MiB images/6MiB multipart requests. An owned fixed-seed
large-photo vector qualifies HTTP bytes above4MiB and MCP response_too_large,
without provider acquisition, normal storage or shared cache effects. Public
reads have no database catalog/listing or image-provider acquisition.

Full-base browser witnesses use actual selected routes/templates/static files and
owned synthetic SQLite, signed sessions, CSRF, photos and assets. Desktop and320px
flows cover keyboard pending locks, supported/invalid fields, imported-year/choice
preservation, real photo preview, clear/zero dates/hours, known refusal draft/photo
retention, reference-aware deletion and native script-disabled create/edit/delete.
Known/uncertain failures and lost responses retain inputs and prohibit automatic
replay. Native forms expose JSON/manual-review guidance and gain no idempotency or
JavaScript submission lock. Empty, nonempty no-match and mixed maintenance panels
are qualified separately. The labeled focusable table scrolls locally, with narrow
action/error content kept readable; fitting every column at once is not claimed.

Earlier unqualified qualifier runs remain retained: an initially incorrect expected
maintenance navigation path, a rejected overlong random Werkzeug test boundary,
the MCP envelope refusal and a no-script checkbox click stability timeout. The
maintained fixture uses a valid deterministic boundary while testing70/71-byte
policy separately, the actual declared maintenance URL, and native keyboard
checkbox/submit interactions. Only fresh successful cohorts with normal browser,
listener/child/photo cleanup and unchanged source/carrier evidence contribute
qualification. Caller narrative review is distinct from independent code review.
The retained source census admits705 declared files while all semantic, generated,
repository-wide and broad behavioral completeness flags remain false. No selected
result closes #652/#442, retires v1 mutations or admits protected/native/deployed
acceptance, framework source promotion, cutover or release.


An additional owned testing-factory witness for #771 uses actual create_app,
LoginForm/login and fleet routes with real CSRF enabled and synthetic SQLite,
photos and account credentials. Missing CSRF refuses without database/file effects;
a request-class trap proves factory admission precedes native form parsing. Native
multipart create, explicit clear/remove, deletion and anonymous public photo reads
pass through that composition, with legacy image/provider acquisition forbidden.
The complete current School testing suite passes87 cases with25 declared legacy
skips. This is owned testing composition and regression evidence; normal stores,
credentials/providers, native Component generation and deployed persistence are
not exercised or admitted. The deployment render-only checks retain their separate
scope and declared optional Docker-image skips.


School maintenance-record metadata is owned by
`components/legacy-project-wrapper/specs/flightschool-maintenance-records.md` and
[#775](https://github.com/jordanhubbard/Aviation/issues/775), separately from
[#771](https://github.com/jordanhubbard/Aviation/issues/771) aircraft profile fields.
Create/edit/delete accept declared fields, preserve omitted optional and unowned
columns, distinguish empty from numeric zero, and preserve literal imported
outliers/statuses and unchanged calendar date-times. Existing equipment must
match the selected aircraft. Confirmed deletion refuses mapped incoming references.
These operations do not derive fleet clocks, inspections, squawks, availability,
dispatch, regulatory compliance or physical maintenance acceptance.

The active list removes unsupported filter/pagination controls and uses required
native confirmation with CSRF and bounded v2 mutations. Forms show literal stored
values, explicit clear/preserve and unconfirmed-outcome/manual-review guidance.
The existing school-forms-v2 service advances additively to2.2.0; page read schema
is1.11.0. Existing HTTP/MCP discovery, session/CSRF, error/bound policies, native
host ownership and origins remain the registered boundary. Common Aircraft and
reference profiles are unchanged; legacy v1 mutation retirement remains separate.

Fresh current-source maintenance targets pass36 selected-source methods and424
transport checks,106 each through direct, namespace HTTP, real MCP and native
School hostname routing. Actual full-base/static browser flows pass34 cases at
1280/320px, including imported values, native field/UTF8 limits, refusal drafts,
keyboard scroll/confirmation, one pending POST, zero/year0001 creation, clears,
pre/post-commit and lost-response uncertainty locks, script-disabled native CRUD
and synthetic empty state. Controlled503 bodies must finish as bounded valid JSON;
exactly one deliberate connection reset per viewport is allowed. Fixture controls
remain stdin-only; no helper control HTTP API, actual TLS or limiter is inferred.

A separate actual testing-factory witness uses real login/CSRF and an admission
trap, compares all table columns around create/edit/HEAD/delete, and forbids legacy
image-provider acquisition. The School suite passes88 tests with25 declared legacy
skips; existing warnings remain visible. Initial browser qualifier failures were
navigation/body-read lifetime and an incorrect performer-column assertion. Initial
factory failures were an old unused seed fixture missing creator ID and an
incorrect422 expectation for an admission-level missing-confirmation400. Their
retained failures were corrected in qualifiers, without loosening application
validation. Current metadata fixes keep health-version2.2.0 consistent in OpenAPI
and acknowledge documented pre-dispatch HTML refusals for native forms.

All ten focused state/harness/gateway and maintenance/account/aircraft/cancellation/
admission/availability/recurring regression targets pass. These scoped results and
the706-file current source census do not admit independent review, full semantic/
generated coverage, concurrency, other engines, normal credentials/data, deployed
persistence, native Component generation, protected delivery, framework source
promotion, cutover or release. #652/#442 and their distinct acceptance gates remain
open. Caller narrative review remains distinct from independent review.


The first #775 full retained gate refused an older audit qualifier whose exact
OpenAPI path set omitted the three newly registered maintenance read pages.
The original refusal is retained with unchanged source, receipt and473-member
browser carrier evidence. Only that expected schema membership is extended;
parser/authentication/query/error assertions remain intact. The focused audit
qualification passes; a fresh complete retained run remains required before
receipt advancement or publication.


At #775 / PR #776 head cb181d6f04acc91cde07005bdf9299a547c68336, five hosted
workflows pass and Monorepo source/browser qualification refuses two account
browser attempts. Attempt1 records an edit-preserve201 ERR_ABORTED14ms after
request start despite subsequent list navigation and successful state assertions.
Attempt2 records postcommit503 ERR_ABORTED212ms after start and then the15-second
controlled response-completion wait deadline. Both fixture/browser teardowns exit
normally. Their original ZIPs, digests, raw logs and observations remain retained;
maintenance/aircraft hosted browser steps did not run. The tested merge tree equals
the published head tree. Neither abort's cause is proven and no successful hosted
browser acceptance is inferred from local passes or retained receipt validity.

A diagnostic follow-up changes only the account browser qualifier and its owning
private contract. It records bounded passive CDP/Playwright byte/completion events,
actual engine/runtime versions and passive submit-mode flags after document
handlers. It records no request/response bodies, passwords, CSRF, cookies or raw
headers; overflow and forbidden credential-bearing fields refuse qualification.
The15-second deadlines, completed valid controlled503 bodies, required known
outcomes and exact one deliberate-reset allowance are unchanged. No readiness
wait, response proxy, navigation delay or application code change is introduced.

The current observer's actual account cohort passes30 desktop/narrow cases with
normal owned cleanup and unchanged473-member original carrier/source. Deliberate
malformed completed503 and controlled postcommit transport-reset operator probes
both refuse qualification with normally closed fixtures and unchanged source/
carrier. Generic uncertainty UI is insufficient to count a response as completed.
Two60-fast-edit diagnostic cohorts on ARM Python3.14.7 and3.15.2 did not reproduce
the first edit abort; those controls do not qualify the separate hosted503 failure.
The runtime metadata records ARM Chromium147.0.7727.0 while hosted x86 downloads
Chrome-for-Testing147.0.7727.15. This difference is observed, not a causal finding.

A separate x86 worker control preserves its primary working state and runs in a
clean detached checkout. The pinned Playwright installer refuses Ubuntu26.04.
A separate copy of the exact public CFT147.0.7727.15 linux64 archive verifies its
transfer checksum but exits SIGTRAP during owned startup, before any application
scenario. Its316 carrier members and source remain unchanged. Unsupported-platform,
startup/forced-cleanup and compatible diagnostic outcomes do not count as hosted
or native acceptance. No system defaults, browser-failure allowances, production
records, provider effects, framework/Standard promotion or release gates change.
All706 declared production source identities remain unchanged by this observer
follow-up; current caller/receipt/CI and independent/protected delivery retain
separate gates. Original failures remain unresolved evidence rather than fixes.


At #775 / PR #776 diagnostic head ec5fd27836fe0e0fa9bed1fea17a65925ae9a2a6,
five hosted workflows pass and17 other Monorepo jobs complete successfully. The
instrumented account browser step passes, followed by aircraft. The first hosted
maintenance browser remains active beyond four minutes. Its source contains an
unbounded response.finished() wait (and body read), unlike its bounded fixture
control waits. The operator records current job/step state and requests cancellation
of that suspected stalled run rather than admit an unfinished browser. No raw
maintenance result or normal cleanup is inferred; the actual stalled phase/cause
and the two original account abort causes remain unproved. No unchanged-head
rerun is requested. Earlier failures and diagnostic results remain retained.

A maintenance-qualifier follow-up applies the existing15-second bound to response
completion/body reads and records phase-specific wait failure, bounded passive
transport/runtime/submit metadata and completed fixed503 JSON evidence. It changes
no application behavior, deadline value, navigation/readiness timing or network
failure allowance. Malformed503 and indefinitely pending completion operator
controls must refuse with normal owned local fixture cleanup; source and the
original473-member carrier remain unchanged through qualification. These controls
are planned evidence until their actual runs pass. All706 production source
identities remain unchanged by the qualifier edit. Caller review/current receipt,
new-head CI, raw artifact admission and independent/protected/native/deployed/
legacy-v1-retirement/source-promotion/release gates remain separate and open.


The cancelled ec5fd run's API-digest-verified artifacts contain account30 and
aircraft38 successful cases with normal owned fixture/browser exits. The account
runtime is x64 Node24.22.3 / Chromium147.0.7727.15 and both controlled503 bodies
complete. The maintenance artifact has21 partial desktop files and no final
browser-result.json. Its last server events include a clear-save201 followed by
list navigation; this is consistent with the missing completion bound, not proof
of the Playwright/network cause. Runner logs explicitly terminate orphan make,
Node, Chrome and Python processes. Maintenance normal cleanup/acceptance is not
admitted. The tested merge a2658d2ad1678a5059aecc37e21e8a92e005e91a has the same
tree as ec5fd. Metadata, raw log and all three original ZIPs/digests are retained.

The updated maintenance qualifier now passes34 local desktop/narrow cases with
normal owned closure, unchanged source and473-member original browser carrier.
An operator malformed-completed503 control fails JSON parsing despite visible
generic uncertainty UI. A separate operator control makes only the qualifier's
completion promise remain pending; it fails at the existing15-second deadline,
with labelled phase evidence, rather than hanging. Both negative controls have
normal owned fixture/browser exits and unchanged source/carrier; neither counts
as a successful application cohort. They qualify the guard, not the original
hosted stall or account abort causes. The new exact-head hosted run remains
required after full retained/current-receipt and caller-review qualification.


At #775 diagnostic head3366fbfc793c78cc504cfa14c28e3c22ecc5d6e0, five hosted
workflows pass but Monorepo refuses another desktop account request: historical
status edit201 has125 received bytes, scripted ready/prevented trusted Fetch,
then canceled ERR_ABORTED13ms after start and subsequent saved-list navigation.
All15 desktop assertions complete before the strict final network guard refuses;
no successful cohort or narrow execution follows. Both controlled503 bodies finish
normally. Completion remains pending until normal context close, then rejects.
The original ZIP/log and digest remain retained; the cause is still unproved.

A local separate Node-loopback control uses the unchanged actual form client and
fixed125-byte201/connection-close responses, interleaving60 broad-intercepted and
60 direct saves. ARM Chromium147.0.7727.0 has no failed requests in either mode;
server/browser exit normally and source/all473 carrier members remain unchanged.
This inconclusive diagnostic is not actual School handler/session/CSRF/database
or native/deployed acceptance. Installed Playwright1.59.1 source awaits a manual
completion promise; requestFailed does not resolve it, whereas requestFinished
resolves null. That supports bounding waits but proves neither abort nor stall
cause and does not authorize a dependency patch or weaker network qualification.

A maintained private control and separate hosted artifact now carry this same
comparison to the actual CI runtime, with explicit self-only CSP and bounded
metadata/checkpoints. This changes no application behavior, actual cohort network
guard, request interception mode, navigation/readiness timing or timeout value.
The diagnostic remains separate from qualification even if its process exits0.
Existing account/maintenance source proofs and all706 production source identities
remain unchanged. Current scope/locks/caller/receipt and exact new-head CI still
require fresh admission; all earlier failures/independent/protected/native/
deployed/legacy-retirement/framework-promotion/release gates remain distinct.


The maintained transport control's initial local launch refuses a duplicate
recorder/result binding at Node syntax parsing, before listener/browser startup;
its source/473-member carrier snapshots remain unchanged. That operator helper
failure is retained. Renaming the recorder changes no actual account guard or
application code. The corrected maintained control runs60 interleaved saves per
mode normally on ARM, with zero failed requests in either mode, actual unknown
path/wrong-method404 refusals and a verified self-only CSP. Source and all473
carrier members remain unchanged; owned browser/server exits are normal. This
remains an inconclusive diagnostic, not School handler/session/CSRF/database or
hosted/native/deployed acceptance. A five-minute, separately archived hosted
control will compare the same modes without weakening the actual browser guard.


School administrator booking admission is owned by
`components/legacy-project-wrapper/specs/flightschool-admin-bookings.md` (#774).
The retained booking-management adapter preserves exact stored resource/status/
interval/notes intent, refuses new unavailable/conflicting reservations, protects
linked flight history and reports uncertain commits without replay. Native forms
use the existing bounded client and additive School forms2.2.0 API; registered
page schema1.11.0 owns read-only list/create/edit/UTC30-day schedule behavior.
Actual mounted/model/admission, synthetic direct/HTTP/MCP/native-host, full-base
browser and disposable normal testing-factory checks retain distinct scopes.
Unpaginated tables scroll locally with readable columns, not one-character
collapse. Raw v1 mutation retirement, independent review, native generation,
protected/deployed delivery and broader #652/#442 remain separate gates.


## Streamed browser carrier qualification (#774)

PR779's original Chromium147 booking-browser failure remains a failed transport
result. A controlled old/fixed browser comparison reproduced complete page EOF
with native abort on147 and normal completion on157, retaining genuine truncation
and oversize failures; this is consistent with the linked upstream Chromium fix,
not retroactive proof of every earlier application abort's cause. See the
[tracked evidence and limits](https://github.com/jordanhubbard/Aviation/issues/774#issuecomment-7453230050).

The retained workspace now pins Playwright1.65.2 with bundled Chromium159 using
its existing package manager and frozen lock. The change preserves SDK workspace
links and unrelated dependency resolutions. The private streamed-response carrier
control belongs to the administrator-booking contract and has no public service
registration. The application reader, no-store policy, byte/time bounds and
unexpected-failure guards retain their authority. Separate actual School browser
results and a current retained receipt are required; carrier checks alone prove
no application, independent review, native/deployed, cutover or release acceptance.


## Retained whole-workspace build (#778)

The retained wrapper owns the private build graph and strict execution contract in
`components/legacy-project-wrapper/specs/retained-build-qualification.md`.
The default Make goal and make build use the existing deployment catalog and
workspace manifests to build every declared product. The current graph contains
12 images, 22 workspace packages, the separate native Analyzer build and root Go.
Source-only Python and static distributions have packaged source witnesses;
they do not acquire compilation claims. Explicit help and make build-dev retain
their separate help and developer-convenience scopes.

The driver uses separate image/compiler source copies, observed content hashes,
actual output identities and task-owned persistent public dependency caches.
Missing prerequisites, failed producers, absent outputs and observed source drift
refuse whole-build success. Timeout handling preserves the launcher PID until the
final owned process-group signal and cannot promote an exit0 launcher with a live
child. Signal errors retain an incomplete result. Sequential source observations
are not atomic or continuous custody. These local operator commands introduce no
public service API, registry push, deployment or normal credential-store access.

Historical help-only build receipts and parity evidence retain their original
scopes. Current build/test/package receipts must qualify the repaired command at
its selected source identity. Product builds and synthetic consumer controls do
not confer independent review, native Component approval, protected or deployed
delivery, source promotion, cutover or release acceptance. Evidence and remaining
gates stay on [issue #778](https://github.com/jordanhubbard/Aviation/issues/778).

## Compatible recurring creation (#758)

The retained School form payload contract in
`components/legacy-project-wrapper/specs/flightschool-form-payload-policy.md`
owns authenticated date-only creation at POST
`/api/v2/forms/recurring-schedules`. Exact valid YYYY-MM-DD dates and an HH:MM
weekly clock are admitted before the existing creation handler; an empty or
omitted end date remains optional. The form action and bounded client's exact
path allowlist select this operation. Refusals preserve an editable draft;
successful creation retains the literal supported temporal values.

School forms2.3.0 declares the operation through the existing service OpenAPI,
`school-forms-v2` catalog entry, gateway HTTP and MCP resource/describe/request
boundary. Its schema distinguishes early JSON/HTML admission refusals from
business-outcome JSON. Existing generic request clients retain their namespace
and path contract. The earlier creation operations retain their accepted inputs,
and historical unsupported rows keep their explicit editor refusal.

Owned source, SQLite/session/CSRF, direct/gateway HTTP/MCP and desktop/narrow
browser evidence have distinct scopes. The initial missing client-path browser
failure and later collector error remain retained. Current-source and lifecycle
receipt admission, independent review, native qualification and protected or
deployed delivery remain separate gates on
[issue #758](https://github.com/jordanhubbard/Aviation/issues/758).
Planner's aircraft W&B Component contract (`components/legacy-project-wrapper/specs/aircraft-weight-balance-planning.md`) (#780) defines one Type / Tail / Mission experience, persistent private-library CRUD/source provenance and <=8-total-seat reverse loading search. Occupants includes the pilot. Type statistical/reference estimates remain separate from current actual tail records; flight-use calculation requires a complete applicable tail record. Shared loading arithmetic and new signed-datum/mission operations belong to the portable W&B capability through an additive contract, preserving its v0.2 validation. The current caller-supplied calculation and simulator sample remain compatible examples. The issue retains scoped implementation/API/browser qualification and current source checkpoints; these do not imply native acceptance, source/flight qualification or protected operational delivery.


The #780 private actual-tail source capture is declared in the owning W&B
application contract. One query-only bounded library snapshot binds the current
tail/empty/configuration, issued receipts and retained evidence; empty references
require explicit registration-scoped aircraft metadata and known measurement/
equipment context. It neither substitutes estimates nor grants flight approval.
The registered saved-flight calculator now composes this decision before its
separate numeric/entered-placement check. Closed response schemas, SDK types,
HTTP/MCP discovery and browser report admission retain exact record/source
bindings, explicit refusal/exhaustion and no flight approval. Planning estimates
remain separate. The source helper has no independent listener or provider/account
factory. Full current receipt, independent review, exact-head hosted CI and
protected/native/deployed acceptance remain separate issue-owned gates.


At the #780 checkpoint, browser schema projection and owned response fixtures used TypeScript
data modules whose JSON-compatible values match the prior captures exactly.
Their notes live with test documentation. That checkpoint retained the parser census
roots, formats, versions and bounds: 763 authored
files/5963435bytes, with 55 added Planner modules and seven changed existing files.
Every other application's packet entries were unchanged within that checkpoint.
The combined landing tree requires a freshly reconciled census and receipt. This is a static
source/identity census; it establishes no repository-wide semantic/runtime review,
template execution coverage, image validity or cache derivation. Full retained
receipt, independent/native/deployed qualification and protected delivery remain
separate gates.

The first #780 full retained attempt refuses eight SDK distribution assertions
because their external Component paths are absent in the implementation-only
copy. Its failure remains retained. The conformance adapter now follows the
existing packaged-vector boundary: numeric cases always execute from distributed
JSON, and a present owning acceptance directory requires the exact authoritative
file bytes. Missing or divergent files in that directory still refuse. The
relocated run does not claim external authority comparison; the authoring checkout
qualifies that comparison separately. No numeric vectors, calculator behavior,
application source census roots or native/independent/protected gates change.
### Missions reload readiness (#755)

The owning `components/legacy-project-wrapper/specs/missions-mobile-layout.md`
contract requires the exact seeded mission, visible filters and complete hidden
loading/error status before the isolated controller tests layout. Dashboard cards
alone cannot establish that boundary. The two private deployment modules use
context-local synthetic read routes and actual application initialization; they
add no public API or normal authentication authority. See the declared
[project map](../user/project-layout.md) for the owning wrapper boundary.

The preserved earlier fixture passed ten desktop/narrow cases, including held,
failed and missing-status controls. This fresh graph requires its own source,
browser/custody, caller narrative, retained receipt and hosted CI admission.
Independent review and exact packaged local/native Missions qualification remain
open, as do #726/#717/#752 and broader #442/#462. No old human review is applied
to this graph; the installed documentation contract permits an explicit current
caller/agent review, which does not substitute for independent code review.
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

## School retirement (#792)

The owner retired Flight School as an unused experiment with no users. The current
owning contract is `components/legacy-project-wrapper/specs/flightschool-retirement.md`.
School-specific entries above preserve historical delivery and failure scopes;
they no longer require application migration or continued School availability.
Retirement acceptance remains pending until source, review, CI and deployed
service/gateway readback are admitted. Other SDK/native/product gates are unchanged.
