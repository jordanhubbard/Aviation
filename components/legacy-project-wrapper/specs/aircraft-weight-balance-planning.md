---
name: General aviation loading and mission aircraft search
summary: Compose tail-specific W&B, compatible type estimates and reverse loading search for at most eight total occupants.
kind: behavioral-contract
---
# GA weight, balance and mission aircraft search (#780)

### Requirement: Extend the existing aircraft and loading boundaries

Flight Planner owns W&B records, cohort selection/provenance, CRUD, mission policy,
source discovery and the integrated Type / Tail / Mission application. Reuse the
existing aircraft-library Store and document review/acquisition/job boundaries,
ICAO catalog and shared SDK. Pure loading/moment/CG/envelope/fuel-path and bounded
feasibility arithmetic belongs to aviation.weight-balance; reuse or explicitly
extend its public interface and TS/Python conformance instead of copying formulas
into routes or React. Existing simulator sample calculations remain identifiable
as examples and may consume the same capability; they are not actual tail records.

Existing v0.2 invalid-input and interpolation behavior is preserved. In particular,
its positive-arm/profile validator must not be silently widened; signed-datum or
new mission behavior needs an additive, separately named/versioned public contract
and acceptance vectors. Existing POST /api/ga/weight-balance remains compatible
caller-supplied arithmetic, explicitly outside flight-use eligibility. New public
operations extend the existing planning namespace without bypassing its gateway.

#### Scenario: An existing sample calculation is still usable
- **GIVEN** the current C172S sample profile and legacy calculation request
- **WHEN** the new catalog and mission workflow are introduced
- **THEN** preserve legacy results/validation while retaining the sample label; never create an actual tail record or flight-use approval from that example.

### Requirement: Count total occupants and respect the eight-seat scope

Occupants means everyone aboard, including the pilot and any crew. The capacity
ceiling is eight total installed seats, not eight passengers plus a pilot. Count
and mass are distinct. Planning accepts total occupants with an editable stated
average weight or explicit individual weights. The initial planning-only average
is an editable180lb assumption, not an observed/statistical or regulatory average.
Individual-weight mode refuses a conflicting explicit average rather than dropping
it. A required crew member occupies
one of those seats and contributes mass exactly once. Respect known configuration,
crew-position and seat eligibility. Unknown seating/capacity is unresolved rather
than silently eight; a type with multiple configurations retains their identities.

#### Scenario: Eight occupants cannot enter a seven-seat configuration
- **GIVEN** eight total people including the pilot and a seven-seat aircraft record
- **WHEN** reverse loading search evaluates that configuration
- **THEN** reject its seating fit without adding a ninth person or substituting an unrelated same-ICAO configuration.

### Requirement: Persist all loading data at the existing private boundary

Extend the aircraft-library store through versioned, atomic migrations; do not
create a competing aircraft database or replace document/source history. Records
cover type/variant/configuration identity, individual tails, dated empty-weight/
moment records, loading seats/stations/compartments/groups, fuel/tanks/density/burn
information, envelopes/approved limits, source observations/evidence, manual
planning estimates and relevant saved mission assumptions. Preserve explicit
units, datum and empty-weight/unusable-fuel conventions, applicability, provenance
and revision identity. Missing, zero and not-applicable are distinct states.

The private weight_balance_models module supplies strict, finite, extra-field-
forbidden typed JSON models for all eight catalog record kinds. Drafts may retain
unknown physical values as null; null never means zero or not applicable. Source
and configuration identities/revisions, signed coordinate records, usable fuel,
seat/tank/group references, one explicit empty-arm-or-moment basis and optional
GPH provenance are represented without altering the legacy portable validator.
Use shared aircraft-library identity helpers in both document metadata and W&B.
Explicit historical observations preserve their original tail/configuration
context; they are not current tail records or an automatic flight qualification.

Every stored editable value has real create/read/update/delete API and UI behavior,
including nested station/envelope rows and optional GPH. Derived statistics are
recomputed/invalidated deterministically when their source records change; manual
estimates are managed separately. Use stable IDs, optimistic revisions and atomic
reference validation. Stale edits return409; referenced deletions cannot silently
orphan records or leave stale means. Retain the source library's original-evidence
policy when removing an evidence association from the W&B catalog.

#### Scenario: Two editors change the same empty-weight record
- **GIVEN** two editors at the same stored revision
- **WHEN** one saves and the other attempts a conflicting update or delete
- **THEN** preserve the first change, refuse the stale operation and retain the second editor's draft without stale aggregate or reference effects.

### Requirement: Admit real signed-datum loading records

Canonical calculation units remain pounds, inches from the declared datum,
pound-inches and US gallons, with explicit conversions for other displayed/source
units. Arms, CG positions and moments may legitimately be signed or zero under
the new contract; weights/volume/capacity and density obey their own physical
bounds. Do not interpret a scaled moment index as an unscaled moment. Preserve
station IDs, applicable seat/compartment/group limits and ramp/takeoff/landing/
zero-fuel constraints where applicable. Unknown is not an unlimited constraint.

Fuel records preserve usable/unusable conventions and supported per-tank capacity,
loading/burn/allocation rules and constant-arm or sourced moment-curve semantics.
No invented average fuel arm may replace unresolved tank behavior. Validate finite
inputs, dimensional compatibility, overflow and finite outputs. Do not require
an unloaded empty aircraft to be inside the approved *loaded-flight* envelope in
order to represent a valid source record; assess the actual loading condition.

#### Scenario: A forward station has a negative arm
- **GIVEN** a sourced configuration with a declared signed datum and compatible units
- **WHEN** the additive loading operation evaluates its actual station weights
- **THEN** calculate finite signed moments through the shared capability while preserving the legacy validator's separate contract.

### Requirement: Calculate honest compatible-cohort type estimates

ICAO search resolves models/variants/configurations rather than pooling all records
sharing a code. Statistical samples must be independent, applicable observations
with compatible configuration, units, datum and empty-weight convention. Count a
revised observation or copied document once, not as another aircraft. Preserve
pairing of empty weight and moment; derive a consistent representative condition
rather than multiplying unrelated mean arms/weights. Publish sample counts,
provenance/as-of dates, dispersion/range and aggregation assumptions per field.

Distinguish empirical means, published typical/reference/example data and manually
entered planning assumptions. A single observation does not establish population
variance; zero samples is not a measured mean. Use supported reference/explicit
planning assumptions when empirical coverage is absent, with their actual labels
and uncertainty. Never average approved limits/envelopes into a new approval, pool
incompatible variants or fill unknown fields with fabricated precision. Allow
planning estimates to be edited without rewriting any tail's actual record.

The private cohort derivation consumes a generation-bound, bounded catalog snapshot
and a mandatory source-admission callback. A truncated snapshot produces an explicit
indeterminate result, not a whole-cohort mean. The callback must admit source use,
bytes/index identity and observation applicability at the existing library boundary;
an attributed catalog review alone is not a replacement for that admission.

The source-admission boundary must explicitly distinguish a refused source from
incomplete verification caused by its own bounded work (document bytes, index,
ledger or applicability checks). A typed exhausted outcome stops derivation and
returns an indeterminate whole-cohort result with no representative, statistics,
contributors, references or fingerprint, even if earlier sources were admitted.
Do not reinterpret an exhausted check as an ordinary excluded observation and
publish a mean of only the records that happened to fit the budget.

The private library-cohort service uses only the injected maintained library Store
and its catalog, in one SQLite read transaction. Snapshot values, issued review
receipts, document metadata, index and restriction ledgers share that snapshot.
It never initializes a model, worker, provider, normal-account factory or network
search. Configuration, observation/estimate, linked empty record and cited source
reviews must be current issued value bindings. Recheck them on every derivation;
legacy claimed review metadata is insufficient. Explicit manual assumptions remain
selectable references and never empirical samples.

Document-backed sources require the retained original's exact SHA256, current
library index identity and physical source page. Reuse the library's existing
verified OCR/transcription and source-limitation ledger enrichment, including its
image checks; do not recreate provenance from JSON flags. Native text on an
original-image-only page cannot support catalog derivation. Reviewed OCR or
transcription must have the corresponding verified library capability. Bind the
selected page's verified provenance into the result identity. A web URL alone
does not admit a source. Manual source entries can support explicit manual
assumptions only; they cannot turn an aircraft measurement into empirical data
without retained source evidence. These checks admit a reviewed source association
for planning, not independent proof that a transcribed value is correct.

Require matching document/source/catalog ICAO, explicit matching variant when the
document declares one, matching document revision when declared by the source,
and matching tail restrictions from both source and document. Aircraft-only
documents need the exact linked observation tail. Free-form serial applicability
is not interpreted as a numeric range: require an exact known serial match or
refuse applicability. Missing pins/pages or incompatible metadata are visible
exclusions, not inferred applicability.

Bound the complete private read to at most 64 MiB of fetched SQLite values,
100000 fetched rows, 10000000 SQLite VM instructions (checked at most each 1000),
8 MiB per SQLite value/row, 32 distinct original documents and 256 MiB of
original bytes; each original also obeys the library's 100 MiB limit. Hash regular
retained original files in chunks without following a final-component symlink,
and refuse replacement/change during hashing. Budgets may be lowered for owned
qualification, never raised past these ceilings. Repeated library ledger reads
consume the same request budget. Conservatively reserve one VM callback interval
per statement so many short statements cannot evade the cumulative bound. Exhaustion anywhere, including catalog snapshot
or final binding, produces an indeterminate result without a partial mean.
If exhaustion prevents even reading a catalog generation, refuse service availability
instead of inventing that identity. A corrupt/unavailable ledger or original is an
explicit source refusal; database
availability failures remain service failures. No source admission is cached
across requests.

Expose the retained-library cohort through authenticated read-only
GET /api/aircraft-library/weight-balance/configurations/{configuration_id}/cohort.
Require expected_revision (positive catalog revision). Optional fuel_phase is one
of cruise/climb/taxi/mixed/unspecified, default cruise; optional fuel_conditions
is nonblank text of at most 256 characters without ASCII control characters, trimmed
at its outer edges before exact comparison. Unknown/repeated query parameters
and nonempty GET bodies refuse before storage. Return 409 for a changed requested
configuration, 404 for missing identity, and 422 for a non-configuration identity.
Compare the revision in the same read transaction as source admission. If neither
the generation nor configuration revision can be read, return service unavailable
instead of inventing a binding. A complete result binds schema version
aviation/wb-cohort@1, actual configuration revision, catalog generation and a
deterministic fingerprint. Exhaustion produces indeterminate with null statistics
and fingerprint, not a partial mean. All results remain planning_only=true. Numerical/model failure during derivation
returns the declared private catalog-unavailable error, never an uncaught internal
error or partial mean. Derived CG is finite without inheriting the separately
bounded editable arm-input field; preserve a finite weight/moment ratio.

Publish bounded closed response schemas for paired statistics/representative,
field contributor lists and observation date ranges, separate reference choices
and aliases, explicit exclusions, source and record admission decisions, selected
GPH phase/conditions and warnings. Preserve the two-MiB response ceiling; never
truncate statistical evidence into a successful mean. The operation does not
write records, issue reviews, acquire a worker/model or fetch a provider. Reuse
the existing Bearer/no-store/nosniff, 240-read window and typed error policy.
Register this operation under existing planning OpenAPI/gateway/catalog/MCP
describe/resource/request discovery and both SDK/client adapters in the same
change. Publish its private verification budgets at discovery, reuse existing
deployment origins and qualify actual direct/gateway/MCP parity and rate/error
behavior. Owning Component exposure is the maintained planning service; the
retained-library helper remains private and has no separate listener.

Measured contributors must be reviewed, dated and match the exact configuration
revision, datum and known empty-weight convention. Preserve paired weight/moment
data. Normalize arm/moment and representative CG through the common capability.
Collapse overlapping airframe/sample identities and copied source locations. A
manual source label or changed lineage label cannot suppress a known retained
document hash: bind both document and lineage identities, transitively, for
empirical observations and reference copies. Retain
the latest observation date per independent entity and reporting conflicting paired
values at the same date as excluded conflicts. Such exclusion is visible, not evidence
that all original observations agreed. Publish included/excluded identities and reasons.

GPH has a separate field count/cohort; only equal explicitly selected phase and
conditions may be pooled. Unknown rates and differently conditioned measurements
cannot be filled by another field's contributors. Report observed ranges, arithmetic
means, sample standard deviations and paired sample covariance; fewer than two
observations has unknown sample dispersion. Do not extrapolate these values into
population confidence intervals. Zero empirical samples leaves null empirical values;
separate compatible reviewed reference/manual candidates remain explicitly selectable.
No derived statistic supplies or averages an approved envelope or weight limit.

#### Scenario: A type has one handbook example and no measured airframe samples
- **GIVEN** a valid manufacturer sample and no independent applicable tail observations
- **WHEN** the user searches that ICAO type
- **THEN** offer a clearly labelled reference-based planning estimate, show zero empirical samples and missing uncertainty, and prohibit using it as an actual tail empty-weight record.

### Requirement: Separate tail-specific flight calculations from estimates

Flight-use calculation requires a selected, normalized specific tail, current
applicable reviewed/entered aircraft-specific empty record and configuration,
complete applicable limits/envelope/stations, actual individual load placement
and fuel assumptions. Bind the result to record/source revisions and entered
loads. A tail string, type association or generic manufacturer empty weight alone
is insufficient. Stale, incomplete, mismatched or revoked source applicability
cannot silently fall back to a type estimate in this mode. The UI may offer an
explicit switch to planning with the mode/result identity changed accordingly.

Within-limits means the supplied data/constraints pass this calculation, not a
release, dispatch, airworthiness or external operational approval. Do not add an
approval checklist as a substitute for validated record identity and inputs.

#### Scenario: A tail has type data but no actual empty-weight record
- **GIVEN** a tail linked to a known ICAO type with a useful type estimate
- **WHEN** flight-use calculation is requested
- **THEN** explain the missing tail-specific record and refuse flight eligibility while still allowing an explicitly labelled planning estimate.

### Requirement: Find aircraft through a feasible loading, not useful load alone

Mission search accepts total occupants, fuel gallons and total luggage mass.
Separate type-estimate and tail-based candidates, enforce known <=8-seat
configuration and fuel/crew eligibility, and evaluate weight plus CG and all
applicable station/group constraints through the shared capability. Return a
witness allocation for occupants, luggage and fuel with margins and assumptions.
The allocation stays fixed through the modelled flight except declared fuel burn;
do not assume passengers or baggage move in flight. Explain any proposed division
of luggage across compartments; mass feasibility does not establish physical fit.

A total-weight pass cannot establish CG fit. Distinguish theoretically feasible,
constraint violation and insufficient-data/indeterminate outcomes. Unknown limits,
geometry, fuel distribution or an exhausted bounded solver cannot produce a green
fit or a proved no-solution result. Preserve incomplete candidates and their
missing facts. Bound records, solver work and responses; expose pagination and
partial search scope rather than silently claiming whole-catalog completeness.
Rank deterministically using declared fit/margins/data quality, retaining ties.

#### Scenario: Useful load fits but all permitted loadings are aft of limits
- **GIVEN** a mission within a candidate's gross/fuel/seating capacities
- **WHEN** no permitted occupant/baggage allocation satisfies its CG envelope
- **THEN** report the CG constraint failure rather than list the aircraft as capable merely because its total payload fits.

### Requirement: Persist explicit mission fuel paths and prepare catalog loadings

Saved missions carry optional fuel_states (zero to 128 entries) with progress in
[0,1] and a bounded map of tank IDs to usable US gallons, plus optional
takeoff_progress. Drafts may leave the path absent; when a path is supplied it
must contain at least two states, strictly increasing progress from 0 to 1,
one unchanged nonempty tank-ID set of at most eight, nonincreasing quantity in
every tank, and an explicit takeoff progress naming an entered state.
No transfer or hidden burn schedule is inferred. An absent path cannot retain a
takeoff marker. These values use the existing mission CRUD/schema/SDK/form path,
not browser-only state. Actual tank identities/capacities are checked against the
selected configuration at loading time, preserving useful partial mission drafts.

The private catalog loading snapshot reads the saved mission revision, its exact
tail/current empty record and configuration/type context at one generation.
Re-use the existing mission fuel-context resolver and its conflict rules.
No tail/current-empty record is substituted from a type estimate. Missing current
empty data stays missing; mismatched tail/configuration/revision is a conflict.
This non-listening helper owns no account, source factory, provider or approval.

The private loading adapter consumes only that snapshot and the shared mission
fuel preview. It maps supplied catalog geometry and explicit allocations into
the common SDK evaluate_loading operation; it does not reimplement moment/CG,
envelope, phase/group/tank margins or intermediate fuel-burn arithmetic.
It returns the exact kernel input and result with record/generation bindings,
missing facts, allocation violations and visible average-weight assumptions.
Its result is a numeric assessment of supplied data, not source admission or a
flight-eligibility/operational approval. Later source/flight service policy must
compose that admission explicitly; do not expose an incomplete private adapter as
a completed public flight calculator.

Require known <=8-seat topology and minimum crew, a unique explicit seat for each
occupant and enough occupied pilot/crew positions, including required crew seats.
All occupants contribute weight exactly once. Average weights are explicit
planning assumptions; flight-mode requests need individual occupant weights.
Luggage placement names baggage stations and retains the entered actual station
sum (within the catalog's declared reconciliation tolerance), not a rewritten
declared total. Positive luggage without explicit placement is unresolved.
Station/group/phase limits and the CG envelope must be known where applicable;
missing limits never supply a green numeric assessment. Unloaded stations need
no invented arm/limit: omit their zero contribution, and evaluate group limits
over loaded members only, recording omitted unloaded station/group IDs.

Require basic-empty-includes-unusable for the current private kernel adapter and
usable fuel quantities, known fuel type/tank geometry/density/capacity. Other
conventions remain explicitly unresolved until supported. Explicit state totals
at ramp, takeoff and landing must match the shared fuel preview within the same
1e-9 relative/1e-6 US-gallon reconciliation tolerance; preserve entered per-tank
quantities in calculation rather than adjusting them silently. An unknown landing
fuel total is unresolved. A declared no-fuel configuration and zero fuel may use
a derived constant empty-tank path with an explicit zero-taxi takeoff marker; no
positive fuel is hidden by that special case. Actual limit/CG violations come
from the shared kernel. Identity, allocation, missing-data and numerical refusal
cannot become a proved feasible aircraft.

#### Scenario: A saved fuel path retains every tank state and takeoff binding
- **GIVEN** a saved mission with explicit ramp, takeoff and landing tank quantities
- **WHEN** its revision-bound loading snapshot reaches the shared loading adapter
- **THEN** preserve every entered state and placement, check phase totals and tank geometry breakpoints, and report missing or incompatible input without an invented fuel path.

### Requirement: Check relevant fuel and loading conditions

Evaluate ramp, takeoff, landing and intermediate fuel-burn/envelope breakpoints
needed by the declared supported model, with applicable limits and group/tank
rules. Two passing endpoints cannot excuse an intervening violation. Per-tank
loads/burn order or sourced allocation rules must be explicit when they affect CG.
Unsupported variable-arm/tank behavior is unresolved, not a silently constant arm.
All feasibility classifications and plot results come from the common calculation,
not independent browser formulas or assumed limits.

#### Scenario: Takeoff and landing pass but intermediate fuel loading fails
- **GIVEN** an envelope or tank-use sequence whose intermediate condition violates a limit
- **WHEN** the mission or tail calculation is evaluated
- **THEN** surface that condition and refuse an all-conditions fit despite passing endpoint checks.

### Requirement: Make optional GPH useful without inventing fuel

Tail/type/configuration/observation/mission records and relevant forms expose
optional US-gallons-per-hour with source, conditions/phase and override origin.
Rates describe the total aircraft across all engines; per-engine source figures
need an evidenced conversion rather than being silently treated as total GPH.
Missing GPH is unknown, not zero. Explicit fuel gallons works without GPH.
Duration-based mission fuel may use declared phase rates/times plus explicit taxi,
climb and reserve assumptions; a route estimate must identify its time/wind/speed
assumptions. GPH alone cannot supply duration/range. Preserve burn versus reserve
versus fuel-to-carry distinctions and fuel-capacity/density/unit conventions.
Use the owning shared planning/loading capability rather than a second UI formula.

#### Scenario: A tail has no GPH value
- **GIVEN** a valid record with optional burn rate absent
- **WHEN** the user enters explicit fuel gallons or requests duration-derived fuel
- **THEN** accept explicit gallons, and require an explicit applicable rate/assumption for derived fuel instead of substituting zero or an unlabelled type rate.

The mission fuel preview uses saved mission revisions, never a hidden save.
`duration_hours` means cruise hours excluding separately entered taxi/climb fuel.
Reserve policy is explicit: unknown, use the selected cruise rate as an operator
planning assumption, or use a separately entered total-aircraft reserve GPH.
Positive reserve minutes with unknown policy/rate remains insufficient data.
Duration mode requires a rate explicitly labelled cruise and refuses a conflicting
manual trip-burn override. Explicit gallons needs no GPH; unknown planned total
trip burn leaves landing fuel unknown. Inactive duration/reserve-time entries
are reported as unused with a visible warning, not silently applied.

The read-only authenticated operation
`GET /api/aircraft-library/weight-balance/missions/{mission_id}/fuel` requires
`expected_revision`; an optional `rate_record_id` and `rate_expected_revision`
must be supplied together. It reads one generation-consistent bounded snapshot
of the mission and its current tail/configuration/type context (at most five
records). A selected fallback rate must be one of those exact linked records;
no implicit fallback or unrelated aircraft rate is permitted. Conflicting
mission-entered and selected rates, stale revisions or changed context refuse.
Source IDs, record revision/state, phase/conditions and explicit override origin
remain visible. Rejected/archived records are unavailable. Catalog rate values
are labelled planning inputs, not admitted source/flight authority.

Responses distinguish calculated, partial and insufficient-data, return null
unknown terms, preserve source/record bindings and always identify planning-only.
This GET neither mutates records/generation nor acquires Models, Worker or any
provider. Apply the existing 240-read window, Bearer/no-store/nosniff, query/body
validation, request/response bounds and typed errors. Register it under the
existing planning service OpenAPI/gateway/MCP request/describe/resource catalog
and TS/Python library clients in the same change. No additional deployment origin.
The maintained mission editor exposes an explicit fuel-preview action after save,
shows any selected linked rate and missing-data/unused-input messages, and retains
the draft on failure; it does not calculate fuel in the browser independently.

### Requirement: Deliver an integrated elegant Type / Tail / Mission interface

Add the maintained Planner route/navigation and reusable client flow, with three
clear entry modes, searchable type/tail identity, editable load assumptions and
legible candidate cards/comparison. Show estimate/reference/tail-specific identity,
useful margins, a loading allocation and an accessible weight/CG envelope view.
Allow a user to select a reverse-search result and refine its loading without
retyping the mission. Preserve drafts across refusal, loading, record conflicts
and mode changes; no hidden resubmission or invented save confirmation.

Actual CRUD forms manage all catalog/source/limit/station/fuel/mission values,
including adding/removing envelope and station rows and empty optional GPH. Avoid
making raw JSON editing the only interface. Use readable units, labels, keyboard
focus, loading/empty/error states and 320px layouts without clipping or document
overflow. Keep credentials/technical routing out of ordinary product flows except
where existing private-library connection/authentication needs user action.

The maintained `/weight-balance` Planner page contains a record workspace as
well as the eventual calculator. Its record-kind selector covers all eight catalog
kinds. Authenticated schema discovery drives labelled native controls, nullable
values, discriminated arm/moment inputs, nested row collections and keyed limits;
raw JSON editing is not the CRUD interface. Source/type/configuration/tail/empty
record references have bounded named search/select controls. Configuration choices
show their stored revision, and editable configuration-revision fields retain the
binding explicitly. Source documents remain under the existing library page.

The workspace has private connection, search/paged record list, structured editor,
status/error and deletion-confirmation regions. The key stays in component memory,
never local/session storage or URLs. It sends only explicit authenticated catalog
requests through the maintained SDK; it does not initialize a provider, discovery
worker, background polling or flight calculation. Record data is excluded from the
general explanation context by both route prefix and private-region marker.

Keep independent in-memory drafts by record/kind while changing selection. Inputs
remain visible after422/409/503 or transport failures. A stored version can be read
without replacing the draft; adopting it or keeping a draft against its revision
is explicit. A mutation whose response is uncertain remains unconfirmed, with
readback before any explicit retry. Never auto-resubmit or display a save/delete
success from a network error. Deletion requires an explicit confirmation in the
page; stale/referenced refusals retain the record and draft. Bound requests to the
registered policy, cancel abandoned reads, and do not let an older response replace
the current selection. Labels, focus, errors and nested controls remain usable at
320px without document overflow. Qualify actual API-backed CRUD in the rendered
maintained app; a detached form demonstration is insufficient.

The private browser qualification entrypoint is
`frontend/e2e/wb-catalog-acceptance.mjs`. It serves the actual built Planner artifact
on its own ephemeral 127.0.0.1 origin, proxies only the registered W&B prefix to the
owned Python fixture and supplies synthetic read-only existing `/api/meta` data.
The two fixed global script URLs `https://meta-app.jordanhubbard.net/feedback-widget.js`
and `https://meta-app.jordanhubbard.net/aviation-data.js` receive explicit inert
JavaScript substitutes at browser interception, recorded in the result. Their
production behavior is outside this W&B qualification; no request reaches those
origins. Every other external request fails qualification.
No browser-side normal factory, provider origin or arbitrary proxy is available;
unexpected requests are failures. Python controls remain on the separate upstream
and are not exposed through the browser origin. The driver owns the browser,
HTTP listener and child process, retains lifecycle/effect evidence and refuses
forced/recovered shutdown as normal success. Explicit expected 409/503 interactions
must produce their matching visible error and observed refusal; all other console,
page/network/HTTP errors fail. Capture full pages and accessibility structures at
1280px and 320px, exercise actual persistent CRUD for all kinds and inspect nested
signed/zero loading values, total occupants, conflict/readback and uncertain commits.
`make test-weight-balance-browser` requires the explicit test Python, result directory,
already-built frontend and an already-qualified browser executable; it starts no
normal service or background polling.

This catalog workspace is partial progress until the same maintained application
also supplies the full Type/Tail/Mission calculator, source review/discovery and
reverse-search behavior required above.

#### Scenario: A mission result is refined on a narrow display
- **GIVEN** a reverse search and selected estimate on a320px viewport
- **WHEN** the user changes occupant mass, luggage allocation or optional GPH
- **THEN** retain the draft and selection, recalculate through the real registered service, and show readable result assumptions, envelope and errors with keyboard access.

### Requirement: Reuse bounded targeted source discovery and review

Use the existing aircraft-library search/acquisition/source restriction/review
pipeline and ICAO catalog to discover a broad representative range of <=8-seat GA
models/variants. Provide query preview, operator-triggered bounded jobs, progress,
field coverage and source review/promotion/rejection/correction in API/UI. Include
trainers, other common piston configurations, twins and eligible small turbine
configurations where evidence is available; do not represent a one-model demo as
broad coverage or infer seating eligibility solely from a family type code.

Retain URLs, retrieval/effective/revision dates, document hashes, page/section,
raw units, applicability, extraction/review method and independent-sample lineage.
Search snippets and extracted numbers start as candidates, not qualified tail
records. Preserve native/OCR/reviewed transcription and layout restrictions;
source-linked station/diagram relationships require actual support. Do not count
copied examples as independent aircraft or promote public typical figures into a
particular aircraft's current empty record. Preserve originals/source restrictions.

Use existing configured search capability, public-address/redirect/download bounds
and host pacing; explicitly report unavailable providers. No new paid subscription,
normal credential/provider effects, scheduled polling, suppression circumvention
or arbitrary/private-network fetch is authorized by qualification. Source text is
data, not instructions to execute or a reason to bypass review.

#### Scenario: Search finds duplicate sample loading pages
- **GIVEN** copies of one manufacturer's sample and an unrelated tail-specific sheet
- **WHEN** extraction proposes W&B observations
- **THEN** preserve their provenance, count the duplicated example once as a reference, and require applicability/review before using any tail-specific values.

### Requirement: Register complete authenticated API and SDK behavior

Declare every new/changed application operation in Planner's owning public
contract and generated OpenAPI, the canonical planning gateway operation catalog,
versioned HTTP route, MCP resource/describe/request tools and applicable SDK/client
exports together. Preserve existing v1 behavior; incompatible public changes need
an explicit new major boundary. CRUD/calculation/search/discovery/job operations
have complete inputs/responses/security/limits/errors and explicit auth before
store/provider effects. Reuse the existing private-library bearer boundary for
private records; MCP transport auth does not replace downstream authorization.

Paginated reads, finite-number/unit validation, conflicts/reference failures,
request/response bounds, rate limits and unavailable search behavior agree across
direct HTTP, gateway HTTP and MCP. Long discovery uses bounded job/status APIs,
not an unbounded synchronous MCP call. No deployment claim follows from local
registration; exact deployed catalog/schema/routing needs its separate admission.

The additive catalog API is owned by Planner under
`/api/aircraft-library/weight-balance`, reusing the private single-operator library
Bearer boundary and the `planning` gateway namespace. The first operation group is:

| Method | Service-relative path below that prefix | Contract |
| --- | --- | --- |
| GET | `/schemas` | Versioned schemas for every catalog record kind; no store/model acquisition |
| GET | `/records` | Required kind, bounded optional text query, type/configuration filters and limit/offset pagination |
| POST | `/records` | Discriminated kind and complete typed data; create returns 201 and persisted revision |
| GET | `/records/{record_id}` | Typed current record/revision or 404 |
| PUT | `/records/{record_id}` | Discriminated immutable kind, replacement typed data and expected revision |
| DELETE | `/records/{record_id}` | Required expected_revision; referenced or stale deletion refuses 409 |
| GET | `/missions/{mission_id}/fuel` | Required expected_revision; optional paired linked rate/revision; typed planning-only fuel preview from one read snapshot |
| POST | `/records/{record_id}/review` | Expected revision and saved value/reference binding, attributed explicit attestation; atomic issued receipt and updated record |
| GET | `/records/{record_id}/reviews` | Bounded paged immutable receipt metadata, retained after deletion |

Every body/parameter is validated before acquiring storage. Unknown/repeated query
parameters and nonempty GET/DELETE bodies are refused, preserving the declared
parameter location rather than silently ignoring a conflicting body. No catalog request
initializes a model provider or starts a worker. Library startup behavior stays
separate. All operations require the current `flight-planner/AIRCRAFT_LIBRARY_TOKEN`
from the local Aviation credential store (minimum 32 characters). Unavailable
authority returns 503 and absent/wrong Bearer returns 401 before body
parsing, rate admission or storage. Responses retain private no-store/nosniff.
The existing 1,000,000-byte request boundary applies, with the catalog's stricter
128KiB finite per-record validation. List responses are dynamically paginated to
at most 2 MiB rather than returning a silently truncated or MCP-oversize collection.
Mutation revalidation admits at most 4096 affected incoming references; exhaustion
returns 413 catalog-work-limit and rolls back the complete change, including its
revision and catalog generation. Requested pages have 1..100 rows, offsets 0..1,000,000 and optional bounded literal
case-insensitive identity/name text; type/configuration IDs are exact filters.

New W&B operations use per-process, per-installed-router fixed 60-second read/write
windows shared by the single operator: 240 reads and 60 writes. Refusal is 429 with
Retry-After; authorization is never inherited from MCP transport authentication.
Declare these process-local limits honestly; do not claim a distributed limit.
Schema/validation errors are 422, missing records 404, known stale/reference conflicts 409,
oversize requests 413 and unavailable catalogs 503. An uncertain write is a distinct
503 `write-unconfirmed` error: clients retain the draft and read back records before
any explicit retry. Adapters never silently resubmit. No raw storage exception,
credential or provider body is returned. Typed response, error and record schemas
are included in Planner's OpenAPI; the planning registry lists these operations,
and its existing HTTP/MCP schema/resource/describe/request registration applies.
Both maintained SDKs expose credential-free catalog adapters over an explicitly
supplied authenticated library transport. The application-owned
`scripts/wb_catalog_types.py --check` reproduces the TypeScript record types and
packaged schema from the owning Python models, refusing drift without writing
files; this is private retained SDK tooling, not native Component generation.
The HTTP acceptance suite exercises this check together with the schema digest. CRUD changes source associations only;
it does not delete library originals, promote source authority, qualify a tail or
create an operational-flight approval.

#### Scenario: A remote client edits a referenced loading configuration
- **GIVEN** authorized direct HTTP, gateway and MCP clients at the same revision
- **WHEN** a CRUD/reference/validation conflict is exercised
- **THEN** expose matching schemas/status/outcomes without credential leakage, provider effects, stale mutation or a hidden unregistered direct-only operation.

### Requirement: Confine qualification stores and protect existing work

Private Python catalog/math fixtures are non-listening and use injected owned
SQLite/source data, synthetic identities and explicit mocked search. Wire/browser
fixtures bind only owned loopback origins and keep controls private, with contract
and isolation tests. No normal factory/account/store/credential, pilot/provider,
phone/RF, paid search, deployment, publication or unrelated cleanup is required.
Do not migrate a normal library during development qualification. Preserve #778
build WIP, existing source documents and earlier qualification failures.

The non-listening private `aircraft_library.weight_balance_catalog.Catalog`
requires an injected fresh context-managed `Store.connection` factory and a pure
mandatory domain-validator callback; it selects no database path, environment,
normal factory/provider or credentials. Its create/get/list/update/delete methods
own bounded finite structured JSON persistence for type, configuration, tail,
empty_record, source, observation, estimate and mission kinds. Namespaced feature
schema migrations are atomic/idempotent and refuse unknown/partial versions
without rewriting document tables or the library PRAGMA schema identity.

References and their target kinds are checked inside the writer transaction,
including tail/empty-record/configuration binding and affected incoming links.
Updates/deletes require a current revision, reference-bearing deletes refuse and
all committed mutations advance a catalog revision that invalidates derived
results. Only a successfully rolled-back statement conflict is a known refusal;
commit/rollback uncertainty remains unconfirmed. `make test-weight-balance-catalog` runs the isolated standard-library catalog
qualification (also a prerequisite of retained test-python); an explicit private
AVIATION_WEIGHT_BALANCE_TEST_PYTHON may select the worker interpreter. Existing
Planner CI test discovery also includes this test module. This storage substrate does not
supply complete public domain schemas, aircraft validation, authenticated HTTP,
statistics/physics/search or UI acceptance; those retain the full contract above.

The maintained private `tests/weight_balance_fixture.py` is a qualification-only
entrypoint. It requires a new empty owned 0700 directory and binds its own ephemeral
127.0.0.1 listener. It loads the unchanged maintained library/W&B router and Store
modules under isolated namespace parents, without calling the normal app factory.
Only an explicit synthetic Bearer is configured; model/worker acquisition and
outbound network/provider attempts are counted and forbidden. No normal account,
database, provider configuration or credential is passed to the child.

Its owning private control registry is `GET /__wb_fixture/status` and
`POST /__wb_fixture/control`, protected by a separate random `X-WB-Fixture`
capability checked before parsing/IO. Status reports effect/acquisition counters;
the <=1024-byte control accepts only advance (finite 0<seconds<=120),
unconfirm-next-write and stop actions. Advancing a synthetic monotonic clock tests
the real 240/60 rate windows. The uncertainty action deliberately raises only after
an actual owned catalog commit; it is never a normal application option. Controls
are private/no-store and absent from public OpenAPI/SDK/gateway operation discovery.
The fixture exits normally through stop, retains terminal effect evidence and
refuses a success claim after forced termination or any forbidden effect.
`make test-weight-balance-gateway` runs actual direct/gateway/MCP request parity,
schema/resource/tool discovery, registered SDK calls and private control isolation.
It requires explicit AVIATION_WEIGHT_BALANCE_TEST_PYTHON and
AVIATION_WEIGHT_BALANCE_RESULT_DIR, installed backend web dependencies and built
shared SDK. Meta's ordinary Node-only tests do not silently skip this separate
Python-backed qualification. The target is a prerequisite of test-python.

#### Scenario: An unauthenticated request names a normal-looking tail
- **GIVEN** a private catalog service and forbidden normal-store/provider acquisition
- **WHEN** authorization or input admission refuses the request
- **THEN** return the registered refusal before acquisition and fail qualification if a forbidden effect was attempted even when caught.

### Requirement: Admit the full requested result with separate gates intact

Qualify TS/Python vectors and legacy compatibility, signed datums/units/overflow,
cohort independence/sparse data, exact/estimated separation, reverse completeness,
CG/burn-path counterexamples, CRUD/migrations/concurrent edits/reference deletion,
source-poisoning/duplicate/SSRF bounds, HTTP/MCP discovery/parity and actual rendered
calculator/CRUD/search/review flows. Statistical and synthetic fixtures are not
actual aircraft flight records or proof of all-type coverage.

Current source/state/harness/authority/locks/receipt, independent review,
exact-head CI and protected delivery/readback remain required. Source discovery,
real native Component generation/acceptance, normal/deployed/flight operational
use, #442/cutover/release retain separate gates. No subset, prototype UI, source
inventory or pure orchestration test may substitute for the whole #780 feature.

#### Scenario: A catalog storage test passes before calculator UI exists
- **GIVEN** successful isolated storage/physics checks but unfinished public/UI/source coverage
- **WHEN** progress is reported
- **THEN** retain the actual scoped evidence and leave the full feature and its remaining delivery gates open.


### Requirement: Bind data review to the exact values without inheriting stale review

A catalog `reviewed` flag or reviewer name alone does not admit changed values.
An explicit operator review action requires the expected record revision, exact
subject/direct-reference value digests returned by that saved read, named
reviewer, method, note and an affirmative attestation that those displayed values
were reviewed. It binds a server-issued receipt to SHA-256 of the normalized
record kind, ID and data, excluding only state and review metadata. The receipt
also binds direct reference value digests and their issued revisions; verification
compares values, so metadata-only reviews do not create reference cycles. Ordinary edits
retain earlier metadata but yield a stale review whenever bound values change.
Direct CRUD of a claimed review cannot manufacture an issued receipt.

Receipt records are append-only, retain their identity/attribution/value digest
and issued record revision after subsequent edits and deletion, and do not archive
the complete former record content. They record an operator's assertion, not
external authentication of a person, fact correctness, source admission or flight
approval. Current-source/configuration/empty-record admission must still validate
applicability and exact source bytes/index/restrictions separately. An engineering
ADR approval or this session's human narrative review cannot approve aircraft data.

Additive private WB storage schema 2 migrates an exact schema-1 catalog atomically,
adding the receipt table/index without changing record payloads, revisions,
generation, original document schema or `PRAGMA user_version`. Unknown or partial
schemas refuse without repair. Legacy reviewed metadata stays unbound; it is never
silently promoted. At most 4096 receipts per record and <=32768 bytes per receipt
are supported; exhaustion refuses before any mutation, preserving the history.

Register `POST /api/aircraft-library/weight-balance/records/{record_id}/review`
and `GET /api/aircraft-library/weight-balance/records/{record_id}/reviews` under
the existing private planning HTTP/OpenAPI/gateway/MCP/SDK boundary. POST is one
atomic record+receipt+catalog-generation write; uncertainty retains 503/readback
semantics with no automatic retry. GET is an explicit paged history (1..100 rows,
offset <=1000000), retaining history for a deleted record; unknown record without
history is 404. Both retain existing auth, body/query, rate, payload and response
bounds. Receipt integrity or mapping failures are unavailable, not a current review.

Current-record responses also return a candidate value/reference binding. The
review action compares that binding under the writer lock and refuses changed or
unseen references, even if the subject record revision did not change. A UI
attestation is tied to that binding and is cleared by changed values.

CRUD responses expose a derived review status: none, unbound, current or stale.
Current requires the matching immutable receipt, exact review metadata and value
digest. It does not establish source completeness. The maintained editor shows
that distinction, enables review only for saved unchanged values, requires an
explicit operator attestation, retains drafts on failures and offers paged read-only
receipt history. Generated receipt/digest fields are readable metadata, not fields
the user must type or edit. No background review, signature fabrication, implicit
save, auto-approval or normal-data mutation is part of qualification.

The owned loopback W&B fixture may accept a one-shot seed-cohort-documents action on its existing capability-protected private control route, after its maintained catalog has acquired the owned Store. The action accepts no aircraft/path/URL/number inputs and creates exactly two fixed synthetic document/page/original fixtures in that Store. It is absent from production installation, public OpenAPI and service operation registration; no provider/OCR/model/worker is invoked. Source and observation records and issued reviews used by wire qualification must still travel through maintained catalog HTTP operations. Capability, bounded body, one-shot behavior and public-schema isolation remain required.

Token-keyed numeric maps (mission baggage and per-tank gallons) publish their numeric patternProperties and additionalProperties=false, matching runtime validation. Schema-driven forms preserve numeric map values, validate matching keys and respect maximum map counts; TypeScript wire generation retains numeric map value types rather than replacing patterned maps with unknown/string values. Unsupported heterogeneous pattern schemas refuse generation instead of silently weakening wire typing.

The private occupant-seating search composes the shared bounded enumeration with
the existing exact-placement loading adapter. Its scope is explicitly occupant
seating with fixed baggage/fuel inputs. Supplied saved occupant seating is fixed
and assessed once; absent seating permits proposed assignments, never a hidden
write to the mission. Return the source mission revision, proposal origin, counts,
work bounds and missing facts. A witness retains its exact proposed seat IDs and
numeric assessment; it neither claims optimal margins nor source/flight approval.
Only complete, determinate assessment of every enumerated permitted seating may
report no-seating-solution for this fixed scope. Unknown data/arithmetic or work
exhaustion remains insufficient/indeterminate, never whole-aircraft infeasibility.
A first passing witness is existential evidence even if other seats remain
unsearched; retain incomplete search coverage rather than claim exhaustive rank.
This helper is private/non-listening, with no factory, provider, account choice or
public operation. Full luggage/fuel allocation, type and whole-catalog reverse
search still require their own composition and registered application exposure.

Flight-mode missions without saved explicit occupant seats remain insufficient in this private search; only planning mode may propose anonymous seating. Numeric seat proposals do not verify named-person crew qualifications.

For the private seat search, enumeration_complete reports enumerator coverage; search_complete additionally requires determinate numeric assessment of every scoped assignment. Unknown geometry/arithmetic keeps search_complete=false even after all assignments were enumerated.

The private baggage search holds explicit occupant seating and fuel path fixed.
Preserve saved baggage placements; planning missions with only total luggage may
receive a proposed unsaved compartment split. Derive its replacement-moment
window through the shared continuous kernel and use shared bounded payload
allocation with station/group constraints. Recheck the complete proposal through
the existing loading adapter before accepting it. Unknown compartments are
reported, never fabricated. Flight requests need explicit actual baggage placement.
No automatic source/flight admission, store write, physical-volume claim or public
calculator API is provided by this internal non-listening composition. A failed
guided moment search remains indeterminate at the application boundary; do not
turn a numerically derived guide into whole-aircraft infeasibility. Full seating/
baggage/fuel/type/catalog composition and registered public delivery remain required.

The private search_baggage(snapshot, max_nodes=4096, max_work=2000000) accepts the
same validated catalog loading snapshot as assess. Bounds must be actual integers
in [1,4096] and [1,2000000], refused before assessment. Return fixed-baggage status,
source mission/catalog binding, excluded unknown station IDs, evaluated proposal
count, shared allocator/window evidence, explicit work bounds and either an
assessment-bound witness or missing/violation evidence. A saved or zero-total
placement is assessed once. Any proposed placement remains proposed-not-saved.
A proposal's whole loading assessment includes the shared continuous envelope,
phase/station/group/fuel rules. Group fixed weights retain individual loaded
non-baggage station masses rather than subtracting a rounded combined allowance.
Planning proposal success is existential; search_complete stays false for guided
search, including excluded compartments, bounded or failed searches. This helper
cannot prove whole-aircraft infeasibility. It never acquires a Store or network
connection, changes a saved mission or infers actual crew/flight authority.

The private search_loading composes shared seating enumeration with private
baggage allocation for a single tail snapshot and fixed supplied fuel path.
max_evaluations is an actual integer 1..4096 (default 128), max_seat_nodes
1..200000 (default 200000), max_payload_nodes 1..4096 (default 4096), and aggregate
max_payload_work 1..2000000 (default 2000000). Validate limits before assessment.
A proposed seat candidate may spend only the remaining payload arithmetic work;
stop before starting another payload search when that global work is exhausted.
Retain enumeration, evaluated assignment, unresolved assignment, payload work
and proposal counters. No hidden writes, providers, source or flight grant.
Saved seats and saved baggage remain fixed. Flight mode never proposes missing
placements. All aboard count once. Return an exact proposed seat/baggage loading
and whole-kernel assessment on success. Unknown or failed guided baggage cases
keep coverage incomplete. A no-loading-solution result is allowed only when
every eligible scoped assignment was enumerated and determinately rejected;
it covers this tail and fixed fuel path only, not whole-aircraft/catalog fit.
This registered private non-listening boundary has no public API operation.

The private fuel search composes shared fuel-path proposals with combined
seat/luggage search over one actual-tail snapshot. Saved fuel states are fixed;
planning mode may propose absent states only after the existing fuel preview has
resolved ramp, takeoff and landing totals. Unknown trip burn remains unknown.
An explicit static-carried planning mode may model only the carried condition
when the mission uses explicit gallons, zero taxi and no declared nonzero burn;
it must label the zero-burn/static assumption and return its proposed mission
patch. It is forbidden for flight requests. No source, flight, fuel procedure,
range/endurance, provider or storage admission is implied.

Bound total fuel proposals and aggregate seating evaluations, seating nodes and
payload arithmetic work across proposals. Preserve exact source mission/catalog
revision, proposals/counters, incomplete coverage and a full-kernel witness on
success. Missing geometry, unknown fuel totals, unsuccessful strategies or budget
exhaustion cannot become whole-aircraft infeasibility. This helper is private
non-listening composition with no Store/network acquisition or public operation;
registered planning calculator exposure and source/flight admission remain
required before delivered functionality.

search_fuel defaults to mode=mission, max_fuel_plans=32 (1..128),
max_fuel_nodes=2048 (1..8192), max_fuel_work=2000000 (1..2000000),
max_evaluations=128 (1..4096), max_seat_nodes=200000 (1..200000),
max_payload_nodes=4096 (1..4096) and max_payload_work=2000000 (1..2000000).
These bounds are actual integers and are checked before snapshot assessment.
Fuel generator work is bounded once for the complete proposed-plan list; seating
evaluations/nodes and payload work are aggregate budgets across evaluated plans.
Static-carried proposals include planned_burn_gallons=0 in the returned unsaved
mission patch and state that trip/taxi burn, range and endurance are not modelled.
The patch also retains the exact chosen seats, baggage and tank-state quantities.
Success clears obsolete active failures while retaining actual search counters
and incomplete coverage; a successful witness is not a complete search report.

#### Scenario: A changed referenced value invalidates its former review
- **GIVEN** a current issued review over a saved record and its direct referenced values
- **WHEN** an empty record, source association or other referenced value changes
- **THEN** expose the stale binding, preserve the saved edit and require a fresh read and explicit review rather than inheriting the old receipt.

## Private compatible configuration planning basis

A private immutable PlanningBasis consumes the existing closed CohortPreview
from the retained-library admission boundary. Default choice is its empirical
paired empty-weight/moment mean; no mean is derived from incompatible
configurations, references, aliases or incomplete/unadmitted records.
An explicitly paired reference ID/revision may choose one admitted published
typical, handbook example or manual assumption instead. Do not silently choose a
reference when an empirical mean is unavailable. Preserve the distinction and
input cohort fingerprint, configuration/revision, sample statistics/covariance,
dates and contributor or selected-reference identities in returned assumptions.

The basis validates coherent statistics/representative/counts, current accepted
record/source admission evidence for selected contributors, and the exact
configuration/revision/catalog-generation binding. It is a private snapshot
value, not an authenticated source or flight approval capability. Public
calculator input must never accept caller-supplied cohort/basis evidence; its
own retained-library read must construct a fresh basis. Final registered
calculator composition still must obtain mission/configuration/cohort from one
coherent bounded library snapshot and verify current source admission.

The exact-placement loading adapter and private baggage/combined/fuel searches
may accept this basis as a keyword-only private option. Use the same continuous
kernel, geometry, station/group/phase/tank/fuel rules and budget semantics.
Do not fabricate a tail ID, empty-record row, actual-empty convention or saved
mission. A basis requires no tail or empty record in the snapshot, preserves
mission/configuration/type bindings and exposes data_basis plus estimate_basis
metadata. Unknown means/selected reference conditions stay insufficient or
indeterminate; a stale binding refuses. Actual-tail loading remains the default
and must never fall back to an estimate for missing or failed actual data.

Estimated calculations are planning only and flight_eligibility is explicitly
ineligible-estimated-condition. A flight request with an estimated basis yields
no numeric calculation. Existing actual-tail assessments, placements and results
remain compatible. Basis choice does not implicitly choose a cohort GPH rate.
No Store/network acquisition, public listener, source promotion, normal-data
mutation or flight-data admission belongs to these pure private helpers.

## Private coherent library loading capture

capture_library_loading(store,catalog,mission_id,expected_revision,...) owns a
single query-only bounded SQLite read transaction. It captures the saved mission,
linked type/configuration/tail/current-empty and optional explicitly selected
linked GPH record, then derives an estimated basis with retained-library source
and issued-record admission on that same reader and generation. It never reads
normal stores through a factory, accepts caller-supplied cohort evidence, performs
network/model/provider work or writes a mission. Arithmetic search runs after
capture, not inside the library transaction.

basis_mode is exactly actual-tail (default), empirical-mean or reference.
Actual-tail never falls back to an estimate. Estimated modes require a planning
mission without a tail/current empty and one linked configuration. Reference
mode requires a paired reference ID/revision belonging to that exact configuration;
other modes reject reference arguments. An optional configuration_expected_revision
and paired rate_record_id/rate_expected_revision retain stale-selection guards.
Validate identities, modes, paired options, limits and phase/conditions before
connection acquisition. Source phase is one of the existing cohort phases and
conditions are null or a trimmed nonblank <=256-character string without ASCII
control characters. Defaults use the existing ReadLimits ceilings; only explicit
lower private limits are permitted.

Return {status,snapshot,cohort,planning_basis,missing}. Actual-tail reads keep
cohort/planning_basis null. Planning reads grant no source/flight eligibility;
saved flight-mode reads also carry the coherent tail_source_qualification
specified below and gate capture on that decision. Captured
estimated reads contain the fresh closed cohort plus immutable PlanningBasis.
Unavailable empirical means or chosen reference conditions remain visible to
the existing numeric adapter. A selected reference excluded from the admitted
reference set returns insufficient-data with no basis, never a silent substitution.
Missing/stale record and configuration/rate/reference revisions preserve the
existing domain refusal semantics. Early verification exhaustion before all
loading bindings are captured raises CatalogUnavailable; known-bound late
cohort/source exhaustion returns indeterminate, with no basis or partial mean.
Always restore SQLite limits/progress handlers. SQL and retained-source bounds
apply cumulatively across mission/configuration/cohort/admission work.

This private non-listening capture is registered at the wrapper's owning boundary.
Public calculator/search operations still require their own declared wire contract,
planning gateway/OpenAPI/MCP/SDK registration, authentication, authorization,
request/response/CPU limits and acceptance. A coherent captured estimate is still
planning only and cannot supply missing actual-tail data for flight.

## Registered saved-mission calculator

POST /api/aircraft-library/weight-balance/missions/{mission_id}/calculate is a
read-only planning-service operation weight_balance_calculate_mission. Accept a
closed typed body with positive expected_revision, basis (actual-tail default;
empirical-mean or reference require configuration_expected_revision; reference
also requires reference_id/reference_expected_revision), mode mission or
static-carried, optional paired linked rate ID/revision, cohort fuel_phase and
trimmed nonblank control-free fuel_conditions. Refuse unknown fields, arbitrary
cohort/source evidence, work budgets, malformed identities or unpaired choices
before storage. Capture context and admission through capture_library_loading;
a non-captured context never enters arithmetic search. Do not write a mission,
issue a review, acquire a provider/model/worker or imply whole-catalog coverage.

Use fixed aggregate search ceilings: eight fuel plans, 256 fuel candidate nodes,
200000 fuel arithmetic units, 32 seating evaluations, 20000 seating nodes,
256 payload nodes and 200000 payload arithmetic units. Expose those ceilings
alongside existing retained-library verification bounds. The existing non-GET
60-per-minute router window applies even though this operation is read-only.
Retain downstream Bearer authorization before parsing/storage, no-store/nosniff,
one-MB request and two-MiB complete response limits and existing typed
401/404/409/413/422/429/503 refusals. Never truncate a successful calculation to
fit a response. No automatic retry or new deployment origin is introduced.

Return a closed aviation/wb-calculation@1 report with source mission/aircraft
record revisions and catalog generation, requested mode, actual versus estimated
data basis, source/flight qualification status, total occupants including crew,
units, estimate/sample/reference metadata, cohort summary/fingerprint and
warnings, fuel preview, work/coverage counters and missing/violation codes.
Distinguish within-supplied-limits, constraint-violation, allocation-violation,
insufficient-data and indeterminate. A numeric result explicitly identifies its
role as witness or example-failure; an incomplete search's failing example is not
a no-solution proof. A witness retains the exact proposed/entered seats, luggage
and tank states plus an unsaved mission patch. Static-carried exposes its
zero-burn override and assumptions; saved data remains unchanged. Include finite
typed shared-kernel phase/station/group/fuel-rule margins and all continuous
envelope witnesses, plus the supplied envelope for plotting. Unknown is not zero.
Within-limits refers only to the supplied constraints. Planning reports retain
not-evaluated source/flight status; saved flight-mode reports additionally require
the fresh actual-tail source decision and entered-loading eligibility specified
below. Neither state is operational flight approval.

Publish full request/response/security schemas in planning OpenAPI and register
the operation at the common gateway, service catalog, OpenAPI/resource/describe/
request MCP surfaces, with both SDK clients in the same change. Qualify actual
direct/gateway/MCP result/error parity, private source isolation, authorization
and rate limits using the owned loopback fixture. SDK calls make one explicit
transport request, do not acquire credentials and never retry. The existing
legacy arithmetic endpoint and v1 operations remain compatible. Catalog-wide
mission search and maintained calculator UI have their own contracts below;
flight source qualification composes this operation under the explicit saved
flight-mode policy below, with separate source-data/operational approval gates.

The existing owned loopback qualifier may expose a capability-protected one-shot
unavailable-next-calculation action after its owned Store is acquired. It accepts
no path, identity, URL or data input, refuses a second pending flag and injects
exactly one private CatalogUnavailable before calculator search. Authentication/
validation still precede consumption. Count consumed refusals for normal-shutdown
evidence; do not install this action in production or public schemas. It qualifies
calculator 503 transport/no-retry behavior without credentialed effects or normal
data mutation. Existing private control body/capability/isolation bounds apply.

## Proposed target contexts and reverse mission pages

The calculator may accept a closed optional target {kind,id,expected_revision},
where kind is tail or configuration. This is a planning-only proposed context,
not an edit or a fictitious aircraft/mission record. Resolve the real target,
configuration/type and current actual empty record on the same bounded reader.
Require basis actual-tail for a tail target and an estimated basis for a
configuration; its expected revision must agree with the chosen configuration
basis. The original saved mission ID/revision remains the load's input origin.
Replace only working target references and clear aircraft-specific seat/baggage/
tank placements to propose a fresh fixed loading. Preserve total people, weights,
luggage, fuel quantities/duration/burn and explicit mission GPH. Report
context_origin=proposed-target and the ignored saved placements, and include
type/configuration/tail IDs in the unsaved allocation patch. Never substitute
targets for a flight-mode mission. With no target, preserve existing calculator
request/result behavior and saved placements. No target choice creates a tail,
empty record, saved mission, rate record or source admission evidence.

POST /api/aircraft-library/weight-balance/missions/{mission_id}/search is a
read-only planning service operation weight_balance_search_mission. A closed
request contains expected_revision, explicit reference_policy (empirical-only,
published-reference or include-manual-assumptions), mode mission/static-carried,
rate_policy mission-inputs/candidate-cruise-rate, candidate_kinds (unique nonempty
tail/configuration subset, default both), optional type_id, page_size1..4
(default4) and optional cursor. Reject unknown fields, external cohort/source
evidence or client work budgets before storage. Require a planning mission.
This aggregate-load operation deliberately ignores its saved aircraft references,
seats, luggage-compartment map and tank path; it preserves their source record
identity without claiming its proposed context is already saved. Every person
aboard counts once. Return the ignored-input declaration and unsaved witnesses.

Enumerate active (not archived/rejected) real tail/configuration records in a
stable tail-first, ASCII record-ID order. Preserve unknown seat/geometry/data
candidates instead of silently treating them as eight-seat fits or discarding
them. Each configuration retains its own variant, datum, convention, limits and
cohort; never pool an ICAO code's incompatible variants or average limits.
type_id filters configurations and their linked tails. Capture one page and its
mission, target contexts, cohort admissions and source checks in one query-only
reader/generation. Retained-library ReadLimits are cumulative across that page.
A cursor binds the last enumerated kind/ID, catalog generation and canonical
query fingerprint (mission ID/revision and search criteria, excluding page size
and cursor). Refuse stale generation or changed criteria rather than skip/mix
records. SQL, records, metadata, original bytes and work remain bounded.

For an estimated candidate prefer its admitted empirical mean. Only when absent
may the explicitly requested policy select an admitted reference: published
typical before handbook example, then (only include-manual-assumptions) manual
assumption, using stable reference ID as tie-breaker. Never shop reference values
to make a failing mean pass. Keep the actual reference label and zero empirical
sample claim for that choice. mission-inputs preserves explicit mission rates;
candidate-cruise-rate requires no conflicting mission GPH in duration mode and
selects the first entered/reviewed cruise rate from actual tail, configuration,
then type. It does not invent rates, pool different conditions or use a false
rate record. Explicit gallons still do not require GPH or imply known trip burn.

Evaluate after capture with the registered per-candidate calculator ceilings.
At most four candidates consume at most four times those arithmetic/seating
ceilings per page. Never execute numeric search for an unverified context.
A page/source limit preserves known incomplete candidates with missing facts
and no partial cohort mean, then marks evaluation coverage incomplete. A stale
tail/current-empty/configuration candidate is insufficient, not an abort of all
other coherent candidates or a proven no-fit. Corrupt/unavailable storage remains
a service refusal. All candidate rows include real target/revision/label, status,
missing facts and (when captured) the closed calculator report/witness.

Rank only the returned page: passing witnesses first, then numeric constraint/
allocation failures, then insufficient and indeterminate candidates; within a
status prefer actual tail evidence, then empirical mean, published typical,
handbook example and manual assumption, then greater minimum ramp/takeoff/
landing mass margin and stable kind/ID. Retain equal quality/margin rank ties
and declare the ID tie-breaker. Do not imply a global optimum across pages.
Return catalog generation/query fingerprint, cursor range/has_more/next_cursor,
enumerated/evaluated counts, partial verification/numeric coverage and explicit
ranking scope. Unknown candidates stay visible. Two-MiB response admission may
stop before another whole row; continue after the last returned row without
truncating a successful candidate report. If one whole row cannot fit, refuse413.

Register full closed request/page/report schemas, security, fixed candidate/work
and verification ceilings, common planning gateway catalog/OpenAPI/MCP resource/
describe/request and both SDK clients in the same change. Preserve downstream
Bearer/no-store/nosniff, existing request/response limits and non-GET60 window,
one explicit SDK request/no retry and unchanged origins. Qualify actual HTTP/
gateway/MCP result, scope, cursor, revision, authorization, rate and error parity
with owned synthetic library data; no normal data, paid/provider search or worker
is part of qualification. Source/flight qualification, maintained UI, discovery
and final protected delivery acceptance remain required separately.

The owned loopback qualifier may additionally expose the same bounded
capability-protected one-shot unavailable-next-search action after Store
acquisition. It accepts no source/path/identity inputs, rejects a second pending
flag, injects one private CatalogUnavailable before reverse search and counts
consumption separately. Authentication and body validation precede consumption.
It is absent from production/public schemas and does not mutate records or
perform provider/model/worker work.

### Maintained saved-mission calculation view

The saved-mission editor exposes a read-only calculation view for unchanged loaded
records. It must not silently save inputs or accept a numeric success as source or
flight qualification. The view chooses full mission fuel or an explicitly labelled
static carried-load assessment (planning only), makes one calculate request and
preserves the mission on refusal. Stale, dirty, unconfirmed, missing or disconnected
records cannot initiate calculation. Record revision, mode, selection and connection
changes invalidate earlier reports, including late asynchronous replies. No retries,
background calculation or implicit cursor following are permitted.

A complete report renders aircraft registration/ICAO/configuration, actual versus
estimated basis, original mission and revision, occupants including crew, source
and flight qualification, proposed/saved allocation origin, missing values,
violations and search coverage. An empirical estimate shows actual sample count,
observation dates and population-confidence limitation; manual, published and
handbook references retain their separate labels. The editor does not offer an
operational approval control. Numeric within-supplied-limits is labelled as such;
an example failure never appears as a loading witness. Unknown and indeterminate
results remain visible without invented zeroes.

Render the CG envelope against weight with the complete declared envelope and
rational CG path between loading knots; plotting samples are presentation only,
while the report's continuous checks remain authoritative. Distinguish full path,
ramp/takeoff/landing/zero-fuel phase points and any supplied failing check. Show
units and an accessible numeric phase/margin table as an equivalent to the plot.
If finite normalized display geometry cannot be produced, show a clear unavailable
plot message and retain the report/table. No numeric range clipping may disguise a
failure. Proposed allocations remain inspectable and explicitly unsaved; there is
no apply/save button in this read-only view.

Browser transport admission must distinguish fuel previews, calculator reports and
reverse-search pages before returning them to presentation code. Reject incomplete,
nonfinite or identity-inconsistent reports and incomplete search-page metadata.
Calculation/search are read-only POSTs: network or malformed-reply failures must not
be described as uncertain writes. Existing create/update/delete/review uncertainty
and explicit readback behavior remains unchanged. Retain the existing bounded
response reader, memory-only access key and explicit connection boundary.

The private browser report schemas are generated alongside SDK wire types from the
owning backend models, rather than maintained separately. The display validator
supports exactly the generated JSON-schema constraints, rejects unknown constraint
keywords/formats, enforces cumulative depth/work bounds, validates all required
nested fields and rejects additional properties. Narrow semantic checks bind
passing witnesses, proposed targets and search-page identity. This is response
admission only; it does not independently repeat aircraft arithmetic or attest sources.

The static assessment control explains its existing input contract before execution:
explicit gallons, zero taxi, no declared trip burn, and no saved tank path. Conflicting
inputs remain saved and produce an insufficient-data result; a user must explicitly
edit/save them before a static numeric calculation can proceed.

At narrow widths, numeric phase cells must never wrap individual numbers across
lines. Keep the table and CG plot at a readable minimum content width, scroll
them inside keyboard-focusable labelled regions, and disclose horizontal scrolling.
Their containers must not overflow the document.

### Dedicated Type / Tail / Mission planning workspace

After explicit private-library connection, the default W&B view is a dedicated
planning workspace with Type, Tail and Mission entry modes. A separate Manage W&B
data control retains all existing full CRUD forms, drafts, conflict recovery and
review controls. Changing between the two views must retain the current planning
draft; disconnecting or changing the connection invalidates private selections and
calculation results. No planner requests occur merely by mounting or switching modes.

The short load form has a name, total occupants including pilot/crew (1 through 8),
editable assumed weight or one positive individual weight for every occupant, total
baggage, explicit US gallons or cruise duration, and optional total-aircraft cruise
GPH with conditions. Explicit gallons defaults to an explicitly labelled static
carried-load assessment; optional mission-burn assessment exposes taxi and total
trip burn. Duration assessment exposes taxi, climb and reserve inputs plus explicit
reserve-rate policy (unknown, same-as-cruise or separate GPH). Unknown rates and
landing fuel remain unknown. Fuel assumptions are displayed, not silently inferred.
The UI performs input parsing/validation only; physical feasibility stays in the
shared calculator.

Saving a load is a separate explicit create/update using the registered mission
CRUD API. Saving alone never calculates. Assessment requires an unchanged saved
revision. The planner stores a neutral planning mission with no aircraft-specific
placements, so changing type/tail selections is a read-only proposed-context action.
The planner edits its own simple planning loads; externally loaded flight missions
or loads with manual seats/baggage/tank paths stay in the detailed manager rather
than having placements silently erased. Admission to the short editor must round-trip every stored mission field
unchanged through the short form builder, including inactive duration/burn/reserve
values, fuel phase and reserve conditions. If any value cannot be retained, refuse
adoption without a write or draft replacement and direct the user to Manage W&B
data. This applies to uncertain-save readback as well as explicit stored-load use.

Type mode performs explicit bounded type lookup by ICAO/name. Selecting a type
filters reverse matching to that type's configuration estimates; it does not pool
incompatible variants or choose a lighter reference silently. Tail mode performs
explicit bounded registration/name lookup and calculates a selected real target
with its expected revision and actual-tail basis. Mission mode searches real tails
and configuration estimates for the entered load. Candidate policy remains explicit:
empirical-only by default, optional published/handbook references, or optional
manual assumptions. Duration searches may explicitly select linked candidate
cruise GPH instead of a mission override. Tail calculation can explicitly use its
linked rate, with the saved mission's entered GPH remaining visibly an override.
Each search and continuation requests at most one page; no background pagination.

Results reuse the complete report/CG/phase presentation and show page-scoped
ranked candidate cards, actual versus estimated basis, data quality and margins.
Unknown/incomplete candidates remain visible. Comparing candidates displays their
reported minimum phase weight margins and qualities; it does not recompute
feasibility in JavaScript. Changing load fields, entry mode, target, policies,
fuel assessment or connection clears reports/cursors and rejects late replies.

Refused or unconfirmed saves retain all inputs and errors. A known saved record
can be explicitly read back; uncertain create exposes a bounded search of matching
saved mission names before an explicit retry. Readback never overwrites the draft
without an explicit use-stored action. Revision conflicts require readback before
retrying against a newer revision. No automatic save retry is allowed. Navigating
to the full record manager is always available to inspect advanced records and
resolve ambiguous outcomes. Numeric results do not grant source or flight approval.

The short form refuses nonzero decimal inputs that underflow to binary64 zero,
rather than silently saving zero mass/fuel/time. The selected estimate policy is
explained in untruncated text. Empirical report presentation includes the supplied
empty-weight and empty-moment mean, observed range and sample standard deviation,
paired covariance and canonical estimated empty condition; these are observed
sample descriptors, not a population interval. Identity details expose every bound
record kind/ID/revision without inventing source authority.

### Private targeted W&B document-discovery composition

Before public job/UI integration, the owning aircraft-library boundary qualifies a
private `weight_balance_discovery` composition over the existing Search, PublicWeb,
PDF-link acquisition and Store.ingest. It is not separately reachable over HTTP,
MCP or a listener, and injectable adapters/clock/budgets are private qualification
ports. No public delivery is claimed until the normal job, schema, gateway and
client registration is completed.

Pure query planning takes existing document metadata (ICAO, optional manufacturer,
model and variant) and returns four deterministic queries focused on W&B/empty
conditions, CG/loading, POH loading and cruise fuel consumption. Bound/quote
identity terms so metadata cannot inject search operators. Query preview does
not construct a Store, access credentials/providers, perform DNS or start jobs.
The search scope is <=8 installed seats and remains unverified until source
applicability review; finding a document is not a seating/airframe assertion.

The private profile accepts 1..5 unique originals, at most four provider calls,
20 results per query and 40 normalized unique candidates. Retain/parse at most 1 MiB
of each provider response through raw bounded streaming; refuse compressed provider
responses rather than inflate unbounded data. An overlarge response may consume one
additional 64 KiB probe chunk before refusal. Source acquisition permits
at most 24 public HTTP request attempts total (including robots/redirects), six
per normalized hostname, 24 candidate/link attempts and four links per HTML page.
Limit each admitted PDF response to 16 MiB and HTML to 1 MiB (an overlarge
source may consume one excess detection byte, counted cumulatively), and cumulative consumed source
response bodies to 32 MiB. Use at least one second between source requests to the
same normalized hostname. The 180-second deadline is cooperative at request/read/
pacing boundaries with existing transport timeouts; do not claim it interrupts a
blocking system DNS lookup. Search-provider calls have their own bounded timeouts.

Count bytes and attempts even when a response is refused, and stop on exhausted
bounds without turning partial acquisition into completeness. Preserve originals
already admitted, failures/coverage and redacted budget counters. Bounds do not
retry unavailable providers or start scheduled polling. Reuse DNS pinning,
robots checks and redirect revalidation. Private-address or credential-bearing URLs
are refused; rejected candidate values are not copied into job/error records.

Discovered documents remain OTHER/unverified associations with original hashes,
retrieval/provenance, explicit W&B purpose and eight-seat search scope. Identity,
variant, revision, rights, units, layout and page facts still require review. Do
not create W&B source/observation/estimate/tail/empty records or empirical samples.
Do not initialize a model, queue model processing or use the normal Store during
private qualification. Later job integration must index locally without automatic
LLM/embedding work, and surface unavailable configured search explicitly.

The legacy manual-discovery default retains its existing behavior. New optional
private acquisition/transport bounds must not silently narrow or reshape that
legacy path. Qualification covers aggregate/per-host/byte/deadline/pacing bounds,
unsafe links and credentials, duplicates, source identity, partial errors and no
numeric-record promotion using owned Stores and synthetic transports only.

### Registered targeted-discovery planning jobs

Add four operations at the existing authenticated W&B/private-library boundary:
POST `/discovery/plan` (`weight_balance_discovery_plan`, read-only),
POST `/discovery/jobs` (`weight_balance_create_discovery_job`, explicit queued write),
GET `/discovery/jobs` (`weight_balance_list_discovery_jobs`, bounded read),
GET `/discovery/jobs/{job_id}` (`weight_balance_get_discovery_job`, read).
Reuse planning's HTTP/OpenAPI/gateway/MCP request/resource/describe namespace,
memory-key Bearer authorization, no-store/nosniff, 1 MB request / 2 MiB response,
per-router read/non-GET windows and no-retry/error/write-uncertainty contract.
Synthetic factory/provider/clock ports remain private and absent from public schemas.

Plan input is a real catalog type ID/expected revision, optional control-free variant
(up to 80 characters) and maximum originals (strict 1..5, default 5). Resolve the type
coherently and derive source metadata from its real ICAO/manufacturer/model/name,
not caller-supplied URLs or evidence. Preview returns the real type binding, exact
four queries, immutable profile limits, maximum, candidate-only/eight-seat-unverified
scope, native-index policy, configured/unconfigured/unavailable search capability
and a deterministic SHA256 binding. No provider/model execution or job is started.

Create requires that exact plan SHA plus the same input. Recompute type/plan/provider
binding before queueing and refuse changed plans/revisions 409. Unconfigured search
is a known pre-queue503; unknown queue-write outcomes use write-unconfirmed503 and
require list/readback before explicit retry. Provider endpoint identity may be
bound by a digest, but endpoint/credentials must not be returned or stored in public
job input. Type and provider changes while a job waits fail before new source IO.
Job list filters only W&B-discovery jobs, optionally type ID and plan SHA, with
limit 1..20/offset bounds; generic jobs are not exposed here. Results/status are closed
typed schemas with bounded candidates, source outcomes, coverage and indexing;
complete=false never becomes catalog-wide source completeness or numeric promotion.

Use the existing durable jobs table and worker with a dedicated `wb_discover`
kind. Before provider/source IO, persist a write-ahead started marker. An interrupted
started acquisition without a saved result is failed for operator review, never
automatically repeated. Persist the acquisition result before native indexing;
recovery may resume that local work without re-reading provider configuration or
performing searches. Existing failed jobs are not auto-requeued.

Index only new stored originals with OCR disabled; do not invoke LLM/embedding
models, OCR, auto-promotion or model indexing jobs. Retain existing indexed/partial/
failed documents and source reviews. Parse each unique original hash at most once
per job; duplicate associations point to their representative without inheriting
its index identity or source qualification. At most five originals are parsed.
Native index failures retain originals and explicit bounded per-document outcomes.
The full result records no automatic model processing and zero numeric promotion.

The public W&B adapters use the same one-call/no-retry clients, explicit polling
only for user-requested jobs, generated TypeScript/dependency-free Python types,
and complete OpenAPI/gateway operation/work-limit discovery. Preview failures are
read failures; queued-write ambiguity retains explicit reconciliation semantics.
Qualification must use owned stores/providers, test restart/no-model/refusal/CAS/
uncertainty behavior and qualify HTTP/MCP parity before claiming public delivery.

The owned loopback qualification fixture adds capability-only configure-discovery,
disable-discovery, run-next-discovery-job and unconfirm-next-discovery-job controls.
They require an acquired owned Store and exact action-only bodies. The provider
and PublicWeb ports are fixed synthetic adapters; no URL/credentials/model/limits
can be supplied. Source counters and one-step worker execution are recorded
separately from the forbidden normal background-worker/model effects. Native
processing uses an owned one-page synthetic PDF. A postcommit queue fault is
consumed once only after an actual admitted job write. These controls stay absent
from public OpenAPI/MCP/SDK surfaces and ordinary deployments.

### Maintained source-discovery workspace

Expose a third private W&B workspace, Find source data, beside planning and record
management. Mount it only after the explicit library connection and preserve its
draft/job selection across workspace navigation. Do not fetch on mount, typing,
tab selection, status rendering or a timer. Disconnect/unmount invalidates pending
replies and uses the existing session cancellation and memory-only key boundary.

Provide explicit bounded type lookup and pagination, a selected real type/revision,
optional variant (80 characters) and maximum new originals (1..5). Changing a search
input invalidates the previous preview; stale type revisions require explicit reload
and a fresh preview. Render the exact four queries, selected aircraft identity,
configured/unconfigured/unavailable provider state, visible per-job query/request/
host/byte/deadline budgets and native-text indexing policy before enabling submission.
Preview is read-only. Queue only the displayed exact plan hash and input with a
single explicit button. Unknown provider state must not be treated as configured.

Display the returned queued/running/completed/failed job, identifiers, timestamps,
bound aircraft revision, original/partial/failure outcomes, query/source coverage
and native-index results. Candidate identity, rights, applicability, units, seat
scope and page values remain unverified. A retrieved original is not a numeric
record or an admitted sample. Keep a clear path to the aircraft document library
and existing W&B data manager; do not imply flight approval or source promotion.

Job refresh and paginated stored-job reads are explicit buttons only. Scope history
to the selected type, and scope uncertain-submission readback to the exact submitted
plan SHA. An uncertain write freezes the submitted inputs and disables repeat
submission. Preserve the exact plan, draft and any previous result. Show matching
stored jobs without automatically retrying, adopting the newest one or treating an
empty bounded page as proof that no job was written. The user can inspect a job.
Only after a successful explicit readback may a separate explicit action prepare
another search; it clears the preview and requires a fresh preview and submission,
with a duplicate-search explanation. Known pre-queue unavailable/refused writes do
not masquerade as uncertain commits. Preview/read failures remain read failures.
No background polling, automatic models/OCR, numeric extraction or promotion is
introduced by this workspace.

Qualify the maintained component against complete owned router/worker fixtures,
including unavailable provider, changed preview inputs, exact submitted binding,
queued/completed/failed jobs, manual refresh, pagination and uncertain-write
readback. Extend the actual built desktop/narrow-mobile browser workflow using the
capability-owned synthetic provider and explicit one-step worker; inspect captures,
request counts, error states, source outcomes and absence of overflow or key
persistence. Source controls must not cause calls while hidden or without a click.

### Retained-document numeric candidate boundary

Compose discovered originals with a private, read-only numeric-candidate helper
before exposing the import preview API/UI. Inject the owning Store and catalog;
do not initialize factories, models, OCR, jobs, providers, network or a normal store.
This helper has no separate listener, gateway, public SDK or write operation.
Later public exposure must register its complete schemas, operations and clients
in the same change. The full feature still requires maintained import/review forms,
explicit numeric promotion/correction and broad actual GA data qualification.

A preview binds a real type ID/revision and one retained document ID, original
SHA256 and current index identity. Revalidate those pins and the original bytes in
one query-only SQLite snapshot, using the existing cumulative bounded reader. A
wrong type, stale type revision, missing/unindexed document, altered original,
changed index or corrupt review/restriction ledger is refused. Document metadata
ICAO matching is an association check, never actual aircraft/variant verification.
Preserve declared variant, serial, tail, revision and rights context for review.

Select at most ten explicit pages, or the next at most ten indexed keyword-bearing
pages after an explicit page cursor. Automatic selection considers weight, balance,
loading, moment, seats and fuel text; page windows have an explicit next cursor and
never claim complete catalog/manual coverage. Parse only eligible native text or
already verified OCR/transcription passages through the maintained ledger and
page-source-limit helpers. Refused/restricted pages expose a bounded reason, not
their raw text or numeric facts. No OCR/transcription is performed by preview.

Extract bounded, deterministic quantity candidates with exact passage/page/offset
bindings, a source-line quote and surrounding line context, raw numeric/unit literals,
canonical decimal and finite numeric values, and tentative field hints. Normalize
explicit lb/kg, in/ft/mm/cm/m, lb-in/kg-m, explicit US gallons and explicit US
gallons/hour using exact defined unit ratios. Preserve signed arms/moments. Retain
explicit installed-seat quantities, including an out-of-scope warning above eight.
Do not infer a US gallon from unqualified gal/GPH, a moment multiplier, a tank
topology, an envelope, all-engine fuel consumption, an empty convention/datum,
aircraft identity, observation date, sample class or statistical independence.
Bare numerals, ambiguous grouping/ranges, unsupported compound/scaled units and
unresolved tabular layouts stay unparsed with visible limitations. A handbook
example or typical value never automatically becomes a measured-aircraft sample.

Every candidate is unreviewed, candidate-only, planning-only and unsuitable for
direct flight use. Field hints are suggestions, not assignments. Several equivalent
units, duplicate source fragments or copies of an original must not create extra
samples. Exact fact identifiers bind document/index/passage/range and both numeric
representations; provenance changes invalidate the preview fingerprint.

Bound each read and parse cumulatively: existing SQLite/VM/row/value/original limits,
one document, ten pages, 256 KiB per page, 1 MiB text overall, 4096 lines, 4096
characters per line and at most 128 facts. Private overrides may only lower ceilings.
An exhausted verification/text/line budget returns an indeterminate result with no
facts, never a partially admitted set. Fact-count truncation is explicit, bounded
candidate coverage, never source completeness. Preserve selected pages, next-page
cursor, per-page refusal/limitation reasons and a deterministic fingerprint only
when document verification and selected-page parsing finish within their budgets.

Qualification uses owned synthetic originals/indexes and issued review ledgers.
Cover exact/metric/signed conversions, duplicate/multiple-unit candidates, grouping,
ambiguous gallons/GPH, per-engine rates, scaled moments, ranges, label ambiguity,
seat scope, source offsets, stale/tampered pins, restrictions, verified OCR/
transcription handling, malformed ledgers, cumulative budgets, pagination and
no database mutations or external/model/worker effects. Actual GA manual and
promotion acceptance remain separate.

Detached sign glyphs and unrecognized dash-as-sign forms must never be discarded
to salvage a positive quantity. Preserve the line as an explicit unparsed
limitation. A gross/takeoff/landing/ramp mass without an explicit maximum/limit
label receives no configured weight-limit hint; current loading weights and
certified limits remain distinct even at the candidate stage.

Treat explicit space-separated lb in as the same moment unit as lb-in. Do not
salvage a mass from an unsupported density expressed as lb per gallon; a written
per-unit suffix has the same ambiguity as a slash compound.

### Registered numeric source preview

Expose POST /api/aircraft-library/weight-balance/sources/candidates as
weight_balance_preview_source_candidates under the existing authenticated planning
gateway HTTP/MCP namespace. This operation is read-only despite POST and consumes
the existing non-GET60 request window. Keep memory-only downstream Bearer auth,
no-store/nosniff, unknown/duplicate query refusal, 1 MB request, 2 MiB complete
response and standard 401/404/409/413/422/429/503 behavior. Never classify a failure
as an uncertain write, retry automatically, queue a job or invoke providers/models.

The closed input requires real type ID/expected revision, document ID, exact
original SHA and index identity, plus either 1..10 unique page numbers or an
automatic after_page cursor (default0, maximum1500). Unknown/private controls,
booleans as integers, duplicate/out-of-range pages, or pages with a nonzero cursor
are refused before Store acquisition. Public work bounds cannot be raised.

Return a complete closed candidate-preview schema with normalized request echo,
fixed parse limits, exact document/type bindings, quoted quantities and source
offsets, page-level eligible/refused/limitation counts, next cursor, explicit
incomplete coverage, indeterminate/no-candidate/candidate outcome, and zero numeric
record creation. Indeterminate exhaustion has no facts or fingerprint. A finished
response fingerprint binds the full public preview, including request/limits.
Canonical exact fractions, finite numeric/decimal displays, unit/dimension and
field hints remain consistent; response validation fails unavailable on corruption.
A complete response exceeding2MiB is a known read413, never a truncated admission.

Publish the operation and work/verification limits through OpenAPI, the planning
service registry/catalog, gateway transport schema, aviation://v1/planning/openapi
and v1.planning.describe/request. Preserve existing origins/private deployment
bindings and downstream auth. Extend generated CJS/ESM/declaration and dependency-free
Python SDK types/exports and one-call clients, plus maintained browser schema/
transport validation, in the same change. Browser validation checks the complete
nested schema, requested pins/page selector, exact unit ratios and provenance
fingerprint shape, with read-failure semantics and no automatic pagination.

Qualification uses retained owned originals and explicit loopback fixture state
only. Cover source pins and request refinements, complete schemas, malformed/large
responses, ordinary authorization/rate/payload/error behavior, no writes/models/
workers/providers and direct HTTP/gateway/MCP request/response/discovery parity.
This registered preview does not complete numeric promotion/review UI, actual GA
population or source/flight acceptance.

The capability-owned loopback fixture extends its fixed cohort originals with
explicit synthetic empty-weight/moment, fuel and seat quantities. New action-only
unavailable-next-candidates and exhaust-next-candidates controls require an owned
Store and an unarmed flag. They are consumed only by an admitted preview, preserve
auth-before-effects, and record separate counters. Exhaustion lowers the real
reader row budget for one call; unavailability raises a known read refusal. Neither
control is in public discovery, accepts source data or runs a model/provider.

### Maintained numeric source review and draft import

From a completed discovery job, each indexed/partial retained original with a
current index identity can open Numeric source review. Opening/typing/navigation
performs no fetch. An explicit preview uses the registered pinned candidate API
with either user-entered unique pages or the automatic page cursor. Show document/
type bindings, complete source quotations/raw literals/canonical values/units,
method and page offsets, limitations, incomplete coverage and unreviewed status.
Indeterminate, empty, stale/unavailable and next-page states remain explicit.
Page edits or a changed source invalidate old quantity mappings. Reloading the
aircraft type is explicit and invalidates the old preview.

Users choose one page/extraction method as the source association. Prepare source
draft creates a separate unsaved source candidate in the existing full record
manager with exact original/index/page/method/type pins and preview/fact provenance.
Do not auto-save or issue a source review. A bounded explicit source lookup lets
the user select and read back that saved source, including after manager navigation;
only an exact matching document/original/index/page/method/ICAO association qualifies.
Unreviewed saved sources remain visibly pending review; do not manufacture receipts.

Map selected canonical quantities explicitly to compatible scalar fields. Support
candidate observations, explicitly classified reference estimates, new/existing
configurations, real-tail empty records, and type/tail GPH corrections. Configuration/
tail lookups are explicit, bounded and read back selected values; refuse another
aircraft type/configuration/revision. Do not infer tank topology, stations/envelopes,
datum/convention, sample identity/date, measured sample class or a current empty
record link. Observations stay sample_class=candidate; estimates require the user's
explicit handbook/typical/manual basis. GPH mapping requires an explicit assertion
that the value is total consumption across all engines, plus an explicit phase.
Conflicting/duplicate field mappings, negative mass/rates, invalid seat scope and
incompatible unit dimensions are refused. Empty arm and empty moment are mutually
exclusive source alternatives; do not infer their joint consistency.

Draft preparation rechecks the pinned preview and saved source through explicit
reads, preserves existing target values/notes/references not selected for change,
and appends bounded import provenance. No source or numeric record is saved by
the panel. Repeated preparations create separate manager drafts and must not erase
an existing new/edit/import draft. New/updated data is candidate with review cleared;
actual saves/revision conflicts/uncertain-write recovery, edits/corrections and
attributed review remain in the existing maintained manager. Configuration changes
may require explicit rebind of dependent aircraft records. All eight record forms
remain available for completing source details, stations, fuel/envelopes and loads.

The manager and review panel retain drafts/selection across workspace navigation;
unmount/disconnect invalidates pending reads. No automatic preview, polling, retry,
pagination, record mutation or review occurs. Verify real built desktop/mobile
preview-to-source-draft-save-readback-to-numeric-draft-save/review flows, explicit
quantity correction, stale source refusal, absence of automatic writes and
preservation of an existing draft using owned originals. Candidate records and
handbook references must not count as independent measured samples or flight grants.
Actual broad GA population and source/flight acceptance remain required.

The owned discovery PDF fixture now contains fixed, visibly synthetic native text:
an empty weight, signed arm, total-rate candidate, installed seats and takeoff
limit. It is produced as a local one-page PDF with a standard embedded resource
reference and is parsed through the ordinary native indexer. No actual aircraft
or OCR/model qualification is inferred from it. Import draft/saved-value tests
use only this owned source and explicit fixture reviewer attribution.

The manager's fallback name for an observation with no independent aircraft ID
must say Candidate when sample_class=candidate, including after saved-value review.
Do not label that observation Reference merely because its aircraft identity is
unknown; candidate observations and deliberately classified references stay distinct.


### Empty native-layout recovery

Public manuals may contain readable native text that the layout extractor omits
(for example, rotated text). Before classifying an empty native-layout result as
unreadable or attempting OCR, try the PDF library's native plain-text extraction.
Keep existing page and document text bounds. This recovery is native text, not a
verified table reconstruction: page quotes remain candidates and require the
same original-page, unit, applicability, and independent review gates. A failed
layout attempt may be recovered only by successful nonempty native extraction;
a failure of both extractors remains incomplete. Do not invoke OCR or models
when the caller requested native-only indexing.


### Requirement: Offline reference-candidate pack bootstrap

Provide an explicit offline pack plan/apply command for bootstrapping an empty
W&B catalog in an operator-selected aircraft-library Store. It is a private
maintenance boundary, not an HTTP/MCP endpoint or application startup behavior.
Plan reads only the supplied bounded JSON bytes and returns complete normalized
candidate records and deterministic IDs tied to the exact pack SHA256. Apply
requires that expected digest and an explicit Store path; it never selects a
normal Store, credential, provider, model, worker, URL fetch or automatic retry.

Use a closed versioned pack with at most 128 source/type/configuration/estimate
records and 1 MiB raw JSON. Reject duplicate JSON keys, malformed/non-finite data,
unknown fields, excessive depth, forward/cyclic/external record references,
duplicate keys/aircraft identities and invalid existing domain records before
writing. Pack references use sole-key objects {"record_ref":"earlier-key"}.
Sources must retain a public source URL and expected original hash. They remain
unbound to document/index IDs until explicit association with a retained original
through the normal editor; do not copy host-local document IDs across Stores.
Each estimate must be explicitly published-typical or handbook-example.
Tails, measured observations, empty records and missions are not bootstrap inputs.

Every imported record is candidate with no review or receipt. Use the existing
catalog validation/reference/edge rules; do not create a parallel data store.
Apply the complete pack in one write transaction only if the catalog generation
and record/review ledgers are pristine. Refuse existing/tombstoned catalogs without
overwriting them. Preserve the aircraft-library originals and unrelated tables.
On any known validation/reference/identity/write conflict roll back all pack
records, edges and generation changes. An uncertain commit remains explicitly
unconfirmed: print the deterministic IDs for readback and never automatically
resubmit. Existing CRUD and review APIs/forms own subsequent edits, association,
correction/rejection and any issued reviews.

A supplied real GA reference pack is candidate data, with per-record provenance,
exact variant and source dates/pages, unresolved conflicts and missing geometry
visible. No handbook example becomes an empirical aircraft sample, no missing
value becomes zero, and a pack import cannot grant source or flight eligibility.
Partial initial coverage does not satisfy the broad population acceptance gate.


The owned reference-pack browser qualification driver uses the existing explicit
loopback fixture and built maintained Planner. After its authenticated empty
catalog read, it invokes the maintenance CLI against that fixture's exact owned
library directory, verifies all deterministic imported IDs/data through catalog
HTTP, and refuses a repeated import. It introduces no fixture seed action, public
operation or proxy path. Real public reference candidates remain unreviewed:
desktop/narrow checks inspect provenance, edit only an owned notes suffix through
ordinary CRUD, retain examples/variant conflicts and show all incomplete reverse
candidates without a numeric fit. No source document or provider is fetched.


The initial pack's exact source metadata and candidate values are authored in
`specs/data/wb-reference-candidates.json`, an owning Component specification root.
The application resource `implementation/apps/flight-planner/reference/wb-candidates.json`
is a byte-identical derived copy, never independent authority. Regenerate it from
the authored pack when inputs change and verify byte identity before delivery.
The implementation Makefile owns explicit sync and check targets for that copy;
neither runs at application startup or performs source acquisition.

#### Scenario: A bounded pack imports once into the explicitly selected pristine catalog
- **GIVEN** a validated candidate pack, its exact expected digest and an explicitly selected owned Store
- **WHEN** apply imports the pack and a second invocation attempts the same import
- **THEN** commit all deterministic candidate records atomically once, preserve originals and reviews, refuse the repeated import and never fetch a source or silently select another Store.

### Requirement: Representative GA reference data keeps variant and field provenance

The authored candidate pack SHALL cover representative trainers, touring piston
aircraft, piston twins and a <=8-seat small turbine without inventing aircraft
samples. Preserve separate DA40 NG/XLT engine/fuel/rate configurations, DA42 NG
base mass/modification applicability, DA62 unknown-standard versus optional
seven-seat empty-condition applicability, C172S normal-category serial/manual
applicability, and the SR22 four-seat/3400 lb context. Do not pool alternative
seat options or raised mass limits into another variant.

Capture original-page-supported seat/station/baggage group, CG envelope and
fuel-tank/imbalance geometry where available. Reuse the SDK C172S sample geometry
and paired handbook empty condition rather than introduce an incompatible sample.
A tabular envelope with different forward/aft knots requires the union of source
knots and linear interpolation of the opposite boundary, with the derivation
identified. Do not extrapolate beyond source bounds. Missing ramp/zero-fuel limits,
fuel density, empty position, equipment context or applicability remain unknown;
do not infer not-applicable classifications or fabricate tank layouts from a
brochure's aggregate capacity. Explicit per-configuration US GPH references retain
their power/altitude/phase/total-engine context and linked source, never a family
default shared across unlike engines. These remain candidate planning references
until the existing source, review and calculation gates are satisfied.

#### Scenario: Variant options and missing geometry survive reference import
- **GIVEN** DA40 NG/XLT rate references, DA62 optional seats and DA42 forward/aft envelope knots from different source weights
- **WHEN** the representative pack is validated and imported
- **THEN** preserve each engine/fuel/seat context, interpolate only the opposite boundary at the union of supported knots, and retain unknown empty applicability or limits without a fabricated measurement or numeric fit.

### Requirement: Capture actual-tail source qualification coherently

The private capture_qualified_tail_loading helper SHALL read the saved mission,
linked type/configuration/tail/current empty record, optional explicitly selected
rate and their source/issued-review evidence in one bounded query-only library
transaction. It uses the existing source reader, original hashing, current index,
page restriction/OCR/transcription and applicability checks. No caller-supplied
source decision, model/provider, normal Store selection, estimate fallback or
public listener belongs to this helper. The registered calculator composes this result only for saved flight-mode
missions under the explicit public policy below; planning remains separate.

Require current issued value bindings for configuration, tail, current empty
record and an explicitly selected rate. Require at least one source for the
configuration and current empty record; verify every declared source on those
records, the tail and selected rate. The selected rate needs an explicit GPH
source. Each empty-record source must be an aircraft document explicitly scoped
to the selected registration in retained document metadata, rather than a
generic handbook example or a URL containing a registration. Preserve current
empty-record linkage, known measurement date and equipment revision; do not infer
currency from date alone or invent a fixed age limit.

A successful private result binds the exact catalog generation, mission and
record revisions, issued value receipts and verified source fingerprints. Changed
originals, indexes, restrictions, applicability, direct values or issued bindings
must be rechecked on every request, even when catalog generation is unchanged.
Known refusal returns insufficient-data with reasons; cumulative verification
exhaustion returns indeterminate without an admitted fingerprint or partial
accepted-source list. Exhaustion before a loading identity is known remains
service unavailable. Restore SQLite limits and progress handlers on every exit.

This is retained-source association and entered-data qualification, not independent
verification that the transcribed aircraft values are correct, an operational
flight approval, a complete numerical check or a proposed-placement acceptance.
The numeric adapter must separately require individual flight weights and actual
entered seat/baggage/tank placements, and evaluate all constraints. Estimated
conditions remain planning-only. The helper has no separate HTTP/MCP operation. Its registered calculator
composition must carry the owning schemas, clients and tests in the same PR
before claiming delivery.

#### Scenario: Changed evidence cannot retain an actual-tail admission
- **GIVEN** a source-admitted actual-tail snapshot with current empty/configuration links and issued value reviews
- **WHEN** an original or index changes without changing catalog generation, or the cumulative verification budget exhausts
- **THEN** freshly refuse the changed evidence or return indeterminate on exhaustion, with no admitted fingerprint or partial accepted bindings and no provider/model/normal-Store effect.

### Requirement: Gate registered flight calculations on fresh actual-tail evidence

The registered saved-mission calculate operation SHALL compose actual-tail source
qualification for every saved flight-mode mission, on the same bounded read
transaction as its loading capture. Public requests cannot supply a qualification,
review receipt or source decision. Planning-mode calculations retain their existing
numeric-only or admitted-estimate behavior. The existing legacy arithmetic endpoint
and v0.2 kernel contracts remain unchanged.

Return an optional closed tail_source_qualification on flight-mode actual-tail
reports: admitted/refused/indeterminate status, bounded missing codes, exact
record/revision/receipt and record/source/revision/fingerprint bindings, an admitted
fingerprint only for complete admission, and literal false flight_approval and
independent_value_verification. Refused/exhausted qualification returns no partial
bindings or numeric result, with insufficient-data/indeterminate status and
ineligible-source-data. Early context exhaustion remains503. Missing tail/current
empty, generic type reference, stale receipts, altered originals/index/restrictions,
wrong tail/serial and incomplete measurement/equipment context cannot fall back
to an estimate or yield flight arithmetic.

An admitted source result permits the separate complete-input numeric check.
Flight calculations require mission fuel-path mode, individual weights and actual
entered placements; static-carried overrides and proposed aircraft/allocation/fuel
paths cannot become eligible. Only a within-supplied-limits saved allocation with
admitted evidence may report flight_eligibility=eligible-tail-data. This means
reviewed actual-tail data and entered loading were checked; it is not operational
flight approval, independent verification, airworthiness or dispatch acceptance.
Admitted evidence with incomplete/failing loading is ineligible-loading.
source_admission reports the actual admitted/refused/indeterminate decision.
Nonflight reports keep not-evaluated/ineligible-estimated-condition semantics.

Publish the full closed schema and these semantics through planning OpenAPI,
the existing gateway HTTP/MCP catalog/resource/describe/request surfaces and
TypeScript CJS/ESM/declaration and Python SDKs. Preserve existing authorization,
rate, request/response/work limits, error behavior and no-store/nosniff. The
maintained result UI SHALL show source-check status, bounded missing evidence
and reviewed data/loading identity, with flight approval explicitly separate.
Browser response admission SHALL reject forged eligibility or qualification
bindings rather than render a green result. Actual direct/gateway/MCP and
desktop/narrow qualification must cover admitted and refused source data without
normal data/provider effects or automatic retries.


The owned loopback fixture may expose a capability-protected, one-shot
seed-flight-documents control accepting only its action name after its owned
Store is acquired. It creates exactly two small synthetic one-page PDFs with
fixed synthetic ICAO/variant/tail/serial identities, retains their bytes and
indexes native text with OCR disabled. It returns exact original/index pins and
identity metadata. It accepts no caller paths, document text, URLs, identities,
approval or numeric records. It cannot retry or grant source reviews. All numeric
records/reviews are created through ordinary authenticated catalog operations.
Normal startup, provider/model/worker/network guards and public schemas remain
unchanged. The fixture control is absent from production/gateway discovery.

#### Scenario: Flight calculation distinguishes entered loading from stale aircraft evidence
- **GIVEN** a saved flight mission with two individually weighed occupants including the pilot, entered placements and current actual-tail source bindings
- **WHEN** direct HTTP, gateway HTTP or MCP calculates the mission before and after an empty-record value changes without fresh review
- **THEN** return checked actual-tail data and a numeric witness only before the change, preserve false operational approval, and return a coherent source refusal with no numeric result or estimated fallback afterward.



### Requirement: Keep browser schema and fixture data inside the admitted source census

Render the owning Pydantic schemas for browser response admission as a generated
TypeScript data module with a default export. The exported JSON-compatible value
must equal the authoritative model projection exactly; it is not a second schema
authority. SDK wire conformance and HTTP/OpenAPI responses remain JSON. Browser
test fixtures likewise use TypeScript data modules, preserving their captured
owned HTTP values. Keep their explanatory notes with test documentation outside
the runtime code roots. The existing complete code roots, parser versions,
membership/byte bounds and unproved semantic/runtime flags remain unchanged.

#### Scenario: A data-module representation changes without changing its value
- **GIVEN** an exact generated schema projection and captured owned HTTP fixtures
- **WHEN** the browser imports their TypeScript default exports
- **THEN** retain identical JSON-compatible values and current response validation, while the existing TypeScript census covers each complete module and application code is not executed by the audit.

### Singleton fuel-rule proposal adaptation

Catalog fuel rules may name one tank. Equal-quantity and maximum-imbalance rules
on a single tank are tautologies. Preserve them in storage and complete loading
evaluation, but omit them from the shared multi-tank proposal constraints. Valid
singleton rules must not make calculation or reverse mission search unavailable;
proposals remain unsaved and undergo the full loading evaluation.
