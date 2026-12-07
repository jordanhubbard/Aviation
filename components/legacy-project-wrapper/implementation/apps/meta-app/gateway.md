# Meta App edge API contract

Meta App serves its HTML launcher at `/` and a gateway-owned public contract at
`/api/v1`. GET `/api/v1/services` discovers all service namespaces, direct URLs,
and MCP tools. GET `/api/v1/openapi.json` serves the corresponding OpenAPI 3.1
description. `gateway-contract.json` is the shared HTTP/MCP schema authority.

A service-relative path follows the namespace, retaining the service's current
API prefix. For example POST `/api/v1/planning/api/plan` forwards to the planner's
`/api/plan`; GET `/api/v1/weather/briefing` forwards to weather briefing. HTTP
preserves methods, query strings, raw bodies, response status and streaming.
Unknown Meta App versions/namespaces return JSON errors; they never fall through
to the launcher. A known namespace preserves upstream status/content types,
including HTML authentication failures or redirects; MIME type alone is not a
service error.

`/mcp` exposes Streamable HTTP MCP tools `v1.<namespace>.request` and readable
catalog/OpenAPI resources. Each tool uses the same service path and explicit
headers/body; responses contain status, headers and a UTF-8 or base64 body.
Compressed responses and text that is not valid UTF-8 use base64 so callers can
recover the original bytes and apply the declared content encoding/charset.
MCP buffers at most 4 MiB; use HTTP for streaming or larger downloads. Tool
validation precedes upstream execution. Transport cookies and Authorization
never become service credentials. Upstream failures retain status and structured
content; transport failures have a stable gateway error code.

Public v1 is independent of upstream versions. Bindings select trusted origins
and reviewed adapters. An adapter translates request paths/bodies and response
headers/bodies where needed. Updating a provider requires conformance tests
against the frozen public contract; incompatible public behavior requires v2.
An identity binding does not automatically make arbitrary upstream breaking
changes compatible. Direct service APIs remain independently accessible.

Only operator configuration `AVIATION_GATEWAY_BINDINGS` may change origins,
base paths or select a declared adapter; callers cannot supply destinations.
The JSON maps namespace to `{origin, websocketOrigin?, basePath, adapter}`; defaults use each
service's public HTTPS origin, empty basePath and `identity` adapter. Secrets
must be supplied by callers to the destination service, never configured as
gateway-wide injected credentials. Each service retains its own authorization.
Host/origin checks protect MCP; API CORS is not granted to arbitrary origins.
Browser gateway cookies use names and paths scoped to their namespace. MCP
Cookie headers are explicit service cookies and are passed as supplied; tool
responses retain service Set-Cookie values. Transport cookies are never inherited. Redirects are
not followed, and same-service locations are rewritten through the namespace.
HTTP timeout is 180 seconds; unsafe paths and hop-by-hop headers are rejected
or removed. WebSocket upgrades use the same namespaced paths and private bindings.
The handshake deadline is 180 seconds; established sessions stream in both directions
until a peer disconnects or the gateway stops. Origin must match the destination
application or Meta App when present. Protocol negotiation and initial upgrade bytes
are preserved. MCP remains a request/response interface, with HTTP/WebSocket used
for live transport.

## Central application ingress

In production, each application hostname also terminates at Meta App. The gateway
selects that hostname's namespace from the same catalog and forwards its original
path to the private provider. HTML, assets, API calls, forms, uploads and live sockets
therefore share the central routing layer without changes to app URLs or local
standalone development. Native host routes retain their own cookie names, paths,
redirects and CSRF Origin headers; they do not interpret Meta App's discovery or MCP
paths. On Meta App's hostname, `/api/v1` continues to isolate cookies by namespace.
Providers receive their canonical public Host and HTTPS forwarding metadata. Client
IP forwarding is accepted only from the loopback reverse proxy in application-host
mode, using the final address appended by Caddy.

Enable this mode explicitly with `AVIATION_GATEWAY_APP_HOSTS=1`. It requires an
explicit binding for every service and refuses public ingress destinations that
would recurse. The deployment manifest derives these bindings from service loopback
ports, including a separate `websocketOrigin` when a service has a separate live
listener. Flight Tracker publishes that listener only on host loopback port 18777.
The Meta App container alone uses host networking and listens strictly on
`127.0.0.1`, allowing it to reach both Docker services and the native analyzer.
Every other container keeps its existing isolated network and loopback publication.
The deployed Caddy sites forward to Meta App's loopback port. Native app responses
include `X-Aviation-Gateway: v1` and `X-Aviation-Namespace` for cutover verification.
The central process is now an availability dependency for every public application;
private providers remain independently reachable on the host.

Acceptance uses real local upstream servers and an MCP client, covering routing,
upstream relocation/version adapters, auth, cookies, redirects, binary bodies,
streaming, bounded failures, native sessions for every app host, real WebSocket
frames and schema parity. Hosted checks are read-only.

## General aviation operation discovery

The planning catalog entry also advertises `/api/v1/planning/api/openapi.json`.
Read MCP resource `aviation://v1/planning/openapi` or call tool
`v1.planning.describe` with `{}` for the full planner operation schemas. Then call
`v1.planning.request` using the documented operation's service-relative path,
including `/api`. This includes aircraft reference profiles, performance and
loading calculations, cross-country navigation logs, airport runways/frequencies
and dated facility service codes, terrain, GeoJSON airport/navaid/class-airspace
layers, NOAA aviation weather products and FAA TFR summaries. Unknown fuel prices,
FBO hours and provider failures remain explicit; TFR summaries are not a complete
NOTAM briefing. Generic v1 request tools remain compatible.

The avionics entry advertises `/api/v1/avionics/openapi.json`. Read MCP resource
`aviation://v1/avionics/openapi` or call `v1.avionics.describe` with `{}` before
using `v1.avionics.request`. The shipped G1000 API includes sourced FAA navigation
and legacy procedure views with cycle verification, paging, raw constraints and
explicit unavailable states. Planning remains the owner of FAA ingestion and
navigation catalog behavior; the avionics API is a read-only consumer of that
boundary. These additive discovery tools do not change existing v1 request tools.

Flight Tracker advertises a private, one-shot aircraft registration lookup. Its
OpenAPI description is available over HTTP, the MCP resource
`aviation://v1/tracking/openapi`, and the tool `v1.tracking.describe`. Requests use
a caller-supplied bearer. See the [registration tracking contract](../../../../../docs/architecture/registration-tracking.md)
for provider visibility, freshness and access requirements.

Run the read-only domain audit from the repository root:

```sh
python3 components/legacy-project-wrapper/implementation/deploy/verify_ga_mcp.py \
  --report _build/ga-mcp-report.json --expected-revision <deployed-git-sha>
```

The audit checks actual data through MCP, independent calculation examples,
HTTP/resource/tool schema parity and error statuses. The optional base URL supports
an isolated local gateway. It never saves flight plans or aircraft records.

## Browser aviation data views

The public planning data reads used by `aviation-data.js` admit CORS from the five
consumer application origins only, as defined in [the application contract](../../../../../docs/architecture/aviation-app-data.md).
Preflight permits the exact read method and Content-Type header; credentials are
not forwarded and credentialed CORS is not enabled. This does not expose general
service mutations, MCP, or WebSockets to cross-origin browser requests.

The shared NOTAM view adds only `GET /api/notams`, `GET /api/notams/capabilities`
and `GET /api/notams/detail` to the existing five-origin credential-free browser
data scope. Origin, method and preflight-header validation and cookie/Authorization
stripping apply identically; other NMS paths and private planning operations are
not admitted by this addition. Error responses remain readable to admitted origins.

Request body framing preserves exact buffered bytes, including DELETE and UTF-8, and streams unknown-length incoming framed bodies using upstream chunked encoding. Adapter replacements discard stale lengths. Empty unframed GET/HEAD requests retain that shape. Application body validation remains downstream.


## Bounded School forms, v2

The existing `/api/v1/services` catalog and transport OpenAPI also advertise the
new `school-forms-v2` service at `/api/v2/school-forms`. Its version2.3.0 boundary
maps operation paths such as `/booking` to provider `/api/v2/forms/booking` using
a declared upstream base prefix. Do not repeat that prefix in request-tool paths.
Discover `aviation://v2/school-forms/openapi` or `v2.school-forms.describe`, then
call `v2.school-forms.request` with explicit School session/CSRF inputs.

This additive service owns no native application hostname. The original School
entry continues to own that host and all existing v1 behavior. Manifest-derived
bindings retain the v2 provider prefix; arbitrary paths cannot bypass it to a
legacy form. HTML redirects to owned application pages outside the provider prefix
use the declared `pageNamespace` (School v1). URL rewriting never transfers
cookies or credentials between namespace paths. HTTP callers must supply their
own service credentials at each boundary; MCP transport identity is separate.

V2 forms accept at most65536 URL-encoded UTF8 bytes,16 wire pairs,64 decoded UTF8
bytes per key and16384 per value. Unknown/duplicate/missing fields and malformed
encoding refuse400, unsupported input MIME/charset/compression/files415, unknown
unterminated WSGI input411 and oversize413. Stricter inherited admission caps
retain a one-byte refusal witness; no truncated form is admitted. Legacy business
validation still owns records, roles, dates and availability. The v2 adapter
reports bounded JSON outcomes at the real handler decision: saved201 after
commit, refused422 before mutation and unknown503 when the outcome cannot be
confirmed. A missing session refuses401. The browser retains drafts on refusal
and locks submission on unknown outcomes without replay. Booking start_time
is a valid UTC minute, YYYY-MM-DDTHH:mm; v1 local-input interpretation is
preserved. Recurring weekly clocks remain literal wall-clock values.
No new per-operation rate limiter or provider/calendar effect is introduced.
The whole MCP JSON-RPC envelope has an independent4MiB limit, so its available
body capacity is smaller by serialization/header overhead; no exact4MiB tool-body
acceptance is promised. V1 form caps and retirement remain separately tracked.

### School owner flight-log reads

The existing v1 school service exposes GET /auth/flight-logs,
/auth/flight-logs/{log_id} and /auth/flight-logs/export, plus protected admin
/flight-logs and /flight-logs/{log_id} reads. Full operations live in the School
OpenAPI resource/describe tool. Use /api/v1/school plus each service-relative path
for gateway HTTP, or v1.school.request with the same path and an explicit downstream
Cookie header. MCP transport authentication does not select a School user. Owner
URLs always restrict FlightLog.user_id, including administrator sessions.

Owner list filters date_from/date_to (inclusive stored-UTC YYYY-MM-DD) and
id_from/id_to (inclusive canonical63-bit decimal strings) survive navigation.
before limits only a20-row page, not complete-history summaries or exports.
Export format=csv|pdf includes the full filtered set or refuses all of it:1000rows,
8192UTF8bytes per field,512KiB selection/output,200PDFpages. The512KiB export bound
is separate from the4MiB MCP buffer. CSV returns UTF8; PDF returns base64 in the
MCP response. HTTP downloads use attachment Content-Disposition. CSV guard reversal
and PDF font/glyph limits are declared in the owning operation schema. First-party
School templates use these registered paths. The common v1 request transport is
reused; no typed School SDK method is added or claimed by this repair.


### School existing booking cancellation

Discover POST /{booking_id}/cancel and public OPTIONS through the existing School
OpenAPI resource/describe tool. Gateway HTTP uses
/api/v1/school/{booking_id}/cancel; generic v1.school.request uses the same
service-relative path, method POST, explicit downstream Cookie and valid
X-CSRFToken, or an encoded csrf_token form string with its Content-Type.
Transport authentication alone never grants School authority. Keep sessions and
CSRF private; never use provider keys for this operation.

The student owner, assigned instructor or administrator may assign cancelled
from any existing status; the first-party dashboard advertises only pending own
records. No linked recurrence/calendar/provider effect is promised. The model
retains updated_at metadata. Native302 can mean success (/dashboard), foreign
refusal (/list) or login; inspect the location and current state. Missing/invalid
CSRF is400, missing record404 and uncommitted storage failure500 with rollback.
A response can be lost after commit. Do not automatically replay; read current
status before choosing to resubmit. Repeated assignment creates no extra record
but has no new idempotency-key or concurrent-update guarantee.

The dashboard uses native URL-encoded POST/CSRF and a confirmation/submission
guard. The compatible v1 handler retains ignored extra-body fields and existing
header CSRF, parser and ingress behavior; it does not acquire the v2 strict
payload policy or an application URL-encoded body cap. MCP's4MiB buffer limit is
separate. No streaming/WebSocket transport or typed School SDK method is added;
existing generic request clients are reused. Browser, HTTP/MCP and normal/deployed
acceptance require their own evidence.


School's existing Flask-WTF strict-CSRF default also requires a matching
HTTPS-origin Referer when the application sees HTTPS. A session and token alone
are then insufficient. Native forms supply their browser referrer; generic
HTTP/MCP requests must carry the required Referer for the effective application
host. The gateway preserves that header and does not synthesize or weaken it.
Owned WSGI-scheme tests qualify this conditional application rule; actual TLS,
proxy/native host bindings and deployed acceptance remain separate.

For School gateway HTTP/MCP the effective Host is the registry service's canonical
public host, even with an isolated/private origin binding. Use the advertised
School `direct` HTTPS origin for a required Referer; the binding's loopback origin
is not that host. Direct requests instead match their actual application host.


### School aircraft forms

The existing `school-forms-v2` namespace also owns POST `/admin/aircraft`,
`/admin/aircraft/{aircraft_id}/edit` and `/admin/aircraft/{aircraft_id}/delete`,
relative to its registered `/api/v2/forms` provider prefix. Native first-party
forms use the School host; namespace HTTP is `/api/v2/school-forms`. Existing
account/scheduling limits remain unchanged. Aircraft create/edit accept strict
UTF8 text up to64 KiB or multipart up to6 MiB,32 parts,64-byte keys,16 KiB text
values and one5 MiB static PNG/JPEG. The service OpenAPI owns full field,
validation, session/CSRF/admin, outcome and storage semantics.

Use the existing request tool's `body_base64` for raw multipart bytes, not a
second upload protocol. Existing MCP envelope and decoded4 MiB request/response
limits remain in force; larger photos require HTTP. Responses never establish
saved state before an admitted commit or authorize automatic uncertain replay.
Native no-JavaScript forms receive the bounded outcome and require manual fleet
review; their submissions do not acquire an idempotency key.

GET/HEAD `/aircraft-images/{name}` is an explicitly public opaque-name image read,
matching public fleet-photo exposure. It performs no database listing, provider
acquisition or shared-cache cleanup. Canonical photo bytes use application-owned
`AIRCRAFT_UPLOAD_ROOT` (default `instance/aircraft-images-v2`; container default
`/data/aircraft-uploads-v2`) outside source/cache trees. Production requires a
qualified persistent writable parent. Pending/unsafe/partial names are not public
assets; fixed missing/unavailable outcomes remain separate. Replacing/removing a
photo changes its stored reference and retains prior files. Storage quota,
reconciliation, legacy cache acquisition, concurrent filesystem/database writers
and protected/native/deployed persistence retain separate acceptance gates.

The changed native admin fleet/create/edit HTML reads are described in School
OpenAPI1.11.0. Their first-party mutations use v2; legacy v1 mutation retirement
remains open under #771/#442. Generic namespace clients and the existing service
origin/health/OpenAPI bindings are reused; no extra service or WebSocket origin is
introduced. Qualify safe isolated HTTP/MCP binary behavior and deployment routing
before claiming delivery. Companion plugins retain their own tracked acceptance.

The MCP transport bounds the entire JSON request envelope to 4 MiB as well.
For binary `body_base64`, encoding and tool/header metadata mean usable upload
capacity is below 3 MiB, even though the request tool separately bounds decoded
body bytes to 4 MiB. An oversized envelope returns transport HTTP413 before the
request tool and School mutation execute. Use direct/gateway HTTP for larger
photos within School's 5 MiB image / 6 MiB multipart bounds.


### School maintenance record forms

The same version2.3.0 `school-forms-v2` boundary owns POST
`/admin/maintenance-records`, `/admin/maintenance-records/{record_id}/edit` and
`/admin/maintenance-records/{record_id}/delete`, relative to `/api/v2/forms`.
Use the existing HTTP request adapter or `v2.school-forms.request`; full fields and
errors are in the same OpenAPI document/resource/describe tool. The existing
service origins, health/schema and native School ownership stay in place; no
additional namespace, streaming transport, WebSocket origin or SDK domain model
is introduced. Normal SDK/client request adapters remain generic; first-party
forms use the native School host and explicit downstream session/admin/CSRF.

These metadata operations use the existing65536-byte/16-pair UTF8 URL-encoded
admission,64-byte keys,16384-byte decoded values and no files. Target IDs remain
canonical signed64-bit decimal text. Required aircraft/type/date and optional
hours/notes/status, exact imported preservation, equipment ownership, fixed
saved/refused/unconfirmed outcomes, incoming reference checks and confirmed
permanent deletion are specified in the owning maintenance contract and OpenAPI.
No fleet clock, inspection, equipment, squawk, scheduling or provider state is
derived from saving/deleting a record. MCP retains its separate4MiB envelope and
response limits; normal transport credentials are not downstream authorization.

The existing v1 School OpenAPI1.11.0 describes native maintenance list/create/edit
GET/HEAD/OPTIONS. Lists remain explicitly unpaginated without a whole-query/body
bound; MCP may refuse a large read. Legacy v1 POST mutation behavior and retirement
remain separate. Native forms receive JSON and require manual review; uncertain
mutations are never automatically repeated. Selected source/wire/browser fixtures,
normal testing factory, native/deployed persistence and protected delivery retain
their own acceptance scopes. The dormant maintenance detail alternative remains
retained evidence, not a newly exposed endpoint.


The additive School forms2.2.0 administrator booking operations are POST
`/admin/bookings`, `/admin/bookings/{booking_id}/edit` and
`/admin/bookings/{booking_id}/delete`, relative to `/api/v2/forms` upstream or
`/api/v2/school-forms` at the namespace gateway. They reuse the existing School
origin/authentication/session/CSRF, MCP resource/describe/request and native-host
bindings. Full fields, required keep/replace combinations, canonical string IDs,
roles,64KiB/16-pair admission, errors and503/unconfirmed semantics are in
`apps/flightschool/form-openapi-v2.json`; no new namespace or credential is added.
Normal native first-party forms use the generic bounded client. Gateway consumers
resolve saved JSON `next=/admin/bookings` through the existing School page
namespace themselves; this field does not move cookies or grant authorization.

School page schema1.11.0 describes administrator booking list/create/edit and the
UTC-overlap30-day schedule, preserving native login/role302 and framework
HEAD/OPTIONS. Reads have no admitted row/body cap; MCP retains its separate4MiB
buffer and no streaming/WebSocket guarantee. Private synthetic four-transport
fixtures qualify discovery and equivalent selected behavior; they do not qualify
normal stores, real limiter/TLS, provider effects, native/deployed delivery or v1
mutation retirement.


### Recurring creation with date-only inputs

School forms2.3.0 adds POST `/recurring-schedules` at the existing `school-forms-v2`
service. Direct HTTP uses `/api/v2/forms/recurring-schedules`; gateway HTTP uses
`/api/v2/school-forms/recurring-schedules`; `v2.school-forms.request` uses the
service-relative path `/recurring-schedules`. The existing OpenAPI resource and
`v2.school-forms.describe` describe the full operation. Generic TypeScript/Python
request adapters remain applicable; the recurring form action selects this route.

The new operation uses the existing64KiB/16-pair URL-encoded admission, downstream
session/CSRF, resource/date-range checks and saved201/refused/unknown outcomes.
Dates must be valid exact YYYY-MM-DD (end_date may be empty or omitted), and the
weekly clock must be valid exact HH:MM. Unsupported temporal inputs refuse422
before creation; no timestamp is silently normalized. Existing `/recurring` and
v1 creation preserve their accepted inputs; historical unsupported rows retain
an explicit editor409. No new rate limiter, provider/calendar effect, cookie
transfer, streaming or WebSocket operation is introduced. MCP retains its4MiB
buffer and separate transport authentication. Source and synthetic acceptance do
not establish normal-account, native, deployed or protected delivery.
The planning service registers saved-mission W&B calculation at
POST /api/aircraft-library/weight-balance/missions/{mission_id}/calculate,
reachable at the same service-relative path through /api/v1/planning and
v1.planning.request. The full closed request/report schemas remain in planning
OpenAPI, its MCP resource and describe tool. weightBalanceCalculationLimits
publishes the fixed bounded search; retained-source verification reuses
weightBalanceCohortVerificationLimits. This read-only POST consumes the existing
non-GET60 request window, preserves downstream Bearer/no-store/nosniff and
one-MB request/two-MiB complete-response bounds, and adds no origin, stream or
WebSocket binding. Results do not promote source/flight qualification or claim
catalog-wide search coverage.

Planning additionally registers aggregate saved-mission matching at
POST /api/aircraft-library/weight-balance/missions/{mission_id}/search through
the same gateway HTTP and v1.planning.request/resource/describe surfaces.
weightBalanceSearchLimits declares at most four real candidates per page and
per-candidate/aggregate ceilings; retained-library verification is cumulative
over the page. The closed aviation/wb-mission-search@1 schema declares explicit
reference/rate policy, revision-bound cursors, returned-page ranking and unknown/
partial outcomes. This planning-only read-only POST shares non-GET60 admission
and existing downstream auth/request/response policies. It creates no saved
mission or aircraft, source approval, provider job or deployment origin.

### Targeted W&B source-discovery jobs

Planning registers POST `/api/aircraft-library/weight-balance/discovery/plan`,
POST/GET `/api/aircraft-library/weight-balance/discovery/jobs` and GET
`/api/aircraft-library/weight-balance/discovery/jobs/{job_id}`.
Their operation IDs are `weight_balance_discovery_plan`,
`weight_balance_create_discovery_job`, `weight_balance_list_discovery_jobs` and
`weight_balance_get_discovery_job`. Full closed bodies/results/security remain
in Planner OpenAPI and its existing MCP resource/describe/request surfaces.
`weightBalanceDiscoveryLimits` publishes the fixed query/download/work profile.

Preview binds a real type revision and exact source plan without provider effects;
explicit queue creation requires that plan digest. Downstream private Bearer,
no-store/nosniff, 1 MB request / 2 MiB response and 240-read/60-non-GET windows remain.
`discovery-unavailable` is a known prequeue 503 with no write; `write-unconfirmed`
requires explicit filtered job readback and no automatic retry. Each SDK call reads
one page/job only. Source URLs/PDF bytes use the existing separate document-library
HTTP review paths; MCP job/status responses contain bounded JSON rather than PDF
or streaming data. Queue restart can resume saved native work but cannot repeat
an interrupted provider acquisition. No credentials, automatic models, numeric
promotion or flight/source approval are introduced.


The registered planning W&B operation POST
/api/aircraft-library/weight-balance/sources/candidates
(weight_balance_preview_source_candidates) is a read-only numeric source preview.
Use /api/v1/planning plus that service-relative path, or
v1.planning.request with the same path/method/JSON body and explicit downstream
Bearer header. Complete schemas are in the planning OpenAPI resource/describe
tool. weightBalanceCandidateLimits and weightBalanceCandidateVerificationLimits
publish the fixed ten-page/128-fact/text/SQLite/original ceilings; public inputs
cannot raise them. The operation uses the existing non-GET60 window despite
performing no write. Request/response bounds remain1MB/2MiB; MCP's independent4MiB
buffering is not a streaming or PDF/image relay.

Supply type ID/revision, document ID, exact original/index digests, and either
1..10 unique pages or after_page. A complete preview echoes those pins/selectors
and contains source quotes/offsets, exact normalized ratios, limitations and a
public fingerprint; exhaustion returns indeterminate without facts/fingerprint.
Stale pins409, invalid input422, overlarge complete response413, rate429 and known
read-unavailability503 do not authorize numeric promotion and must not trigger
automatic retry or pagination. Retained originals remain accessible through their
existing authorized library HTTP surface; no model/provider/OCR job is started.


Saved flight-mode W&B calculation through the existing planning calculate
operation now requires fresh retained actual-tail source qualification before
arithmetic. Its closed response includes tail_source_qualification with exact
record/source bindings and no partial admission on exhaustion/refusal. Only an
admitted source check plus complete entered individual loading can report
eligible-tail-data; this is not operational flight approval. Planning numeric/
estimate calculations retain their earlier semantics. The existing downstream
Bearer, non-GET rate window, 1 MB request/2 MiB response, read bounds, no-store/
nosniff and MCP 4 MiB transport bounds remain unchanged. No new origin, listener
or public operation is introduced.
