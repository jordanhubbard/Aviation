---
name: FlightSchool request-time aircraft availability
summary: Apply the application's current grounding and inspection policy to booking requests without predicting future dispatch.
kind: api
---
# FlightSchool booking availability (#759)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Keep grounding until explicit resolution

FlightSchool owns current aircraft availability and school scheduling policy.
A stored ground_airplane=true squawk SHALL keep that aircraft unavailable until
its status is exactly resolved. Open, in_progress and unknown/null status SHALL
NOT silently release that grounding selection. Preserve status/inspection checks
and existing availability labels; do not clear or rewrite the report. An actual
request-context grounding read failure SHALL fail the operation before scheduling
writes rather than be converted to available. Outside-context model observations
retain their existing limited non-database behavior and prove no grounding state.

#### Scenario: Grounding work is in progress

- **GIVEN** an otherwise available aircraft with a true grounding flag
- **WHEN** the squawk is open, in progress, unknown or null rather than resolved
- **THEN** current model availability and the existing status projection remain grounded
- **AND** only explicit resolution or a separately authorized grounding-field change can remove that reason, without overriding other availability checks

### Requirement: Admit new scheduling requests against current availability

The existing model is_available property SHALL remain the single owning policy.
The dashboard and ordinary booking, recurring and waitlist aircraft selectors SHALL
exclude aircraft it refuses, preserving existing ordering. Current unavailability
blocks all three new request types even when the requested date is later; it is
not interpreted as a prediction about that date. After resolution or maintenance
updates make the model available, a user may explicitly submit a new request.
Existing requests SHALL NOT be replayed, cancelled, confirmed or mutated by a read.

Actual form handling SHALL reject a missing, tampered or currently unavailable
selection before Booking/RecurringBooking/WaitlistEntry creation or commit.
Ordinary booking SHALL recheck after form validation before insertion, and refresh
its choices with a visible error while preserving other entered values if the
selection becomes unavailable. These are sequential request-time checks, not a
serializable concurrent reservation lock or departure-time/physical airworthiness
certification. Preserve existing booking=pending and recurring/waitlist=active
statuses, date/duration/instructor rules, ownership from current_user, session/CSRF
requirements and atomic database transaction behavior. Calendar/provider effects,
admin booking overrides and future dispatch checks are not authorized by this gate.

The booking Blueprint is mounted without a URL prefix. Affected existing browser
routes are GET /dashboard, /create, /recurring, /waitlist and POST /create,
/recurring/create, /waitlist/join. Preserve those paths; do not infer /booking from
the Python blueprint name. Internal selector/identity helpers are application
implementation boundaries, not new service or common SDK operations.

#### Scenario: A stale selected aircraft is grounded before submission

- **WHEN** a user submits an aircraft that current model availability refuses
- **THEN** no scheduling record or provider/calendar operation is created
- **AND** ordinary form errors retain the entered notes and offer only current choices
- **AND** a later explicit request after resolution may succeed under the existing rules

### Requirement: Qualify selected source and register affected operations

The private fixture SHALL execute actual model declarations, BookingForm and
selected route/blueprint functions in an owned in-memory SQLite/Flask fixture with
real session/CSRF enforcement and synthetic records. Do not import the application
package or run module-level image/provider/configuration setup. UTC/time and
presentation adapters may be controlled explicitly; this does not qualify local
zone/date conversions, rendered pages or whole-app authentication. No listener,
normal account/database, provider/calendar helper or personal browser is allowed.

Exercise available/grounded/inspection/status records, unknown/resolved squawks,
stale/tampered selection, POST ownership, CSRF/login refusal, unchanged existing
records and failed availability reads. Preserve original failures and exact source,
selected tool and full child streams. New/changed service operation schemas SHALL
use the existing school namespace/OpenAPI/resource/describe/request boundary,
including real form encoding, session/CSRF, errors, payload/rate behavior and
synthetic direct HTTP/gateway HTTP/MCP parity. Existing generic clients/exports
remain applicable without a new service binding. Actual desktop/mobile forms,
independent review, full retained lifecycle/current receipt, hosted CI and affected
protected delivery remain separate gates; #652/#442 completeness is unproved.

#### Scenario: The availability reader fails during a request

- **WHEN** the owned fixture refuses the grounding query within the real request context
- **THEN** the operation fails without creating a scheduling record or claiming availability
- **AND** fixture cleanup touches only its owned synthetic database and state


The fixture's optional trusted AVIATION_AVAILABILITY_SOURCE selects its fixed model,
form, route and factory source files for a controlled preimage; it is not browser
or request input. AVIATION_AVAILABILITY_RESULT selects a fresh absolute private
JSON result file. Record methods and parameterized subcases separately, without
promoting them to browser or whole-application acceptance.


Qualify the inherited framework methods explicitly: HEAD on the four changed
read pages retains session/availability behavior without response bodies; automatic
OPTIONS on their six distinct paths advertises methods without invoking the
handler or scheduling effects. Qualify both form-token and existing X-CSRFToken
header admission. These controls do not add an anonymous scheduling operation.


Declare retained parser bounds precisely: MAX_FORM_MEMORY_SIZE applies to multipart
non-file fields, not this selected Werkzeug URL-encoded parser. With no application-
wide MAX_CONTENT_LENGTH, no application-level URL-encoded body cap is established.
Preserve this observed behavior without promising arbitrary-size support; any
new cap requires separately tracked policy/compatibility and qualification. Ingress
and MCP transport bounds remain independent. Retain the failed500001-refusal
assumption and parser-source diagnostic; do not turn that experiment into a pass.


Qualify refusal value retention against the actual booking/book.html template,
real WTForms widgets and Jinja autoescaping in the owned fixture. A minimal
fixture base and static URL builder may replace page chrome; record that boundary.
Both a stale selection and a post-validation availability change SHALL retain
submitted notes as literal text and the duration value with its existing readonly,
required, minimum and step attributes. Markup-looking notes SHALL NOT introduce
HTML elements. This selected rendered-HTML control is not desktop/mobile browser,
calendar selection, timezone roundtrip or whole-page acceptance.


The current selector/admission helpers and recurring page are composed from
app/scheduling.py in the selected-source fixture. The controlled presentation
adapter emits JSON text for observation (parsed explicitly, not as a public JSON
API contract); actual Jinja/widget retention and browser views remain separate.
