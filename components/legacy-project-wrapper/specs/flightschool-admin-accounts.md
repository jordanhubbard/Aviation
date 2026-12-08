---
name: FlightSchool admin account forms
summary: Versioned explicit-password admin account operations and honest retained UI.
kind: behavioral-contract
---
# Admin account management (#770)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Version account mutations without concealing legacy debt

The owning School application SHALL extend the existing school-forms-v2 service
with POST /admin/users, /admin/users/{id}/edit and /admin/users/{id}/delete, relative
to /api/v2/forms. Declare the three operations in the existing v2 OpenAPI,
gateway description/discovery, deployment qualification and typed/client boundary.
Keep the provider prefix applied once and preserve independent MCP transport and
downstream School signed-session/CSRF/admin authority, cookie scopes and strict
HTTPS Referer behavior. No provider/calendar, account migration, normal credential
provisioning, new rate limiter, streaming or WebSocket behavior is introduced.

Legacy v1 create/edit/delete routes retain their existing behavior for compatibility;
first-party active admin forms SHALL use v2. The legacy fallback password and old
mutation behavior remain an explicit retirement hold under #770/#442, not a claim
of safe v1 account creation or complete account cutover. Independent retirement
acceptance must remove that debt before #770 closes. Existing v2 scheduling
operations and their declared bounds remain unchanged.

#### Scenario: Registered versioned mutations retain independent School authority
- **WHEN** synthetic direct, gateway namespace, real MCP and School Host-header clients discover and call the three registered v2 account POST operations and the four registered v1 page reads
- **THEN** preserve each documented method/schema, parser boundary, School session/CSRF/admin rule and response; leave legacy v1 mutation behavior and its separate retirement gate explicit.

### Requirement: Admit bounded, explicit account fields

Apply existing v2 strict UTF8 URL-encoded parsing before Flask-WTF form parsing:
65536 wire bytes,16 pairs,64 decoded UTF8 bytes per key,16384 per value, no duplicate
or unknown keys, no multipart/files/nonidentity encoding,411 for unknown
unterminated length,413 for excess and415 for unsupported representation. Retain
stricter inherited limits and one refusal-witness byte. These bounds cover parser
admission, not database queries, full response/list size or server-wide resources.

Create/edit accept csrf_token, role, email, first_name, last_name, phone, status,
student_id, certificates and password. role is required and selects student or
instructor at creation; role and privilege flags SHALL NOT change during edit.
Existing administrator accounts may edit common profile fields without changing
stored role, is_admin or is_instructor. For an is_admin record, the submitted role
must exactly equal its existing student,instructor or admin role; an admin role
without is_admin refuses as inconsistent. Preserve historical dual instructor/admin
flags and both role-specific stored fields on administrator edits, and refuse
nonempty student_id/certificates submissions for these profiles. Administrator
creation and deletion remain prohibited. For non-admin student/instructor profiles,
refuse inconsistent legacy role/instructor-flag records instead of silently repairing their identity. Email is stripped,
1..120 characters and SHALL pass the same default WTForms Email syntax
validator as the existing LoginForm, with delivery/DNS checking disabled. Preserve case and exact
existing database uniqueness rather than inventing case-insensitive uniqueness.
First/last names are stripped,required,1..64; phone stripped,0..20; student ID
stripped,0..20; certificates stripped,0..200. Disallow NUL/control characters in
these fields. Apply decoded character/control limits before trimming and require
nonempty stripped required values; persist stripped text. Status is active,inactive
or on_leave,pending,unavailable; only active authenticates. Pending is an actual
registration state and unavailable is a declared stored model state. Existing
unknown statuses SHALL be shown literally with an empty required choice, never
implicitly selected as active. An administrator must explicitly choose a known
status before submitting such a record.
Student ID belongs to students, certificates to instructors; refuse conflicting
nonempty fields. Edit SHALL preserve stored fields owned by the other role rather
than clearing values absent from the form. Empty student ID becomes NULL, avoiding collisions of empty
unique values. Honor submitted status on create/edit and all owned visible fields. Administrator
profiles own only common fields, status and optional password here. Status changes
retain their existing authentication effect, including making the signed-in
administrator inactive; the form SHALL explain this before submission. No last-active-
administrator, session revocation across legacy handlers or concurrent-writer
protection is established. The list SHALL offer profile editing for administrators
while explaining that roles/privileges and administrator deletion are unavailable.

The native password field SHALL preserve pasted Unicode characters without silent
UTF16 maxlength truncation; use Unicode-aware validation for the stated character
bound. Qualify exact12/128-character and129-character refusal flows, including
supplementary-plane characters, against the selected browser and actual login.
Creation SHALL require an explicit 12..128-character password, at most512 UTF8
bytes, without NUL. Edit leaves an existing password untouched only for an empty
password; otherwise apply the same policy. Hash using the existing Werkzeug
verifier-compatible pbkdf2:sha256:1000000 format that fits the retained128-character
column; no schema migration or existing-hash rewrite. No password or raw exception
SHALL appear in response, template error, URL, log or application-managed retained draft storage.
No password strength, compromised-password, mailbox deliverability or universal browser Unicode/login guarantee
is established by these length/representation rules.

#### Scenario: Explicit account fields and pasted passwords survive a round trip
- **WHEN** an owned administrator creates a student or instructor with all role-owned visible fields and a12..128-character explicit password, including128 supplementary-plane characters
- **THEN** preserve the complete submitted password through the actual selected login route and all admitted owned fields; refuse invalid bounds/roles/statuses and preserve stored role-unowned fields on edit.

### Requirement: Preserve ownership and observed transaction outcomes

Require an authenticated, currently active School administrator after bounded admission and the
normal CSRF gate. Reject missing/inactive identity401, signed active non-admin403, unavailable
record404, invalid fields422 and uniqueness/reference conflicts409, with fixed
bounded text and no mutation on these refusals. Do not accept submitted IDs or
privilege flags as authority. Creation/edit SHALL return saved201 only after a
successful commit. Unexpected storage/hash/commit failures SHALL rollback and
report unconfirmed503; commit outcome may be uncertain and SHALL NOT be replayed
automatically. Do not leak database errors or credentials. Responses are no-store
and nosniff. The payload includes status,outcome,message and,only for saved201,a
native application-relative next link to admin.users. No record data or hash is
needed in the mutation response. Edit retains existing last-writer-wins semantics;
no new concurrent-writer or stale-form comparison guarantee is established.
Mutation IDs are canonical positive ASCII decimal signed64-bit stored identifiers; URLs and browser
controls preserve their decimal text without JavaScript Number conversion.
The first-party forms are served by the direct native School host. Gateway/MCP
callers interpret next as a native application page, using the registered existing
School page namespace; no implicit cookie/session transfer or JSON URL rewrite is
claimed.

Deletion requires confirm=delete in its own bounded form, refuses self or admin
accounts, and refuses any reference found through the selected application's
mapped foreign keys to users.id, including both booking roles. Check references
before ORM deletion; database failures remain unconfirmed rather than promised
safe deletion. No arbitrary external schema, concurrent writer or cross-database
integrity proof is claimed. Missing targets refuse404, including an explicit
repeat after a successful delete; no automatic idempotent replay is inferred.

#### Scenario: Refusal and uncertain storage outcomes never authorize replay
- **WHEN** owned fixtures submit unauthorized, duplicate, referenced-user or invalid-target operations and inject precommit, postcommit or lost-response faults
- **THEN** observe the declared refusal/rollback or unconfirmed outcome, preserve unrelated stored columns, expose no password/raw exception and send no automatic repeated mutation.

### Requirement: Make active controls truthful and bounded in behavior

Active user/instructor lists SHALL use named v2 deletion POST forms with CSRF,
explicit confirmation, accessible per-user labels and an honest unpaginated-list
caption and labeled keyboard-focusable horizontal scroll region with visible
scroll guidance. Constrain the action column and wrap confirmation identities and
outcome text so a narrow viewport can read an action without panning across its
message. Remove unsupported filter/export/pagination and duplicate View/Edit
claims. Preserve retained alternative templates and classify their lack of a
literal active render caller rather than silently deleting generated evidence.
The shared active create/edit form SHALL retain role in its actual submitted
body, render an accurate heading, labels and bounded fields, explicitly ask for
the creation password, and avoid any default-password success claim.

With JavaScript enabled, the browser SHALL submit once, prevent duplicate
in-flight submissions, show
confirmed success only after saved201 and navigate only to the expected same-origin
admin.users GET. Preserve non-secret editable input on known refusal; clear password
after an attempted submission with JavaScript enabled. Native no-JavaScript forms
SHALL warn that browser history can retain the password field and advise closing
the form after reviewing its outcome. On transport/timeout/non-JSON/unconfirmed/malformed
outcomes keep the form, lock mutation submission, and offer a manual fresh list
review. No automatic retry or success from status alone. No-JavaScript uses the
same native POST/CSRF/explicit confirmation and receives the bounded JSON outcome;
explain that response and manual list navigation before submission. Keep native fallback
guidance visible without relying on script execution or noscript parsing. Do not invent
an HTML redirect confirmation or silently submit without confirmation. Native browser history or repeated native
submissions do not gain an idempotency key or the JavaScript submission lock;
operators must review current state before choosing to repeat an uncertain POST.

#### Scenario: Keyboard and native account forms expose truthful outcomes
- **WHEN** a desktop or320px synthetic browser uses actual create/edit/list/delete controls with keyboard and with script execution disabled
- **THEN** retain role and explicit password, require deletion confirmation, keep action labels/outcomes readable in the keyboard-scrollable table, clear application-managed passwords after JavaScript submissions and show native-response/manual-review guidance before dispatch.

### Requirement: Qualify the actual private boundary

Before delivery use owned synthetic SQLite/session/CSRF fixtures loading selected
real routes, models, admission, templates and browser client; no normal factory,
normal accounts, provider, calendar or actual credentials. Prove instructor/student
round trips, all visible fields, missing/explicit/edit-preserved password, role and
privilege refusals, duplicate identity, both booking reference roles and other
mapped references, successful/error/rollback/lost-response behavior, parser limits,
GET/HEAD/OPTIONS behavior and equivalent direct/gateway/MCP operations/discovery.
Inspect desktop/narrow keyboard/no-JavaScript rendered flows. Register fixture
ownership/isolation; preserve normal cleanup, unchanged source/carrier custody,
current authority/caller narrative/full retained receipt, independent review and
exact-head CI. Protected delivery and exact deployed/native readback remain
separate requirements; this contract and local fixtures do not complete #652/#442.

#### Scenario: Focused proof remains scoped to current owned source
- **WHEN** maintained source, HTTP/MCP or full-base browser qualifiers complete against synthetic in-memory SQLite and ephemeral loopback listeners
- **THEN** retain exact source/carrier hashes and normal owned cleanup; preserve earlier failures and leave normal factory, independent review, receipt/CI, v1 retirement and protected/native/deployed acceptance as separate gates.

#### Scenario: Administrator profile edits preserve stored authority
- **WHEN** an active owned administrator edits its own or another administrator profile, including a stored dual instructor/admin identity
- **THEN** save only common profile/status/password fields, preserve exact role/privilege flags and role-specific historical fields, refuse role/grant/role-field changes and administrator deletion, and refuse further authenticated mutations after self-inactivation.

## Private qualifier registration

`tests/admin_accounts_source.py` is a non-listening selected-source fixture with
in-memory SQLite and temporary import bindings, not normal application startup.
`tests/admin_accounts_wire_fixture.py` exposes only its synthetic selected app on
127.0.0.1 port0 to one parent-owned sequential qualifier. Its stdin JSON controls
identity, observe, precommit/postcommit faults, synthetic upstream429, secure WSGI
scheme and stop. There is no HTTP control API, normal store, credential acquisition
or provider/calendar fixture. The secure-scheme control does not establish TLS.
The parent closes MCP clients/gateway/listener and requests normal child shutdown;
forced recovery cannot count as a qualified run. Snapshot output hashes synthetic
password hashes rather than exposing them, and maps stored identifiers to text.
The controlled upstream429 qualifies error/Retry-After forwarding, not an actual
application limiter. Wire tests execute real selected account/auth/CSRF/admission
and actual gateway/MCP against these isolated inputs; browser/full factory/native
and deployed evidence remain distinct.

The account qualifier SHALL also prove that an active newly created student or
instructor can authenticate through the actual selected LoginForm/login route
with its explicitly submitted password. This remains selected-source authentication,
not normal factory, packaged bootstrap, genuine mailbox or deployed acceptance.

Current-active administrator admission is checked on every v2 account mutation.
The pinned UserMixin.is_authenticated delegates to User.is_active, so an inactive
stored identity is unauthenticated401 even when its old signed cookie is present.
This does not promise session revocation across legacy application handlers;
legacy authentication/session retirement remains outside this new-major admission.

The maintained wire cohort SHALL also route the exact account operations through
the existing native School Host header, with actual gateway app-host dispatch.
Every gateway service binding in this qualifier points only to the owned loopback
fixture, so unexercised namespaces cannot fall back to deployed service origins.
This establishes selected hostname routing, not a native package or TLS handshake.

The inherited /fixture-token CSRF helper remains available only to the parent
in-process Flask test client. The wire WSGI wrapper SHALL refuse that path and
encoded leading-slash aliases before application dispatch, matching the decoded
WSGI path and framework leading-slash normalization. The parent SHALL witness404
for canonical, doubled-slash and percent-encoded slash variants with unchanged
synthetic rows. Neither a fixture control nor token-issuer route is added to normal startup.

## Existing page operation discovery

The changed GET/HEAD admin users, instructors, create-user and edit-user HTML
pages SHALL be described in the existing v1 School schema and discovery boundary.
Their automatic OPTIONS remains public. Preserve existing login/admin redirects,
legacy Flask integer/query behavior, unknown record/framework errors and unbounded
list queries; do not invent application page-size/rate limits. Document MCP4MiB
buffering separately. Page mutations remain the separately versioned v2 operations;
registering these reads does not repair or remove legacy v1 mutations. Qualify
selected page status/headers/content and no stored changes through direct HTTP,
namespace gateway, School hostname and real MCP, normalizing only ephemeral CSRF
fields for cross-cohort HTML comparisons.

### Private full-base browser qualifier

`tests/admin_accounts_rendering.py` is a non-listening renderer used only when the
parent sets `AVIATION_ACCOUNT_FULL_BASE=1` on the existing private wire child.
It selects real base/templates/static assets and pure context filters, derives
unexecuted navigation URL builders from actual route declarations, and seeds
synthetic long-text/historical records in the same owned in-memory database.
Exercised account/auth routes remain actual handlers. It adds no HTTP control API,
provider acquisition or normal factory/store access. Default source/wire fixtures
keep their minimal base; their scope is not silently expanded.

`make test-flightschool-admin-accounts-browser` requires an explicit disposable
`AVIATION_FLIGHTSCHOOL_TEST_PYTHON` and a qualified Playwright executable. It uses
the repository browser lifecycle owner and local hosted-asset fixtures; all
unexpected requests refuse. Desktop/narrow screenshots, accessibility structure,
console/page/request/HTTP diagnostics and real selected account state transitions
are retained under the caller's `AVIATION_BROWSER_ARTIFACT_ROOT` or owned temporary
output. Script-disabled native POST is separately exercised. It is a selected
source regression check, not a normal factory, packaged, OS matrix or deployed
acceptance claim. Normal child/browser exit and carrier/source custody remain
qualification requirements; forced recovery cannot qualify.


The private browser artifact SHALL retain bounded passive transport observations
for the exercised account operations. Record the Node/platform/architecture and
actual browser version, request-start phase, method/path/resource type, protocol
request identity, response status/MIME, received/encoded byte counts, completion
or failure and navigation timing. Preserve pending or rejected Playwright response
completion observations and label a controlled response-completion deadline
separately from fixture-control deadlines. The existing15-second bounds, valid
completed controlled503 JSON requirement, one deliberate lost-response reset and
refusal of every unexpected failed request SHALL remain unchanged. Do not delay
navigation, change interception, accept aborts, increase timeouts or replace a
failure with teardown success to obtain qualification.

These observations belong only to the parent-owned qualifier artifact, with at
most2048 records and128 protocol request contexts per viewport/page. Refuse
observation overflow. Record only declared metadata, never request/response bodies,
headers, cookies, authorization, CSRF or passwords. The observer adds no application
HTTP/MCP/DOM interface, provider call, storage or normal startup behavior. An
unsupported platform, startup crash, forced cleanup or diagnostic-only control
cannot count as successful native/hosted browser acceptance.


The same test-owned observer MAY passively observe the existing submit event at
window bubbling, after document handlers. Its validated console marker contains
only target path, ready-state flags, defaultPrevented, aria-busy, isTrusted and
timing, never field values. It does not await readiness, prevent submission or
change the native fallback. Script-disabled pages remain script-disabled. Bound
pending Playwright completion observers to128 per page as well as the protocol
request map; reject invalid diagnostic marker shape or observation overflow.


`tests/account_network_control.mjs` is a separate private diagnostic command. It
owns an ephemeral127.0.0.1 Node HTTP listener and a fresh browser context for each
of two interleaved modes: broad Playwright route/continue and no request routing.
Load the unchanged actual bounded-form client, then perform60 scripted saves per
mode against fixed125-byte201 JSON/connection-close responses. Private GET /,
/client.js, /done and /favicon.ico and POST /api/v2/forms/admin/users/1/edit belong
only to this listener; the path deliberately resembles the real client contract
but is not a School handler, session/CSRF/database endpoint or gateway service.
Unknown paths/methods refuse404. The POST reads at most64KiB; responses contain
only fixed synthetic data. CSP restricts resources/connect/form actions to self;
no normal browser, account, credentials, provider or production service is used.

AVIATION_ACCOUNT_NETWORK_CONTROL_ROOT selects a fresh absolute private output
directory, not HTTP/browser input. Record runtime and actual engine version,
client content identity, per-mode rounds, numeric content length/received-byte and
completion/failure metadata, partial checkpoints and owned lifecycle/normal server
closure. Bound protocol contexts/completion observers to128 and records to2048
per mode; copy no bodies, raw headers, cookie/auth/CSRF/password values. Numeric
Content-Length is explicitly selected non-secret transport metadata, never a raw
header dump. Incomplete execution or forced cleanup cannot qualify normal exit.

This command reports diagnosticOnly=true and applicationQualification=false.
Exit zero means the diagnostic ran and closed normally, not that its requests
qualified School or that any failure cause was reproduced/proven. Retain every
observed failed request separately by mode; the maintained actual account browser
continues refusing unexpected failures. CI may run this diagnostic after account
step success or failure, never after cancellation, with a separate artifact and
five-minute outer limit. It cannot replace the actual account/aircraft/maintenance
cohorts, relax abort/503 guards or admit native/deployed acceptance.
