---
namespace: legacy-adoption
version: 1.0.0
display_name: Legacy Project Pipeline Wrapper
profiles:
  - application
  - adoption-shim
sample: false
provides:
  - name: legacy.pipeline
    version: 1.0.0
requires: []
authoring_inputs:
  - kind: specification-to-source-skill
    uri: skills/specification-to-source/legacy-project-shim/SKILL.md
workflow_definition: workflows/legacy-adoption/workflow.md
routing_policy: routing/legacy-adoption.json
flavor_slots:
  - slot_id: build-system
    axis: build.system
    cardinality: exactly-one
    capability_contract: legacy.pipeline
entrypoints:
  - name: run
    kind: portable-application
    path: litai.harness.mk
acceptance_contracts: []
source_dependencies: []
specification_roots:
  - component.md
  - specs/preflight-check.md
  - specs/spec.md
  - specs/flightschool-owner-flight-logs.md
  - specs/flightschool-admin-flight-logs.md
  - specs/flightschool-dashboard-evidence.md
  - specs/flightschool-dashboard-cancellation.md
  - specs/flightschool-admin-accounts.md
  - specs/flightschool-aircraft-administration.md
  - specs/flightschool-maintenance-records.md
  - specs/flightschool-admin-bookings.md
  - specs/retained-build-qualification.md
  - specs/aircraft-weight-balance-planning.md
  - specs/aircraft-weight-balance-boundaries.md
  - specs/data/wb-reference-candidates.json
  - specs/flightschool-booking-time-authority.md
  - specs/flightschool-form-payload-policy.md
  - specs/gateway-request-body-framing.md
  - specs/credential-interop.md
  - specs/aviation-chat-request.md
  - specs/filing-credentials.md
  - specs/aviation-chat-context.md
  - specs/aviation-chat-history.md
  - specs/openclaw-transport.md
  - specs/chat-panel-recovery.md
  - specs/shared-utility-layout.md
  - specs/native-responsive-layout.md
  - specs/tracking-no-data.md
  - specs/application-function-audit.md
  - specs/multi-root-audit.md
  - specs/clojure-function-audit.md
  - specs/paged-function-audit.md
  - specs/template-source-audit.md
  - specs/accident-request-lifecycle.md
  - specs/flightschool-booking-data.md
  - specs/explanation-process-lifecycle.md
  - specs/missions-dependency-setup.md
  - specs/explanation-packaging.md
  - specs/missions-mobile-layout.md
  - specs/missions-runtime-logging.md
  - specs/flightschool-calendar-layout.md
  - specs/flightschool-audit-log.md
  - specs/isolated-e2e-outcome.md
  - specs/python-web-dependencies.md
  - specs/hosted-asset-fixtures.md
  - specs/flight-tracker-view.md
  - specs/flight-tracker-backend.md
  - specs/configuration-panel-layout.md
  - specs/flightschool-checkout-grounding.md
  - specs/flightschool-booking-availability.md
  - specs/flightschool-recurring-management.md
---
# Legacy Project Pipeline Wrapper

This Component exposes the quarantined project's proven pipeline through the
top-level `litai.harness.mk` boundary. Proven stages (direct baseline ran) are
`build`, `test`, `package`; recorded but not executed are none; missing stages are
none and fail loudly rather than becoming silent no-ops.

### Requirement: Preserve the direct baseline

Every proven wrapper stage SHALL exit successfully and produce the same observed
legacy-tree identity as the corresponding direct Phase 1 baseline stage recorded in
`.literate/legacy-harness-baseline.json`. Recorded stages that were not executed
(host-heavy or missing driver) have no baseline identity to match.

#### Scenario: Wrapper stage matches direct execution

- **WHEN** a proven stage is invoked through `litai.harness.mk`
- **THEN** its exit status and resulting legacy-tree identity match the direct baseline

The retained application API requirements are specified in [General aviation API and MCP](../../docs/architecture/general-aviation-api.md).

### Requirement: Retain distinct reviewed aircraft-document source channels

The private aircraft-document service SHALL preserve originals and distinguish
native extraction, unchanged reviewed machine OCR and explicitly reviewed
original-page transcriptions as specified in the
[aircraft-library contract](../../docs/architecture/aircraft-library.md).
Each source channel SHALL retain verifiable provenance and expose synchronized
typed HTTP/MCP, SDK and desktop/mobile behavior without weakening numeric evidence
checks or source-generation history.

#### Scenario: Review page text that machine recognition misreads

- **WHEN** an authenticated operator explicitly transcribes a retained original
  page image and attests that its literal text matches
- **THEN** the service retains image/source pins and the named reviewer in a
  distinct transcription ledger without editing native text or machine OCR
- **AND** HTTP/MCP, SDK and desktop/mobile clients expose that same provenance,
  pending indexing, history and failure state
- **AND** earlier summaries remain historical unless explicit recovery validates
  complete unchanged scopes; neither the transcript nor its review approves
  aircraft performance data

### Requirement: Preserve reviewed limitations on aircraft source evidence

The aircraft library SHALL preserve original, searchable page text while enforcing
explicit image-pinned source-use limitations as specified in the
[aircraft library contract](../../docs/architecture/aircraft-library.md#reviewed-source-limitations).
Restricted native text SHALL NOT support model claims or silently regain evidence
eligibility after a metadata edit or reindex. Reviewed literal sources remain
distinct; unresolved diagram interpretation SHALL remain visible in coverage.

#### Scenario: Reviewed diagram text cannot justify an unsupported relationship

- **GIVEN** a retained original page whose flattened native extraction does not establish
  diagram relationships and a separately image-verified literal table
- **WHEN** a named reviewer explicitly restricts the native page text after comparing
  its immutable original image
- **THEN** native text and originals remain searchable and preserved, model evidence
  excludes that restricted text, and a claim citing it fails even if its numbers match
- **AND** the literal table remains usable with distinct provenance, coverage stays
  partial, prior generated material remains historical and ineligible, and a new
  explicit image-pinned review is required before releasing the restriction

### Requirement: Retained GA domain data is discoverable through HTTP and MCP

The retained planner SHALL expose weather, airport details and facilities, terrain,
GeoJSON mapping, aircraft references, navigation logs and performance/loading
calculations through typed HTTP operations. Meta App SHALL expose the same operations
through its MCP request tool and make their full schemas discoverable. Provider
provenance, unknown values and failures SHALL remain explicit; reference figures and
caller-supplied POH/loading data SHALL not become invented aircraft-specific results.

#### Scenario: An LLM discovers and calls a GA domain operation

- **WHEN** an integrating client requests the planner operation schema through MCP
- **THEN** it receives the typed public HTTP paths and input/output schemas
- **AND** invoking those paths through MCP returns the same domain data, provenance,
  missing-value semantics and error status as the corresponding HTTP operation

### Requirement: Feedback completion is distinct from cancellation

After an acknowledged successful feedback submission, the shared feedback widget
SHALL show Close, retain the created issue link and prevent submitting that same
completed form again. Closing SHALL leave the created issue unchanged. Opening
feedback again is an explicit new form. In-flight and failed submissions SHALL
not fabricate success or automatically retry.

#### Scenario: A pilot closes a completed feedback form

- **WHEN** the feedback service acknowledges a created issue
- **THEN** the dialog exposes Close and no enabled submit action
- **AND** closing and reopening offers a fresh empty feedback form

### Requirement: Retain private browser-local aircraft planning preferences

Flight Planner SHALL let a user save an aircraft registration with explicit
cruise speed in knots, fuel burn in US gallons/hour and fuel on board in US
gallons. Selecting it SHALL populate those flight inputs. Records SHALL persist
in that browser only, remain distinct from manufacturer/POH reference data, and
never be written to a shared unauthenticated server. Invalid, corrupt or failed
storage SHALL not become a successful save or silently erase previous records.

#### Scenario: Reuse saved aircraft planning inputs

- **WHEN** the pilot selects a saved registration after reopening the application
- **THEN** its three validated planning values populate the form
- **AND** changes are saved only on an explicit save, with per-flight fuel verification visible

Browser-local aircraft writers SHALL serialize the complete fresh-read, expected-record comparison and write across tabs using an origin-wide writer lock. Unsupported browsers SHALL explain why saving is unavailable while retaining editable flight inputs. Pending saves SHALL protect the submitted form against further edits until completion.

### Requirement: Maintain a resolvable dependency and test toolchain

Dependency update automation SHALL target the retained workspace's real manifest
and lockfile paths, including its pnpm workspace and Python application manifests.
All declared severity scanning SHALL remain enabled. Unsupported automatic security
updates SHALL be resolved with supported dependency releases or removal of the
unpatched dependency chain, preserving the affected application test assertions.
The remaining TypeScript service/model suites SHALL use the common Vitest runner;
provider/network isolation and signed loopback HTTP lifecycle coverage SHALL remain.

#### Scenario: An obsolete test dependency has no patched release

- **WHEN** a transitive test dependency cannot be securely updated
- **THEN** its owning runner is replaced with the supported common runner and all
  existing service/model/HTTP assertions pass without skipped suites


### Requirement: Assess METAR consistency without replacing observations

The retained weather service and shared review UI SHALL implement the
[METAR consistency contract](../../docs/architecture/metar-consistency.md), preserving
original METARs, TAF context, observation ages, excluded stations and uncertainty.

#### Scenario: A VFR report conflicts with nearby contemporaneous IFR reports

- **WHEN** the bounded regional evidence meets the declared thresholds
- **THEN** HTTP/MCP, SDK and weather clients show a suspicious-report finding with
  traceable evidence and preserve the original METAR
- **AND** stale, missing or insufficient evidence never validates that report


### Requirement: Keep Aviation Chat conversation history scopes distinct

Aviation Chat SHALL index its process-local history by the exact ordered tuple
of user ID, application ID and conversation ID. Delimiter characters in one ID
SHALL NOT alias a different tuple. Omitted, empty and literal `default`
conversation IDs SHALL retain the existing default-conversation compatibility.
The existing twenty-message per-conversation retention SHALL remain unchanged.
This indexing rule does not authenticate caller-supplied identities, bound the
number of conversations, or authorize context-file or gateway access.

#### Scenario: Distinct IDs contain separator characters

- **WHEN** two distinct user/application/conversation tuples have identical
  colon-joined representations
- **THEN** each tuple retains and returns only its own messages
- **AND** the existing default conversation and per-conversation truncation
  semantics remain unchanged

### Requirement: Preserve credential authority across configuration adapters

Enrolled service configuration SHALL resolve the canonical key and its explicitly
registered aliases in one authenticated store snapshot, as specified in the
[credential-authority contract](../../docs/architecture/credential-authority.md).
A managed tombstone SHALL prevent stale environment, legacy-store or default
values from reappearing. Credential failures SHALL NOT enable another authority.
Normal settings mutations SHALL use the same app namespace and one observed
revision compare-and-swap. Metadata SHALL omit values and fabricated timestamps.

#### Scenario: Rotate or revoke an enrolled service credential

- **WHEN** a running enrolled service reads a logical credential after central rotation
  or deletion, including when it has cached a legacy value
- **THEN** it observes the current central value or managed absence
- **AND** explicit run-owned E2E fixtures remain separate from the normal store


### Requirement: Isolate Missions backend test storage

Missions backend tests SHALL allocate disposable mission and administrator files
independently for each fixture invocation. They SHALL NOT read or write deployed
or checkout mission/administrator files and SHALL remove fixture-owned storage
after successful or failed setup and tests. Production path selection SHALL
remain unchanged. This fixture contract supports concurrent test processes;
it does not authorize parallel namespaces using global redefinitions in one JVM.

#### Scenario: Concurrent complete backend suites

- **WHEN** two ordinary `lein test` processes run concurrently
- **THEN** both complete suites pass without sharing mission or administrator files
- **AND** deployment-path sentinels remain unchanged and fixture-owned directories are removed

#### Scenario: Fixture failure cleanup

- **WHEN** fixture setup or its test callback throws
- **THEN** only that fixture's allocated directory is removed and all overridden paths are restored


### Requirement: Fail closed on exhausted Missions build-tool installation

The Missions image build SHALL admit Leiningen installation only after its version
verification succeeds. Installation SHALL make at most three attempts and SHALL
exit unsuccessfully when every download, permission or verification attempt fails.
Both the launcher and standalone JAR SHALL be pinned and SHA256-verified before
installation or execution, using the [recorded publisher provenance](../../docs/development/missions-build-tools.md). Launcher startup SHALL use the verified
preseeded JAR. A failed
installation SHALL NOT be converted to success by a delay command.

#### Scenario: Bounded tool-installation failures

- **WHEN** controlled download, permission or checksum-verification failures exhaust all attempts
- **THEN** the actual Docker RUN shell program exits nonzero
- **AND** first-attempt and transient-failure success remain admitted after successful verification


### Requirement: Legacy credential changes remain read-only until authenticated

Normal Planner, Foreflight and FlightSchool settings SHALL expose disabled write access and reject every
credential POST with a fixed unavailable response before body parsing, subprocess
execution or credential-storage mutation, as specified by the
[credential-authority contract](../../docs/architecture/credential-authority.md).
The legacy secret-bearing argv/error-echo implementation SHALL be removed. Existing
read-only field/status compatibility and signed test isolation SHALL remain intact.
Common authenticated/CAS settings writes require their own admitted integration.

#### Scenario: An anonymous caller submits a legacy credential change

- **GIVEN** a normal Planner, Foreflight or FlightSchool application
- **WHEN** a caller submits a credential POST with valid, malformed or oversized content
- **THEN** the application returns a fixed HTTP 503 before validation or credential effects
- **AND** no submitted value reaches subprocess arguments or error responses
- **AND** read-only status keeps its service/field identities and declares writes disabled


### Requirement: FlightSchool bootstrap preserves credential and fixture authority

Normal images SHALL package the common Python loader and refuse enrolled bootstrap
or status errors rather than revive environment/default credentials. Isolated
startup SHALL select a run-owned store and synthetic encryption before seeding or
Config import, using existing common explicit-selection and record guards. Optional redirect defaults
SHALL NOT replace managed absence. Existing process-start configuration lifetimes
and disabled normal HTTP writes remain as specified by the
[credential-authority contract](../../docs/architecture/credential-authority.md).

#### Scenario: An enrolled loader cannot initialize

- **GIVEN** a compiled credential client and conflicting legacy environment values
- **WHEN** provider import/bootstrap or authoritative status resolution fails
- **THEN** startup/status refuses with fixed diagnostics before selecting legacy values

#### Scenario: An isolated application starts with an empty fixture store

- **GIVEN** a valid signed run and its explicitly selected private keystore path
- **WHEN** fixture seeding and configuration initialization run
- **THEN** only the common tagged provider and permitted fixture defaults are used
- **AND** untagged or wrong-run records cannot become fixture credentials


### Requirement: Planner OpenAIP rechecks current credential authority

OpenAIP collections and source discovery SHALL use the common public loader at
operation time and preserve the literal Planner service identity, managed
revocation/error fences and never-managed compatibility described by the
[credential-authority contract](../../docs/architecture/credential-authority.md#planner-openaip-operation-authority).

#### Scenario: An OpenAIP credential is revoked after a cache fill

- **GIVEN** a cached OpenAIP collection and a conflicting raw legacy setting
- **WHEN** current authority is revoked, empty or unavailable
- **THEN** no cached collection, license request or provider request is admitted
- **AND** source discovery reports unconfigured for absence and refuses errors

#### Scenario: An authorized key changes while the application remains running

- **GIVEN** an enrolled Planner with a cached collection for an older key
- **WHEN** current authority supplies a different valid key
- **THEN** transport uses the new key in its header and a different cache identity
- **AND** source discovery exposes only current configuration status

Private credential interoperability qualification is specified in the
[interop contract](specs/credential-interop.md).

Chat request admission and discovery are specified in the
[Chat request contract](specs/aviation-chat-request.md).

Flight Service request authentication is specified in the
[private bearer contract](specs/filing-credentials.md).

Chat context selection is specified in the
[bounded context contract](specs/aviation-chat-context.md).

Planner's public/private W&B boundaries are specified in
`specs/aircraft-weight-balance-boundaries.md`; full behavior is in
`specs/aircraft-weight-balance-planning.md`.
