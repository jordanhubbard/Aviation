---
name: FlightSchool maintenance record administration
summary: Bounded versioned maintenance metadata forms with explicit transaction outcomes.
kind: behavioral-contract
---
# Maintenance record administration (#775)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Keep maintenance metadata at its application boundary

School owns MaintenanceRecord CRUD, fleet/type/equipment references, presentation,
persistence and history policy. Common aviation.aircraft owns reference profiles,
not these records or maintenance/dispatch decisions. Do not duplicate reference
limits or add fleet state to that common Component.

These records are administrator-maintained metadata. A completed status, date or
Hobbs entry SHALL NOT automatically update Aircraft clocks, last_maintenance,
inspection intervals, status, squawks, equipment, bookings or dispatch eligibility.
No physical inspection, regulatory sign-off or future airworthiness is established.
The separate aircraft-profile contract and #756/#759 policies remain unchanged.

#### Scenario: An administrator changes a maintenance record
- **WHEN** an owned record is saved or explicitly deleted
- **THEN** only that record's admitted fields or row change; unrelated fleet, equipment, scheduling and maintenance rows remain unchanged.

### Requirement: Extend the existing v2 service without tightening v1

Add POST /admin/maintenance-records, POST
/admin/maintenance-records/{record_id}/edit and POST
/admin/maintenance-records/{record_id}/delete, relative to /api/v2/forms in the
existing school-forms-v2 namespace. First-party active maintenance forms SHALL use
these operations. Preserve legacy v1 mutation behavior and paths as separate
retirement debt, rather than tightening that major namespace implicitly.

Declare the operations, owning application, native provider prefix, session/CSRF
security, field validation, request/response limits, errors and automatic OPTIONS
in the existing v2 OpenAPI/gateway/discovery/SDK boundary. Register changed list,
create and edit HTML page GET/HEAD/OPTIONS in the existing School page schema;
preserve their actual legacy authentication, integer-path and framework behavior.
The unchanged maintenance-types list requires no new mutation interface.

Keep the existing gateway namespace, deployment origins, health and schema paths,
MCP request/describe/resource, native School host ownership and separate transport
and downstream credentials. Extend applicable existing client adapters/exports in
the same change. Namespace-scoped cookies do not migrate to another namespace.
A successful next link names the native application page, not a credential transfer.
MCP's complete JSON envelope and buffered response ceiling remain 4 MiB; this
interface adds no stream, WebSocket, provider call, rate limiter or deployment.

#### Scenario: An authenticated client discovers a maintenance mutation
- **WHEN** owned direct, namespace HTTP, native School Host and real MCP clients describe and call each registered operation
- **THEN** retain the declared discovery, validation, authentication, bounded payload, status and error behavior without reaching a deployed upstream.

### Requirement: Bound parsing before CSRF and business validation

Reuse the existing strict v2 URL-encoded admission: at most65536 encoded bytes,
16 wire pairs,64 decoded UTF8 bytes per key and16384 per value; no duplicate,
unknown or malformed fields or NUL. Accept absent/identity Content-Encoding and
UTF8 URL encoding only. Preserve stricter inherited limits and the one-byte
refusal witness. Refuse unsupported MIME/encoding415, unverifiable unterminated
length411, excess413 and malformed/missing required fields400 before native form
parsing or database writes. CSRF remains enabled after bounded admission.

Create accepts csrf_token, aircraft_id, maintenance_type_id, performed_at,
hobbs_hours, notes and status. Aircraft/type/date are required; status defaults
to completed when absent at creation. Edit accepts the same fields; required
references/date remain explicit, and omitted optional fields preserve their stored
values. Delete accepts only csrf_token and confirm=delete. Omitted CSRF is handled
by the normal CSRF boundary, not as a replacement service identity.

#### Scenario: A caller sends a malformed maintenance form
- **WHEN** isolated requests exceed byte/field/count/framing/representation bounds or attempt unregistered fields
- **THEN** refuse at the witnessed parser boundary, without native multipart/form spooling, record writes or provider effects.

### Requirement: Admit explicit fields and preserve imported state

Use canonical positive ASCII decimal signed64-bit identifiers without JavaScript
Number conversion. Create/edit require existing Aircraft and MaintenanceType
records; an unavailable referenced field refuses422 before mutation. The target
record is independently selected by the registered URL; missing/noncanonical
record identity refuses404. Submitted creator, equipment, cost, privilege or
other unowned fields SHALL NOT select authority or become writable by omission.

The date field performed_at is a genuine YYYY-MM-DD calendar date, years1..9999.
Label it Record date and describe its metadata meaning; pending/due records do
not become claims of completed work. A changed/new date stores UTC calendar
midnight in the existing timestamp representation. An unchanged stored calendar
date preserves its original time. Do not infer host-local time, actual performance
time or a calendar/provider event from that date. Render short historical years
with a valid zero-padded ISO input value.

New/changed Hobbs hours are finite nonnegative decimal hours at most1,000,000,000,
matching the existing application fleet-field engineering bound, not an aircraft
operating limit. Reject overflow, nonfinite inputs and nonzero decimal values
that underflow to binary float zero. Zero is a value; empty clears to NULL;
omission during edit preserves the old value. An exact unchanged canonical
stored representation may preserve an imported outlier rather than silently
migrating it. Present such a value literally with a preservation warning. Use a
text decimal input when needed to avoid browser number coercion erasing a stored
outlier; server validation remains authoritative. No arbitrary decimal-precision
or cross-database numeric guarantee is implied by the retained Float column.

Notes are optional bounded UTF8 text, retaining admitted whitespace/newlines;
allow tab, CR and LF but refuse other control characters. Empty explicitly clears
to NULL; omission on edit preserves the old value. Status is pending,
in_progress,completed or due. New/changed statuses must be one of these; an
unchanged imported status may remain literal, without an implicit pending or
completed selection. Preserve unowned timestamps, performer, equipment, tach,
parts, labor, cost and next-due fields exactly on edit.

If a record has equipment_id, its existing equipment must exist and belong to the
selected aircraft; otherwise refuse409 without silently clearing or moving the
link. No equipment reassignment or repair of legacy reference inconsistencies is
authorized. These checks do not establish concurrent-writer, external-schema or
cross-database referential integrity.

#### Scenario: Optional and historical record fields round trip
- **WHEN** owned fixtures create/edit with zero, blank, omitted, historical date/status/hour values and equipment references
- **THEN** apply the declared set/clear/preserve rules, keep unrelated columns unchanged and refuse unsupported new values or inconsistent links before writing.

### Requirement: Report observed transactions and explicit deletion

Every mutation requires a currently active authenticated School administrator
and normal CSRF, independently of MCP transport authentication. Missing/inactive
identity refuses401; an active signed non-admin refuses403. Do not accept a
submitted actor or flag as authority.

Return saved201 only after commit succeeds. Return fixed bounded refused
400/401/403/404/409/411/413/415/422 at the declared boundary. Flush/constraint
conflicts before commit refuse409 after rollback. Unexpected storage or transaction
errors are unconfirmed503 with best-effort rollback, including a failure after
commit has begun; do not report a refusal merely because rollback was attempted.
Never retry automatically or echo exceptions, SQL, paths or submitted data.

Deletion requires its own confirm=delete form, names permanent deletion, refuses
any incoming mapped foreign-key reference409 before ORM deletion and otherwise
removes only the selected row after commit. Outgoing aircraft/type/equipment
references do not authorize deleting those rows. Preserve other history and all
Aircraft metadata; deleting a record does not undo a separately recorded fleet
inspection/date or prove availability. This is application metadata deletion,
not a regulatory retention decision or an automatic repair of external references.

Mutation JSON is at most8192 UTF8 bytes, with fixed bounded status,outcome,message
and,only on saved201,the native maintenance list next link. Responses are
no-store/nosniff. Outcomes are saved,refused or unconfirmed; no raw record is needed
in a mutation response. Manual native resubmission and concurrent writers do not
receive an idempotency or stale-form guarantee.

#### Scenario: Commit completion is uncertain
- **WHEN** owned fixtures inject precommit/postcommit failures or deliberately lose a response
- **THEN** observe declared stored outcomes, keep a fixed unconfirmed response/UI, preserve the draft, prohibit automatic replay and retain normal owned cleanup.

### Requirement: Make active controls truthful and usable

Render the actual list/create/edit paths with named fields, accessible labels,
explicit status/date meaning, field bounds and errors, correct empty states and
an honest unpaginated-list caption. Remove unsupported filter/pagination controls
rather than keeping literal anchors or a missing modal. Give the wide table a
named focusable horizontal-scroll region, readable wrapping action cells and
keyboard guidance; document overflow at320px SHALL remain absent.

Use actual POST deletion forms with CSRF and required native confirmation. With
JavaScript, submit once, disable in-flight duplication, retain the entered draft
on known refusal, and navigate only after a validated saved201 to the exact
expected same-origin list. For timeout, non-JSON, malformed, transport or
unconfirmed outcomes keep the draft, lock mutation submission and expose manual
fresh-list review. No automatic repeated POST or status-only success is allowed.
Without JavaScript an admitted native POST returns bounded JSON; pre-dispatch
admission, CSRF and framework refusals may retain their documented HTML response.
Explain the response outcome and manual list review before dispatch. Do not promise a native browser
submission lock or hide fallback guidance behind script execution.

Retain admin/maintenance_view.html as a classified alternative with no literal
tracked-Python render caller. Its incompatible field/endpoint assumptions remain
explicit unresolved retained evidence; no active detail route or deletion of that
template is authorized. Keep the existing read-only maintenance-types contract.

#### Scenario: Desktop, narrow and native maintenance forms
- **WHEN** owned synthetic browsers use real active controls with keyboard and with JavaScript disabled
- **THEN** qualify create/edit/delete, clear/zero/preserve fields, refused and uncertain outcomes, readable scroll/actions and manual JSON guidance without real maintenance data or providers.

### Requirement: Qualify the private boundary without widening claims

Use actual selected models, routes, admission and templates with synthetic owned
SQLite/session/CSRF. Private non-listening source fixtures and one parent-owned
127.0.0.1 port0 wire child may expose only their declared synthetic selected app;
stdin controls identity, observe, injected pre/postcommit faults and normal stop.
There is no normal HTTP control API, genuine account/store, credential acquisition,
provider/calendar or deployment effect. Bind all synthetic gateway namespaces to
owned origins and refuse unregistered requests; qualify native School Host routing
separately from a package/TLS claim. Register concrete qualifier filenames and
control/isolation tests when implementing these private interfaces.

Retain adversarial parser/auth/reference/transaction/current-source and gateway/MCP
proof, browser desktop/320px/no-JavaScript interactions, normal fixture/browser
exit and source/carrier custody. A normal testing-factory fixture is distinct from
selected-source proof and from a normal existing database. Preserve every earlier
failed run. Maintain the unchanged scanner's declared roots and explicit unknown
generated/template/domain coverage. Admit current caller documentation review,
semantic locks, full retained lifecycle/receipt, independent review, exact-head
hosted CI and protected revision readback at their own gates. Native generation,
provider/physical acceptance, v1 retirement and deployed persistence are separate;
this bounded repair does not complete #652/#442.

#### Scenario: A focused repair is ready for review
- **WHEN** the current source/wire/browser/factory and declared lifecycle gates pass
- **THEN** retain exact scoped identities and failures, and keep independent/protected/native/deployed and remaining semantic acceptance open until separately admitted.

## Concrete private qualifier registration

`tests/maintenance_records_source.py` owns the non-listening selected-source
fixture and actual v2/legacy route controls, synthetic in-memory SQLite, temporary
app/model import bindings and minimal base rendering. It SHALL observe forbidden
factory/provider attempts even when the handler catches their exception; setup
failure SHALL close the owned engine/context and never qualify by implicit exit.
Full selected-table snapshots preserve unowned rows/columns, with digest-only
representations of any synthetic secret-shaped columns. Snapshot equality is
sequential evidence, not concurrent-writer or database-constraint proof.

The maintained wire parent `tests/maintenance_records_wire.test.mjs` and child
`tests/maintenance_records_wire_fixture.py` SHALL use this same fixture with
identity/observe/precommit/postcommit/upstream429/secure-scheme/stop stdin controls.
Secure WSGI scheme is not a TLS handshake. The inherited fixture-token helper is
available only to the parent in-process client; the wire wrapper SHALL refuse it
and leading-slash encoded aliases before dispatch. There is no normal HTTP control
or token-issuer interface. Every gateway binding must point to the owned origin.

`tests/maintenance_records_rendering.py` may select actual base/static/navigation
for the child only with `AVIATION_MAINTENANCE_FULL_BASE=1`. It remains synthetic;
normal factory/configuration/store and provider acquisition stay unavailable.
`tests/maintenance_records_browser.test.mjs` SHALL exercise the actual active forms
through that child with the existing browser lifecycle owner and asset fixtures,
retain unexpected console/page/HTTP/network diagnostics and normal cleanup, and
keep deliberate lost-response resets distinct from completed controlled503 JSON.
`tests/test_maintenance_factory.py` owns separate disposable testing-factory proof;
it SHALL NOT select or access an existing normal database or unowned credentials.

The maintenance full-base renderer reuses the existing fleet renderer's pure
`configure_shell(f, app_dir, critical, template_names)` helper. It checks actual
critical view registrations and template membership, serves actual static bytes
and derives unexecuted navigation builders from literal route declarations.
Fleet-only data seeding remains in its original `configure`; maintenance mode
never invokes it. Required prior account/fleet browser regressions remain gates.
The full-base-only stdin `empty` control may clear only the owned synthetic
maintenance rows and their owned test reference table, after fault modes are off;
it is not a public operation and SHALL be witnessed as a fixture transformation.


Every qualifier response-completion and body-read wait SHALL use the existing
15-second owned bound, with a phase-specific response label distinct from fixture
control deadlines. A pending Playwright completion SHALL fail within that bound;
it cannot leave hosted qualification waiting indefinitely. Preserve nonempty
bounded application/json, fatal UTF-8 decoding and the exact fixed controlled503
status/outcome/message before counting a completed response. Generic uncertainty
UI, completed teardown or response headers alone cannot qualify that response.

The parent-owned maintenance browser artifact SHALL retain actual runtime/engine
versions and bounded passive CDP/Playwright request, byte, status, finish/failure,
completion and navigation metadata. A validated passive window-bubble submit
marker may record path/readiness/defaultPrevented/busy/trusted/timing flags only.
Use at most2048 records per viewport and128 protocol contexts/completion observers
per page; refuse overflow/invalid marker shape. Copy no bodies, raw headers,
cookies, authorization, CSRF, passwords or other field values. The observer adds
no application API/DOM interface, readiness delay, interception/navigation change,
provider effect, timeout increase or failed-request allowance. Script-disabled
pages remain disabled. Forced CI cancellation or startup/cleanup failure cannot
qualify owned normal exit or native/hosted acceptance; retain it separately.
