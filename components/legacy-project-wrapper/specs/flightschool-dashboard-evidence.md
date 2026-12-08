---
name: FlightSchool owner dashboard evidence
summary: Actual owner log metrics and complete paginated upcoming-booking selection.
kind: behavioral-contract
---
# Owner dashboard evidence (#763)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Metrics describe actual stored owner data

The authenticated dashboard SHALL replace the invented Hours Flown and Flights
figures with Logged PIC hours and Flight log entries. Ownership is FlightLog.user_id
matching the signed-in user, including administrators. Both describe the complete
stored history, with no flight-date or Booking-status filter: the model has no
FlightLog status or authoritative total-flight-hours field. Count actual log rows,
not distinct flights, completed bookings or people. Do not add overlapping PIC,
SIC, dual, night, instrument or ground categories, and do not infer log creation
from checkout. A log can exist independently of a correctly populated owner UI;
#764 owns that separate currently broken list/detail/export scaffold.

The metrics SHALL use one aggregate statement and a constant-size result, not
materialize history rows or report a sampled/limited count as complete. The
statement SHALL count rows/non-null PIC values and compute min/max/sum PIC with
bounded textual scalar projections. Missing, malformed, negative or nonfinite
PIC data, binary cells silently coerced by SQL, an overflowing sum or unsupported scalar formatting makes PIC hours
explicitly unavailable; it never becomes zero or a partial total. The independent
entry count remains usable if its aggregate was read successfully. Zero entries
means zero PIC hours and zero entries. A SQL/storage read failure is unavailable,
not an empty-success page. Database scan cost can grow with history: a bounded
result is not proof of constant database work, an index or latency guarantee.
Display normal PIC values rounded to0.1 hour and large finite values compactly;
these are approximate stored numeric totals, not certified flight time.

#### Scenario: Complete owner history and invalid PIC values
- **WHEN** owned synthetic logs include other-owner rows, old/future dates, different linked Booking statuses and missing, negative, malformed or nonfinite PIC fields
- **THEN** count all and only the signed-in user's stored log rows and either display the complete valid PIC sum or explicitly mark hours unavailable, without creating or changing any record.

### Requirement: Preserve all upcoming records with honest pagination

The dashboard SHALL preserve its existing owner/status/end-cutoff selection:
Booking.student_id equals the current user, status pending or confirmed, and
stored UTC end later than the page's UTC cutoff. No upper date window is imposed.
The false14-day caption SHALL be replaced with an explicit all-upcoming scope and
its actual cutoff. Include ongoing bookings and bookings beyond14days. A bounded
page SHALL project at most21 ordered rows, display20 and use the extra row only
as a continuation witness. Order by stored UTC start_time then numeric ID; resume
strictly after that pair, preserving equal-start rows and full signed63-bit IDs.
Do not rely on a separate unbounded legacy list to recover omitted records.

A signed, versioned, owner-bound cursor SHALL carry the initial cutoff and last
ordering pair, expire after one hour, and remain bounded before decoding. Reject
malformed, duplicate, overlong, expired, wrong-owner or invalid-shape cursors400
with fixed text and an explicit fresh-page link. Snapshot the time boundary only;
concurrent row additions/updates can affect later pages. Never claim a database
snapshot or stable whole-history count from this cursor. Extra unrelated query
parameters retain their legacy ignored behavior.

The new list projection SHALL bound displayed aircraft/instructor text before
transport from storage, avoid loading notes/other unused bodies or relationships,
and emit explicit UTC timestamp attributes for browser-local presentation.
Missing related labels get fixed unavailable labels without inventing people.
Read errors or invalid projected records produce a fixed503 page, not an empty
list or fabricated metrics. Private dashboard responses SHALL be no-store and
nosniff. Existing native/gateway HTTP and MCP preserve downstream session/owner
rules; OPTIONS remains an automatic public method description, without reads.
No mutation, provider request, polling, new rate limiter or credential transfer
is introduced. Existing aircraft-choice reads/image acquisition remain their own
inherited boundary; this contract does not claim they have bounded scan cost or
qualify provider behavior. The new aggregate and upcoming-list reads/rendering
have the bounds described above, not a whole-application resource guarantee.

#### Scenario: All future pages remain reachable
- **WHEN** more than20 current-owner pending/confirmed bookings share starts, include an ongoing row and extend beyond14days
- **THEN** each qualifying stored row remains reachable once in an unchanged dataset through bounded pages, with a constant cutoff and truthful all-upcoming caption, while other owners/statuses/past ends remain excluded.

#### Scenario: Invalid cursors and unavailable storage
- **WHEN** a cursor is tampered, duplicated, oversized, expired or bound to another owner, or a dashboard read fails
- **THEN** respond with the declared fixed400/503 page and fresh-page link, preserve all records, and never present failure as an empty or zero-valued success.

### Requirement: Register and qualify the changed dashboard boundary

Extend the existing School OpenAPI dashboard GET/HEAD/OPTIONS operation with the
cursor, owner selection, actual metrics/units, bounded projections, explicit
unavailable states and unchanged absence of a per-operation rate limiter.
Preserve existing discovery/resource/tool names and downstream authentication;
MCP remains independently bounded to4MiB and buffers no streaming session.
Qualify actual source/SQLite/session/template behavior, direct/gateway/MCP and
actual desktop/mobile rendering with owned synthetic data. Retain failing source
preimages and every preparation failure honestly. No account/database/provider,
credential, paid retry, calendar, phone/RF or service activation is part of these
fixtures. Independent code review and explicit caller narrative review, current source/state/harness/authority,
full retained/current receipt, hosted CI, native/protected delivery and broader
#652/#442 acceptance remain separate gates. Frozen predecessor graphs SHALL stay
unchanged; copied dependencies gain no inherited approval.

#### Scenario: Registered rendered behavior across transports
- **WHEN** owned direct HTTP, gateway HTTP and actual MCP clients read the changed dashboard using explicit School sessions
- **THEN** schema discovery and equivalent session/owner, cursor, empty/populated/unavailable behavior are observed with no mutation or provider effect, without claiming normal-factory or deployed delivery.

#### Scenario: Long literal labels fit desktop and mobile cards
- **WHEN** owned stored aircraft and instructor names contain long unbroken text or markup-looking strings
- **THEN** their bounded projected labels remain literal inside each timeline card, wrap within its width, and retain visible time and action controls without expanding the document beyond the viewport.

#### Scenario: Numeric-looking binary PIC storage stays unavailable
- **WHEN** an owned SQLite fixture stores numeric-looking binary bytes in a PIC column
- **THEN** the aggregate does not silently coerce those unsupported cells into hours; PIC is unavailable and the independently valid full entry count remains usable.

Invalid binary cells, including embedded NULs or invalid UTF8, SHALL suppress
numeric text projections before Python hydration. Scalar diagnostics SHALL
remain bounded even for corrupt input; SQL text-length treatment of a NUL is
not sufficient as a transport bound. A valid entry count SHALL not be lost
merely because an ineligible PIC cell cannot be decoded as text.


### Requirement: Keep the cutoff caption separate from navigation

The upcoming-bookings header SHALL keep its title and complete local cutoff
caption readable alongside the View All link at desktop and narrow mobile widths.
Caption text SHALL wrap within its allocated column and SHALL NOT run underneath
or be covered by the navigation control. Preserve the actual all-upcoming scope,
UTC cutoff and existing link destination; document-wide zero overflow alone does
not establish internal readability.

#### Scenario: Narrow header keeps its cutoff and link readable
- **WHEN** the actual populated dashboard is rendered at320px and desktop widths with its complete cutoff timestamp
- **THEN** title/caption text and the View All control occupy separate visible areas, without intersecting text rectangles or changing record selection or navigation.
