---
name: FlightSchool recurring schedule management
summary: Authorized owner/admin recurring edits with literal weekly clocks and conditional writes.
kind: api
---
# Recurring schedule controls (#758)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Restore the advertised owner/admin operations

FlightSchool owns recurring schedule management. The actual booking Blueprint
has no URL prefix: owner records SHALL use /recurring-bookings/{recurring_id};
admin records SHALL use /admin/recurring-bookings/{recurring_id}. Both expose
GET, PUT and DELETE, retaining signed-session/Flask login admission. Admin routes
retain the existing admin decorator. Owner routes filter by current_user.id even
for an admin using that boundary; unrelated rows return404. Transport auth alone
grants no School account or role. Owner payloads cannot change student identity,
status, creation metadata or record identity; admin payloads may additionally set
active/inactive/completed status. No request-supplied role grants authority.

PUT fully replaces aircraft_id, instructor_id, day_of_week, start_time,
duration_hours, start_date and end_date; the admin form also requires status.
Reject unknown, duplicate or missing fields. IDs are positive signed64-bit ASCII
URL decimals and canonical decimal JSON strings. Positive numeric JSON IDs are
accepted only through9007199254740991; booleans and unsafe numbers refuse. Record
responses use decimal strings so JavaScript preserves the complete signed64-bit range. Weekday is integer0..6
(Monday first), duration is finite0.5..8 hours, time is exact HH:MM, dates are
exact valid YYYY-MM-DD with nullable end_date/instructor_id. Preserve an unchanged
historical start date; a changed start date cannot precede the server's existing
local calendar today policy. End date cannot precede start date. Retained rows
outside this canonical editor shape SHALL refuse409 before mutation, without
repairing or inventing values. Creation remains its separately qualified boundary.

Stored weekly time is a naive wall clock, not a UTC instant. Show weekday/time/
dates literally and explicitly state that no timezone is recorded. Do not use
Date on a time-only value, infer a zone, synthesize a date or promise DST/dispatch
semantics. No recurrence-expansion path exists in the retained application; this
repair SHALL NOT generate/cancel/mutate Booking rows or call providers/calendars.

#### Scenario: An owner edits a weekly clock from another browser timezone

- **WHEN** an owner edits an admitted canonical stored schedule
- **THEN** the same HH:MM and weekday/date values roundtrip without browser-zone conversion
- **AND** only permitted schedule fields change, retaining student/creation identity
- **AND** unrelated records, bookings and provider/calendar state remain unchanged

### Requirement: Bound admission and prevent stale or linked-record writes

Use one School-private parsing/validation/mutation implementation for both route
adapters. PUT requires application/json and at most8192 body bytes admitted before
UTF8/JSON decoding, including length-less terminated streams. Reject duplicate JSON
keys, nonfinite constants, malformed/deep input, booleans as numbers and nonobjects.
DELETE has no supported body. Existing Flask CSRF enforcement SHALL protect both
mutations with the explicit page form token/header, including the admin layout.
No overall cap is silently imposed on legacy URL-encoded creation (#760).

GET returns a bounded credential-free canonical schedule and a strong current-state
revision/ETag. PUT/DELETE require that exact quoted If-Match; missing is428,
malformed400, stale412. The revision identifies stored values, not an event-history
counter or ABA-proof version. Conditional SQL writes compare the complete observed
record, so a changed row cannot be overwritten after validation. No success response
precedes commit; failures rollback and use fixed bounded diagnostics. Outcomes after
network loss are uncertain, not automatically safe to replay.

New/changed assignments require real resource identities. Active schedule edits
and activation recheck current active instructor and Aircraft.is_available; this
is sequential current admission, not serialized dispatch certification. Admin
inactivation/completion remains possible for unchanged unavailable assignments;
new resource identities still require validation. The unresolved-grounding policy
itself remains #759's integration dependency. DELETE atomically refuses rows with
any linked Booking and never cascades or changes those bookings. Other database
engines/concurrent writers bypassing normal constraints remain separate evidence.

Return fixed JSON status/message errors with400/404/409/412/413/415/422/428/503
as applicable. Read/data/commit failures SHALL expose no dependency exception or
credential. Record responses/errors use no-store and nosniff; successful GET/PUT
return the current ETag. Preserve existing ingress/rate and429/Retry-After behavior.
No per-operation application rate limiter or public namespace major change is added.

#### Scenario: A stale edit or linked deletion is attempted

- **GIVEN** a previously read schedule revision
- **WHEN** the record changes before conditional PUT/DELETE
- **THEN** the stale request cannot overwrite it and returns412
- **WHEN** deletion observes a linked Booking in its conditional statement
- **THEN** it refuses409 and leaves schedule/bookings unchanged

### Requirement: Wire real controls, registration and acceptance

Use Bootstrap5 modal APIs and distinct form/control ownership for create versus
edit. Fetch/populate the actual record before opening an editable form. Bind
literal text with textContent and generated same-origin URLs; never executable
record interpolation. A pending mutation disables duplicate actions and close;
errors and uncertain outcomes remain visible and require an explicit fresh read
before retry. Closing a read may fence its result; abort is not remote mutation
settlement. Actual keyboard/mobile View/Edit/Save/Delete/Cancel behavior must be
qualified, without successful toasts for failed/missing operations.

Register changed page reads and both GET/PUT/DELETE record boundaries in the
existing school OpenAPI, gateway HTTP, resource/describe/request tool contract,
including typed JSON, If-Match/ETag, CSRF, payload limits, role/ownership and errors.
Generic existing clients/exports and namespace/origin bindings remain applicable;
qualify If-Match/CSRF and scoped HTTP cookies versus explicit downstream MCP cookies.
MCP keeps its4MiB buffer and cannot relay streaming/WebSocket sessions. HEAD retains
GET admission/body suppression and OPTIONS advertises methods without data writes.

Exercise actual selected models, routes, decorators, shared policy and templates in
owned SQLite/Flask and accepted browser fixtures with signed synthetic sessions and
real CSRF. Never import normal configuration/image/provider setup or touch an
existing database/account. Preserve original failures, source/tool identities,
rollback/unchanged-column and malformed/stale/resource/error controls. Synthetic
HTTP/gateway/MCP parity is separate from actual handler and browser proof. Update
owning state/harness/authority inventories. Independent code review and explicit caller narrative review, full retained
lifecycle/current receipt, hosted CI and affected protected delivery are required
before closure; wider generated/template/domain/native #652/#442 remain unproved.

#### Scenario: Discover and use the actual owner operation

- **WHEN** a synthetic client discovers School HTTP/OpenAPI/MCP resources and tools
- **THEN** the unprefixed owner and separate admin operations are described and callable
- **AND** authorization, conditional writes, CSRF, errors and bounds agree across transports
- **AND** qualification makes no normal-account, provider, calendar or physical action


The School-private shared implementation is app/scheduling.py. It also owns the
existing current-aircraft selector/admission helpers used by ordinary creation
paths; this introduces no shared SDK calculation or provider interface.


The private source fixture uses trusted AVIATION_RECURRING_SOURCE for its fixed
model, scheduling helper, route, user-loader and template files, and a fresh absolute
AVIATION_RECURRING_RESULT JSON result path. Its synthetic token route is reachable
only in that explicitly constructed owned fixture, not the application factory.
The record table is an ID-descending51-row/50-displayed cursor page; resource
choice catalogs retain existing eligibility and no catalog-row bound is claimed.
Rendered pages refuse beyond128KiB rather than silently truncate records.


Data-free endpoint/method admission from app/request_contracts.py SHALL run in
the actual factory before csrf.init_app. Reject unsupported PUT MIME types and
known oversized bodies before Flask-WTF accesses request.form. Set a per-request
stream ceiling with one rejection-witness byte for unknown-length streams, keeping
the exact8192-byte EOF case admitted and inherited stricter limits intact. DELETE
refuses form MIME bodies of unknown length before parsing. No view is CSRF-exempt;
legacy creation and other endpoints are unchanged. The fixture composes this actual
guard before real CSRFProtect and checks the actual factory registration order.

DELETE form MIME requests refuse before parsing even when an empty/zero advertised
length accompanies a terminated input stream. Werkzeug exposes an empty length as0;
it does not prove that such a stream is empty. Source tests retain that preceding
413/one-byte consumption failure and require400 with zero form consumption.

Scenario: after a refused write, keyboard focus moves to the enabled fresh-read
control. After a successful fresh read it moves to an enabled editor control;
Escape closes the modal and returns focus to its opener. Pending mutations retain
the modal and prevent duplicate writes.
