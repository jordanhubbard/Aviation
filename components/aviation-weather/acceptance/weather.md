# Aviation weather acceptance contract

An independent oracle loads `vectors.json` and runs every synthetic case against each
required binding. Acceptance never contacts an external weather provider.

## Requirement: METAR parsing agrees

### Scenario: Common observation fields are normalized

- **WHEN** a METAR contains gusting wind, fractional visibility, temperature, and
  multiple ceiling layers
- **THEN** every binding returns the same normalized fields and lowest ceiling

### Scenario: Variable wind remains directionless

- **WHEN** a METAR reports `VRB`
- **THEN** direction is absent while speed is retained

## Requirement: Categories and warnings agree

### Scenario: Threshold boundaries are stable

- **WHEN** the shared visibility and ceiling cases are classified
- **THEN** every binding returns the declared category

### Scenario: Reported no ceiling and unavailable sky data differ

- **WHEN** the METAR category vectors include observed ceilings, explicit
  no-ceiling groups, missing inputs, contradictory groups or remarks
- **THEN** both bindings return the declared category and nullable observed
  measurements without inventing a numerical observation

### Scenario: Operational warnings are deterministic

- **WHEN** visibility, ceiling, and wind cross warning thresholds
- **THEN** every binding returns identical warning text in identical order

## Requirement: Provider normalization agrees

### Scenario: OpenWeatherMap data is converted

- **WHEN** a synthetic provider payload is normalized
- **THEN** units, rounding, airport identity, conditions, and missing METAR agree

## Requirement: AWC JSON acquisition preserves product fidelity

Shared vectors SHALL independently cover all six exact product/parameter plans,
normalization, forty-station compatibility, unknown/missing keys, invalid products,
station syntax and numeric boundaries. Invalid requests SHALL invoke no transport.
Populated, empty and nested/null/unknown-field report vectors SHALL preserve all
records and ordering. Non-list and non-record responses SHALL fail; transport
failure SHALL invoke once without retry and expose no transport error detail.
Application integration SHALL preserve source/status envelopes, full raw TAFs and
mixed route-batch failures. Existing raw-METAR cache/fallback tests SHALL still pass.

## Requirement: Pressure-level provider semantics agree

Independent shared vectors SHALL cover all eight pressure levels, first-occurrence
deduplication, exact variable/request ordering, numeric/boolean/range failures,
aligned raw results including nulls and unknown fields, every unit mismatch,
missing/misaligned arrays, empty/oversized time arrays and bad UTC offsets.
Supplemental binding checks SHALL reject nonfinite/huge numbers before transport.
One-call transport failures SHALL not retry or retain private exception details.
Application integration SHALL use actual integer enum levels, preserve cache
equivalence/envelopes and exercise existing timeout/post-download byte bounds.

## Requirement: Common SDK CI runs

### Scenario: Weather authority or a realization changes

- **WHEN** this Component, its vectors, a binding, package metadata, or the SDK workflow
  changes
- **THEN** the TypeScript and Python conformance adapters run independently

## Requirement: Station catalogs are complete and portable

Both bindings SHALL execute shared independent synthetic vectors for raw row
fidelity/order, all sentinel edges, unlocated TAF identities, whole-catalog
failures, numeric/identifier drift and 50,000/50,001 row boundaries. Supplemental
checks reject nonfinite and huge numeric values. Acquisition tests assert the
fixed URL and one-call failure behavior without private context. Real application
transport tests cover gzip CRC/truncation/trailing/concatenated rejection, both
byte ceilings, timeout, cache/source compatibility and route discovery. Existing
weather operations remain compatible; no live provider is needed by acceptance.


### Scenario: Credential authority precedes cached OpenWeather responses

With a private native-client fixture and intercepted fixed-URL HTTP, warm a cache
under an enrolled key, rotate it, and revoke it. Verify current credentials govern
each invocation; rotation misses the old partition and revocation makes zero HTTP
requests and returns neither fresh nor stale data. Cover atomic canonical/alias
selection, store errors, malformed records/values, conflicting explicit/environment
values, and E2E denial before helper access. Preserve never-managed/unenrolled
compatibility, same-identity five-minute hits and stale provider-error fallback;
rotation plus provider failure must not reuse the old partition. Error messages,
tracebacks and cache keys must omit raw credentials. Exercise the actual Planner
weather route through its service-bound compatibility adapter. All transports and
credentials are synthetic; no real provider calls or normal store access.
