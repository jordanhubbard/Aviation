---
name: FlightSchool v2 form payload admission
summary: Explicit bounded form parsing behind a new major service namespace.
kind: api
---
# School form admission (#760)

### Requirement: Preserve legacy compatibility through a distinct major namespace

School SHALL add bounded booking, recurring-creation and waitlist form operations
under the v2 service selected by ADR0003. Existing v1 behavior SHALL remain
unchanged, including its unresolved application-wide URL-encoded cap. First-party
creation forms SHALL use the new endpoints. The new binding SHALL constrain all
service-relative paths to the v2 provider prefix. Its catalog, HTTP prefix, MCP
request/describe/resource, health/schema, service OpenAPI, deployment bindings and
applicable SDK/client adapters SHALL ship in the same change. Existing native-host
ownership, namespaces, headers and credential/cookie boundaries SHALL be preserved.

#### Scenario: Legacy form compatibility
- **WHEN** owned clients send a formerly accepted large-note form to v1 and an oversized form to v2
- **THEN** v1 retains its established behavior and v2 refuses without creating a record.

### Requirement: Bound parsing before CSRF form consumption

For the three v2 POSTs only, School SHALL accept UTF8 URL-encoded forms with an
absent or identity Content-Encoding, at most65536 encoded bytes,16 wire pairs,
64 decoded UTF8 bytes per key and16384 per value. Unknown, duplicate, missing or
malformed fields SHALL refuse with fixed bounded errors. File/multipart/unsupported
MIME or encoding SHALL refuse415 before that parser runs. Unknown length without
a terminated WSGI input SHALL refuse411. Known oversize SHALL refuse413 without
reading the body; an unknown terminated stream SHALL read at most65537 bytes as
a refusal witness. Preserve stricter inherited admission caps, applying the same
one-byte refusal witness to their effective limit so truncated forms never pass. Memory/count claims cover
this parser, not whole-app queries, workers, connection lifetime or kernel limits.

Admission SHALL run before Flask-WTF form access, pass a bounded parsed form to
the existing business validation and preserve signed-session/CSRF/owner/resource/
transaction behavior. Refusals SHALL produce no scheduling/provider effect.
No new rate limiter or independent physical/future-dispatch guarantee is implied.

#### Scenario: Byte and syntax refusals
- **WHEN** isolated clients supply exact/over byte, field, count, MIME, percent, UTF8 and framing cases
- **THEN** the witnessed parser stage enforces its own boundary without application writes or unbounded form consumption.

### Requirement: Preserve browser drafts and versioned transport behavior

First-party clients SHALL check actual encoded UTF8 form bytes with native textarea
newline serialization before navigation, report an actionable refusal and preserve
the draft. Server enforcement SHALL remain authoritative. Direct/gateway HTTP and
MCP SHALL retain corresponding authorization, validation, error and redirect behavior;
transport credentials SHALL not become service identity, nor SHALL cookies migrate
between namespace scopes implicitly. The MCP JSON-RPC envelope bound is separate
from form bytes. No uncertain operation SHALL be replayed automatically.

#### Scenario: Desktop/mobile form submission
- **WHEN** owned browser clients submit ordinary and oversized Unicode drafts or receive refusal/error responses
- **THEN** supported submissions use the correct v2 boundary and refused drafts remain visible without unintended writes, provider calls or forced process cleanup.

## Qualification boundary

Use owned synthetic SQLite/session/CSRF, loopback HTTP/MCP and isolated browser
fixtures. Selected parsing/transport/browser evidence is distinct from normal
factory, other databases, genuine concurrent writers, generated/template/semantic
completeness, native packages and exact deployed acceptance. Legacy retirement,
independent code review and explicit caller narrative review, full retained receipt, hosted CI and protected delivery
remain separate tracked gates. ADR0003 and #760 record the unresolved transition;
this source contract does not authorize removal or tightening of v1.

Booking form fields calendar_datetime_start and calendar_datetime_end are optional
existing UI state. They are bounded and registered, but do not select ownership,
resources or scheduling; existing start_time and duration inputs remain authoritative.
The v2 provider prefix is applied once by the binding. Same-application HTML pages
outside that prefix redirect through the declared existing School page namespace;
this rewrites the URL only and never transfers credentials or cookie scopes.

V2 POST outcomes are explicit bounded JSON, rather than legacy redirect-shaped
success guesses. The shared handler reports saved201 only after commit, validation
refused422 before mutation, and unconfirmed503 on an uncertain failure. The v2
wrapper returns refused401 for a missing service session. Existing v1 HTML,
flashes and redirects remain unchanged. The browser submits once with fetch,
retains drafts on all refusals/uncertain failures, and navigates to the returned
same-origin application GET page only for a verified saved201 response. Unknown
outcomes lock submission until a manual request review; no automatic replay occurs.
CSRF/framework failures may remain non-JSON and are handled conservatively.
HTML admission refusals use an isolated escaping renderer with only a fixed
message and an internal return URL, without app context processors/user lookup.
