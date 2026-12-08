---
name: FlightSchool audit-record visibility
summary: Bounded authorized audit summaries and literal changes with school HTTP and MCP discovery.
kind: api
---
# FlightSchool audit-record visibility

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

Owner: [#654](https://github.com/jordanhubbard/Aviation/issues/654), under #652/#442.

Both the listing and individual change read SHALL retain login and admin-role
enforcement. Listing SHALL read at most51 summary rows, display at most50 in
descending record-ID order and offer deliberate older navigation using the last
displayed ID as an exclusive cursor. A cursor is one canonical positive decimal
integer no larger than signed64-bit maximum; malformed/duplicate cursors refuse
before database access. There is no full-table count or unbounded offset.
Concurrent insertion/deletion does not imply a snapshot or complete historical
retention. Summary queries SHALL omit changes and unrelated user/credential data.

Display the actual `created_at` field, with explicit unknown timestamp/user
fallbacks. Distinguish an empty admitted page from an unavailable read. Read
failures SHALL use fixed diagnostics without publishing dependency exceptions.
Responses containing audit data SHALL use `Cache-Control: no-store`.

An explicit View Changes gesture SHALL read only its authenticated record's
separate JSON endpoint. The database projection SHALL bound the JSON text before
loading it into Python, using at most16385 characters as a limit witness. The
viewer admits at most16384 characters/65536 UTF8 bytes and128KiB serialized
response bytes,8192 value nodes and depth64. Oversized or malformed/nonfinite JSON remains stored unchanged
and visibly unavailable to this viewer; it SHALL NOT be silently truncated.

Changes SHALL never be embedded in executable HTML attributes. Bind each button
to its separately escaped same-origin record URL and display decoded changes
through `textContent`. Keep record identity, loading, missing, limit and failure
states visible. Closing or selecting another record SHALL fence late reads.
Permit only one unsettled fetch/read/cleanup operation; an intervening gesture
can abort/fence it but must request another explicit gesture after settlement.
No mutation or automatic replay is involved. Bound browser response reads to
128KiB and1024 chunks; cancellation/cleanup does not establish remote settlement.

Checks SHALL compose selected actual route/decorator/model source with a fresh
in-memory database and controlled template/DOM fixtures. No existing database,
Flask application/configuration, credentials or providers may be loaded. This
qualification is separate from independent review, real browser/full consumer,
database/runtime/platform/hosted CI, lifecycle/current receipt and delivery.

## Requirement: Owning API publication and authorization

Ownership remains the retained FlightSchool application within this Component.
These are authenticated application reads, exposed through the existing `school`
v1 service; they are not anonymous data or a new service namespace.

Register the listing `GET /admin/audit-logs` and individual
`GET /admin/audit-logs/{log_id}/changes` operations in the owning OpenAPI document.
Publish that data-free document at `GET /admin/audit-openapi.json`, its gateway
HTTP path `/api/v1/school/admin/audit-openapi.json`,
`aviation://v1/school/openapi` and `v1.school.describe`. Keep ordinary operations
callable through `v1.school.request` and their existing service-relative paths.
The document SHALL describe methods, cursor/ID admission, absent request bodies,
response/error schemas, authentication, bounds and the implicit HEAD/OPTIONS
behavior. Existing generic v1 school routing and private origin bindings remain
compatible; the new document does not withdraw legacy routes.

Data reads SHALL require the actual Flask login session and admin role. Preserve
the HTTP gateway's existing `aviation_school_` cookie namespace and its routing
of scoped cookies to the downstream session. MCP callers supply their explicit
downstream service Cookie header; MCP transport authentication alone grants no
downstream account or role. Schema discovery requires no account and SHALL
contain no audit record, private configuration or credential. Credentials stay
in existing backend/session authorization, never URLs, source or public output.

Preserve the current authentication redirect/refusal behavior, fixed data-read
errors, no-store/nosniff headers and all source limits above. No per-operation
application rate limiter is added; preserve existing ingress/transport behavior
and forwarding of upstream429/Retry-After. These ordinary bounded responses use
the existing MCP4MiB ceiling; no streaming/WebSocket operation is introduced.
Keep browser reads same-origin and gesture-driven, without mutation or polling.

### Scenario: Discovery and transport parity

Using local synthetic upstreams only, prove catalog and transport schema,
service OpenAPI HTTP/resource/describe discovery, and equivalent request/response
status, body and relevant headers through direct HTTP, gateway HTTP and MCP.
Exercise cursor/ID validation, duplicate/empty inputs, absent/non-admin/admin
authorization, missing/oversized/malformed/unavailable records,429 forwarding and
the existing v1 route fallback. Retain namespaced HTTP cookies, explicit MCP
service cookies and the separate transport-auth boundary. Registration checks
SHALL make no credentialed provider request or polling action.

## Requirement: Separate actual packaged acceptance

The selected-source fixtures above retain their no-application-import boundary.
Separately authorized browser/runtime acceptance SHALL use a fresh packaged E2E
factory, isolated synthetic accounts/records and owned temporary storage; it
SHALL NOT open an existing database, account, audit record, credential or provider.
Qualify the actual login/admin decorators, page/data/selection/pagination seams,
literal labels, loading/close/late-read behavior and empty/error/limit outcomes on
desktop and mobile. Recheck stored rows and source identities, and admit observed
normal browser/server/container/network closure through the current owner model.
Other database engines and generated/template/domain coverage stay explicit.
Before deployed acceptance, read back the exact revision's catalog, OpenAPI,
MCP resource/tool and safe unauthenticated routing; no normal audit record read is
authorized merely to qualify registration. Independent review, current receipt,
CI, protected delivery and broader #442 acceptance remain separate gates.

### Canonical identifiers and private fixture binding

Individual change-read IDs, like cursors, SHALL be canonical positive ASCII
decimal text no larger than9223372036854775807. Reject invalid spelling/length
before integer conversion or database access, after existing login/admin checks.
The public OpenAPI document is the single authored data asset
`implementation/apps/flightschool/audit-openapi.json`; it adds no executable
function coverage claim. The Flask route serves that fixed packaged asset and
registration fixtures read the same file. No private schema or alternate resolver.

Private artifact `aviation/flightschool-audit-fixture@2` binds the current producer
and all four selected inputs: model, routes, template and OpenAPI data asset.
Keep its131072-byte cap and exclusive fresh output. Historical@1 artifacts remain
historical and cannot satisfy the current binding. Preserve the original thirteen
route/model and twelve client behavioral controls while adding schema/identifier/
framework-method cases. Fixture Python and hash-locked packages are explicitly
selected; no ambient application import or existing account/database is allowed.


### Scenario: An explicit read reveals its result

An explicit View Changes gesture SHALL bring the viewer heading, result region
and close control into the current desktop/mobile viewport and focus its selected
record heading. The literal result region SHALL wrap long values and scroll
internally above60vh, preserving the complete admitted text without truncation.
Keep ordinary page navigation; this is not a modal or a new transport. Closing
SHALL retain the existing abort/fence behavior and return focus to the selected
record's View Changes control. Changing selection during cleanup SHALL focus the
new selection without starting or replaying another read. Synthetic DOM checks
cover the focus lifecycle; actual packaged Chromium checks own viewport proof.
