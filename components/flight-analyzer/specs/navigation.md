---
name: Analyzer browser navigation and altitude ownership
summary: Bounded fragment selection, editable-view ownership and current browser qualification.
kind: api
---
# Analyzer browser navigation and altitude ownership

Owner: Flight Track Analyzer, issue #651 under #442. The interface boundary is
client-side fragment selection within the existing Analyzer UI. Server operations
remain owned by the registered analysis HTTP/MCP contract; fragments select views
of those existing operations. Controlled source/module fixtures, actual browsers,
deployed runtime and native Component acceptance require distinct evidence.

### Requirement: Select one bounded route across all navigation inputs

Initial load, navigation buttons and browser hash history SHALL select the same
Flights, Summary, Performance or flight-detail route. Hash input is bounded to
128 characters. Detail IDs follow the retained Store producer: twelve lowercase
hex characters, hyphen and decimal track index. Unknown, malformed or oversized
routes select Flights and replace the fragment without adding a history entry.
Known explicit navigation adds a history entry only when its fragment changes.

#### Scenario: Direct load and history select the same view

- **WHEN** initial load, a navigation button or hash history selects a supported route
- **THEN** the selected navigation, flight identity and displayed view agree
- **AND** invalid input recovers to Flights using replacement history
- **AND** actual back/forward navigation visits each supported view and detail

### Requirement: Preserve editable state under the selected view's lifetime

Selecting a different flight or leaving detail SHALL clear the previous flight's
target pattern altitude. Duplicate route notifications SHALL retain that flight's
target and editable content without another render. Summary/performance aircraft
filters remain independent of flight-detail ownership. Delayed fleet reads SHALL
check their originating render generation before changing either selection or
starting a dependent performance/summary read. Existing render-generation fences
SHALL reject late views and errors after navigation.

#### Scenario: History changes detail A to B while older work completes

- **WHEN** the selection changes to another flight or top-level view
- **THEN** the previous flight's target altitude is cleared
- **AND** late fleet, list or error responses cannot overwrite the newer selection
- **AND** a duplicate route preserves the selected flight's target and unsaved inputs

### Requirement: Bootstrap and routing preserve request ownership

Capability bootstrap SHALL not replay routing or repaint a user-selected view.
Route transitions SHALL NOT replay upload, delete, condition, POH or AI mutations.
Capability-request latency, remote cancellation and complete request/schema
lifetimes retain their own contracts and acceptance boundaries.

#### Scenario: Capabilities resolve after navigation and editing

- **WHEN** the user selects a route and edits its content before bootstrap completes
- **THEN** capability success or failure preserves that route and editable content
- **AND** navigation qualification observes only its declared read requests

### Requirement: Qualify the actual module and rendered navigation separately

Bind candidate/preimage hashes and selected source/test membership. Exercise the
unchanged actual module with controlled route/altitude/bootstrap/fleet histories
and behavioral preceding-source/missing-fence controls. Qualify actual rendered
history, selection, editable-input preservation and late responses at desktop and
narrow viewports using an admitted browser carrier. Capture screenshots, page
structure, runtime/request failures and overflow evidence. Use owned synthetic
read fixtures without provider or normal data effects. Complete current source
audit, application/SDK, retained lifecycle/receipt, independent review, required
platform/hosted CI and authorized exact-revision delivery evidence before closure.

#### Scenario: A controlled check passes before a browser is admitted

- **WHEN** controlled module checks pass against the candidate and fail behaviorally against preimages
- **THEN** those checks retain their controlled scope and source identities
- **AND** actual-browser and full native/platform acceptance remain separately required
- **AND** original #625/#636 browser-custody holds and #442 acceptance remain intact

Delayed-read browser cases SHALL begin from a different settled view before
installing the response gate and selecting the target view. A duplicate route
notification deliberately preserves its editable view and SHALL NOT be used as
a refresh precondition. Keep the missing-read deadline and both late-success
and late-error publication assertions intact.

### Requirement: Own the actual private browser fixture through cleanup

Use the managed Node/Python entrypoint with an allowlisted environment, explicit
private data directory, bundled public airport data and disabled provider work.
A generated signed E2E run owns fixture setup, reads and cleanup. Setup may seed
two generated tracks and move the second to another synthetic aircraft within
that same private run before read-only navigation begins. Use SDK foreground
deadlines and a bounded lease; keep the app alive through signed deletion and
zero-residual checks, then settle all observed owned processes. Retain output and
source/browser custody evidence. Exact external optional-widget fixture bindings
remain distinct from those integrations.

#### Scenario: Navigation finishes or fails after private fixture setup

- **WHEN** the actual managed app serves a generated signed browser run
- **THEN** navigation observes only declared reads after setup
- **AND** cleanup verifies zero run data while the app is still alive
- **AND** the default private store stays empty and owned processes settle
- **AND** normal credentials, service data and external providers are outside the fixture
