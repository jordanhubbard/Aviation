---
name: FlightSchool aircraft administration
summary: Versioned fleet forms, bounded photos and truthful maintenance displays.
kind: behavioral-contract
---
# School aircraft administration (#771)

> Historical School contract: superseded by owner-directed retirement (#792). This is no longer active application authority.

### Requirement: Preserve ownership and version existing fleet forms

School owns registration, fleet persistence, rates, equipment, availability and
maintenance. The common Aircraft Component continues to own reference profiles;
this repair SHALL NOT copy reference limits or change checkout squawk grounding,
booking admission or maintenance-record workflows (#756/#759).

Extend the existing school-forms-v2 service with POST /admin/aircraft,
/admin/aircraft/{id}/edit and /admin/aircraft/{id}/delete, relative to /api/v2/forms.
Register each operation in the existing OpenAPI, gateway/discovery/MCP and client
consumer/deployment checks. Register the changed admin fleet/create/edit HTML
GET/HEAD/OPTIONS pages in the existing v1 School schema. Preserve legacy v1 POST
semantics behind their separate retirement acceptance; first-party forms use v2.
Existing account/scheduling admission bounds and signed-session/CSRF rules stay
unchanged. New mutations require a currently active School administrator; missing
or inactive identity refuses401, signed active non-admin403, missing/canonical-ID
failure404, malformed fields422 and known precommit identity/reference conflict409.

#### Scenario: Fleet mutations retain downstream School authority
- **WHEN** synthetic direct, namespace HTTP, real MCP and native School Host-header clients discover and invoke each operation
- **THEN** preserve methods, parser bounds, independent signed-session/CSRF/admin authority and equivalent outcomes without a provider, calendar, normal-store or credential effect.

### Requirement: Admit aircraft bodies before CSRF and native form parsing

Create/edit admit strict UTF8 URL-encoded text (65536 wire bytes) or multipart
(6291456 wire bytes), at most32 parts/pairs,64 UTF8 bytes per field name and16384
bytes per text value. Reject unknown/duplicate fields, malformed UTF8/percent or
multipart framing, nonidentity content encoding and unsupported representations.
Multipart has one optional image part, no nested multipart or transfer encoding,
header buffering at most65536 bytes and one refused wire witness byte. Preserve a
stricter inherited request cap. Unknown unterminated length refuses411; excess413;
unsupported representation415; malformed framing/fields400. Populate the bounded
form/files before Flask-WTF; no native multipart temporary-file spooling or app
context/database/provider work during refusal. File data stays bounded in memory.
Delete accepts only csrf_token and confirm=delete using existing text-form bounds.

#### Scenario: Multipart admission has no hidden native parser or file effects
- **WHEN** owned fixtures send duplicate/unknown fields, invalid UTF8, malformed/truncated boundaries, excess fields/headers/file bytes or excess terminated/unterminated bodies
- **THEN** refuse before CSRF/business work with bounded reads and no database/file/provider effect; a valid native multipart body reaches actual CSRF and selected business handlers.

### Requirement: Persist visible fields without silently migrating old records

Registration is stripped,1..10 ASCII letters/digits with internal hyphens and no
leading/trailing hyphen; preserve case and exact existing database uniqueness.
This supports suffix letters and international-looking identifiers but establishes
no national registry validity. An exact unchanged imported registration may be
preserved; do not derive filesystem names from it. Make/model are stripped,required,
1..50 characters without Cc controls. Exact unchanged imported make/model/description values may be preserved.
Description preserves submitted text up to
4000 characters, with only tab/CR/LF allowed from Cc. Year is optional: blank clears
NULL; new/changed values are canonical decimal calendar years1..UTC-current-year+1.
An exact unchanged stored outlier is preserved. No hard-coded2023 or1903 browser
limit may prevent current/later or historical entries under this policy.

Known statuses are available,maintenance,reserved,inactive,retired,out_of_service.
Known categories retain both single_engine/multi_engine and single_engine_land/
multi_engine_land; engine types are piston,turboprop,jet; new engine counts1..4.
Show an unknown imported choice literally and preserve it when explicitly submitted
unchanged rather than defaulting to the first option. The three equipment checkboxes
submit on when checked; omission means false for this full-form operation. No role
or dispatch authority is inferred from a submitted status or reference profile.

Numeric text uses the existing floating-point columns; refuse nonzero underflow
to stored zero as well as nonfinite/overflow values. No arbitrary precision is
established. Hourly rate is required, finite and0..1000000000; Hobbs/tach are nullable finite
0..1000000000. Remaining oil/100-hour intervals are nullable finite values in
-1000000000..1000000000: zero is due and negatives are exceeded intervals. Missing
optional text/numeric/date fields preserve on edit and use declared empty defaults
on create; explicit empty nullable fields clear to NULL, never equal preserve/zero.
An exact unchanged finite stored numeric outlier may be preserved without rewriting
it. Store last_maintenance as an explicitly entered calendar date at naive midnight,
not an invented actual maintenance event or timestamp; an unchanged calendar date
preserves its existing stored time component and empty clears. Annual date
is an optional calendar date. Do not change maintenance-record history or infer
legal airworthiness from these display fields. Invalid new values refuse422 without
partial updates. Preserve all unowned columns and records.

#### Scenario: Visible values round-trip with explicit absence, clearing and zero
- **WHEN** an administrator creates/edits an owned aircraft with supported registrations, historical/current/next years, equipment, dates and positive/zero/negative interval values
- **THEN** persist every visible admitted value, distinguish omitted/preserved and empty/cleared fields, retain unchanged imported choices, and refuse malformed/nonfinite/overflow values without silent migration.

### Requirement: Own new photos without overwriting or deleting cache members

New photos are static PNG/JPEG only, at most5242880 input bytes, dimensions1..8192
per side and at most16000000 pixels, one frame. Decode actual content after signed
admin/CSRF admission; apply EXIF orientation, discard metadata and encode a canonical
PNG/JPEG through a5242880-byte bounded output. Filename/MIME alone never establish
validity. Permit image/png,image/jpeg or application/octet-stream part types, with
actual decoding authoritative. No SVG/GIF/animation or provider acquisition.

image_action is preserve,upload or remove. Preserve is the edit default; new records
without a photo select the bundled static default without acquiring one. Upload
requires one nonempty image, remove forbids an upload; incompatible selections
refuse422. Removal detaches the photo from the aircraft; it does not promise file
erasure. Show this before dispatch. Keep old cache files and old uploaded files
unchanged on replacement/removal/aircraft deletion.

Use an application-owned private filesystem root (AIRCRAFT_UPLOAD_ROOT, default
instance/aircraft-images-v2), outside source/cache roots. Its canonical parent must
already exist. Require an owned directory and regular files with exactly one link, refuse
symlinks and unsafe names, and create random immutable names exclusively with no
registration-derived path, overwrite or caller-controlled directory. Qualify the
actual host's identity/link checks; do not infer arbitrary filesystem-attacker or
cross-platform proof. Production persistence requires an admitted writable persistent
binding; ephemeral storage is not deployed delivery.

Validate before writes; flush the database transaction before creating the new
immutable file. Write and fsync a private pending name first, then publish the
complete file exclusively without overwriting an existing public name. Remove
only its own pending link after successful publication; partial pending files
must not be readable through the public route. Retain pending/orphan files on
failure, and qualify the actual publication/durability operations on the host. A known flush conflict rolls back/refuses409 before file creation.
After entering commit, any exception is unconfirmed503 and SHALL NOT delete a new
file that a possibly committed row might reference. Retain partial/orphan new files
on storage failure for separate owner reconciliation. No automatic cache prune,
retention job, total quota or distributed transaction is introduced; the per-request
bounds are not server-wide memory/disk/concurrency limits. File failure rolls back
best effort and returns fixed503 without raw paths/exceptions.

New image references use a private stored v2 marker and a registered GET/HEAD
/aircraft-images/{name} operation in school-forms-v2. Preserve public fleet-photo
read exposure with opaque immutable names and no directory/database listing or
provider effect. Validate the exact opaque name and regular bounded owned file,
return PNG/JPEG bytes with nosniff and fixed404/503 outcomes. Admin previews SHALL
use read-only mappings for existing cached images, without ensuring/downloading
images. Other legacy image acquisition remains a separate retirement boundary.

MCP uses existing body_base64 for multipart bytes and bodyEncoding for binary
responses. Its decoded request/response4MiB ceiling remains separate from HTTP's
6MiB envelope/5MiB photo bounds; larger photos require HTTP. No streaming/WebSocket
MCP relay or implicit cookie transfer. Register public image security separately
from administrator mutations; request-tool transport authentication stays independent.

#### Scenario: Photos preserve prior data across failed and uncertain commits
- **WHEN** owned fixtures upload valid/invalid/oversized/animated images or inject flush, file-write, precommit/postcommit and lost-response faults
- **THEN** retain prior database/file identities on known refusal, report honest unconfirmed outcomes without replay, preserve possibly referenced new files, refuse path/link attacks and qualify equivalent bounded HTTP/MCP image bytes without touching shared cache members.

### Requirement: Confirm transactions and make active controls truthful

IDs are canonical positive ASCII decimal signed64-bit text, with no JavaScript
Number conversion. Deletion requires native POST/CSRF and confirm=delete and refuses
any selected mapped foreign-key reference to aircraft.id before ORM deletion,
including cancelled bookings, recurring/waitlist, logs, check-ins, squawks,
maintenance and equipment rows. External schemas/concurrent writers remain unproved.
Return saved201 with native admin.aircraft next only after successful commit;
fixed refused400/401/403/404/409/411/413/415/422 or unconfirmed503 otherwise. All
mutation responses are no-store/nosniff with no raw exception/path or file content.

The active form/list use labels, accurate headings/actions and actual v2 controls.
Replace Log Maintenance's list link label with View Maintenance Records. Preserve
non-secret text and file selection on known refusal with JavaScript; prevent duplicate
in-flight dispatch, and lock/offer fresh manual fleet review on timeout, non-JSON,
malformed, lost or unconfirmed outcomes. Never replay automatically. Navigate only
to the exact expected same-origin fleet list after verified saved201. Native forms
show JSON/manual-review guidance before dispatch and require deletion confirmation;
no native idempotency or JavaScript lock is implied.

Filter maintenance status/hour-alert loops before their loop-else empty state.
Label the recorded status/hour thresholds honestly; blank intervals are unknown,
not zero, and no matching stored alerts is not a whole-aircraft maintenance verdict.
Qualify empty fleet, nonempty no-match, mixed matching, zero and negative intervals.
Use labeled keyboard-scrollable tables with readable narrow action cells. Preserve
and classify dormant aircraft_list.html without claiming an active render caller or
erasing generated-code evidence. No new unsupported export/filter/page controls.

#### Scenario: Fleet pages expose actual outcomes at desktop and narrow widths
- **WHEN** owned browsers use active create/edit/delete and maintenance panels with keyboard and with JavaScript disabled
- **THEN** exercise the supported fields/uploads, show correct empty/mixed states and honest photo-removal/native outcomes, preserve drafts on known refusal, and lock uncertain mutations with normal owned cleanup.

### Requirement: Keep acceptance and fixture boundaries explicit

Use only selected actual routes/models/admission/templates and synthetic SQLite,
signed sessions, CSRF, owned temporary photo roots and isolated loopback listeners.
Declare private fixtures and stdin controls at this boundary before use; no HTTP
control/token helper, provider/normal-store acquisition or credentialed effects.
Retain current authored/carrier hashes and normal child/browser exit; forced recovery
cannot qualify. Required contract/lock/scope/caller narrative/current receipt,
independent code review, exact-head CI and protected/native/deployed readback remain
separate. This repair does not close #652/#442 or retire legacy v1 mutations.

#### Scenario: Focused proof never substitutes for broad acceptance
- **WHEN** current source/HTTP/MCP/browser and lifecycle checks pass
- **THEN** retain their actual source/storage/cleanup scope and keep independent review, v1 retirement, native generation/acceptance, deployed persistence and broad semantic/generated coverage open until independently admitted.


## Private selected-source fixture

`tests/aircraft_admin_source.py` loads actual selected fleet/admin routes, models,
admission and templates with owned in-memory SQLite, signed synthetic sessions,
CSRF and a parent-owned temporary photo directory. Temporary import bindings do
not initialize the normal application or credentials. Provider/cache acquisition
raises rather than silently returning success. The inherited token helper is used
only through the in-process Flask client; this fixture has no listener or HTTP
control plane. Owned temporary photos are removed only by fixture cleanup. This
is not full-base browser, wire, normal-factory, packaged or deployed acceptance.


## Private loopback transport fixture

`tests/aircraft_admin_wire_fixture.py` extends the selected-source fixture with
one parent-owned loopback WSGI listener and stdin-only JSON controls for synthetic
identity, complete selected SQLite/photo observation, bounded generated image
vectors, precommit/postcommit faults, upstream rate refusal, HTTPS scheme-only
simulation and orderly stop. It blocks the in-process token helper and decoded
leading-slash aliases before WSGI routing. No HTTP control endpoint is exposed.
It binds no normal application stores, credentials, provider or shared photo cache.
`tests/aircraft_admin_wire.test.mjs` binds every gateway namespace to that owned
origin, checks direct HTTP, namespace HTTP, real MCP request/resource/tools and
native School hostname routing with explicit downstream session/CSRF, then closes
all owned listeners/children and removes fixture-owned SQLite/photos. Synthetic429
and WSGI scheme simulation do not qualify a deployed limiter or actual TLS. This
transport fixture does not establish browser, normal-factory or native/deployed
persistence acceptance.

The real MCP transport also caps the complete JSON envelope at 4 MiB. Base64,
headers and tool metadata consume that envelope, so the usable binary upload is
less than 3 MiB; the separate decoded-body 4 MiB check does not promise a 4 MiB
photo can traverse MCP. An envelope refusal is HTTP413 at the MCP transport, before
the request tool or School mutation. Native/gateway HTTP keep their independent
6 MiB multipart and 5 MiB image bounds. Transport identity never becomes a School
session implicitly.


## Private full-base browser fixture

`tests/aircraft_admin_rendering.py` enables the actual base/aircraft templates,
pure context filters and static files only for the owned synthetic fixture.
Unexecuted navigation URL builders derive from actual route declarations and
must never replace an exercised fleet route or serve invented maintenance pages.
`AVIATION_FLEET_FULL_BASE=1` opts the private loopback fixture into that renderer
and deterministic imported-value/long-text seed data. Its stdin-only `panels`
control sets owned synthetic intervals/statuses to mixed/no-match or clears the
fixture's non-user tables for an empty-fleet observation. This control is refused
outside full-base fixture mode and is never an HTTP endpoint. The normal account
store and application factory remain uninitialized. `tests/aircraft_admin_browser.test.mjs` is the maintained browser entrypoint.
Browser qualification uses 1280/320 widths, full screenshots/ARIA/layout, runtime/request instrumentation,
keyboard, known refusal/draft retention, pending/uncertain no-replay behavior,
native no-JavaScript mutations, and all three maintenance-panel states. Only
fixture-owned storage is removed at normal shutdown; this is not native or
deployed persistence acceptance.

The private generated-image vectors include a fixed-seed RGB noise photo whose
canonical PNG is above 4 MiB and within the 5 MiB photo bound. Set it up through
owned direct HTTP for all transport cohorts, because MCP cannot carry that upload;
then qualify public read bytes through direct/gateway/native-host HTTP and the
MCP `response_too_large` refusal with unchanged selected tables/files. No provider,
normal photo cache or deployed asset may supply this vector.


## Private testing-factory composition witness

`tests/test_aircraft_factory.py` uses the existing `create_app('testing')` pytest
fixture with its synthetic in-memory SQLite and temporary photo root. It enables
real CSRF, signs in through the actual LoginForm/login route, refuses missing-CSRF
mutation without storage effects, and submits actual native fleet create/edit/delete
representations. A request-class guard refuses native form parsing at fleet POST
boundaries, proving actual factory hook ordering rather than manually assembling
selected before-request functions. Public photo reads require no signed account;
provider/cache image acquisition raises. The witness admits this owned testing
composition only, with existing pytest cleanup. It does not contact normal stores,
credentials/providers, run a listener, or establish native/generated/deployed
persistence acceptance.

### Historical date preservation

Render recorded maintenance and annual-inspection dates as four-digit-year ISO
calendar dates even for years below 1000. Editing unrelated fields must retain
both dates and the existing maintenance timestamp's time of day. Prove browser
date controls keep years 0001 and 0999 rather than sanitizing them to empty.
