---
name: FlightSchool dashboard cancellation action
summary: Restore the existing authenticated cancellation POST from the owner dashboard.
kind: behavioral-contract
---
# Dashboard cancellation action (#765)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Use the supported existing mutation boundary

The pending-booking dashboard control SHALL submit a native POST form to the
existing `booking.cancel_booking` route, `/<booking_id>/cancel`, with a current
Flask-WTF CSRF token. When the application sees HTTPS and its existing strict
CSRF setting is enabled (the framework default), retain the required same-origin
HTTPS Referer check. Native browser forms supply their referrer; generic gateway
and MCP callers must supply the header when required by that application context.
The gateway presents the registry service.direct canonical host; a required
Referer for gateway HTTP/MCP matches that advertised HTTPS origin, rather than
the private binding origin. Direct callers match their actual application host.
Transport forwarding SHALL NOT synthesize, strip or relax the check. GET SHALL remain unsupported and SHALL NOT cancel a record.
The action SHALL remain keyboard accessible with an explicit accessible name,
confirmation and a visible submission state. Pending guidance and its fresh-status
link SHALL wrap within the timeline card at desktop and narrow mobile widths,
without covering adjacent content. A declined confirmation SHALL send
no request. Keep native form navigation and its existing success redirect rather
than inventing a client-side success result from dispatch alone.

The existing controller remains authority for v1: an authenticated booking
student, assigned instructor or administrator may assign that record's status
`cancelled`. The existing controller has no status precondition; do not silently
restrict it to pending records, invent instructor/admin policy or cancel linked
recurring records. The dashboard continues to advertise the control only for its
own pending records. Preserve unrelated records and all other business fields. Retain the existing
model-owned `updated_at` timestamp update when status changes.
There is no calendar/provider/refund effect, scheduler expansion or notification
promise in this operation.

#### Scenario: Actual advertised control reaches the existing POST handler
- **WHEN** an authenticated owner confirms cancellation of an owned synthetic pending booking from the actual dashboard
- **THEN** submit POST with CSRF, update that one record's status and follow the existing dashboard redirect; GET remains405 without mutation.

### Requirement: Describe mutation uncertainty and repeated submission honestly

After confirmation, the enhanced native form SHALL allow one submission for that
rendered form, disable its submit control and display that cancellation was
submitted. It SHALL advise checking a fresh dashboard if a result is not shown.
It SHALL NOT retry, submit on page load, automatically unlock after an arbitrary
timeout or claim success before the server result. A history-restored old form
SHALL retain a safe locked state and an explicit fresh-status navigation. Native
browser/network failure pages remain browser behavior; no custom offline success
or guaranteed timeout is promised. Without enhancement, the CSRF-protected
native POST remains functional.

The existing repeated POST assigns the same `cancelled` value and creates no
extra booking or log. This is an observed idempotent state assignment, not a new
idempotency-key contract, compare-and-swap, transaction spanning page reads or
protection against concurrent status changes. Preserve existing missing-CSRF400,
guest login redirect, foreign-user list redirect, missing-record404 and storage
failure500/rollback behavior. A lost response can follow a committed update:
check current state before an operator elects to resubmit.

#### Scenario: Refusal, storage failure and a repeated owned request
- **WHEN** synthetic callers exercise missing/invalid CSRF, guest/foreign access, missing records, a precommit storage fault or a repeated authorized POST
- **THEN** observe the existing refusal/error/redirect behavior and unchanged unrelated data; a repeated successful assignment does not create additional records, and no ambiguous response triggers an automatic replay.

### Requirement: Register the existing compatible School operation

Register ownership here and extend the existing School OpenAPI document with
POST `/{booking_id}/cancel` and its automatic OPTIONS description. Preserve the
School namespace, direct/gateway prefixes, catalog/OpenAPI resource/describe/request
tools and independent MCP transport authentication. Document session cookies and
CSRF token/header authorization, path identity, native redirect/HTML errors,
existing form parsing, lack of a per-operation rate limiter and actual payload
limits. The first-party form sends URL-encoded CSRF only; registration SHALL NOT
silently impose #760's v2 strict field/body policy on this legacy v1 operation.
Existing framework/deployment limits and the MCP4MiB buffered transport bound are
distinct. No streaming or WebSocket behavior is added. Unsupported large/corrupt
IDs or bodies gain no new direct-operation resource guarantee from a schema.

Update applicable generic first-party client documentation and qualify discovery,
explicit downstream sessions/CSRF, redirects/errors and matching stored-state
results through direct HTTP, gateway HTTP and MCP using owned records. Do not
invent a typed School SDK or new public namespace for this compatible repair.

#### Scenario: Registered transport preserves downstream authorization
- **WHEN** owned direct, gateway and actual MCP clients invoke the documented cancellation with explicit synthetic sessions and CSRF
- **THEN** discover the operation and observe equivalent applicable authorization, mutation, refusal and error behavior; MCP authentication alone never grants School authority.

### Requirement: Admit each acceptance boundary independently

The maintained `tests/cancellation_wire_fixture.py` is a private test boundary:
it creates only synthetic users/bookings in owned in-memory SQLite, binds an
ephemeral127.0.0.1 listener and accepts identity/observe/fault/secure/stop controls only
on its parent-owned stdin pipe. It never imports the normal application factory,
opens a normal database, resolves credentials or runs the image-acquisition
provider helper. Its rendered navigation builders must come from actual declared
routes; unexercised navigation is not accepted behavior. EOF/stop closes the
listener and process. It has no native hostname, public gateway registration or
provider capability. The private secure flag changes only the synthetic WSGI scheme to exercise actual
Flask-WTF strict-referrer behavior; it does not qualify a TLS handshake or deployed
proxy binding. The maintained wire test SHALL assert the isolation identity,
exercise actual direct/gateway/MCP operation/discovery/authorization/state behavior
and require normal fixture completion. Browser checks qualify full-base rendering
separately; fixture isolation does not establish production behavior.

Retain the failing dashboard/actual-route preimage. Qualify actual selected source,
models, access decorator, session, CSRF and owned SQLite behavior plus real
browser desktop/mobile confirmation, single submission, native navigation and
status readback. Synthetic source fixtures with a minimal base/image adapter are
not normal-factory, deployed or whole-template acceptance. Use no real records,
provider credentials, calendar/account effects, paid requests, phone or RF.

Current source/state/harness/authority, explicit caller narrative review,
independent code review, full retained/current receipt, exact hosted CI and
protected/native delivery remain separate gates. Keep #652/#442 and parent
acceptance open. Preserve frozen predecessor graphs.

#### Scenario: Evidence remains bound to its tested graph
- **WHEN** focused fixtures or browser checks pass
- **THEN** retain their exact source hashes and scope and leave unperformed review, receipt, CI, native and deployed gates explicit.
