# Aviation weight and balance acceptance contract

An independent oracle loads `vectors.json` and exercises every represented operation
against the common realization.

## Requirement: Envelope interpolation is deterministic

### Scenario: Weight lies between two rows

- **WHEN** a valid weight lies between envelope rows
- **THEN** forward and aft limits are linearly interpolated from those rows

### Scenario: Weight is outside the envelope

- **WHEN** a weight lies below the first row or above the last row
- **THEN** the operation returns no limits rather than clamping to an endpoint

## Requirement: Flight conditions share one loading model

### Scenario: Fuel is burned in flight

- **WHEN** planned burn does not exceed takeoff fuel
- **THEN** takeoff and landing conditions use the same empty aircraft and station
  moments with their respective fuel quantities

## Requirement: Invalid input fails closed

### Scenario: Envelope rows are malformed

- **WHEN** an envelope has fewer than two rows, repeated weights, non-finite values,
  or a forward limit aft of its aft limit
- **THEN** the operation reports failure rather than treating the envelope as absent

### Scenario: Planned burn exceeds loaded fuel

- **WHEN** planned fuel burn is greater than takeoff fuel
- **THEN** the operation reports failure and returns no loading result

## Requirement: Bundled loading profiles are qualified

### Scenario: C172S loading data is requested

- **WHEN** the bundled profile is requested by profile ID or linked aircraft-profile ID
- **THEN** its identity, sample empty record, station arms, baggage limits, fuel data, and
  normal-category envelope match the Component vector

### Scenario: An aircraft link or profile structure is invalid

- **WHEN** a declared invalid profile mutation is applied
- **THEN** construction fails before the profile reaches an application

## Requirement: Loading limits remain visible

### Scenario: Fuel, a station, or a station group exceeds its profile limit

- **WHEN** the calculator receives an otherwise valid load above that limit
- **THEN** it returns a specific problem and marks the condition outside limits

## Requirement: Continuous envelope checks have analytical witnesses

### Scenario: Interior failure survives passing endpoints

- **GIVEN** synthetic linear mass/moment paths with analytically known forward or
  aft clearance minima strictly between valid endpoints
- **WHEN** each portable binding evaluates the path
- **THEN** it reports outside-envelope with the interior vertex witness

### Scenario: Knots, envelope crossings and signed datums are preserved

- **WHEN** a path crosses an envelope row or a tank-geometry path knot, or uses
  zero/negative moments and CG limits
- **THEN** every represented interval is checked, limits are never clamped and all
  bindings agree on containment and witness positions

### Scenario: Bounded finite arithmetic cannot establish containment

- **WHEN** input has duplicate or missing endpoint progress, invalid bounds,
  nonfinite values, bools, overflow, or exceeds the witness budget
- **THEN** evaluation fails without returning a successful partial path

## Requirement: Empty-condition normalization preserves paired quantities

### Scenario: Signed or zero empty position is supplied

- **WHEN** a positive weight has one finite signed arm or moment
- **THEN** both bindings return a consistent weight/moment/CG triple without
  requiring the unloaded condition to be inside a loaded-flight envelope

### Scenario: Empty position is ambiguous or arithmetic is not finite

- **WHEN** both/neither position, bools, nonnumeric values or overflowing products
  are supplied
- **THEN** normalization refuses a successful condition

## Requirement: Explicit fuel geometry becomes a complete loading path

`loading-assembly-vectors.json` supplies the Component-owned analytical cases;
realizations must match its distributed SDK copy and every expected knot.

### Scenario: Piecewise tank geometry hides an endpoint-only pass

- **GIVEN** fixed signed station moments and a tank curve with an interior loading
  condition beyond a supplied envelope, despite passing flight endpoints
- **WHEN** each binding builds and evaluates the loading path
- **THEN** the curve breakpoint appears with independently known mass/moment and
  the continuous check reports the intermediate violation.

### Scenario: Several tanks burn at different declared rates

- **WHEN** explicit states cross different tank-curve rows within one interval
- **THEN** each tank breakpoint and all declared states are retained, fixed station
  mass/moment stays unchanged, and TS CJS/ESM/Python results agree.

### Scenario: A partial or unsupported loading cannot be assembled

- **WHEN** a tank quantity is missing/increasing/over capacity, geometry is ambiguous
  or incomplete, IDs repeat, data is nonfinite, arithmetic overflows, a required
  split loses resolution or the path exceeds 256 knots
- **THEN** refuse a successful partial path without changing any input.

## Requirement: Complete-input loading checks retain every constraint

`loading-constraints-vectors.json` owns the analytical complete-input cases.

### Scenario: Different known constraints independently fail

- **WHEN** an otherwise passing load exceeds an individual station limit, a
  combined group limit, a ramp/takeoff/landing/zero-fuel limit or a declared tank
  imbalance rule
- **THEN** the matching negative margin is retained and the overall result fails,
  even when other conditions and the continuous CG envelope pass.

### Scenario: Exact boundaries and explicit nonapplicability

- **WHEN** masses and tank differences equal their maxima, with all other
  constraints satisfied and declared not-applicable reasons retained
- **THEN** zero margins pass inclusively and both bindings agree on every margin.

### Scenario: Constraint knowledge or topology is missing

- **WHEN** a required limit is absent/null, not-applicable reason is blank,
  group/rule references are unknown/repeated, takeoff is not an entered state or
  numeric/work bounds fail
- **THEN** refuse a successful partial result without mutating inputs.

## Requirement: Mission fuel keeps carried fuel, burn and reserve distinct

`mission-fuel-vectors.json` owns analytical explicit/duration cases. Both bindings
must preserve unknown landing fuel for unknown trip burn; accept explicit gallons
without GPH; apply declared taxi/climb/cruise/reserve terms; and refuse boolean,
nonfinite, overflowing, ambiguous, over-burned and missing-rate/time input. No
capacity or W&B fit may be inferred solely from a successful fuel calculation.

The additive signed loading assembly refuses loss of an entered nonzero
contribution: nonzero mass/moment products and empty-condition CG division may
not underflow to zero, and adding two nonzero mass/moment/group contributions
may not round to either unchanged operand. Exact signed cancellation and actual
zero arms/quantities remain valid. Refusal is unresolved numerical computation,
never a within-limits or proved-no-solution result. TypeScript/Python and compiled
CJS/ESM must consume the same Component-owned negative vectors; legacy v0.2
validation behavior remains unchanged.

### Scenario: Portable fuel results preserve the same unknown landing condition
- **GIVEN** the Component-owned explicit-gallons and duration/reserve vectors
- **WHEN** TypeScript CJS/ESM and Python evaluate each declared input
- **THEN** match every finite phase quantity and unknown result, and refuse every malformed or unsupported case without mutating its input.

## Requirement: Bounded seating has independent completeness evidence

The realization consumes [seating-vectors.json](seating-vectors.json), distributed
exactly to SDK conformance. Exercise the public TypeScript/Python exports and
compiled CJS/ESM bindings; compare complete results to an independent brute-force
permutation/Cartesian oracle for small spaces.

- Equal-weight symmetry preserves every distinct numeric loading; unequal
  occupant weights retain their different assignments and include crew once.
- Required/crew/cardinality constraints hold for every emitted assignment.
- Assignment/node exhaustion preserves a valid prefix and incomplete coverage;
  an empty truncated result cannot claim infeasibility.
- Exactly exhausted output capacity may be complete only without another valid
  assignment; eight equal anonymous occupants retain their one complete loading.
- Invalid/duplicate/partial identifiers, sparse/nonnumeric inputs, unknown fields
  and invalid work bounds refuse before search. Input data remains unchanged.

Provide bounded continuous payload allocation and a continuous-path replacement
moment window under the owning interface. Acceptance must include interior-only
CG splits, capacity/group limits (including overlaps and fixed loads), signed/zero
arms, independent small-polytope witnesses, outward-bound counterexamples,
unchanged inputs and work/numerical exhaustion. TS/Python and compiled CJS/ESM
consume exact shared vectors; no sampled/unfinished search proves infeasibility.

Fuel-path proposal acceptance covers no/zero fuel, asymmetric capacities, zero
and overlapping imbalance rules, distinct taxi/landing quantities, fixed exact
sums, numerical/work/node exhaustion, input immutability and cross-binding
determinism. Full application composition must preserve saved fuel paths, refuse
invented flight placements and recheck proposed paths with actual tank curves.

### Scenario: Exhausted seating enumeration cannot prove no solution
- **GIVEN** a bounded seating problem with an independent small-space oracle
- **WHEN** enumeration completes or exhausts its assignment/node budget
- **THEN** match complete numeric assignments when complete, retain a valid explicitly incomplete prefix on exhaustion, and never treat an empty truncated prefix as infeasibility.

## Portable retained conformance inputs

The distributed loading-path, empty-condition, loading-assembly,
loading-constraints, mission-fuel, seating, payload and fuel-path vectors shall
remain sufficient to execute the SDK's numeric conformance in a relocated
implementation-only workspace. Tests shall always read and validate the packaged
vectors. When the owning Component acceptance directory is present, the tests
shall require its corresponding file and exact byte equality; a missing file,
malformed packaged JSON or different bytes shall refuse qualification. Absence of
the external Component directory in a retained implementation does not establish
Component-authority comparison, independent review or native acceptance.

### Scenario: Authoring and relocated SDK conformance

Given an authoring checkout with the Component acceptance directory, every
packaged vector must match its owning file exactly. Given a retained copy of only
the declared implementation, the same numeric cases execute using the distributed
vectors without reaching outside that copy. A present authority directory with a
missing or altered vector fails rather than silently degrading the comparison.

## Static range TypeScript browser binding

The additive `staticStationRanges` binding must preserve signed and zero arms,
explicit station/gross bounds and envelope coverage. Qualify an interval that is
only feasible after adding weight, a singleton tangent point, disjoint intervals,
zero capacity, unchanged inputs, nonfinite refusal, independent direct CG samples
and endpoint rechecks through the common path evaluator. This binding does not
claim a new HTTP operation, aircraft qualification or Python API.
