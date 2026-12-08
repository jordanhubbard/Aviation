---
name: FlightSchool administrator booking records
summary: Admit explicit administrator reservations while preserving exact stored intervals and linked history.
kind: behavioral-contract
---
# Administrator booking records (#774)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Own administrator admission explicitly

School owns administrator booking records, current availability and reservation
policy. This contract adds no administrator override of grounding, inspection or
resource conflicts. Ordinary booking/recurring/waitlist contracts remain separate.
First-party administrator controls SHALL use the additive v2 boundary below;
raw legacy v1 POST behavior remains compatible and is explicit retirement debt,
not qualified behavior of the repaired first-party controls.

V2 operations and repaired read pages require an authenticated, active user with
is_admin=true. Missing login or an inactive session user returns401 for v2; active
authenticated non-administrators return403 at that v2 boundary. Native HTML pages
retain the inherited login/role302 redirects; their registered read schemas SHALL
describe those redirects and fixed unavailable/error responses separately.
Preserve real session and CSRF checks, no-store/nosniff responses and
existing deployment authentication/rate-limit behavior. CSRF/admission can refuse
before the handler and retain their separately declared HTML refusal behavior.
A saved metadata record establishes no physical flight, dispatch or airworthiness
acceptance, and SHALL NOT call a calendar/provider, change aircraft clocks or
create/delete check-in, check-out, invoice, log or recurring records.

#### Scenario: A signed administrator creates metadata
- **GIVEN** an active administrator and valid available resources/session/CSRF
- **WHEN** a new administrator reservation commits
- **THEN** return201/saved with the native booking-list destination without provider/calendar/flight-history effects.

### Requirement: Validate new selections and preserve historical identities

Identifiers use canonical positive ASCII decimal strings within signed64-bit
range; responses and HTML data SHALL preserve their string identity. New or
changed students require active users with is_admin=false and is_instructor=false.
New or changed instructors require active users with is_instructor=true. Instructor
is optional; explicit blank clears it and omission on edit preserves it. New or
changed aircraft must exist. Exact unchanged stored identities may remain when
users are inactive or their role/aircraft is no longer eligible; offer explicitly
labelled stored choices rather than silently choosing another resource. Missing
new selections and malformed or nonexistent body references return422 without
writes. Invalid/missing target booking identifiers return404 without writes.

Create requires student, aircraft, start and duration and creates confirmed status.
Edit permits pending, confirmed or cancelled, plus exact preservation of its
current stored status (including imported/null/in_progress/completed). Creating a
new in_progress/completed status is outside this metadata boundary; the actual
flight workflow owns those history-producing transitions. Do not rewrite old
statuses or infer that an imported status establishes flight history.

On edit, omission or the explicit reserved selection value keep preserves a stored
student/aircraft/instructor identity; keep is an intent marker, not a new ID.
Blank instructor remains an explicit clear. The status selection value keep (or
omission on edit) preserves the literal stored status, including NULL. Display
these keep choices with their actual stored identity/status; do not render a
truncated numeric identifier. A noncanonical target booking ID remains read-only
in the repaired list and has no fabricated working action.

New/replacement notes accept at most16KiB UTF-8, with tab/CR/LF but no other
C0 or DEL controls. Edit omission preserves exact stored notes, including NULL,
imported over-limit/control-bearing text and original line endings. notes_action=keep
preserves them and refuses422 if nonempty replacement notes were supplied.
notes_action=replace validates new text; explicit blank clears to empty text.
Without an explicit action, a supplied notes field means replace; an omitted edit
notes field means keep. Create defaults replace. Native edit shows escaped stored
notes separately, defaults keep and leaves the replacement textarea blank.
Preserve booking_type, lesson_type, created_at, calendar IDs, cancellation metadata,
weather, notification and recurring identity and every other unowned column.
The ORM-owned updated_at may advance after an actual successful update. No input
may select ownership outside the declared student/instructor fields.

#### Scenario: Imported values survive a notes-only correction
- **GIVEN** an imported status, inactive stored identity and historical interval/notes
- **WHEN** only admitted replacement notes are changed while other fields are kept
- **THEN** preserve exact stored identities/status/interval and all unowned columns; refuse invalid newly selected roles/references before writes.

### Requirement: Preserve exact stored intervals through explicit intent

Stored naive Booking timestamps retain UTC authority; aware values represent the
same UTC instants. Administrator replacement input is labelled UTC and uses exact
YYYY-MM-DDTHH:mm, independent of browser/server timezone, without a calendar or
local-time conversion. Validate the calendar in years0001..9999 and end arithmetic.
New/replacement durations use one to three ASCII digits representing integer
minutes30..480 in steps of15. Refuse
malformed, fractional, signed, overflow or out-of-policy replacement values422
before mutation. Do not import the ordinary form's1..1440 duration policy.

Edit defaults schedule_action=keep. Show the complete stored start/end (including
seconds/microseconds) and explain that keeping preserves them exactly. Replacement
inputs start blank; keep with nonblank replacement fields SHALL refuse422 rather
than silently discard the entries. schedule_action=replace requires both new
fields and replaces the whole interval under the policy above. Create requires
replace. Keep SHALL preserve historical fractional/out-of-range/inverted intervals
without rounding; it is not validation or repair of that history. A notes-only
save SHALL not reconstruct an end from truncated minute presentation.

#### Scenario: Keeping an interval never truncates it
- **GIVEN** a stored interval with seconds/microseconds or a fractional duration
- **WHEN** the edit keeps the interval or explicitly replaces it
- **THEN** keep both instants exactly; refuse typed replacement fields under keep and require both valid UTC minute/duration under replace.

### Requirement: Admit reservations without claiming a concurrent lock

A new or rescheduled pending/confirmed booking, changed resource of a pending or
occupying reservation, or reactivation into pending/confirmed SHALL re-read current
owning Aircraft.is_available and every selected user's active/role eligibility
before writes. Recorded in_progress/completed statuses are protected as described
below; they are not new selections through this boundary. Existing unchanged reservations may remain when current availability
has changed; notes-only edits and cancellation SHALL not rewrite that aircraft or
pretend to make it available. Any new/rescheduled/reactivated pending or occupying reservation must have a
positive interval obeying the replacement duration policy. If an exact kept
imported interval falls outside it, refuse422 and require explicit replacement
before a new reservation resource/status can be admitted. This does not block
notes-only preservation or deactivation of an existing record.
A read failure returns fixed503 without admitting
availability. Current checks are request-time policy, not future availability.

Confirmed and in_progress are occupying statuses. Before a new or changed
occupying reservation, refuse409 if another occupying booking overlaps the
half-open interval (old.start < new.end and old.end > new.start) for the aircraft
or either selected person across student/instructor roles. Exclude the edited
booking; adjacent intervals do not overlap. Pending requests do not reserve a
slot. Keeping an existing unchanged occupying reservation permits notes-only
correction without retroactively rejecting its historical conflicts. Do not
introduce a force option or automatic replay. These sequential checks provide no
serializable/concurrent reservation or cross-database guarantee.

#### Scenario: A new reservation cannot override an occupied resource
- **GIVEN** a confirmed overlapping aircraft or cross-role person reservation
- **WHEN** a new occupying reservation is submitted
- **THEN** refuse409 without mutation; permit adjacency only with current roles/availability and admit no concurrent reservation guarantee.

### Requirement: Protect linked history before update or deletion

Before deletion, inspect incoming mapped foreign-key references to Booking,
including CheckIn, CheckOut, FlightLog and Invoice. Any reference returns fixed409
with no mutation, including nullable references: do not detach or cascade history.
A stored in_progress/completed status likewise protects deletion and changes to
identity/resources/interval/status even without a linked row; the flight-history
workflow owns those corrections. Only notes may change through this boundary.
An otherwise unreferenced delete requires exact confirm=delete. Missing/invalid confirmation
is a known refusal. Before changing a referenced booking's student, instructor,
aircraft, interval or status, refuse409; an exact-preserving notes-only edit may
succeed. Do not infer historical consistency from a later database error.

Validate before assignments; flush with explicit rollback on a known precommit
integrity refusal and return409 without SQL/parameters/raw exceptions. Any commit
or postcommit response uncertainty returns fixed503 with outcome=unconfirmed,
even if a row persisted. Rollback is best-effort and cannot undo a committed save.
Only201/saved after a known completed commit permits success/navigation; known
refusals preserve the browser draft. Never expose both success and error flashes
as a confirmed outcome. The client locks uncertain submission for manual review
and permits no automatic repeat; a lost response does not establish rollback.

#### Scenario: Stored flight history remains attached
- **GIVEN** a mapped incoming reference or recorded completed/in_progress status
- **WHEN** deletion or resource/interval/status change is attempted
- **THEN** refuse409 without detaching history; notes-only corrections may commit and commit uncertainty remains503/unconfirmed even if persisted.

### Requirement: Register complete transport and client contracts together

Declare POST /api/v2/forms/admin/bookings, POST
/api/v2/forms/admin/bookings/{booking_id}/edit and POST
/api/v2/forms/admin/bookings/{booking_id}/delete in the existing School forms v2
OpenAPI. The representation is URL-encoded UTF-8 with identity content encoding,
64KiB body,16 pairs,64-byte field names,16KiB values, no duplicate/unknown fields
and real session/CSRF admission before the native form parser. Publish all fields,
required combinations, response/error/security/limit behavior and OPTIONS; keep
POST-only operations without HEAD. Response bodies stay within the existing
8KiB first-party JSON policy. Register operation discovery and parity through the
existing school namespace/OpenAPI/MCP resource/describe/request/native-host
bindings, extending applicable first-party clients in the same change. Introduce
no new namespace, origin, provider binding, WebSocket or independent authorization.

Repaired native GET /admin/bookings, /admin/booking/create,
/admin/booking/{id}/edit and /admin/schedule SHALL be described with their actual
authorization, selection, HTML errors and framework HEAD/OPTIONS behavior in the
owning page OpenAPI. Full schemas and gateway/MCP limits remain discoverable;
normal cookies/CSRF credentials remain explicit service authorization, separate
from MCP transport authentication. Preserve unrelated APIs and raw v1 mutations.

#### Scenario: A client discovers the same registered operation
- **GIVEN** the existing School forms/page namespaces and explicit downstream credentials
- **WHEN** a client uses HTTP catalog/schema or MCP resource/describe/request discovery
- **THEN** publish all three mutations and four read pages with complete auth/fields/limits/errors/framework methods while keeping transport and service identities distinct.

### Requirement: Make browser and schedule controls truthful

Use native v2 actions with actual labels, status/review feedback and confirmation.
The shared bounded-form client preserves refused drafts, allows one pending POST,
retains exact string IDs and locks unconfirmed outcomes. Script-disabled native
submission remains usable with explicit JSON/manual-review guidance; do not claim
inline draft retention after native navigation. Support keyboard operation and
320px without hiding actions or losing access to wide table content.

The booking list is explicitly unpaginated retained records. The administrator
schedule shows records overlapping [current UTC instant, UTC instant+30days),
ordered stably with displayed UTC bounds/status and explicit stored UTC instants;
it includes a booking already in progress when its end overlaps the window.
Reads SHALL not mutate statuses or normal records. Use the actual administrator
create action. Remove the pretend loading calendar/tab and label the supported
list; no new calendar/provider integration or fake pagination/filter is delivered.
Do not apply the owner's dashboard/cancellation policy to these routes implicitly.

#### Scenario: Narrow and native controls retain truthful intent
- **GIVEN** desktop/320px keyboard or JavaScript-disabled use
- **WHEN** the administrator reviews or changes booking records
- **THEN** show exact keep choices, UTC/manual-review guidance, readable locally scrolling columns and native delete confirmation, with actual overlap schedule records and no fake calendar.

### Requirement: Qualify exact scope and preserve failures

Keep the original actual-handler preimages and unsuccessful qualifier assertions.
Use actual selected model/route/admission bodies, real session/CSRF and owned
synthetic SQLite; isolate imports and fail before normal factory/provider setup.
Witness all-table/column preservation, exact history/time/status semantics,
references, active/role admission, bounds/encoding, overlaps/adjacency, fixed
refusal and pre/post-commit uncertainty. Qualify catalog/schema/resources/tools
and equivalent direct/gateway/MCP/native-host responses using synthetic upstreams.

Full-base desktop/narrow browser qualification SHALL prove editable refusal drafts,
explicit keep/replace intervals across independent browser/server zones, truthful
schedule/list actions, confirmation, keyboard access, JavaScript-disabled use and
uncertain/lost-response locks without replay. Controlled503 requires completed
bounded valid JSON; only the deliberately declared lost-response reset is allowed.
Keep normal owned shutdown and unchanged carrier/source custody separate from
outcome assertions. Qualify actual normal testing-factory login/CSRF/metadata
behavior separately with owned in-memory data. Fixture/startup failure, forced
cleanup, generic uncertainty UI or source tests alone cannot count as acceptance.

Current source/state/harness/census, caller documentation review, full retained
receipt, independent review, exact-head CI and protected delivery remain separate
gates. No broad semantic/generated completeness, other browser/database engines,
real concurrency, native/deployed delivery, v1 retirement or #652/#442/cutover/
release completion follows from this selected repair.

#### Scenario: A scoped candidate is submitted with failures preserved
- **GIVEN** passing selected source/wire/browser/factory results and retained earlier failures
- **WHEN** the candidate is submitted for review
- **THEN** reconcile source/state/harness/census/current authority/receipt and preserve each result scope, leaving independent/native/CI/protected/cutover/release gates pending their own evidence.

### Requirement: Confine private qualification interfaces

`tests/admin_bookings_source.py` owns a non-listening synthetic SQLite fixture
with the actual selected models, mounted v2/native read handlers, session loader,
CSRF and bounded parser. Temporary app/model/scheduling import bindings restore
caller modules; normal factory/configuration/store and provider acquisition are
unavailable and attempted effects SHALL fail qualification even if caught.
Minimal-base HTML is distinct from full-base browser evidence.

The wire child `tests/admin_bookings_wire_fixture.py` exposes only the owned
loopback application and synthetic data. Identity/observe/precommit/postcommit/
upstream429/secure-scheme/stop controls are stdin-only. Refuse fixture-token and
encoded leading-slash aliases before dispatch; no public HTTP control or issuer
is delivered. Every direct/gateway/MCP/native-host binding must select that owned
origin. Secure WSGI scheme proves no real TLS handshake or limiter.
`tests/admin_bookings_wire.test.mjs` retains all-table/column observations with
text IDs and digests in secret-shaped columns, plus per-transport discovery and
byte-equivalent fixed outcomes. Schedule parity may normalize only its changing
explicit UTC window after proving the 30-day interval; stored row times remain exact.

`tests/admin_bookings_rendering.py` may reuse the existing pure fleet
configure_shell helper with `AVIATION_ADMIN_BOOKING_FULL_BASE=1`, actual critical
view registrations/static/templates and source-derived unexecuted URL builders.
Do not invoke fleet-only fixture seeding or normal startup. Full-base-only stdin
empty may clear only owned synthetic bookings/references after all fault modes
are off, with an observed fixture transformation. It is no public mutation.

`tests/admin_bookings_browser.test.mjs` owns desktop/320px contexts, actual native
forms and the existing managed-browser lifecycle/assets. Local horizontal scrolling
SHALL preserve readable multi-character table columns and keyboard/action reach;
no document overflow or one-character column collapse is acceptable. Keep bounded
passive CDP/Playwright metadata (2048 records/viewport,128 contexts/observers/page)
and validated submit readiness/defaultPrevented/busy/trusted/timing/path flags.
Copy no bodies/raw headers/cookies/authorization/CSRF/passwords/field values into
that transport observer. Response completion/body waits retain the15-second bound;
controlled503 requires nonempty <=8KiB application/json, fatal UTF8 and the exact
fixed status/outcome/message. Refuse unexpected failures/overflow; only the declared
lost-response reset is allowed. Startup/forced cleanup, generic uncertainty UI or
headers alone cannot establish response/application qualification. Preserve source
and original browser-carrier custody and normal owned shutdown separately.

`tests/test_admin_booking_factory.py` supplies separate normal testing-factory
login/CSRF/admission and metadata preservation with disposable in-memory data.
It SHALL use an unconfigured synthetic store and no existing normal account,
credential, provider/calendar or normal database. Prior account/aircraft/maintenance
and ordinary scheduling regressions, full retained receipt, independent review,
exact-head hosted CI and protected delivery retain their separate acceptance scopes.

#### Scenario: Private fixture controls cannot become application authority
- **GIVEN** the owned private synthetic loopback child and stdin-only controls
- **WHEN** fixture-token/encoded aliases or a forbidden factory/provider attempt is exercised
- **THEN** refuse HTTP controls before dispatch and fail qualification for caught forbidden effects; require bounded valid completed503 and normal cleanup without unexpected failures.

### Requirement: Qualify streamed browser response completion without weakening bounds

The shared locked browser carrier SHALL report normal native and Playwright
completion when a no-store byte-counted response reaches genuine EOF. Retain
strict original-request terminal checks; page-side JSON/EOF alone cannot excuse
an aborted request. Keep the application reader bounded and retain no-store.
When refreshing that carrier, qualify all four School administrative browser
suites separately; a synthetic carrier control is not application acceptance.
Preserve all earlier failed-carrier and application results as failures.

`tests/stream_completion_control.mjs` owns a private synthetic loopback Node HTTP
server, fresh managed browser contexts and fixed synthetic response bytes only.
It opens no School factory/database/account/store/provider. Its only listening
routes are GET / (synthetic shell), GET /favicon.ico and GET /data. Unknown
paths, query strings and other methods return404. A same-page Playwright binding
releases the final bytes after the first6 bytes have been read; release is not
an HTTP operation and grants no application control. Keep this interface isolated
at this private contract, without public gateway/service registration.

Run two fresh contexts per stream, native-JSON reference, truncation, oversize and
explicit-abort case. Require agreement of original-request CDP and Playwright
terminal events, complete readable11-byte positive bodies, failure before EOF for
real length mismatch/abort and rejection of8193 bytes before retaining the second
chunk beyond the8192-byte limit. The native JSON arm is deliberately unbounded
and exists only as a tiny fixed diagnostic reference, never application policy.
Bound every operation by15 seconds and preserve normal owned shutdown and source/
carrier custody. A carrier diagnostic alone cannot admit native/deployed work.

#### Scenario: A browser refresh preserves genuine transport refusals
- **GIVEN** gated no-store positive, truncated, oversized and explicitly aborted synthetic responses
- **WHEN** the locked carrier runs the private control before the actual School browser suites
- **THEN** require genuine completed positive responses and preserved negative failures, with404 isolation and no weakened application reader or network guard.
