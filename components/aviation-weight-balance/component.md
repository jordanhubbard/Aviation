---
namespace: aviation
version: 0.3.0
display_name: Aviation weight and balance
profiles:
  - library
  - portable
sample: false
provides:
  - name: aviation.weight-balance
    version: 0.3.0
    interface:
      uri: interfaces/weight-balance.md
      pin: null
requires:
  - requirement_id: aircraft-profile-link
    capability: aviation.aircraft
    version_range: ">=0.2,<1"
    dependency_kind: runtime
    optional: false
    constraints: []
authoring_inputs:
  - kind: specification-to-source-skill
    uri: skills/specification-to-source/portable-application-implementation/SKILL.md
  - kind: specification-to-source-skill
    uri: skills/specification-to-source/portable-specification-planning/SKILL.md
workflow_definition:
  uri: workflows/production/staging/dev/workflow.md
routing_policy:
  uri: routing/production/staging/dev/routing.json
flavor_slots: []
entrypoints: []
acceptance_contracts:
  - kind: acceptance-contract
    uri: acceptance/weight-balance.md
source_dependencies: []
---
# Aviation weight and balance

This Component owns reusable aircraft loading arithmetic and qualified loading profiles:
station moments, fuel loading and burn, center of gravity, linear envelope interpolation,
station/group limits, maximum gross checks, and takeoff/landing loading conditions.
Aircraft operating identity comes from `aviation.aircraft`; current airframe empty-weight
records, entered loads, presentation, persistence, and go/no-go decisions remain
application policy.

The public surface is defined by `interfaces/weight-balance.md`. Every realization
must pass `acceptance/weight-balance.md` against the Component-owned vectors in
`acceptance/vectors.json`. Additive 0.3 operations also consume the Component-owned
`acceptance/loading-path-vectors.json`, `acceptance/empty-condition-vectors.json`,
`acceptance/loading-assembly-vectors.json`,
`acceptance/loading-constraints-vectors.json` and
`acceptance/mission-fuel-vectors.json`; SDK copies must match these exactly.

### Requirement: Applications consume one loading calculation

Applications SHALL consume `aviation.weight-balance` for calculations within this
Component's scope and SHALL NOT retain independent station, moment, CG, fuel-burn, or
envelope-interpolation formulas.

#### Scenario: A preflight application evaluates takeoff and landing

- **WHEN** it receives an aircraft profile, station loads, takeoff fuel, and planned burn
- **THEN** it obtains both conditions from the common capability

### Requirement: Invalid loading fails closed

A realization SHALL reject non-finite values, non-positive aircraft weights or fuel
density, negative loads or fuel, mismatched station arrays, and fuel burn greater than
fuel loaded. It SHALL NOT return a successful non-finite result.

#### Scenario: Planned burn exceeds takeoff fuel

- **WHEN** planned burn is greater than loaded fuel
- **THEN** calculation fails without producing takeoff or landing conditions

### Requirement: Limits remain aircraft data

The capability SHALL interpolate the supplied envelope without inventing aircraft
limits. A weight outside the supplied envelope is an explicit problem even when it is
below the separately supplied maximum gross weight.

#### Scenario: Calculated weight is outside entered rows

- **WHEN** a takeoff or landing weight is outside the supplied envelope range
- **THEN** the condition has no limits and reports an out-of-envelope problem

### Requirement: Loading profiles link to aircraft identity

Every bundled loading profile SHALL name its `aviation.aircraft` profile. Shared weight
and usable-fuel limits SHALL agree with that linked profile. Station arms, station and
group limits, fuel density, and CG envelopes SHALL retain their loading-authority
provenance.

#### Scenario: The C172S sample profile is loaded

- **WHEN** the profile is resolved by loading-profile ID or aircraft-profile ID
- **THEN** it identifies `cessna-172s`, agrees with its 2550-pound and 53-gallon limits,
  and supplies the handbook station, baggage, fuel-arm, and normal-category envelope data

### Requirement: Sample empty-aircraft data is not operational authority

The bundled C172S empty weight and moment are the handbook's sample loading values. They
SHALL be labeled as sample data and SHALL NOT be represented as the current record for a
particular airplane. An application MAY initialize a demonstration from the sample but
MUST retain any actual airframe record and entered station/fuel loads as application state.

#### Scenario: G1000 Trip Planning edits a station load

- **WHEN** a user changes an occupant, baggage, or fuel value
- **THEN** the application retains that value in its own state and passes it to the common
  calculation without mutating the shared C172S profile

The C172S profile is traceable to the Cessna Model 172S NAV III Pilot's Information
Manual, Section 2 (approved CG limits) and Section 6 (sample loading problem and loading
arrangements):
https://cessnaflighttraining.kingschools.com/secure/ccf/ccfppv1/documents/172S_PIM.pdf

### Requirement: Continuous loading paths are checked between knots

The additive loading-path operation SHALL evaluate an explicitly supplied piecewise
linear weight/moment path against a piecewise linear weight/CG envelope, including
interior extrema of each forward and aft moment clearance. Signed and zero datum
coordinates SHALL be accepted by this operation without changing legacy profile
constructors or interpolation. Missing envelope coverage SHALL fail the path check.

#### Scenario: Both endpoint CGs pass but an intermediate CG fails

- **GIVEN** a path whose endpoints satisfy the envelope but whose interior moment
  clearance becomes negative
- **WHEN** the continuous path is evaluated
- **THEN** it returns an interior witness and an outside-envelope result

This arithmetic operation owns no source admission, tank burn schedule, occupant or
baggage allocation, phase weight-limit policy, tail authority or flight approval.
Callers must supply every change in the piecewise linear weight/moment path,
including fuel tank curve breakpoints. Checking a supplied path does not prove an
unspecified or nonlinear fuel transfer or burn trajectory.

### Requirement: Fixed loading and explicit tank paths share one arithmetic model

The additive loading assembly operation SHALL combine the positive empty-aircraft
condition, fixed nonnegative station masses at signed datum arms, and explicit
per-tank usable-fuel states. Tank moments SHALL use either a supplied constant arm
or the supplied continuous piecewise-linear usable-fuel moment curve. It SHALL
insert every crossed tank-curve breakpoint before the continuous envelope check.
All tank quantities SHALL be explicit; per-tank fuel may only decrease or remain
constant between states. Unsupported transfers, additions, ambiguous geometry,
missing quantities, exceeded capacity or bounded/numerical failure SHALL refuse a
successful partial path. Unusable fuel inclusion and datum compatibility remain
source/application admission requirements, never an implicit arithmetic guess.

#### Scenario: Fuel moment changes slope between two entered states

- **GIVEN** fixed occupant/baggage loading and a supported tank moment curve
- **WHEN** declared burn crosses a curve row between ramp and landing
- **THEN** the operation returns the exact geometry breakpoint as a loading knot,
  so downstream continuous checking cannot connect only the flight endpoints.

### Requirement: Loading constraints use the same assembled conditions

An additive complete-input constraint evaluator SHALL consume explicit fixed
station loading, tank geometry/states, envelope, phase limits, station/group
limits and tank imbalance rules. It SHALL check ramp, explicitly declared takeoff,
landing and zero-fuel weights and preserve each constraint's margin. A missing
constraint is not a passing constraint: callers must supply either its known
maximum or an explicit not-applicable reason where supported. Tank imbalance
rules SHALL cover each entered fuel state and every intervening linear burn
interval. Geometry, capacity, shape, work-budget and numerical refusals SHALL
not become a successful loading. The application still owns whether supplied
constraints and not-applicable claims are complete, current and source-admitted.

#### Scenario: Envelope passes but a combined baggage limit fails

- **WHEN** the fixed loading fits the supplied CG envelope but its two baggage
  stations exceed their declared combined maximum
- **THEN** the result reports that group with a negative margin and fails the
  all-constraints result despite the envelope pass.

### Requirement: Mission fuel preserves phases and unknowns

Duration-derived fuel SHALL use explicit cruise duration/rate, taxi/climb gallons
and reserve duration/rate, keeping trip burn separate from fuel carried and reserve.
Explicit carried gallons SHALL work without GPH; missing trip burn SHALL remain
unknown landing fuel rather than a zero-burn assumption. Phase applicability,
record selection and rate/override provenance remain application policy. Both
portable bindings SHALL expose the same finite, strict pure operation.

The additive signed loading assembly refuses loss of an entered nonzero
contribution: nonzero mass/moment products and empty-condition CG division may
not underflow to zero, and adding two nonzero mass/moment/group contributions
may not round to either unchanged operand. Exact signed cancellation and actual
zero arms/quantities remain valid. Refusal is unresolved numerical computation,
never a within-limits or proved-no-solution result. TypeScript/Python and compiled
CJS/ESM must consume the same Component-owned negative vectors; legacy v0.2
validation behavior remains unchanged.

#### Scenario: Explicit carried fuel does not imply a known trip burn
- **GIVEN** finite explicit carried gallons without a declared trip burn or GPH
- **WHEN** the portable mission fuel operation evaluates the input
- **THEN** retain carried fuel, keep landing fuel unknown and avoid a zero-burn or endurance assumption in both bindings.

## Bounded occupant seating enumeration (additive 0.3)

Provide pure bounded anonymous-occupant seating enumeration alongside the loading
kernel. Preserve total-occupant counting, required/crew positions, deterministic
equal-weight symmetry and explicit incomplete coverage. The exact SDK input,
output and work semantics belong to [the interface](interfaces/weight-balance.md).

Provide bounded continuous payload allocation and a continuous-path replacement
moment window under the owning interface. Acceptance must include interior-only
CG splits, capacity/group limits (including overlaps and fixed loads), signed/zero
arms, independent small-polytope witnesses, outward-bound counterexamples,
unchanged inputs and work/numerical exhaustion. TS/Python and compiled CJS/ESM
consume exact shared vectors; no sampled/unfinished search proves infeasibility.

Provide bounded pure fuel-path proposals with explicit finite work and incomplete
coverage, preserving entered total volumes, equal/maximum-imbalance rules and
monotonic per-tank burn. Accepted volume proposals require whole-loading recheck;
they are neither a flight fuel procedure nor an infeasibility proof.
