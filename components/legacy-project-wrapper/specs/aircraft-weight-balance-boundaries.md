---
name: Aircraft weight and balance boundary ownership
summary: Declare the planning service W&B public operations and private source, loading, fixture and maintenance boundaries.
kind: behavioral-contract
---
# Aircraft weight and balance boundary ownership

This explicit specification root owns the W&B interface and isolation inventory
for the legacy wrapper's planning service. Paths in this inventory are relative
to the owning Component unless explicitly qualified. The planning behavior and
acceptance requirements remain in the separate aircraft-weight-balance-planning
specification. This separation changes no exposure, authorization, data, math,
source review, native or flight-approval gate.

W&B private library-cohort derivation owns the injected Store/catalog read boundary described in specs/aircraft-weight-balance-planning.md. It has no independent network listener, public operation, provider access or account selection; applicable public exposure must be registered with planning before delivery.

The W&B configuration-cohort read is exposed by the existing authenticated planning service at GET /api/aircraft-library/weight-balance/configurations/{configuration_id}/cohort, with planning OpenAPI/HTTP/MCP discovery and SDK adapters. Its revision-bound planning-only behavior and budgets are owned by specs/aircraft-weight-balance-planning.md; its retained-library verification helper remains private.

Private W&B loading snapshot/adapter and saved mission fuel-path policy are owned by specs/aircraft-weight-balance-planning.md. They are internal non-listening catalog/math composition with no provider/account selection or source/flight approval; maintained mission CRUD owns editable path data and discovery. Public calculator exposure remains a separately registered planning operation.

The private occupant-seating search composes SDK bounded seating enumeration and the private loading adapter under specs/aircraft-weight-balance-planning.md. It has no listener or public operation and cannot grant source/flight eligibility or whole-aircraft reverse-search completeness.

Private W&B baggage search composes SDK continuous payload allocation/moment windows with the private loading adapter under specs/aircraft-weight-balance-planning.md. It owns no listener/account/provider/source approval; public reverse application exposure remains separately registered planning work.

Private W&B combined seat/baggage search is owned by specs/aircraft-weight-balance-planning.md and remains a non-listening fixed-fuel planning composition; public reverse service registration and source/flight admission remain required separately.

Private W&B fuel-placement search composes shared volume proposals with private
combined seat/luggage assessment under specs/aircraft-weight-balance-planning.md.
It owns no listener, source or flight approval, Store or provider selection.

Private compatible W&B planning-basis selection and loading/search composition
are owned by specs/aircraft-weight-balance-planning.md. They consume an admitted
cohort snapshot without a fabricated tail/empty record and cannot grant flight
eligibility. Registered calculator exposure and fresh coherent library admission
remain separate required work.

Private coherent W&B library loading capture is owned by
specs/aircraft-weight-balance-planning.md. It shares one bounded query-only Store
snapshot across saved loading context and retained-source cohort admission,
without a listener, provider, external evidence input, data write or flight grant.

Saved-mission W&B calculation is exposed by planning at authenticated read-only
POST /api/aircraft-library/weight-balance/missions/{mission_id}/calculate, under
specs/aircraft-weight-balance-planning.md. Its coherent library capture and search
helpers remain private; the public operation requires planning discovery and
HTTP/MCP/SDK parity and does not grant source/flight qualification.

Planning owns proposed W&B target contexts and paged aggregate mission matching
under specs/aircraft-weight-balance-planning.md. Public calculator target choices
and POST /api/aircraft-library/weight-balance/missions/{mission_id}/search reuse
planning registration, coherent bounded library reads and shared loading math;
they never fabricate aircraft records or silently edit a saved mission.

The maintained W&B saved-mission editor owns the read-only calculator and
page-scoped reverse-results view, including generated browser response-admission
schemas, a numeric phase table and diagnostic CG-envelope plot. It consumes the
registered planning operations through the memory-only authenticated catalog
session; it does not create an additional interface, auto-save loading proposals,
or grant source/flight approval. See the saved-mission calculation view contract
in `specs/aircraft-weight-balance-planning.md`.

The W&B page defaults to the dedicated Type/Tail/Mission load-entry workspace.
It owns explicit neutral planning-mission saves and bounded user-initiated aircraft
lookup/calculation/matching, reusing the existing private catalog session, registered
planning API and report presentation. The detailed manager remains available for
all eight record kinds and advanced source/placement/flight fields. Planner saves,
readback and revision recovery retain the catalog's existing uncertainty rules.

The private W&B discovery composition is owned inside the existing aircraft-library
service. It reuses manual Search/PublicWeb/acquisition/Store ports with explicit
query/provider/source budgets and no independent listener/public route. Synthetic
ports, clocks and limits remain private; public job/API/UI registration and offline
indexing must be completed before application delivery is claimed.

The W&B service owns targeted-discovery plan/create/list/status operations in its
existing private catalog namespace and existing aircraft-library job store/worker.
Preview is read-only; explicit queue creation preserves write uncertainty. Provider
bindings are digest-only, and work budgets/complete typed job schemas are discoverable
through planning HTTP/OpenAPI/MCP and maintained SDKs. Dedicated worker acquisition
checkpoints prevent automatic provider repetition; native-only indexing preserves
existing reviewed artifacts and never grants numeric/source/flight promotion.
When native layout extraction returns no readable text, try native plain-text
extraction before blank classification or optional OCR. Existing text bounds and
page review restrictions still apply; recovered text does not establish table
geometry or source admission.

The private W&B frontend also owns a maintained Find source data workspace for
explicit type-bound discovery preview, one-shot queue submission, manual job
refresh/history and exact-plan uncertain-write reconciliation. It consumes the
registered discovery operations and preserves the source/numeric review boundary;
it does not auto-poll, auto-promote candidates or assert flight eligibility.

The private W&B numeric-candidate helper reads only an explicitly injected
retained Store/catalog snapshot. It verifies type/document/original/index pins,
honors existing page/OCR/transcription restrictions and returns bounded quoted
quantity suggestions. Its private boundary has no listener, factory, model, job,
network or catalog-write exposure; it is not source admission or numeric promotion.

The W&B boundary publicly owns the read-only POST sources/candidates preview,
with closed pinned source/page input and complete quoted numeric candidate output.
It uses the existing planning HTTP/MCP registration, downstream auth and fixed
work/payload/rate bounds. Generated SDKs and browser validation accompany that
registration; preview is not an import commit, source review or flight grant.

The maintained W&B numeric source review UI composes registered candidate reads
with explicit local preparation of independent source/numeric manager drafts.
Existing catalog save/CAS/uncertainty and attributed review operations own writes;
the review panel itself does not save, promote a measured sample or grant flight use.


The owning private offline W&B reference-pack boundary accepts bounded explicit
JSON bytes and an injected Store/catalog only. Its maintenance CLI requires an
explicit pack and, for apply, an explicit Store path and expected pack SHA256.
It has no listener, normal-store factory, provider/network access or startup hook.
Its atomic pristine-catalog import creates only ordinary candidate records, using
existing catalog reference and review invariants; HTTP/MCP operation catalogs do
not expose this maintenance boundary. Qualify no-effects planning, import rollback,
conflicts, deterministic readback and unchanged source/flight gates separately.

Its implementation entrypoints are
`implementation/apps/flight-planner/backend/app/services/aircraft_library/weight_balance_pack.py`
and `implementation/apps/flight-planner/scripts/wb_reference_pack.py`. The authored
pack authority is `specs/data/wb-reference-candidates.json`; its byte-identical
runtime copy is `implementation/apps/flight-planner/reference/wb-candidates.json`.
The usage and private exposure contract is documented in
`../../docs/development/weight-balance-reference-packs.md`.

Offline pack authorization is the invoking OS account's access to explicit files;
there is no listener or HTTP rate window. Per-invocation byte/record/domain bounds,
pristine-catalog transaction rules, fixed CLI refusal/unconfirmed outcomes and
deterministic readback are documented at that private boundary. Existing public
catalog authentication, rate limits, errors and gateway exposure remain unchanged.


The private actual-tail qualification capture is owned by
specs/aircraft-weight-balance-planning.md. It composes the existing injected Store,
bounded source reader, issued receipts and actual loading snapshot in one query-only
transaction. It has no listener/public operation, normal-account factory, provider
or approval authority. Public calculator composition retains its separate
registration, schema, client and acceptance obligations.

## Tail-specific equipment inventory

Flight Planner's Aircraft Library owns installed-equipment inventory in its existing
private SQLite database. An exact, normalized registration selects one independent
inventory. The inventory has ordered columns and typed scalar cells, including
blanks. Additional rows and columns apply to the selected registration. Source
rows can keep their workbook SHA-256, worksheet and row position. Equipment
data remains owner-maintained inventory and has no automatic effect on W&B
configuration, calculations, document retrieval or generated answers.

The Aircraft Library offers an explicit equipment load and revision-checked save.
Private `GET` and `PUT` at `/api/aircraft-library/equipment/{registration}` share the
library Bearer credential and `private, no-store` behavior. GET returns 404 for
an absent inventory. PUT with expected revision 0 creates it. Each replacement
requires the last observed revision and writes atomically. Stale writes return 409.
Clients must read back an unconfirmed write before resubmitting.
The request bound is 1,000,000 bytes, the serialized inventory bound is 900,000
bytes, and each inventory supports up to 64 columns and 1,000 rows. Each process
admits at most 240 reads and 60 writes per minute for this router. The planning
namespace publishes both operations in its service OpenAPI and gateway catalog,
including MCP describe/resource discovery and explicit downstream authorization.

An operator can convert an XLSX inventory locally. The destination registration
must match the designated spreadsheet cell. Nonempty source rows and columns
are retained, including continuation rows and populated columns with blank
headings. Blank cells remain null and typed date cells are written in ISO format.
The source workbook and converted production payload stay private.
