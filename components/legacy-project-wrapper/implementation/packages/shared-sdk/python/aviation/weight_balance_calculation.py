"""Generated closed calculator wire types from Planner's owning JSON schema."""
from __future__ import annotations
from typing import Literal, NotRequired, TypedDict

class WBActualTailBasis(TypedDict):
    kind: Literal['actual-tail']
    configuration_expected_revision: NotRequired[int | None]


class WBCalculationAircraft(TypedDict):
    type_id: str | None
    icao: str | None
    configuration_id: str | None
    configuration_revision: int | None
    configuration_name: str | None
    seat_count: int | None
    tail_id: str | None
    registration: str | None


class WBCalculationAllocation(TypedDict):
    origin: Literal['saved', 'proposed-not-saved']
    fuel_origin: Literal['saved', 'no-fuel-configuration', 'proposed-not-saved']
    mission_patch: WBCalculationMissionPatch


class WBCalculationBinding(TypedDict):
    id: str
    kind: Literal['mission', 'type', 'configuration', 'tail', 'empty_record']
    revision: int


class WBCalculationCGLimits(TypedDict):
    forward: float
    aft: float


class WBCalculationCohortSummary(TypedDict):
    status: Literal['insufficient-data', 'references-available', 'empirical-mean', 'indeterminate']
    fingerprint: str | None
    empirical_sample_count: int
    exclusion_count: int
    warnings: list[str]


class WBCalculationCoverage(TypedDict):
    scope: Literal['one-saved-mission-and-selected-aircraft-context']
    complete: bool
    entered_fuel_path: bool
    evaluated_fuel_paths: int
    evaluated_assignments: int
    examined_seat_nodes: int
    payload_work: int
    fuel_proposals: WBFuelProposalCoverage | None
    limits: WBCalculationLimits


class WBCalculationEnvelopeCheck(TypedDict):
    progress: float
    weight: float
    moment: float
    cg: float
    limits: WBCalculationCGLimits | None
    withinEnvelope: bool


class WBCalculationEnvelopeResult(TypedDict):
    withinEnvelope: bool
    checks: list[WBCalculationEnvelopeCheck]


class WBCalculationEnvelopeRow(TypedDict):
    weight: float
    forward: float
    aft: float


class WBCalculationFuelMargin(TypedDict):
    id: str
    progress: float
    maximum: float
    imbalance: float
    margin: float
    withinLimit: bool


class WBCalculationKnot(TypedDict):
    progress: float
    weight: float
    moment: float


class WBCalculationLimits(TypedDict):
    fuel_plans: Literal[8]
    fuel_nodes: Literal[256]
    fuel_work: Literal[200000]
    evaluations: Literal[32]
    seat_nodes: Literal[20000]
    payload_nodes: Literal[256]
    payload_work: Literal[200000]


class WBCalculationMissionPatch(TypedDict):
    occupant_seat_ids: list[str]
    baggage_station_weights_lb: dict[str, float]
    fuel_states: list[WBMissionFuelState]
    takeoff_progress: float | None
    planned_burn_gallons: NotRequired[Literal[0] | None]
    type_id: NotRequired[str | None]
    configuration_id: NotRequired[str | None]
    tail_id: NotRequired[str | None]


class WBCalculationPhaseMargin(TypedDict):
    weight: float
    maximum: float | None
    margin: float | None
    notApplicable: str | None
    withinLimit: bool
    phase: Literal['ramp', 'takeoff', 'landing', 'zeroFuel']
    moment: float
    cg: float


class WBCalculationPoint(TypedDict):
    weight: float
    moment: float
    cg: float


class WBCalculationReport(TypedDict):
    schema_version: Literal['aviation/wb-calculation@1']
    mission: WBCalculationBinding
    aircraft: WBCalculationAircraft
    bindings: list[WBCalculationBinding]
    catalog_revision: int
    context_origin: Literal['saved-mission', 'proposed-target']
    source_target: WBCalculationSourceTarget | None
    calculation_mode: Literal['planning', 'flight']
    fuel_path_mode: Literal['mission', 'static-carried']
    total_occupants: int
    occupants_include_crew: Literal[True]
    units: WBCalculationUnits
    status: Literal['within-supplied-limits', 'constraint-violation', 'allocation-violation', 'insufficient-data', 'indeterminate']
    data_basis: Literal['tail-record', 'compatible-cohort-mean', 'manual-assumption', 'published-typical', 'handbook-example', 'unresolved-estimate']
    source_admission: Literal['not-evaluated', 'admitted', 'refused', 'indeterminate']
    flight_eligibility: Literal['not-evaluated', 'ineligible-estimated-condition', 'eligible-tail-data', 'ineligible-source-data', 'ineligible-loading']
    tail_source_qualification: NotRequired[WBTailSourceQualification | None]
    estimate_basis: WBMeanEstimateBasis | WBReferenceEstimateBasis | None
    cohort_summary: WBCalculationCohortSummary | None
    coverage: WBCalculationCoverage
    assumptions: list[WBOccupantAverageAssumption | WBNoFuelAssumption | WBStaticCarriedAssumption | WBFuelManagementAssumption | WBProposedTargetAssumption]
    fuel: WBMissionFuelPreview | None
    envelope: list[WBCalculationEnvelopeRow]
    result_role: Literal['witness', 'example-failure'] | None
    result: WBLoadingCalculation | None
    allocation: WBCalculationAllocation | None
    missing: list[str]
    violations: list[str]


class WBCalculationRequest(TypedDict):
    expected_revision: int
    basis: NotRequired[WBActualTailBasis | WBEmpiricalMeanBasis | WBReferenceBasis]
    target: NotRequired[WBCalculationTarget | None]
    mode: NotRequired[Literal['mission', 'static-carried']]
    rate_record_id: NotRequired[str | None]
    rate_expected_revision: NotRequired[int | None]
    fuel_phase: NotRequired[Literal['cruise', 'climb', 'taxi', 'mixed', 'unspecified']]
    fuel_conditions: NotRequired[str | None]


class WBCalculationSourceTarget(TypedDict):
    type_id: str | None
    configuration_id: str | None
    tail_id: str | None


class WBCalculationStationMargin(TypedDict):
    weight: float
    maximum: float | None
    margin: float | None
    notApplicable: str | None
    withinLimit: bool
    id: str


class WBCalculationTarget(TypedDict):
    kind: Literal['tail', 'configuration']
    id: str
    expected_revision: int


class WBCalculationUnits(TypedDict):
    mass: Literal['lb']
    arm: Literal['in']
    moment: Literal['lb-in']
    fuel: Literal['US-gal']
    fuel_rate: Literal['US-gal/h']


class WBCandidateCanonical(TypedDict):
    value: int | float
    decimal: str
    numerator: str
    denominator: str
    unit: Literal['lb', 'in', 'lb-in', 'USgal', 'USgal/h', 'count']
    dimension: Literal['mass', 'length', 'moment', 'volume', 'rate', 'count']
    warnings: list[str]


class WBCandidateDocument(TypedDict):
    id: str
    sha256: str
    index_identity: str
    page_count: NotRequired[int | None]
    context: NotRequired[WBCandidateDocumentContext | None]


class WBCandidateDocumentContext(TypedDict):
    title: str
    kind: str
    variant: str
    revision: str
    serial_applicability: str
    scope: str
    notes: str
    tails: list[str]


class WBCandidateFieldHint(TypedDict):
    kind: Literal['configuration', 'empty-condition', 'fuel-rate', 'fuel-quantity']
    field: Literal['weight_limits.takeoff_lb', 'weight_limits.ramp_lb', 'weight_limits.landing_lb', 'weight_limits.zero_fuel_lb', 'empty_weight_lb', 'empty_position.arm_in', 'empty_position.moment_lb_in', 'fuel_burn_gph', 'usable_capacity_gal', 'seat_count']


class WBCandidatePage(TypedDict):
    page: int
    eligible_passages: int
    refused_passages: int
    limitations: list[str]


class WBCandidatePreview(TypedDict):
    schema_version: Literal['aviation/wb-numeric-candidates@1']
    planning_only: Literal[True]
    candidate_only: Literal[True]
    automatic_numeric_promotion: Literal[False]
    source_admission: Literal['not-evaluated']
    flight_eligibility: Literal['ineligible']
    request: WBCandidatePreviewRequest
    limits: WBCandidateWorkLimits
    type: WBCandidateType | None
    document: WBCandidateDocument
    facts: list[WBCandidateQuantity]
    pages: list[WBCandidatePage]
    next_after_page: int | None
    limitations: list[str]
    fingerprint: str | None
    status: Literal['indeterminate', 'candidates', 'no-candidates']
    coverage_complete: Literal[False]
    numeric_records_created: Literal[0]


class WBCandidatePreviewRequest(TypedDict):
    type_id: str
    expected_revision: int
    document_id: str
    expected_sha256: str
    expected_index_identity: str
    pages: NotRequired[list[int] | None]
    after_page: NotRequired[int]


class WBCandidateQuantity(TypedDict):
    id: str
    page: int
    page_label: str
    passage_id: int
    method: Literal['native-text', 'ocr', 'reviewed-transcription']
    start: int
    end: int
    document_text_offset: int
    raw_number: str
    raw_unit: str
    quote: str
    context: str
    context_truncated: bool
    canonical: WBCandidateCanonical
    field_hints: list[WBCandidateFieldHint]
    warnings: list[str]
    review_status: Literal['unreviewed']


class WBCandidateType(TypedDict):
    id: str
    revision: int
    icao: str
    name: str | None


class WBCandidateWorkLimits(TypedDict):
    pages: Literal[10]
    page_bytes: Literal[262144]
    text_bytes: Literal[1048576]
    lines: Literal[4096]
    line_characters: Literal[4096]
    facts: Literal[128]


class WBCohortAlias(TypedDict):
    id: str
    revision: int


class WBCohortCondition(TypedDict):
    weight: float
    moment: float
    cg: float


class WBCohortContributor(TypedDict):
    id: str
    revision: int
    observed_on: str
    source_id: str


class WBCohortDates(TypedDict):
    first: str | None
    last: str | None


class WBCohortReference(TypedDict):
    id: str
    revision: int
    basis: Literal['manual-assumption', 'published-typical', 'handbook-example']
    condition: WBCohortCondition | None
    fuel_burn_gph: float | None
    fuel_phase: Literal['cruise', 'climb', 'taxi', 'mixed', 'unspecified']
    fuel_conditions: str | None
    source_ids: list[str]
    aliases: list[WBCohortAlias]


class WBCohortStatistics(TypedDict):
    count: int
    mean: float | None
    minimum: float | None
    maximum: float | None
    sample_stddev: float | None


class WBEmpiricalMeanBasis(TypedDict):
    kind: Literal['empirical-mean']
    configuration_expected_revision: int


class WBFuelManagementAssumption(TypedDict):
    kind: Literal['proposed-fuel-management']
    approved_procedure: Literal[False]
    abstract_progress_not_elapsed_time: Literal[True]


class WBFuelNumbers(TypedDict):
    rampGallons: float
    takeoffGallons: float
    landingGallons: float | None
    totalBurnGallons: float | None
    taxiGallons: float
    climbGallons: float | None
    cruiseGallons: float | None
    reserveGallons: float | None


class WBFuelProposalCoverage(TypedDict):
    complete: Literal[False]
    proposals: int
    examined_nodes: int
    work: int
    reason: str


class WBFuelRateBinding(TypedDict):
    id: str
    revision: int
    kind: Literal['mission', 'tail', 'configuration', 'type']
    origin: Literal['mission-override', 'selected-catalog', 'reserve-explicit', 'same-as-cruise']
    label: str
    gph: float | None
    phase: Literal['cruise', 'climb', 'taxi', 'mixed', 'unspecified', 'reserve-planning']
    conditions: str | None
    source_ids: list[str]
    state: Literal['draft', 'candidate', 'entered', 'reviewed', 'rejected', 'archived']


class WBFuelRecordBinding(TypedDict):
    id: str
    revision: int
    kind: Literal['mission', 'tail', 'configuration', 'type']


class WBLoadingCalculation(TypedDict):
    withinLimits: bool
    zeroFuel: WBCalculationPoint
    knots: list[WBCalculationKnot]
    envelope: WBCalculationEnvelopeResult
    phaseConditions: list[WBCalculationPhaseMargin]
    stationMargins: list[WBCalculationStationMargin]
    groupMargins: list[WBCalculationStationMargin]
    fuelRuleMargins: list[WBCalculationFuelMargin]


class WBMeanEstimateBasis(TypedDict):
    kind: Literal['compatible-cohort-mean']
    planning_only: Literal[True]
    configuration_id: str
    configuration_revision: int
    catalog_revision: int
    fingerprint: str | None
    empirical_sample_count: int
    condition: WBCohortCondition | None
    empty_weight_lb: WBCohortStatistics
    empty_moment_lb_in: WBCohortStatistics
    paired_sample_covariance: float | None
    contributors: list[WBCohortContributor]
    observation_dates: WBCohortDates
    population_confidence_established: Literal[False]


class WBMissionFuelPreview(TypedDict):
    schema_version: Literal['aviation/wb-mission-fuel@1']
    planning_only: Literal[True]
    status: Literal['calculated', 'partial', 'insufficient-data']
    catalog_revision: int
    mission: WBFuelRecordBinding
    context: list[WBFuelRecordBinding]
    selected_rate: WBFuelRateBinding | None
    reserve_rate: WBFuelRateBinding | None
    fuel: WBFuelNumbers | None
    missing: list[str]
    warnings: list[str]
    unused_fields: list[str]


class WBMissionFuelState(TypedDict):
    progress: float
    tank_gallons: dict[str, float]


class WBMissionSearchCandidate(TypedDict):
    target: WBMissionSearchTarget
    status: Literal['within-supplied-limits', 'constraint-violation', 'allocation-violation', 'insufficient-data', 'indeterminate']
    rank: int
    rank_metric: WBMissionSearchRankMetric
    report: WBCalculationReport | None
    missing: list[str]


class WBMissionSearchCoverage(TypedDict):
    scope: Literal['one-cursor-bounded-page']
    starts_at_catalog_beginning: bool
    all_remaining_enumerated: bool
    verification_complete: bool
    outcomes_complete: bool
    response_limited: bool
    enumerated_candidates: int
    captured_contexts: int
    calculated_reports: int
    returned_candidates: int
    ranking_scope: Literal['returned-page']
    enumeration_order: Literal['tail-first-then-ASCII-record-id']
    rank_ties: Literal['equal-status-group-quality-and-margin-share-rank']


class WBMissionSearchCursor(TypedDict):
    after_kind: Literal['tail', 'configuration']
    after_id: str
    catalog_revision: int
    query_sha256: str


class WBMissionSearchLoad(TypedDict):
    total_occupants: int
    occupant_weight_mode: Literal['assumed-average', 'individual']
    assumed_occupant_weight_lb: float | None
    occupant_weights_lb: list[float]
    baggage_weight_lb: float
    fuel_input_mode: Literal['explicit-gallons', 'duration']
    fuel_gallons: float | None
    duration_hours: float | None


class WBMissionSearchPage(TypedDict):
    schema_version: Literal['aviation/wb-mission-search@1']
    planning_only: Literal[True]
    mission: WBCalculationBinding
    catalog_revision: int
    query_sha256: str
    reference_policy: Literal['empirical-only', 'published-reference', 'include-manual-assumptions']
    rate_policy: Literal['mission-inputs', 'candidate-cruise-rate']
    fuel_path_mode: Literal['mission', 'static-carried']
    occupants_include_crew: Literal[True]
    units: WBCalculationUnits
    load: WBMissionSearchLoad
    ignored_saved_fields: list[Literal['type_id', 'configuration_id', 'tail_id', 'occupant_seat_ids', 'baggage_station_weights_lb', 'fuel_states', 'takeoff_progress']]
    items: list[WBMissionSearchCandidate]
    has_more: bool
    next_cursor: WBMissionSearchCursor | None
    coverage: WBMissionSearchCoverage


class WBMissionSearchRankMetric(TypedDict):
    status_group: Literal['fit', 'violation', 'insufficient-data', 'indeterminate']
    data_quality: Literal['actual-tail', 'empirical-mean', 'published-typical', 'handbook-example', 'manual-assumption', 'unresolved']
    minimum_weight_margin_lb: float | None


class WBMissionSearchRequest(TypedDict):
    expected_revision: int
    reference_policy: Literal['empirical-only', 'published-reference', 'include-manual-assumptions']
    mode: NotRequired[Literal['mission', 'static-carried']]
    rate_policy: NotRequired[Literal['mission-inputs', 'candidate-cruise-rate']]
    candidate_kinds: NotRequired[list[Literal['tail', 'configuration']]]
    type_id: NotRequired[str | None]
    page_size: NotRequired[int]
    cursor: NotRequired[WBMissionSearchCursor | None]


class WBMissionSearchTarget(TypedDict):
    kind: Literal['tail', 'configuration']
    id: str
    revision: int
    label: str


class WBNoFuelAssumption(TypedDict):
    kind: Literal['no-fuel-configuration']
    zero_landing_from_zero_carried: Literal[True]


class WBOccupantAverageAssumption(TypedDict):
    kind: Literal['occupant-average']
    weight_lb: float
    occupants: int
    includes_pilot_and_crew: Literal[True]


class WBProposedTargetAssumption(TypedDict):
    kind: Literal['proposed-aircraft-context']
    saved_placements_ignored: Literal[True]


class WBReferenceBasis(TypedDict):
    kind: Literal['reference']
    configuration_expected_revision: int
    reference_id: str
    reference_expected_revision: int


class WBReferenceEstimateBasis(TypedDict):
    kind: Literal['manual-assumption', 'published-typical', 'handbook-example']
    planning_only: Literal[True]
    configuration_id: str
    configuration_revision: int
    catalog_revision: int
    fingerprint: str | None
    empirical_sample_count: Literal[0]
    condition: WBCohortCondition | None
    reference: WBCohortReference


class WBSourceCandidate(TypedDict):
    url: str
    title: str
    query: str
    provider: str
    purpose: Literal['weight-balance']
    maximum_installed_seats_scope: Literal[8]
    aircraft_match: Literal['unverified']


class WBSourceCoverage(TypedDict):
    complete: Literal[False]
    scope: Literal['one-bounded-type-source-search']
    source_request_attempts: int
    consumed_source_body_bytes: int
    hosts: int
    maximum_host_request_attempts: int
    bound_refusals: list[Literal['clock', 'deadline', 'requests', 'host-requests', 'pacing-clock', 'body-bytes']]


class WBSourceDiscoveryCapability(TypedDict):
    configured: bool
    provider: str | None
    status: Literal['configured', 'unconfigured', 'unavailable']


class WBSourceDiscoveryInput(TypedDict):
    type_id: str
    expected_revision: int
    variant: NotRequired[str]
    maximum: NotRequired[int]


class WBSourceDiscoveryJob(TypedDict):
    id: str
    kind: Literal['wb_discover']
    state: Literal['queued', 'running', 'completed', 'failed']
    error: str | None
    created_at: str
    updated_at: str
    request: WBSourceDiscoveryJobRequest
    type: WBSourceDiscoveryType
    has_result: bool
    result: WBSourceDiscoveryResult | None


class WBSourceDiscoveryJobPage(TypedDict):
    scope: Literal['weight-balance-discovery-jobs']
    items: list[WBSourceDiscoveryJobSummary]
    next_offset: int | None


class WBSourceDiscoveryJobRequest(TypedDict):
    type_id: str
    expected_revision: int
    variant: NotRequired[str]
    maximum: NotRequired[int]
    expected_plan_sha256: str


class WBSourceDiscoveryJobSummary(TypedDict):
    id: str
    kind: Literal['wb_discover']
    state: Literal['queued', 'running', 'completed', 'failed']
    error: str | None
    created_at: str
    updated_at: str
    request: WBSourceDiscoveryJobRequest
    type: WBSourceDiscoveryType
    has_result: bool


class WBSourceDiscoveryLimits(TypedDict):
    queries: Literal[4]
    results_per_query: Literal[20]
    candidates: Literal[40]
    search_response_bytes: Literal[1048576]
    source_requests: Literal[24]
    requests_per_host: Literal[6]
    candidate_attempts: Literal[24]
    links_per_page: Literal[4]
    pdf_bytes: Literal[16777216]
    html_bytes: Literal[1048576]
    source_bytes: Literal[33554432]
    deadline_seconds: Literal[180]
    host_interval_seconds: Literal[1]


class WBSourceDiscoveryPlan(TypedDict):
    schema_version: Literal['aviation/wb-discovery-plan@1']
    input: WBSourceDiscoveryInput
    type: WBSourceDiscoveryType
    source_plan: WBSourceQueryPlan
    limits: WBSourceDiscoveryLimits
    provider: WBSourceDiscoveryCapability
    index_policy: Literal['native-text-only-new-originals']
    automatic_model_processing: Literal[False]
    plan_sha256: str


class WBSourceDiscoveryResult(TypedDict):
    icao: str
    candidates: list[WBSourceCandidate]
    results: list[WBSourceOutcome]
    unique_originals: int
    batch_limit: int
    limit_reached: bool
    next_action: str
    candidate_attempts: int
    attempt_limit: Literal[24]
    attempt_limit_reached: bool
    plan: WBSourceQueryPlan
    queries_attempted: int
    search_errors: list[WBSourceQueryError]
    rejected_candidates: int
    coverage: WBSourceCoverage
    limits: WBSourceDiscoveryLimits
    numeric_records_created: Literal[0]
    automatic_model_processing: Literal[False]
    indexing: list[WBSourceIndexOutcome]
    index_policy: Literal['native-text-only-new-originals']


class WBSourceDiscoveryType(TypedDict):
    id: str
    kind: Literal['type']
    revision: int
    icao: str
    name: str | None


class WBSourceIndexOutcome(TypedDict):
    document_id: str
    sha256: str
    status: Literal['stored', 'indexed', 'partial', 'failed']
    action: Literal['native-indexed', 'retained-existing', 'duplicate-original', 'native-index-unavailable']
    index_identity: str | None
    representative_document_id: str | None
    error: str | None


class WBSourceOutcome(TypedDict):
    url: NotRequired[str | None]
    document_id: NotRequired[str | None]
    sha256: NotRequired[str | None]
    status: Literal['stored', 'indexed', 'partial', 'failed', 'page', 'not_pdf', 'rejected-url']
    pdf_links: NotRequired[int | None]
    error: NotRequired[str | None]


class WBSourceQueryError(TypedDict):
    query: str
    error: str


class WBSourceQueryPlan(TypedDict):
    schema_version: Literal['aviation/wb-source-plan@1']
    icao: str
    purpose: Literal['weight-balance']
    maximum_installed_seats_scope: Literal[8]
    aircraft_scope_verified: Literal[False]
    queries: list[str]
    candidate_only: Literal[True]
    automatic_numeric_promotion: Literal[False]


class WBStaticCarriedAssumption(TypedDict):
    kind: Literal['static-carried-load']
    trip_burn_modelled: Literal[False]
    taxi_burn_modelled: Literal[False]
    zero_burn_for_static_calculation: Literal[True]
    flight_range_or_endurance_calculated: Literal[False]


class WBTailSourceBinding(TypedDict):
    record_id: str
    source_id: str
    source_revision: int
    fingerprint: str


class WBTailSourceQualification(TypedDict):
    status: Literal['admitted', 'refused', 'indeterminate']
    missing: list[str]
    records: list[WBTailSourceRecord]
    sources: list[WBTailSourceBinding]
    fingerprint: str | None
    flight_approval: Literal[False]
    independent_value_verification: Literal[False]


class WBTailSourceRecord(TypedDict):
    id: str
    kind: Literal['type', 'configuration', 'tail', 'empty_record']
    revision: int
    receipt: str


__all__=['WBCalculationRequest','WBCalculationReport','WBMissionSearchRequest','WBMissionSearchPage','WBSourceDiscoveryInput','WBSourceDiscoveryJobRequest','WBSourceDiscoveryPlan','WBSourceDiscoveryJob','WBSourceDiscoveryJobPage','WBCandidatePreviewRequest','WBCandidatePreview']
