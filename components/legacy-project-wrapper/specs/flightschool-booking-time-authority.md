---
name: FlightSchool selected booking instant
summary: Serialize a selected calendar instant once, with explicit v2 UTC admission.
kind: behavioral-contract
---
# Selected booking instant (#762)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Preserve selected, submitted and stored instants

The calendar's selected Date instant SHALL be authoritative for first-party
booking creation. Its UTC minute value SHALL be serialized once. The v2 adapter
SHALL not reinterpret an already-UTC field as browser-local time on submission,
refusal or retry. V2 start_time uses exact YYYY-MM-DDTHH:mm UTC minutes; the
versioned backend SHALL attach UTC before passing the value to the existing
runtime to_utc helper. Server-local timezone guesses SHALL not shift that v2
instant. Existing v1 raw-input interpretation and stored records SHALL remain
unchanged. No historical repair can be inferred from the current UI selection.

The calendar's inclusive cell count and exclusive end/duration (#734), selected
resources and existing session/CSRF/current-availability rules remain applicable.
Current-time display SHALL identify browser-local presentation from an explicit
UTC instant rather than an unlabelled server-local string. Recurring weekly
wall-clock values (#758) remain a separate contract with no recorded timezone.

#### Scenario: Browser/server timezone combinations
- **WHEN** owned desktop/mobile clients select calendar cells in UTC, Los Angeles or Auckland, with independently selected server zones and winter/summer offsets
- **THEN** the selected, encoded and stored UTC instants match exactly and duration/exclusive end remain correct.

### Requirement: Refused drafts do not accumulate conversions

The versioned form client SHALL honor existing form-specific validation before
encoding, retain draft values for refused/uncertain responses and never mutate
the selected start by applying another timezone conversion. Only saved201 after
commit permits navigation. Unknown outcomes SHALL remain locked against automatic
replay, even if a record might already exist. Raw v1 server requests retain their
existing behavior; first-party migration is explicit under #760's v2 boundary.

#### Scenario: Repeated refusal and eventual save
- **WHEN** an owned browser refuses an oversized draft repeatedly, receives a server refusal or unknown response and later makes an explicitly permitted submission
- **THEN** no refused attempt shifts the selected instant, no operation is replayed automatically, and a saved request matches the original selection.

## Evidence boundaries

The original availability fixture's controlled UTC adapters are not normal
runtime timezone proof. Current qualification SHALL load the actual datetime
helper and its declared pytz dependency with explicit test server zones, and
use actual calendar/template/browser requests plus owned route/model/session/CSRF
and SQLite. Browser calendar dates may be fixed to exercise winter/summer rules;
record that control. Such fixtures do not establish normal factory/automatic
server-zone discovery, other databases, physical dispatch, providers, native
packages or exact deployed behavior. Preserve before failures, dependency and
source identities, normal owned shutdown and unchanged browser carrier custody.
Independent code review and explicit caller narrative review, full retained/current receipt, hosted CI and protected
delivery remain separate acceptance gates under #762/#760/#652/#442.

### Requirement: Stored timestamps retain their UTC authority

The owner booking dashboard SHALL treat naive stored Booking start/end values
as UTC and preserve aware instants, including the future-end filter. Rendered
time attributes SHALL carry explicit UTC offsets for browser-local display.
This repair SHALL not redefine the existing v1 local-input helper or migrate
historical rows. The authenticated dashboard GET/HEAD/OPTIONS contract SHALL
describe its actual owner/status/time selection and current bounds. The #762-only
repair introduced no upper date window or row/render bound. In the #763 integrated
candidate, flightschool-dashboard-evidence.md owns the subsequent complete-history
metrics, preserved all-upcoming selection and bounded cursor pages. No fabricated
statistics/readiness claim or historical record repair follows from either change.

#### Scenario: Near-future stored booking on an Auckland server
- **WHEN** an owner booking has a naive stored UTC end thirty minutes later than now and the server uses Pacific/Auckland
- **THEN** the authenticated owner dashboard keeps the booking in its upcoming list, without reinterpreting its stored end as Auckland local input.
