---
name: flight-tracker-backend
summary: Strict provider identity admission and owned in-process plugin lifecycle
kind: api
---
# Flight Tracker application boundary

### Requirement: Keep the standalone demo private and explicit

Flight Tracker SHALL enable its standalone demo only for
`FLIGHT_TRACK_DEMO=1` in its ordinary entry point. An absent value or
`0` disables it. Other values SHALL fail before service startup. Signed
fixture startup SHALL leave the demo and provider inactive. The provider HTTP
operations retain their existing registration and authorization.

The private WebSocket SHALL listen only on loopback port 8080 and SHALL
have no public gateway or MCP operation. Its connection status SHALL identify
transport. All five synthetic frame types SHALL identify `source: "demo"`
and `synthetic: true`. Sample routes and their logs SHALL identify demo
provenance. Repeated starts SHALL reuse one timer set; stop SHALL clear all its
timers and settle the owned listener and peers.

The inbound transport SHALL accept bounded text JSON envelopes with a string
`type`. The limit is 4096 bytes per message. Invalid JSON, invalid
envelopes and binary messages SHALL close their peer with code 1003. Oversized
messages SHALL close their peer with code 1009. Diagnostics SHALL omit frame
contents. Inbound messages SHALL NOT mutate tracked data.

#### Scenario: Opted-in transport receives a malformed frame

- **WHEN** a local demo peer sends a malformed frame while a second peer is connected
- **THEN** the invalid peer closes and the other continues receiving labeled demo frames

### Requirement: Admit provider aircraft identity and ground-state types

OpenSky rows SHALL have a string ICAO24 of at most64 UTF-16 code units before
trimming, exactly six hexadecimal characters after trimming, and an actual boolean
on-ground field. Identity SHALL be stored lowercase so the normalized tracking API
can select it. Missing/malformed identities and non-boolean ground states SHALL
drop the row; truthy strings/numbers SHALL NOT become aircraft observations.
Coordinates SHALL delegate validity to the public shared navigation
isValidCoordinate API; optional numeric observations SHALL be finite numbers or
null, preserving false, zero and null. These prerequisite guards are not yet in
the current base and SHALL be qualified explicitly with record admission.

Optional callsign/country labels SHALL be strings bounded to64/128 UTF-16 code
units before trimming, with no C0/C1 controls or Unicode line separators. Missing,
malformed or over-limit labels SHALL become the existing empty-callsign/Unknown-
country sentinels, without truncation, string coercion or input-bearing diagnostics.
Admitted text remains text, not trusted HTML. Mixed snapshots SHALL retain valid
rows and drop invalid rows without creating tracks/history for the rejected IDs.
This adapter requirement does not validate all provider columns, authenticate the
source, establish observation age, bound total response/process memory, settle
duplicate-identity policy or qualify browser rendering.

#### Scenario: A provider row claims a string ground state

- **WHEN** a row has valid coordinates but an invalid ICAO24 or on-ground="false"
- **THEN** it is absent from the admitted live snapshot and cannot be newly tracked
- **AND** a valid padded uppercase identity is selectable through the lowercase tracking API

### Requirement: Bind authenticated OpenSky reads to current OAuth authority

The application-private OpenSky adapter SHALL resolve the current server-side
`OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET` pair through Aviation's
credential resolver. A managed missing or revoked value, partial pair, or
Basic-only configuration SHALL refuse without transport. Anonymous reads
require a wholly unconfigured credential scope. The public cached tracking
HTTP and MCP contract retains its existing operation schemas and authorization.

Exchange the pair only at the fixed OpenSky HTTPS token endpoint using form
encoding. Send a validated Bearer token only to the fixed state-vector
endpoint. Refuse redirects. Bound the token body to 65,536 bytes and 8,192
reads, require a positive finite expiry, and refresh before expiration.
Revalidate the pair before publishing a fetched token. An authenticated 401
may refresh and retry the GET once while valid credentials remain. It SHALL
never retry anonymously. Stop and transient clear SHALL invalidate the
owned feed and token. Late replies SHALL NOT publish after invalidation.

#### Scenario: A managed credential is revoked before a subsequent poll

- **WHEN** a configured client's secret is revoked
- **THEN** the adapter ignores stale fallback values, releases its old token
  and makes no token or feed request for that poll

### Requirement: Own plugin startup and cleanup

Plugin registration SHALL be synchronous and SHALL NOT invoke initialize/destroy
callbacks, accepted only while cleanly stopped. IDs SHALL be nonblank
strings up to128 characters, unique per instance; duplicate object registrations
and missing initialize/destroy callbacks SHALL be refused with fixed errors.
Startup SHALL await plugins in registration order before creating polling timers
or dispatching provider requests. Each attempted initializer SHALL acquire cleanup
ownership even if it partially initializes then rejects or throws.

Failed startup SHALL fence/stop polling and clear transient state, then attempt
cleanup in reverse initialization order. Stop SHALL fence polling/clear state
before awaited reverse cleanup. One cleanup failure SHALL NOT skip other owners;
only successful cleanup releases its ownership. Failures SHALL expose fixed
messages rather than callback/identifier contents. A fresh status snapshot SHALL
report registered count, owned count and cleanup-failure state.

Current pending-poll ownership SHALL remain composed into stop/rollback. Fenced
timer callbacks SHALL NOT start new work after stop. Every already admitted poll
SHALL settle before transient state is cleared and reverse plugin cleanup starts.
A poll rejection SHALL NOT skip plugin cleanup or become a falsely successful
stop; failures remain fixed, without callback exception/identifier contents.

Clean stop permits one fresh initialization per registered plugin on restart.
Failed cleanup SHALL retain ownership and refuse reset/reinitialization, including
new registration, rather than treating that instance as clean. No automatic
cleanup retry or recovery override is supplied. Plugins are trusted in-process
code; this contract does not isolate effects, force hanging promises to settle,
enable plugins in main, dispatch optional render/menu/state callbacks or establish
external compatibility. Owner recovery from failed cleanup remains separate.

#### Scenario: The second initializer fails after partially allocating state

- **WHEN** registered plugins start in order and the second initializer fails
- **THEN** the second and first owners receive awaited reverse cleanup, with no polling started
- **AND** clean rollback allows reset, while failed cleanup remains visible and blocks reset/reinitialization

### Requirement: Distinguish an admitted empty snapshot from a refusal

The private provider adapter SHALL admit only an object containing states as an
array or null before mapping its rows. A successful empty/null list, or a list
whose rows are all refused, SHALL replace the live snapshot with an empty one.
Previously tracked aircraft then become inactive without an invented position or
history point for a rejected row. Rate-limited, failed or malformed responses
SHALL NOT masquerade as successful empty snapshots or erase the cached rows.
Only a newly admitted provider snapshot SHALL update tracked observation
history and timestamps. A skipped or refused poll SHALL leave them unchanged.
Existing wait parsing/backoff/configuration behavior remains separately tracked;
this prerequisite does not add receipt metadata, freshness/age or full vendor
schema validation, or qualify all polling/history lifetime behavior.

#### Scenario: The next successful response has only invalid aircraft rows

- **WHEN** the cached snapshot contains a tracked aircraft and a successful
  provider response contains no admissible row
- **THEN** the live cache becomes empty and that aircraft is inactive without a
  new rejected-row history point
- **AND** a later refusal cannot be mistaken for a successful empty snapshot

### Requirement: Preserve private plugin and public cache exposure

The Flight Tracker application owns its provider-row adapter and trusted
in-process plugin APIs. registerPlugin retains its synchronous void signature;
getPluginStatus adds a fresh bounded count/count/boolean status snapshot and
reset preserves unresolved-owner quarantine. These are private application
boundaries, with no new HTTP/MCP/plugin-management endpoint, provider lookup,
cross-process service or external plugin activation. Tests SHALL keep initializer
effects separate from registration and demonstrate fixed failures and instance
isolation. Trusted plugin code is not an isolation/security boundary.

Provider admission SHALL preserve the existing public cached GET /api/flights
and GET /api/tracked exposure, additive display projection, raw admitted SI
fields, bounds, history behavior and signed fixture isolation. Their existing
tracking service OpenAPI SHALL describe provider admission accurately without
narrowing programmatic snapshot input types or inventing full schema/freshness
validation. Reuse the current namespace, direct/gateway HTTP, MCP resource,
describe/request tools and generic SDK adapters; no new service, credential or
deployment binding is introduced. Preserve current authorization, per-operation
limiter behavior, payload bounds and the legacy unsupported-method HTML fallback.

#### Scenario: Plugin status remains private while a cached read is projected

- **WHEN** a trusted in-process caller reads plugin lifecycle status
- **THEN** it receives only fresh bounded ownership counts and a cleanup-failure flag
- **AND** no HTTP/MCP plugin-status operation is added, while existing cached reads
  retain their documented schema/discovery and synthetic HTTP/MCP equivalence



### Requirement: Register affected cached tracking mutations with bounded admission

The Flight Tracker application also owns the existing public POST /api/tracked
and DELETE /api/tracked/{icao24} operations. Their normal downstream exposure
requires no credential and adds no per-operation limiter; private signed E2E
instances retain their prior authorization before body/mutation effects.
Registration lookup authorization/provider limits remain separate and unchanged.
The same tracking service OpenAPI, HTTP gateway, MCP resource/describe/request
tools and existing generic/browser clients SHALL cover these operations in the
same change as provider/selector admission. No new service/binding is introduced.

POST SHALL retain at most65536 UTF-8 request bytes, accept an object containing a
string selector that trims to six hexadecimal characters, and ignore additional
properties as before. Bounded malformed JSON/non-object/selector input SHALL
return fixed400 before the tracking method runs. Overflow SHALL return fixed413
before mutation and close that direct HTTP connection. Partial aborted/error
reads SHALL settle without mutation, returning fixed400 only when still writable.
Successful selection retains HTTP200/status=tracked, case/whitespace normalization
and idempotency; an absent cached aircraft retains fixed404/flight-not-found.

DELETE SHALL preserve the literal path-suffix trim and existing internal
case-normalized removal, HTTP200/status=removed for nonempty known/unknown IDs,
and fixed400 for an empty suffix. It SHALL NOT introduce new identity decoding,
validation or a provider request. Unsupported methods retain existing fallback.
Document direct connection handling separately from gateway/MCP hop-by-hop
headers. MCP still buffers at most4MiB and relays neither request streaming nor
WebSocket sessions. Operation/schema/security/error and byte-bound discovery
SHALL agree through synthetic direct HTTP, gateway HTTP and actual MCP.

#### Scenario: A request exceeds the tracking selector body bound

- **WHEN** an owned client sends65537 UTF-8 bytes, including a chunked body whose
  sender has not ended
- **THEN** the handler returns413 without invoking tracking or changing cached data
- **AND** bounded valid/invalid/missing selectors retain their declared responses
  across direct HTTP/gateway HTTP/MCP, with no provider or credential effect


### Requirement: Represent cached snapshot admission and respect provider cooldowns

The existing public GET /api/flights SHALL preserve its projection-time
updatedAt and expose a nullable snapshotReceipt with source and receivedAt.
The receipt represents complete local admission of an OpenSky response or an
explicit local replacement, including successful empty snapshots. Failed
admission SHALL leave the preceding receipt unchanged. Clear SHALL remove the
receipt, and responses admitted before a clear or explicit replacement SHALL
NOT restore it afterward. Individual aircraft observation fields remain
independent. The tracking OpenAPI, HTTP gateway and MCP describe/resource and
request operation SHALL expose the same contract. Existing v1 authorization,
operation bounds and routing remain unchanged.

For a provider 429, valid Retry-After and OpenSky's seconds delay SHALL establish
at least the indicated wait, with the longer valid value taking precedence.
A provider 503 with valid Retry-After also establishes a wait. Local exponential
backoff remains bounded, and wall-clock adjustment SHALL NOT shorten an
already admitted cooldown. No read starts a provider request.

#### Scenario: A cached read follows a provider cooldown

- **WHEN** a read follows a successful provider snapshot and a poll is throttled
- **THEN** HTTP and MCP return the prior source and receipt time
- **AND** subsequent polling honors the full provider cooldown

### Requirement: Label the age of a position independently of feed receipt

The existing cached tracking GET operations SHALL expose an optional
`positionObservation` object on each flight or tracked aircraft. A new server
SHALL supply its nullable `observedAt` and `ageSeconds`, and its `freshness`
value (`recent`, `stale` or `unknown`). Use OpenSky's position update time
(`time_position`, state vector index 3) as the timestamp. Missing, malformed,
non-positive or future values, local replacements and tracks without a position
SHALL have unknown freshness. The observation is independent of general
transponder contact (`last_contact`), snapshot admission, track publication and
the time of a cached read. These existing fields keep their wire semantics.

At read time a known position is recent for the first 15 seconds, inclusive,
following OpenSky's state-vector validity window. After 15 seconds it is stale
and remains available as a cached last report. Age is expressed in completed
seconds. Tracked points retain the original nullable observation time through
cache misses, cooldowns and inactive states. Unknown positions remain available
at their existing uniform coordinate boundary. No read starts a provider fetch
or changes the cached aircraft.

Direct HTTP, gateway HTTP and MCP discovery and requests SHALL agree on the
operation schemas and observation fields. The existing cached-map tooltips
and tracked list SHALL label recent, stale and unknown positions without
treating a snapshot receipt or a connected feed as observation evidence. A
response from an older server without this field appears as unknown. The
separately authorized registration lookup keeps its existing behavior.

#### Scenario: An admitted snapshot contains an old position and a recent contact

- **WHEN** a cached read projects that flight through HTTP or MCP
- **THEN** position age uses the provider's position time even when contact and
  snapshot admission are recent
- **AND** the cached browser labels it as a last report while an absent time is
  displayed as unknown

### Requirement: Admit legacy serialized envelopes without invented payload types

The retained MessageSerializer helper SHALL admit only UTF-8 JSON input up to65536
bytes, with a non-null/non-array object, one of its five existing message types,
a nonnegative safe-integer epoch-millisecond timestamp and an own payload field.
Payload null/false/zero remain valid values; extra envelope fields are ignored.
Without an explicit caller validator its payload type SHALL remain unknown.
A validator MAY establish a caller-owned payload type; rejection or an exception
SHALL return null without logging input or exception contents. Invalid envelopes,
oversized input and malformed JSON SHALL likewise return null silently.

Serialization SHALL produce envelopes admitted by that same boundary, bound the
resulting UTF-8 encoding and use a fixed error for invalid/unencodable output.
The payload retains ordinary JSON encoding semantics; envelope admission does not
establish payload/domain validity, observation freshness or bounded pre-encoding
allocation. This legacy timestamped helper remains separate from the live listener
and its demo frames; this requirement does not activate or merge protocols.

#### Scenario: Untrusted JSON has no payload or claims an unsupported type

- **WHEN** the legacy helper receives a malformed/oversized or invalid envelope
- **THEN** it returns null without input-bearing diagnostics
- **AND** a structurally valid opaque payload remains unknown until a caller validator accepts it

### Requirement: Preserve reported airport weather observations

The retained Flight Tracker airport overlay SHALL use the shared METAR
interpretation for flight category and warning inputs. Reported zero visibility,
ceiling and wind remain observations. Missing sky data or an unavailable layer
shall remain unknown. An explicit report of clear sky or only non-ceiling layers
is valid without a fabricated ceiling height. An unavailable or blank report
SHALL leave any earlier cached airport conditions intact. Category and warnings
use the same visibility and ceiling observations. This is an application-private
weather cache and diagnostic boundary; existing provider cadence and public
Flight Tracker HTTP and MCP operations retain their contracts.

#### Scenario: A report contains a surface ceiling or omits sky data

- **WHEN** an admitted report contains OVC000 or VV000, or omits sky observations
- **THEN** reported zero reaches category and warnings as zero
- **AND** missing sky information remains unknown rather than an assumed ceiling
