---
name: FlightSchool admin flight-log visibility
summary: Bounded authorized stored flight-log list and detail views using actual pilot relationships.
kind: api
---
# FlightSchool admin flight logs (#757)

### Requirement: Restore the retained list and View interaction

The retained FlightSchool application owns flight-log visibility. GET
/admin/flight-logs SHALL display existing FlightLog records and a deliberate View
link for each. GET /admin/flight-logs/{log_id} SHALL display its stored details.
Both SHALL preserve actual Flask login/session and admin-role enforcement before
flight-log reads. An ordinary member retains the existing admin denial redirect;
an anonymous request retains the configured login redirect/refusal. Neither MCP
transport authentication nor discovery grants a School account or role.

Use the actual FlightLog.user_id/pilot and aircraft relationships. Label the
person Pilot. PIC/SIC are stored hour values, not invented person relationships.
Display stored dates without claiming a browser-local or legal logbook conversion.
Missing related records, null fields and invalid/nonfinite numeric values SHALL
have explicit unknown/unavailable labels. Render all record text literally with
Jinja autoescaping; do not place record data in executable attributes/scripts.

The existing reachable action is View. Dormant edit/delete functions and modal
have no handlers or entry controls and SHALL not remain misleading broken code.
The viewer SHALL explicitly identify corrections/deletion as unavailable here.
This requirement does not introduce historical-record mutation, meter rewriting,
calendar/provider effects or a claim that correction/retention policy is complete.

#### Scenario: Existing stored log has a pilot and hour values

- **GIVEN** a synthetic log linked to a pilot, aircraft and booking
- **WHEN** an admin opens the list and its View link
- **THEN** the real pilot identity and stored fields appear as literal text
- **AND** PIC/SIC hours are not presented as additional pilot identities
- **AND** no stored record changes

### Requirement: Bound reads, navigation and responses

The list SHALL read at most21 newest-ID-first summary rows and display at most20.
An exclusive before cursor uses the last displayed ID for deliberate older
navigation; omit full-table counts and unbounded offsets. Accept zero or one
before value, with one canonical positive ASCII decimal ID at most signed64-bit
maximum. Reject malformed, empty, duplicated or oversized values before flight-log
queries. Detail IDs use the same spelling/range, checked before record queries;
invalid IDs refuse400, absent records404. Concurrent reads are not a snapshot.

SQL summary projections SHALL omit remarks, approach JSON, unrelated record fields
and user credentials; avoid lazy relationship loads. SQL-bound all display text
before Python hydration with one extra-character witness: route200 in detail and
120 in summary, airports10, weather/flight conditions50, remarks4096,
approach-types text1024, pilot first/last names64 each, aircraft registration20
and make/model100 each. Label every displayed truncation explicitly. Preserve
stored bytes unchanged, including malformed/large approach JSON displayed as text;
no JSON evaluation, script execution, silent repair or new whole-record validity
claim. Detail reads SHALL select at most one row with those projections.

Each rendered response SHALL be at most128KiB UTF8 bytes; an overflow or data
read/conversion failure refuses503 with a fixed bounded diagnostic, without
exception text. Keep empty, missing, unknown/limited and unavailable states
visibly distinct. Record responses and errors SHALL carry Cache-Control:no-store
and X-Content-Type-Options:nosniff, reusing existing School private-page response
policy. No per-operation rate limiter is added; retain ingress behavior and
transparent429/Retry-After handling. No request body or mutation is introduced.

#### Scenario: Stored text or a data read exceeds viewer capability

- **WHEN** a field exceeds its declared display bound
- **THEN** show a bounded literal prefix with an explicit truncation label
- **AND** leave its stored value unchanged
- **WHEN** the database read/conversion or whole-page bound refuses
- **THEN** return a fixed503 diagnostic without calling the page empty

### Requirement: Register and qualify the existing School boundary

Declare both GET operations, methods, cursor/ID schemas, no-body semantics,
text/html responses and400/404/503/auth/rate behavior in the owning School OpenAPI
document. Preserve existing paths/operations and the school v1 namespace,
private-origin bindings, gateway HTTP, aviation://v1/school/openapi,
v1.school.describe and v1.school.request discovery. Existing generic clients and
exports remain applicable. Downstream School sessions/cookies remain distinct
from transport authentication; preserve namespaced HTTP cookies and explicit MCP
service authorization. HEAD retains GET admission with an empty body; automatic
OPTIONS advertises methods without invoking data handlers. MCP keeps its4MiB
buffer ceiling; no streaming or WebSocket operation is added.

Actual selected models/routes/decorators and templates SHALL be exercised in an
owned in-memory SQLite/Flask fixture with synthetic records and real signed
fixture sessions. Never import application/configuration/image/provider setup or
read a normal database/account. Qualify populated/empty/missing/limited/unavailable
states, canonical IDs, role refusal, unchanged stored fields, bounded SQL
projections and response size. Preserve preimage failures and exact source/tool
identities. Synthetic direct/gateway/MCP parity and discovery remain separate from
actual handler persistence/auth checks. Desktop/mobile interaction, independent
review, full retained lifecycle/current receipt, hosted CI and exact protected
delivery/readback are required before closure. Broader #652/#442 generated,
template, domain and native completeness remain unproved.

#### Scenario: Discover the viewer and preserve downstream authorization

- **WHEN** an isolated synthetic consumer discovers School schemas, resources and tools
- **THEN** both registered read operations and their bounded parameters are discoverable
- **AND** direct HTTP, gateway HTTP and MCP preserve response/status and downstream role outcomes
- **AND** registration makes no provider, normal-account or mutation request

The private test's trusted AVIATION_FLIGHT_LOG_SOURCE selects only fixed models,
admin routes, factory user loader and template files; it is not HTTP/request input.
AVIATION_FLIGHT_LOG_RESULT names a fresh absolute private JSON result path.
No public fixture identity, owner command, listener or provider interface is added.
