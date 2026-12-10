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
