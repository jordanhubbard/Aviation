# Aviation weight and balance interface

`aviation.weight-balance` is a pure, side-effect-free capability using pounds, inches
from datum, pound-inches, and US gallons.

| Operation | Inputs | Result |
| --- | --- | --- |
| Loading-profile lookup | loading-profile ID or linked aircraft-profile ID | immutable qualified profile, or no match |
| Loading-profile validation | profile and linked `aviation.aircraft` record | immutable profile or typed failure |
| Envelope interpolation | ordered or unordered weight/forward/aft rows and weight | forward/aft limits, or no limits outside a valid envelope |
| Loading calculation | empty aircraft, maximum gross, fuel arm/density, named station arms, station weights, takeoff fuel, planned burn, envelope | takeoff and landing weight, CG, limits, problems, and within-limits state |
| Loading assembly (0.3) | empty condition, fixed stations, tank geometry and explicit usable-fuel states | zero-fuel condition and every piecewise-linear loading knot |
| Continuous envelope check (0.3) | loading knots and signed envelope rows | containment plus endpoint/interior witnesses |
| Loading constraint evaluation (0.3) | complete supplied assembly, station/group, phase and tank-rule constraints | continuous envelope result and individual margins |
| Mission fuel planning (0.3) | explicit carried fuel/burn, or cruise time/rate plus declared phase and reserve inputs | carried, takeoff, landing, trip and reserve quantities with explicit unknowns |
| Bounded seating enumeration (0.3) | installed seats, occupant weights, crew/required positions and work bounds | deterministic assignments with explicit enumeration coverage |

Envelope interpolation is linear between adjacent rows. A condition is within limits
only when its weight does not exceed maximum gross, its weight is represented by the
entered envelope, and its CG lies inclusively between the interpolated limits.

Invalid input produces a typed failure. An out-of-envelope weight is a valid calculated
condition with absent limits and an explicit problem; it is not silently clamped.

A loading profile contains stable profile and aircraft-profile IDs, display name, sample
empty weight and moment, maximum gross weight, usable fuel capacity, fuel arm and density,
ordered station definitions, optional station and group limits, and an envelope. Bundled
profile weight and fuel limits must agree with the linked `aviation.aircraft` record.
Exceeding usable fuel, station, group, maximum gross, or CG limits yields an explicit
calculated problem. Empty-aircraft values remain replaceable airframe-specific inputs.

Adding an operation is backward compatible. Removing or renaming an operation,
changing units, profile-link or interpolation semantics, or widening accepted invalid
input is a breaking interface change.

## Additive loading-path operation (0.3)

`evaluateLoadingPath` / `evaluate_loading_path` takes 2..256 knots
`{progress, weight, moment}` with strictly increasing progress from exactly 0 to 1,
positive finite weight and finite signed moment; plus 2..256 unordered envelope rows
`{weight, forward, aft}` with distinct positive weights and finite signed CG limits,
forward <= aft. Between knots, both mass and moment are linear in progress. Units
remain pounds, inches and pound-inches. Boolean and nonnumeric values are invalid.

It returns `{withinEnvelope, checks}`. Each check supplies progress, weight, moment,
CG, interpolated forward/aft limits (or null outside coverage), and an inclusive
within-envelope flag. Checks include path knots, envelope weight crossings and any
interior vertex of either quadratic moment clearance. Thus a successful result
covers the supplied continuous path, not merely regularly spaced samples. Duplicate
progress witnesses are coalesced and sorted. More than 4096 distinct witnesses,
invalid input, nonfinite intermediate arithmetic or numerical loss of a required
interior split produces a typed failure, never a successful partial check.

The result deliberately identifies envelope containment only. Weight limits,
station/group constraints, fuel capacity/balance/sequence, source applicability,
unknown data and flight eligibility require their separate application checks.
The legacy loading API and its validation remain unchanged.

## Additive empty-condition normalization (0.3)

`resolveEmptyCondition` / `resolve_empty_condition` takes a positive finite weight
and exactly one finite signed `arm` or `moment`, returning `{weight, moment, cg}`.
Moment is weight times arm when arm is supplied; CG is moment divided by weight.
Missing/both positions, booleans, nonnumeric values and nonfinite arithmetic fail.
This supports consistent statistical representative conditions without moving
moment/CG formulas into an application. It does not admit source or tail authority.

## Additive loading assembly (0.3)

`buildLoadingPath` / `build_loading_path` accepts four arguments:

- `empty`: exactly `{weight, moment}`, positive empty weight and signed moment;
- `stations`: 0..32 `{id, weight, arm}` rows, unique 1..48-character alphanumeric
  initial IDs with subsequent alphanumerics/underscore/dot/hyphen, nonnegative
  fixed pounds and signed inches from the same datum;
- `tanks`: 0..8 unique-ID tanks, exactly `{id, capacity, density, arm}` or
  `{id, capacity, density, curve}`. Usable capacity is nonnegative US gallons,
  density is positive lb/USgal. Arm is signed inches. A curve has 2..128 distinct
  `{gallons, moment}` rows (unordered accepted), spans exactly zero to capacity,
  and has zero incremental usable-fuel moment at zero gallons. Supplied moments
  are signed pound-inches; they are not moment-index values;
- `states`: 2..128 `{progress, fuel}` rows, strictly increasing progress from
  exactly 0 to 1. Each fuel object maps every declared tank ID, and no other ID,
  to its explicit nonnegative gallons <=capacity. Each tank's quantities must be
  nonincreasing. Multiple simultaneous tank burns interpolate linearly in gallons
  in each interval. No passenger/baggage movement, transfer or refuelling is inferred.

All numeric inputs and intermediate arithmetic must be finite binary64 values;
booleans, nonnumbers, unexpected fields and ambiguous geometry are invalid.
The result is `{zeroFuel:{weight,moment,cg}, knots:[{progress,weight,moment}]}`.
Zero-fuel includes empty aircraft and all fixed station loads; each knot adds the
applicable usable fuel. Curve rows crossed by a tank add knots, including during
simultaneous burn. Shared state boundaries are coalesced. More than 256 distinct
knots, lost numerical resolution of a required split, or nonfinite arithmetic
refuses the whole result. The input is never mutated.

The resulting path can be passed unchanged to `evaluateLoadingPath`. This
operation supplies no station/group/phase-limit pass, source/empty convention
admission, tank balance-rule pass or allocation/flight approval. Those constraints
remain required before a complete loading can be classified as within limits.

## Additive complete-input constraint evaluation (0.3)

`evaluateLoading` / `evaluate_loading` takes exactly one object with required keys:
`empty`, `stations`, `tanks`, `states`, `envelope`, `stationGroups`, `fuelRules`,
`phaseLimits`, `takeoffProgress`.

`empty`/`tanks`/`states` match loading assembly; each station adds required `limit`.
A limit is exactly `{maximum: finite nonnegative pounds}` or
`{notApplicable: nonblank reason of at most 256 characters}`. Unknown/null or
omitted limits are invalid. `phaseLimits` maps exactly `ramp`, `takeoff`, `landing`
and `zeroFuel` to these limits. `takeoffProgress` must exactly name an entered
fuel state (0 or 1 allowed); ramp is the first state and landing the last.

`stationGroups` has 0..32 `{id,stationIds,maximum}` rows. IDs are unique in the
group registry; stationIds contains 1..32 unique known station IDs. Maximum is
finite nonnegative pounds. `fuelRules` has 0..16 `{id,tankIds,maximumImbalance}`
rows, with unique rule IDs, 1..8 unique known tank IDs and a finite nonnegative
US-gallon maximum difference between any two member tanks. Zero represents an
explicit equal-quantity rule. All IDs use the assembly identifier syntax.

The result contains `withinLimits`, `zeroFuel`, `knots`, `envelope` (the full
continuous check), `phaseConditions`, `stationMargins`, `groupMargins` and
`fuelRuleMargins`. Each mass margin reports `id` or `phase`, `weight`, `maximum`,
`margin=maximum-weight`, `notApplicable` and `withinLimit`; nonapplicable maximum
and margin are null with the supplied reason. Phase conditions additionally
report moment and CG. Group margins always have numeric maximum/margin and null
notApplicable. Tank-rule margins report id, entered-state progress, maximum,
actual imbalance, margin and withinLimit. Between entered states each tank
quantity is linear, so the maximum pairwise absolute difference cannot exceed
its endpoint maximum; all entered states are checked. Curve geometry breakpoints
remain part of the separate continuous envelope result.

`withinLimits` is true only when every supplied applicable constraint and the
continuous envelope pass. Constraint violations return structured negative
margins; invalid/unknown/unsupported inputs, overflow and bounded/numerical
failure throw, never return a passing partial result. Inputs are never mutated.
This proves the supplied numerical constraints only. Source completeness,
applicability, fuel/empty convention, seating/crew eligibility and flight-use
admission remain required application policy.

## Additive mission fuel arithmetic (0.3)

`planMissionFuel` / `plan_mission_fuel` accepts exactly one of:

- `{mode:'duration',cruiseHours,cruiseGPH,taxiGallons,climbGallons,reserveMinutes,reserveGPH}`.
  Cruise time/rate are positive. Taxi/climb gallons and reserve minutes are
  nonnegative. Reserve GPH is positive when reserve minutes >0; when minutes =0
  it may be null or positive. Rates describe total aircraft US gal/hour.
- `{mode:'explicit',rampGallons,taxiGallons,totalBurnGallons}`. Ramp/taxi gallons
  are nonnegative and taxi <=ramp. Total burn is null (trip burn unknown), or is
  nonnegative with taxi <=total burn <=ramp. It includes taxi, not only airborne burn.

All numeric values and arithmetic must be finite binary64; bools/non-numbers,
unexpected fields, inconsistent quantities, positive-product underflow and
complete loss of a positive duration-mode fuel term during addition refuse a result. Inputs are
unchanged. Duration cruise gallons =hours*rate; reserve gallons =minutes/60*its
explicitly supplied applicable rate (zero when minutes are zero); total trip burn
=taxi+climb+cruise; ramp fuel =trip burn+reserve. Takeoff fuel =ramp-taxi; duration-mode landing
fuel is the computed reserve, and explicit-mode landing fuel =ramp-total burn. No reserve duration, phase rate, duration or density is
invented.

Both return exactly `rampGallons`, `takeoffGallons`, `landingGallons`,
`totalBurnGallons`, `taxiGallons`, `climbGallons`, `cruiseGallons`, `reserveGallons`.
Explicit mode leaves climb/cruise/reserve gallons null; unknown total trip burn
also leaves landing gallons null. Remaining explicit-mode fuel is not labelled
an approved reserve. This pure operation admits neither source applicability,
capacity/loading feasibility nor operational flight approval.

The additive signed loading assembly refuses loss of an entered nonzero
contribution: nonzero mass/moment products and empty-condition CG division may
not underflow to zero, and adding two nonzero mass/moment/group contributions
may not round to either unchanged operand. Exact signed cancellation and actual
zero arms/quantities remain valid. Refusal is unresolved numerical computation,
never a within-limits or proved-no-solution result. TypeScript/Python and compiled
CJS/ESM must consume the same Component-owned negative vectors; legacy v0.2
validation behavior remains unchanged.

## Bounded occupant seating enumeration (additive 0.3)

enumerateSeating / enumerate_seating is a pure SDK operation over one closed
input object with exactly seatIds, occupantWeights, crewSeatIds, minimumCrew,
requiredSeatIds, maxAssignments and maxNodes. Seat/crew/required IDs use the common
1..48-character ASCII loading identifier grammar. seatIds is a unique nonempty
list of at most eight installed positions; occupantWeights contains one to eight
positive finite lb values, including every pilot/crew member. Crew and required
IDs are unique known seat subsets. minimumCrew is an integer from zero to eight.
maxAssignments is an integer 1..4096; maxNodes is an integer 1..200000. Numeric
integer-valued representations are accepted consistently in TS/Python; booleans,
unknown fields, nonnumbers, invalid bounds and identity aliases are refused.

Return {assignments, complete, examinedNodes}. Each assignment gives one distinct
seat ID per original occupant index, includes every required position and at
least minimumCrew declared crew positions. Input is unchanged. Seat IDs are
searched in ascending ASCII order. Equal-weight anonymous occupants are
interchangeable: their seat IDs ascend in original occupant-index order so their
identical numeric loading is not searched repeatedly. This symmetry does not
apply to unequal weights, named-person qualifications or externally fixed
placements; callers must not infer person eligibility from equal mass.

A DFS node is charged before checking/pruning its partial assignment. Missing
required-seat/crew/cardinality capacity may prune a branch. Stop at the first
node beyond maxNodes or first additional valid assignment beyond maxAssignments;
complete is false and only the already collected prefix is returned. Exactly
filling a budget can still be complete when no eligible remainder exists.
Known impossible cardinalities/requirements can return empty and complete.
The result covers supplied seat constraints only: it does not assess weight/CG,
baggage/fuel placement, source applicability, flight use or whole-aircraft fit.

Loading/seating identifiers require the entire ASCII token to match. Trailing line terminators are invalid, not accepted through end-of-line regex-anchor behavior.

## Continuous payload allocation and moment window (additive 0.3)

allocatePayload / allocate_payload takes a closed object with totalWeight,
stations, groups, momentWindow, maxNodes and maxWork. Stations are zero to 32
unique {id,arm,maximum} rows; groups are zero to 32 unique
{id,stationIds,maximum,fixedWeights} rows. Group station IDs are unique known
payload stations; fixedWeights is a zero-to-32 list of known nonnegative masses
already in that group. IDs use the existing whole ASCII loading grammar.
Masses/maximums are finite [0,1e6] lb, arms finite [-1e6,1e6] in.
momentWindow is null or a closed {minimum,maximum} finite ordered interval in
[-1e12,1e12] lb-in. maxNodes is integer 1..4096, maxWork integer 1..2000000.

Search the continuous nonnegative payload polytope with the exact requested
binary64 total, station and overlapping group bounds and optional moment interval.
Use conservative outward-rounded interval bounds for rejection/tightening;
numerical uncertainty must not prune a feasible box. Greedy fill proposals and
convex moment interpolation are guides, not infeasibility proofs. Recheck every
returned proposal's finite mass/moment and all constraints. No tolerance turns
an outside allocation into a witness. Resource counts are explicit, and zero/
signed values remain meaningful. Return {status,allocation,totalWeight,moment,
examinedNodes,work,unresolvedNodes,reason}; status is witness-found, infeasible
(only after every box is safely rejected), or indeterminate. Nonrepresentable
unresolved boxes and exhausted work never prove infeasibility. No aircraft/source
or flight approval or physical luggage fit is inferred.

payloadMomentWindow / payload_moment_window takes {knots,envelope,assignedMoment}.
It reuses continuous loading-path checks to derive an outer allowed replacement
payload-moment interval for an unchanged supplied weight/path shape. Return
{status,minimum,maximum,checks}, with status available or infeasible. Bounds use
outward-rounded arithmetic; all required endpoint/interior witnesses and coverage
are retained. Inputs obey the existing loading-path contract and finite moment.
This window guides allocation; the complete constructed loading must be rechecked
by the common kernel. It is not permission to change fuel/occupants in flight.

Payload witness equality and group/moment comparisons use the exact rational
values represented by the supplied binary64 numbers. Displayed moment rounds
the exact sum once; a nonzero moment that rounds to zero is refused. Box bounds
expand each arithmetic result by one binary64 step toward the enclosing side.
Node splitting visits the lower half first, choosing the first widest station
in sorted ASCII ID order. Counts and proposals are deterministic in TS/Python.
A work unit is charged for each interval add/subtract/product, exact sum or
moment term, proposal check and greedy step/group check. Input validation and
bounded collection traversal are outside that arithmetic work count.

## Proposed fuel loading paths (additive 0.3)

proposeFuelPaths / propose_fuel_paths is pure planning proposal generation over a
closed input {rampGallons,takeoffGallons,landingGallons,tanks,rules,maxPlans,
maxNodes,maxWork}. Totals are finite 0..1e6 US gallons, ordered ramp >= takeoff >=
landing. Tanks are zero to eight unique {id,capacity} rows; rules zero to 16 unique
{id,tankIds,maximumImbalance} rows with two to eight unique known tank IDs.
Capacities/imbalances are finite 0..1e6 gallons, IDs use the whole ASCII loading
grammar. maxPlans is integer 1..128, maxNodes 1..8192, maxWork 1..2000000.
Booleans, unknown fields, nonfinite numbers, identity aliases and invalid bounds
are refused. Return unchanged input and deterministic TS/Python proposals.

Connected zero-imbalance rules share equal-quantity units; use their minimum
member capacity. Propose equal-level, capacity-proportional and cyclic/reversed
greedy ramp quantities, plus bounded dyadic convex mixes of greedy corners.
For each ramp proposal try proportional, equal-level, forward and reverse
retention at takeoff and landing, never adding fuel to a tank. These are planning
strategies, not declared aircraft fuel-management procedures. Validate every
accepted state's exact binary64-rational sum, per-tank capacities, all supplied
imbalance bounds and monotonic quantities. Refuse a rounded-away nonzero total
or inequality. No arithmetic tolerance converts a failing proposal to success.
Ordinary arithmetic guides and repairs candidates; exact checks admit them.

Return {plans,complete,examinedNodes,work,rejectedCandidates,reason}. Each plan
contains {states,takeoffProgress}; each state {progress,fuel}. Use abstract
progress 0 and 1, and 0.5 for a distinct takeoff quantity; unchanged takeoff uses
progress 0. These values do not infer elapsed time or an approved burn order.
complete is always false: bounded strategies are not exhaustive continuous
fuel-path search, and no absent proposal proves aircraft infeasibility.
One node is charged before each candidate ramp/retention strategy. Arithmetic,
candidate exact-check and bounded generation steps consume explicit work units.
Stop at plan, node or work limits and retain already accepted proposals.

This operation checks supplied volume constraints only. The application must
recheck every complete occupant/baggage/fuel loading with the common continuous
mass/moment kernel, including actual density and tank-moment curves, all limits
and source applicability. Proposals never establish flight eligibility.

Fuel proposal work counts bounded distribution/generation steps, every exact
weighted-unit sum term, repair attempt, rule check and candidate strategy check.
Input/topology validation and bounded collection traversals are outside those
arithmetic units. Ramp mix fractions are generated in ascending dyadic depth
1..4, then ascending odd numerator and ascending corner-pair indices; cyclic
forward/reverse corner orders start at the first sorted equal-quantity unit.
The result carries proposed volumes, not a ranked operational fuel procedure.

## Static single-station capacity ranges (additive TypeScript binding)

`staticStationRanges({fixed, arm, maximumLoad, maximumWeight, envelope})` returns
closed intervals of additional variable station **total mass** in pounds. `fixed`
is the positive assembled weight/moment of all other loads, `arm` is signed inches,
and both maxima are explicit finite nonnegative/positive bounds. Envelope rows
are the existing supplied piecewise-linear weight/CG envelope. The operation owns
no aircraft admission, structural-limit inference, fuel procedure or units policy.

Solve each forward and aft quadratic moment clearance over every envelope segment,
intersect station/gross/coverage bounds, and preserve disjoint feasible intervals.
Round endpoints inward to 0.1 lb and recheck them through the shared path evaluator.
Nonfinite/ill-conditioned computation refuses with a numerical error. Empty
intervals mean no representable 0.1-lb range under these supplied constraints, not
proof about a different aircraft/loading model. Caller bounds include known group
limits and constant-arm tank capacity; unsupported variable-arm/coupled-fuel search
must remain unavailable. Both fixed-point failure and a positive interior-only
interval require tests. The browser consumes this capability rather than copying
CG, station moments, envelope interpolation or capacity formulas.
