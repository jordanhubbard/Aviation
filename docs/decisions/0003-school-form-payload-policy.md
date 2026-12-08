# ADR 0003: Version School form payload admission

- Status: Superseded by owner-directed School retirement (#792); historical architecture approval retained
- Owner approval: [Project owner direction for all open Aviation ADRs, recorded on #442](https://github.com/jordanhubbard/Aviation/issues/442#issuecomment-7452450379)
- Approval scope: Architecture decision only; human review, independent acceptance and native qualification remain required.
- Date: 2026-12-05
- Decision owners: project maintainers
- Engineering authority: [#760](https://github.com/jordanhubbard/Aviation/issues/760)

The owner retired School as an experiment with no users. Its v1/v2 transition
requirements below are historical; current removal and acceptance are tracked in
[#792](https://github.com/jordanhubbard/Aviation/issues/792).

## Context and evidence

The existing booking, recurring-creation and waitlist forms have no established
application-wide URL-encoded body cap. `MAX_FORM_MEMORY_SIZE` is not a URL-encoded
total-size policy in the selected parser. Booking notes have no length validator.
The earlier 500000/500001-byte diagnostic and its failed413 premise remain retained.

An eight-case owned selected-source experiment now observes8192-byte forms through
direct HTTP, gateway HTTP and actual MCP, plus4194305-byte forms through direct and
gateway known-length and chunked HTTP. Every HTTP form accepted at the larger size
stores its decoded Unicode notes exactly. MCP refuses the oversized JSON-RPC
request before any School write. Seven rows are synthetic; fixture shutdown exits0.
This proves that a4MiB application cap would tighten the selected HTTP behavior.
It does not prove normal-factory, production, all-engine or arbitrary-size support.

The first experiment wrongly expected an exactly4MiB tool-body string to pass MCP.
The SDK's4MiB JSON-RPC envelope limit refused it before the application. That run
remains failed. The corrected qualification distinguishes raw form bytes from the
whole serialized MCP request, including headers, JSON escaping and envelope fields.

Read-only deployed Caddy inspection shows School forwards to Meta App. The adapted
configuration has two body-limit handlers, both excluded from the School hostname
by ancestor host matchers. No application/database was imported, no production
body probe was sent and no service was reloaded. This observation establishes no
CDN, worker, timeout, memory, upload or application-wide capacity guarantee.

## Selected design

Introduce a distinct v2 School form API and point first-party creation forms at
it. Preserve v1 URLs, methods, payload behavior, cookies and authorization. Do not
silently tighten v1, represent its unbounded policy as fixed, or close legacy
transition acceptance on the strength of the new API. No v1 retirement date or
removal is authorized by this ADR; that decision needs consumer migration evidence
and its own explicit tracked acceptance. The overall #760 issue stays open until
its legacy-policy disposition and all delivery requirements are satisfied.

The owning behavioral contract is
`components/legacy-project-wrapper/specs/flightschool-form-payload-policy.md`.
The limits below are prospective until implementation and qualification pass.

| Boundary | Proposed policy |
| --- | --- |
| Total encoded request body | At most65536 bytes; unknown-length streams read at most65537 as a refusal witness |
| Encoding | UTF8 application/x-www-form-urlencoded; absent or identity Content-Encoding |
| Field count | At most16 wire name/value pairs, counted before duplicate collapse |
| Decoded key/value | At most64/16384 UTF8 bytes per key/value |
| Files and multipart | Unsupported415 before multipart/file parsing; zero accepted file parts |
| Syntax | Strict percent escapes and UTF8; refuse duplicate, unknown and missing required fields |
| Parser failures | Fixed400/413/415 errors; no record or provider effect |
| Scheduling rules | Preserve actual owner/session/CSRF, resource, date, duration and transaction behavior |
| Rate limits | No new per-operation rate limiter claimed; body admission is not a rate limiter |

The early admission hook runs before Flask-WTF can consume a form. It owns only
the three new POST endpoints. It preserves any stricter inherited admission cap and applies the same one-byte
refusal witness at that effective limit; a truncated form must never pass.
A missing length without a trusted terminated WSGI stream refuses411 rather than
claiming a body was bounded. Other existing forms/uploads keep their own policies.
A bounded parsed form is then supplied to existing business handlers; parsing and
admission must not trigger scheduling or call an external service. V2 reports
explicit JSON outcomes after commit/validation, preserving v1 HTML/redirect
behavior. Browser fetch submissions retain drafts on refusals and unknown outcomes;
a legacy redirect is never treated as proof that a row was saved.

Use a new `school-forms-v2` catalog namespace with public HTTP prefix
`/api/v2/school-forms`, direct provider prefix `/api/v2/forms`, version2.0.0 and
MCP tool `v2.school-forms.request`. Its OpenAPI resource is
`aviation://v2/school-forms/openapi`, with describe tool
`v2.school-forms.describe`. Register health/schema operations as well as the three
form POSTs. The existing v1 service catalog and gateway transport OpenAPI may
advertise this additional major namespace; existing v1 entries stay unchanged.

The new binding must stay inside the provider's v2 form prefix; it must not expose
legacy `/create` through a purported bounded namespace. The existing native School
hostname remains owned by the original School catalog entry. Shared origins must
not change native-host selection, headers, cookie scopes or private-origin safety.
Register exact upstream base-prefix and deployment bindings from the manifest.

Preserve browser navigation and explicit downstream authentication across direct,
gateway and MCP operations. Define out-of-prefix HTML redirects explicitly and
qualify them; do not accidentally resolve application pages on Meta App, inherit
transport credentials, or transfer cookies between namespaces implicitly. Existing
request SDK/client adapters and discovery consumers must understand the registered
major namespace. MCP's outer envelope limit remains independent of form limits.

First-party forms should detect oversize input before navigation and retain the
user's draft with an actionable error. Server admission remains authoritative.
Client checks must count actual URL-encoded UTF8 bytes, including textarea newline
serialization, instead of substituting character count. Endpoint refusal must
never automatically replay a possibly committed request.

## Implementation and acceptance

Implement and qualify the owning contract, private parser/client boundaries,
manifest-driven registration, OpenAPI, applicable adapters and first-party forms
together. Use synthetic actual route/model/session/CSRF, direct/gateway HTTP, MCP
and actual desktop/mobile browser fixtures. Include known and chunked lengths,
UTF8 expansion, percent/charset/duplicate/count/file/field boundaries, malformed
and unauthorized requests, CSRF, fixed errors, no-write refusals and normal cleanup.

An exact body boundary may still fail a separate field or business rule. Tests
must witness the stage reached; do not mislabel an early unrelated refusal as a
successful byte-limit control. Keep the old v1 large-note controls passing in the
new candidate and preserve all original failed/preparation outcomes.

Independent review, human authority review, full retained lifecycle/current receipt,
exact hosted CI, native/package and affected protected delivery remain required.
No local experiment or proposed design checks a delivery or completion box.
