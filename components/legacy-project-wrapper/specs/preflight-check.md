---
name: Preflight Check browser state
summary: Non-destructive profile and risk restoration with current explicit flight-loading publication.
kind: specification
---
# Preflight Check browser state

### Requirement: Restore saved planning state without destructive fallback

Browser profile/risk v1 keys SHALL remain compatible with valid prior records.
Startup SHALL read and validate before restoring DOM state, never remove records
on read/parse/admission failure and never write risk defaults during restore.
Storage getter/read, decoding and write/remove failures SHALL have separate visible
profile/risk notices while leaving the current form editable. Only explicit valid
save/review edits or Clear may mutate their respective keys; failed Clear SHALL
not reload the page. No credentials, server storage or account migration is added.

Profile admission SHALL bound raw JSON to256KiB, registration to64 and station names
to80 UTF-16 code units, stations to64 and envelope rows to128, with exact known
shapes and finite numbers. It SHALL delegate domain validation to shared calculateLoad
with explicit zero test loading, without requiring that loading to be within limits.
Risk admission SHALL bound JSON to64KiB and notes to8192 UTF-16 code units and
require exactly four actual booleans plus string notes. Strings/numbers SHALL NOT
be coerced into checked review assertions. Invalid originals remain stored until
a deliberate valid replacement or Clear; diagnostics SHALL NOT echo stored data.
UI row creation SHALL honor the same row bounds before appending more controls.

#### Scenario: Storage is corrupt or unavailable at startup

- **WHEN** a stored record cannot be read, parsed or admitted
- **THEN** its original key is not deleted or overwritten and its notice explains the load failure
- **AND** available controls initialize safely, with unknown risk assertions unchecked

#### Scenario: An explicit risk edit cannot be saved

- **WHEN** saving fails after the user changes a review item or notes
- **THEN** the current review/counter remains visible with a save-failure notice
- **AND** no success, automatic retry, deliberate deletion or cross-tab guarantee is fabricated


### Requirement: Publish only current explicit flight-loading results

Every station load, fuel-at-takeoff and planned-burn input SHALL be explicitly
entered before calculation. Blank/whitespace values SHALL NOT become zero; an
explicit zero SHALL remain valid subject to shared SDK validation. Restoring a
profile SHALL leave flight loads blank, and the loading summary SHALL identify
missing values rather than report zero. Domain calculations remain shared.

Relevant registration/profile/loading input events and successful station/envelope
add/remove operations SHALL revoke the previous calculation and performance-
reference context before further use, with a visible recalculation notice when
a published result existed. Rejected capacity additions and unrelated risk/chart
edits SHALL NOT revoke an unchanged calculation. Failed calculation SHALL clear
previous publication. Only explicit Calculate SHALL publish new flight results;
profile-save validation with zero test loading SHALL never publish those values
or replace a current result table.

Published results SHALL retain an input snapshot. Explanation context and late
performance-reference definition SHALL check current inputs against that snapshot;
missing/changed inputs require Calculate and SHALL NOT silently recompute or
republish an old result. This is a local publication fence, not actual cross-window
reference/provider acceptance or protection from arbitrary same-origin scripts.

#### Scenario: Loading inputs change after a calculation

- **WHEN** the user edits a relevant value or adds/removes a station/envelope row
- **THEN** the old result/reference is revoked and a fresh explicit calculation is required
- **AND** later explanation/reference consumers cannot recover the revoked result

#### Scenario: A new flight restores an aircraft profile

- **WHEN** a valid saved aircraft profile is restored
- **THEN** station/fuel flight inputs remain unspecified until entered, including an explicit zero if appropriate
- **AND** profile Save does not fabricate a flight-loading result


### Requirement: Qualify the real browser storage and publication boundary

The application-private browser-state.mjs module owns bounded record decoding and
storage access; it is served as an ordinary JavaScript module by the existing
static application boundary. Its injected storage/decoder functions are internal
application and fixture dependencies, with no service operation or shared SDK API.
Preserve the existing gateway, service authorization and provider behavior.

The deployment fixture deploy/preflight-state.test.mjs SHALL load the actual
HTML/CSS/application modules, compiled shared weight-and-balance modules, shared
explanation widget and existing Meta App browser assets through the maintained
static explanation server. Bind its owned listener to loopback port zero; use
only fresh browser contexts and synthetic v1 records. A trusted operator-only
AVIATION_PREFLIGHT_BROWSER_SOURCE_ROOT may select a bounded fixed-file preimage
root; browser/request input cannot select filesystem paths. The normal source
root remains the owning application's public directory. The Preflight image must ship
the complete browser ESM dependency closure of its shared weight-and-balance entry
point, including re-exported loading-path, seating, payload, fuel-path and exact
arithmetic modules. Do not expose the remainder of the SDK as an unrelated static
root. The browser fixture must load every closure member through the static server
with JavaScript MIME and preserve its bounded request allowlist. If an operator
selects an extracted packaged public root containing aviation-sdk, use that actual
packaged closure without substituting workspace SDK modules. Missing packaged
modules must refuse qualification rather than be silently supplied by the fixture.

Qualify desktop1280x900, mobile390x844 and narrow320x740: valid legacy restore,
invalid JSON and nonboolean risk flags, storage getter/read failure, explicit
save/remove failure with editable values preserved, blank versus entered zero
loading, and successful calculation followed by relevant input/row mutation.
Also exercise unrelated risk/chart edits and profile Save without publishing
artificial flight loading. A forwarded observation of the existing explanation
context registration may inspect its getter without invoking an AI request;
verify that programmatic changes and late reference definition cannot republish
an obsolete calculation. Keep existing shared domain mathematics unchanged.

Fault injection SHALL target only the two synthetic profile/risk keys or their
storage accessor. Preserve native browser storage behavior for other keys. Observe
reads/writes/removals, navigation, errors, request bodies and loaded module MIME;
never inspect a person's browser data. Block unexpected requests before routing,
including explanation/provider submissions. Fixed local copies supply existing
hosted assets; no real provider, normal account/data, tile or paid request occurs.
These fixture routes do not establish production authentication or live data.

AVIATION_PREFLIGHT_BROWSER_OUTPUT selects a new exclusive private artifact root.
Retain per-case viewport screenshots (at most2MiB), ARIA (at most64KiB), bounded
state/request results and actual normal browser/server closure. Preserve the
accepted Linux carrier's complete selected filesystem observations, including
ctime, and existing refusing drift controls. Do not change native Mac policy,
strip attributes, force clicks, raise existing action/closure deadlines or promote
an original refused attempt. Source, browser, packaged/native, CI and affected
delivery evidence retain their individual scopes and required gates.


#### Scenario: Real browser qualification preserves its isolated boundary

- **GIVEN** fresh synthetic contexts at all three declared viewport sizes
- **WHEN** actual application modules restore, fail storage, calculate and invalidate results
- **THEN** the declared 24 cases retain bounded screenshots, ARIA and state/request observations
- **AND** unexpected/provider requests are blocked before routing, while owned browser/server shutdown and unchanged selected Linux carrier observations are required
- **AND** original refused or failed attempts remain separate from the corrected qualification
