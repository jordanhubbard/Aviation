# Flight Tracker application boundary

### Requirement: Admit provider aircraft identity and ground-state types

OpenSky rows SHALL have a string ICAO24 of at most64 UTF-16 code units before
trimming, exactly six hexadecimal characters after trimming, and an actual boolean
on-ground field. Identity SHALL be stored lowercase so the normalized tracking API
can select it. Missing/malformed identities and non-boolean ground states SHALL
drop the row; truthy strings/numbers SHALL NOT become aircraft observations.
Coordinate and optional numeric admission retain their existing shared/finite
boundaries, preserving false, zero and null.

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
and its opt-in demo frames; this requirement does not activate or merge protocols.

#### Scenario: Untrusted JSON has no payload or claims an unsupported type

- **WHEN** the legacy helper receives a malformed/oversized or invalid envelope
- **THEN** it returns null without input-bearing diagnostics
- **AND** a structurally valid opaque payload remains unknown until a caller validator accepts it

### Requirement: Distinguish demonstration data from observations

Normal startup SHALL NOT seed demonstration routes or start the constant-data
WebSocket listener/publisher. FLIGHT_TRACK_DEMO=1 explicitly enables those samples;
absent or0 disables them, and any other value SHALL fail before service startup
without echoing the supplied value. Signed E2E instances SHALL NOT start the demo
listener. Every demo publication SHALL carry source=demo and synthetic=true;
sample route records and their status logs SHALL identify them as demo data.
The WebSocket connection greeting SHALL identify transport connectivity with
CONNECTION_STATUS, not assert observed aircraft/system health. These samples
SHALL NOT populate the separate OpenSky HTTP snapshot/tracking state. Enabling
samples does not disable normal provider polling or establish provider health.

#### Scenario: A person starts the ordinary app without demo configuration

- **WHEN** no demo setting is supplied
- **THEN** no sample route or constant-data WebSocket listener is created
- **AND** explicitly enabled samples are labeled while the HTTP snapshot remains separate

### Requirement: Contain invalid Flight Tracker WebSocket messages

Flight Tracker SHALL reject malformed JSON and envelopes other than a non-null,
non-array object with a string `type` by closing only the sending client with
code 1003 and a fixed reason. Client frames and unknown type values SHALL NOT
appear in diagnostics. Existing string message types remain accepted; this
boundary does not assert validation of unused payload schemas. Owned shutdown
SHALL stop the publisher timers and settle its WebSocket listener and clients.

#### Scenario: Invalid input arrives beside a healthy client

- **WHEN** one client sends invalid JSON or an invalid envelope
- **THEN** only that client closes with `Invalid Flight Tracker message`
- **AND** another connected client continues to receive broadcasts
- **AND** repeated server close requests share the same settlement


### Requirement: Own one Flight Tracker publisher timer set

Each DataPublisher instance SHALL own at most one timer per existing frame type.
Repeated starts while running SHALL preserve the existing timer set and cadence
(20Hz flight state, 20Hz PFD, 5Hz MFD, 2Hz NAV and 1Hz status). Stop SHALL clear
all owned timers and permit a subsequent fresh start. Stop before start and
repeated stop SHALL be harmless, and stopping one publisher SHALL leave another
publisher's timers intact. This lifecycle contract does not establish that the
constant demonstration payloads are live observations.

#### Scenario: Repeated start followed by stop

- **WHEN** a publisher starts twice and then stops
- **THEN** publication has the original cadence before stop and ceases afterward
- **AND** a fresh start restores exactly one timer set


### Requirement: Bound and validate Flight Tracker tracking requests

The normal tracking POST SHALL retain at most65536 raw request-body bytes and
reject overflow with413 plus connection closure before calling tracking state.
Malformed JSON and non-object/array envelopes or missing/non-string/invalid
ICAO24 values SHALL receive fixed400 errors without echoing input. A supplied
ICAO24 SHALL be six hexadecimal characters after trimming; existing case and
whitespace normalization and valid-but-absent flight404 behavior remain.
A partial aborted/errored body SHALL settle without a tracking mutation. Existing
signed E2E admission SHALL continue to precede request-body/state handling.

#### Scenario: An oversized or structurally invalid tracking request arrives

- **WHEN** an ordinary client exceeds65536 bytes, sends null/non-object JSON or an invalid ICAO24
- **THEN** tracking state is not called and the response is413 or400 as appropriate
- **AND** another valid client can still track an existing synthetic/live feed record
- **AND** exactly65536 UTF-8 bytes remains admissible when the payload is valid


### Requirement: Preserve feed receipt and lifetime ownership

Flight Tracker SHALL replace the admitted snapshot on successful empty array or
provider-null states, marking absent tracked aircraft inactive without fabricating
history points. Failed/malformed/rate-limited responses SHALL preserve prior data
and receipt time with an explicit unavailable/throttled status. Receipt time SHALL
be captured only when the current snapshot is admitted; HTTP reads SHALL NOT
manufacture a newer observation timestamp. Unknown/manual fixture state has no
provider receipt. Receipt status does not establish aircraft observation freshness.

Clear/stop/start boundaries SHALL reject prior-lifetime feed/weather writes,
backoff changes and cleanup of newer in-flight ownership. Stop SHALL invalidate
queued old timer callbacks and signal cancellation to its owned OpenSky fetch.
A clear during the same running lifetime SHALL permit future scheduled polls.
Shared METAR requests may finish but SHALL NOT write the cleared application
cache or continue the old airport sequence. These fences do not attest vendor
transport quiescence, provider auth, observation age or shared-cache cancellation.

#### Scenario: A stopped service's delayed response arrives during a new poll

- **WHEN** clear/stop invalidates a pending feed/weather operation and a newer feed request starts
- **THEN** the old response cannot overwrite state, install old throttling or release the new request
- **AND** successful empty snapshots and provider failures remain distinguishable in HTTP receipt metadata


### Requirement: Authenticate the OpenSky adapter with OAuth2

Flight Tracker SHALL use OPENSKY_CLIENT_ID/OPENSKY_CLIENT_SECRET from its existing
keystore-then-environment lookup, exchanging form-encoded client credentials only
at OpenSky's fixed HTTPS token endpoint and sending Bearer only to its fixed HTTPS
state endpoint. Redirects SHALL be refused. Anonymous access remains available
only when no OpenSky credentials are configured; partial or legacy-only username/
password configuration SHALL fail explicitly without Basic or anonymous fallback.

The adapter SHALL keep at most one private token record per instance, renew before
monotonic expiry and never persist or expose tokens in API data/diagnostics. Token
responses SHALL be bounded to65536 bytes, require a safe Bearer value/type and
finite positive expiry, and signal a15-second exchange deadline. Clear/stop/start,
caller cancellation and credential changes SHALL fence late cache publication and
prevent a later feed dispatch by the canceled operation. Service-level in-flight
ownership remains the serialization boundary; the helper is not a general client.

A confirmed authenticated feed401 MAY cause one token refresh and one readonly
GET retry. Further401 and token/provider failures SHALL NOT loop, downgrade to
anonymous or automatically replay a token exchange within that poll after an uncertain failure.
Provider errors SHALL surface fixed text without response/credential contents.

#### Scenario: A stale token or changed credential arrives during clear

- **WHEN** a token request is canceled, cleared or its credentials change before completion
- **THEN** its reply cannot publish a cached token or dispatch a subsequent feed request
- **AND** another lifetime obtains its own token; real account enrollment and vendor acceptance remain separate


### Requirement: Admit bounded Flight Tracker provider inputs

The OpenSky adapter SHALL honor valid numeric X-Rate-Limit-Retry-After-Seconds
and standard numeric/date Retry-After signals, waiting for the longest valid
server delay and local exponential-backoff floor. The configured local backoff
cap SHALL NOT shorten a valid server delay. Wait values SHALL be finite,
nonnegative and safely representable; invalid signals use local backoff.
An elapsed-time guard SHALL prevent a forward wall-clock jump shortening the
cooldown. Clear/stop lifetime fences continue to reject old throttle writes.

Provider positions SHALL pass the shared navigation coordinate validator;
missing/non-finite/out-of-range positions are dropped without normalization.
Non-finite optional numeric observations become null and reported zero remains
zero. This is provider-adapter admission, not a complete record/age guarantee.

Runtime settings SHALL be decimal safe integers: history capacity1..10000,
poll/backoff windows1..2147483647ms and minimum-fetch spacing0..2147483647ms.
Local maximum backoff SHALL be at least its base. Invalid settings SHALL fail
explicitly without echoing supplied values or starting timers/provider requests.
These bounds do not establish a global tracked-aircraft or process-memory limit.

#### Scenario: A provider asks for a cooldown longer than local backoff

- **WHEN** a current429 response supplies a valid hour-long retry delay
- **THEN** no subsequent feed request occurs before that delay despite the local120-second backoff cap or a forward clock jump
- **AND** malformed coordinates/settings cannot become accepted runtime state

