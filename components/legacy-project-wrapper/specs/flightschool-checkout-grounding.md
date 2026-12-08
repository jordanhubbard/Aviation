---
name: FlightSchool checkout squawk grounding
summary: Preserve an explicit checkout grounding selection in the existing atomic flight completion.
kind: api
---
# FlightSchool checkout squawk grounding (#756)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Preserve the described checkout squawk's grounding selection

The FlightSchool application owns its existing session-authenticated, CSRF-protected
POST /flight/check-out/{booking_id} form. Preserve its existing route, user/booking
association authorization, successful redirect, and checkout/meter/squawk transaction.
When has_squawk is exactly "on" and a description is supplied, the newly persisted
open Squawk SHALL set ground_airplane to whether that field is exactly "on".
An absent/unchecked/other value SHALL remain false. A grounding selection alone
SHALL NOT invent a report without the existing request and description conditions.

The existing Aircraft.is_available and availability_status SHALL observe the saved
open grounding squawk, so their displayed/model availability state reflects the
saved selection. Actual booking admission is a separate remaining path under #759;
persisted availability alone SHALL NOT be claimed as end-to-end booking refusal.
Preserve unrelated status/inspection policy and each aircraft's identity.
No physical airworthiness determination or new maintenance policy is introduced;
this is application dispatch/persistence behavior, not a shared calculation SDK.

A successful completion SHALL persist checkout, aircraft meters and any requested
squawk together. Failure SHALL roll back those effects, with no successful flight
completion. Existing duplicate-checkout, not-checked-in, login and booking ownership
refusals remain. Reconcile the owning service's operation/schema/discovery contract
if the exposed operation changes; do not create a bypass around session or CSRF.

#### Scenario: The checkout report requests grounding

- **GIVEN** an associated user and an in-progress synthetic checked-in booking
- **WHEN** its checkout requests a described squawk with ground_airplane="on"
- **THEN** the committed squawk is open and grounding, the checkout/meters commit together, and existing availability reports unavailable
- **AND** an unchecked report remains non-grounding, while unrelated or unauthenticated requests cannot mutate the booking

### Requirement: Qualify persistence through an isolated owned fixture

The private test SHALL parse the actual model class declarations and selected
checkout/decorator functions into a fresh Flask/SQLAlchemy fixture with only an
in-memory SQLite database. Do not import the application package, execute its
module-level image setup, call Google/calendar/provider helpers, read normal
configuration or serve a listener. Use synthetic sessions/users/records and real
CSRF enforcement; a fixture token helper is not a production authentication API.
Actual template-source inspection may bind the checkbox/promise without claiming
rendered browser acceptance. Preserve original preceding-source failures separately.

Exercise grounding, non-grounding/missing values, unrequested/undescribed reports,
authorized student/instructor/admin, unrelated/unauthenticated callers, missing/invalid
CSRF, duplicate completion and rollback. Bind source inputs, original child status
and full streams. Existing browser/packaged, independent state/security review,
current retained receipt, CI and affected delivery/readback remain distinct gates.

#### Scenario: Storage refuses the completion transaction

- **WHEN** the owned in-memory transaction fails while flushing checkout/report changes
- **THEN** the original booking state and aircraft meters remain, with no checkout or squawk committed
- **AND** cleanup disposes only the fixture database and does not touch normal application state


### Requirement: Discover the affected checkout operation without changing exposure

Extend the existing school service OpenAPI document at its current audit-openapi
path/resource/describe tool to document POST /flight/check-out/{booking_id}.
Reuse v1.school.request and /api/v1/school routing; no new namespace or origin.
Declare the legacy form encoding, fields, exact checkbox spelling, downstream
session/booking role and CSRF requirements, HTML/redirect/error responses and
existing transport limits. Preserve audit operations and their stronger admin role.
No per-operation limiter or new numeric/text admission cap is introduced by this
repair. Do not infer finite/meter monotonicity validation from the browser controls.

HTTP gateway cookies retain their aviation_school_ scope. MCP transport identity
is separate; callers must explicitly supply any downstream Cookie and form CSRF
via the existing header/body contract. MCP uses an encoded form string and content-
type header, buffers at most4MiB, and relays neither streaming nor WebSockets.
Synthetic upstream qualification SHALL prove exact body/header preservation,
downstream authorization/CSRF and HTML/error/redirect parity; actual source route
persistence qualification remains separate from those transport fixtures.

#### Scenario: The checkout request crosses the existing service gateway

- **WHEN** a synthetic form request uses direct HTTP, gateway HTTP and v1.school.request
- **THEN** downstream method/path/form bytes and explicit session/CSRF inputs agree
- **AND** catalog/schema/resource/describe discovery exposes the same owning operation, preserving rejection, rate-limit and redirect behavior without provider effects
