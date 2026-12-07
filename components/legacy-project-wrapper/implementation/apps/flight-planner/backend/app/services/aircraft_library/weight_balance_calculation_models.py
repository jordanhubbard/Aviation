"""Closed values for the registered saved-mission calculator; no storage or IO."""
from __future__ import annotations
from typing import Annotated,Literal
from pydantic import BaseModel,BeforeValidator,ConfigDict,Field,model_validator
from .weight_balance_models import (WBID,Token,Text,Digest,Gallons,Mass,CohortCondition,CohortStatistics,
    CohortContributor,CohortDates,CohortReference,MissionFuelPreview,MissionFuelState)

APIRevision=Annotated[int,Field(strict=True,ge=1,le=2**63-1)]
Generation=Annotated[int,Field(strict=True,ge=0,le=2**63-1)]
Count=Annotated[int,Field(ge=0,le=2000000)]
Code=Annotated[str,Field(min_length=1,max_length=512)]
CALCULATION_LIMITS=dict(fuel_plans=8,fuel_nodes=256,fuel_work=200000,evaluations=32,
    seat_nodes=20000,payload_nodes=256,payload_work=200000)


class CalculationDTO(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)


class ActualTailBasis(CalculationDTO):
    kind: Literal['actual-tail']
    configuration_expected_revision: APIRevision | None=None


class EmpiricalMeanBasis(CalculationDTO):
    kind: Literal['empirical-mean']
    configuration_expected_revision: APIRevision


class ReferenceBasis(CalculationDTO):
    kind: Literal['reference']
    configuration_expected_revision: APIRevision
    reference_id: WBID
    reference_expected_revision: APIRevision


class CalculationTarget(CalculationDTO):
    kind: Literal['tail','configuration']
    id: WBID
    expected_revision: APIRevision


class CalculationSourceTarget(CalculationDTO):
    type_id: WBID | None
    configuration_id: WBID | None
    tail_id: WBID | None


def _conditions(value):
    if isinstance(value,str):
        if any(ord(char)<32 or ord(char)==127 for char in value):raise ValueError('Control-free fuel conditions required')
        return value.strip()
    return value


class CalculationRequest(CalculationDTO):
    expected_revision: APIRevision
    basis: Annotated[ActualTailBasis|EmpiricalMeanBasis|ReferenceBasis,Field(discriminator='kind')]=Field(default_factory=lambda:ActualTailBasis(kind='actual-tail'))
    target: CalculationTarget | None=None
    mode: Literal['mission','static-carried']='mission'
    rate_record_id: WBID | None=None
    rate_expected_revision: APIRevision | None=None
    fuel_phase: Literal['cruise','climb','taxi','mixed','unspecified']='cruise'
    fuel_conditions: Annotated[str,BeforeValidator(_conditions),Field(min_length=1,max_length=256,pattern=r'^[^\x00-\x1f\x7f]*$')] | None=None

    @model_validator(mode='after')
    def paired_rate(self):
        if (self.rate_record_id is None)!=(self.rate_expected_revision is None):
            raise ValueError('Rate identity and expected revision must be paired')
        if self.target is not None:
            if (self.target.kind=='tail')!=(self.basis.kind=='actual-tail'):
                raise ValueError('Target kind and loading basis must agree')
            if self.target.kind=='configuration' and self.target.expected_revision!=self.basis.configuration_expected_revision:
                raise ValueError('Target and basis configuration revisions must agree')
        return self


class CalculationBinding(CalculationDTO):
    id: WBID
    kind: Literal['mission','type','configuration','tail','empty_record']
    revision: APIRevision


class CalculationAircraft(CalculationDTO):
    type_id: WBID | None
    icao: Annotated[str,Field(max_length=4)] | None
    configuration_id: WBID | None
    configuration_revision: APIRevision | None
    configuration_name: Text | None
    seat_count: Annotated[int,Field(ge=1,le=8)] | None
    tail_id: WBID | None
    registration: Annotated[str,Field(max_length=12)] | None


class CalculationUnits(CalculationDTO):
    mass: Literal['lb']
    arm: Literal['in']
    moment: Literal['lb-in']
    fuel: Literal['US-gal']
    fuel_rate: Literal['US-gal/h']


class MeanEstimateBasis(CalculationDTO):
    kind: Literal['compatible-cohort-mean']
    planning_only: Literal[True]
    configuration_id: WBID
    configuration_revision: APIRevision
    catalog_revision: Generation
    fingerprint: Digest | None
    empirical_sample_count: Annotated[int,Field(ge=0,le=4096)]
    condition: CohortCondition | None
    empty_weight_lb: CohortStatistics
    empty_moment_lb_in: CohortStatistics
    paired_sample_covariance: float | None
    contributors: Annotated[list[CohortContributor],Field(max_length=4096)]
    observation_dates: CohortDates
    population_confidence_established: Literal[False]


class ReferenceEstimateBasis(CalculationDTO):
    kind: Literal['manual-assumption','published-typical','handbook-example']
    planning_only: Literal[True]
    configuration_id: WBID
    configuration_revision: APIRevision
    catalog_revision: Generation
    fingerprint: Digest | None
    empirical_sample_count: Literal[0]
    condition: CohortCondition | None
    reference: CohortReference


EstimateBasis=Annotated[MeanEstimateBasis|ReferenceEstimateBasis,Field(discriminator='kind')]


class CalculationCohortSummary(CalculationDTO):
    status: Literal['insufficient-data','references-available','empirical-mean','indeterminate']
    fingerprint: Digest | None
    empirical_sample_count: Annotated[int,Field(ge=0,le=4096)]
    exclusion_count: Annotated[int,Field(ge=0,le=16384)]
    warnings: Annotated[list[Code],Field(max_length=16)]


class CalculationLimits(CalculationDTO):
    fuel_plans: Literal[8]
    fuel_nodes: Literal[256]
    fuel_work: Literal[200000]
    evaluations: Literal[32]
    seat_nodes: Literal[20000]
    payload_nodes: Literal[256]
    payload_work: Literal[200000]


class FuelProposalCoverage(CalculationDTO):
    complete: Literal[False]
    proposals: Annotated[int,Field(ge=0,le=8)]
    examined_nodes: Annotated[int,Field(ge=0,le=256)]
    work: Annotated[int,Field(ge=0,le=200000)]
    reason: Annotated[str,Field(max_length=64)]


class CalculationCoverage(CalculationDTO):
    scope: Literal['one-saved-mission-and-selected-aircraft-context']
    complete: bool
    entered_fuel_path: bool
    evaluated_fuel_paths: Annotated[int,Field(ge=0,le=8)]
    evaluated_assignments: Annotated[int,Field(ge=0,le=32)]
    examined_seat_nodes: Annotated[int,Field(ge=0,le=20000)]
    payload_work: Annotated[int,Field(ge=0,le=200000)]
    fuel_proposals: FuelProposalCoverage | None
    limits: CalculationLimits


class OccupantAverageAssumption(CalculationDTO):
    kind: Literal['occupant-average']
    weight_lb: Mass
    occupants: Annotated[int,Field(ge=1,le=8)]
    includes_pilot_and_crew: Literal[True]


class NoFuelAssumption(CalculationDTO):
    kind: Literal['no-fuel-configuration']
    zero_landing_from_zero_carried: Literal[True]


class StaticCarriedAssumption(CalculationDTO):
    kind: Literal['static-carried-load']
    trip_burn_modelled: Literal[False]
    taxi_burn_modelled: Literal[False]
    zero_burn_for_static_calculation: Literal[True]
    flight_range_or_endurance_calculated: Literal[False]


class FuelManagementAssumption(CalculationDTO):
    kind: Literal['proposed-fuel-management']
    approved_procedure: Literal[False]
    abstract_progress_not_elapsed_time: Literal[True]


class ProposedTargetAssumption(CalculationDTO):
    kind: Literal['proposed-aircraft-context']
    saved_placements_ignored: Literal[True]


CalculationAssumption=Annotated[OccupantAverageAssumption|NoFuelAssumption|StaticCarriedAssumption|FuelManagementAssumption|ProposedTargetAssumption,Field(discriminator='kind')]


class CalculationPoint(CalculationDTO):
    weight: Annotated[float,Field(gt=0)]
    moment: float
    cg: float


class CalculationKnot(CalculationDTO):
    progress: Annotated[float,Field(ge=0,le=1)]
    weight: Annotated[float,Field(gt=0)]
    moment: float


class CalculationEnvelopeRow(CalculationDTO):
    weight: Annotated[float,Field(gt=0)]
    forward: float
    aft: float


class CalculationCGLimits(CalculationDTO):
    forward: float
    aft: float


class CalculationEnvelopeCheck(CalculationKnot):
    cg: float
    limits: CalculationCGLimits | None
    withinEnvelope: bool


class CalculationEnvelopeResult(CalculationDTO):
    withinEnvelope: bool
    checks: Annotated[list[CalculationEnvelopeCheck],Field(min_length=2,max_length=4096)]


class CalculationMargin(CalculationDTO):
    weight: Annotated[float,Field(ge=0)]
    maximum: Annotated[float,Field(ge=0)] | None
    margin: float | None
    notApplicable: Annotated[str,Field(max_length=512)] | None
    withinLimit: bool


class CalculationStationMargin(CalculationMargin):
    id: Token


class CalculationPhaseMargin(CalculationMargin):
    phase: Literal['ramp','takeoff','landing','zeroFuel']
    moment: float
    cg: float


class CalculationFuelMargin(CalculationDTO):
    id: Token
    progress: Annotated[float,Field(ge=0,le=1)]
    maximum: Annotated[float,Field(ge=0)]
    imbalance: Annotated[float,Field(ge=0)]
    margin: float
    withinLimit: bool


class LoadingCalculation(CalculationDTO):
    withinLimits: bool
    zeroFuel: CalculationPoint
    knots: Annotated[list[CalculationKnot],Field(min_length=2,max_length=256)]
    envelope: CalculationEnvelopeResult
    phaseConditions: Annotated[list[CalculationPhaseMargin],Field(min_length=4,max_length=4)]
    stationMargins: Annotated[list[CalculationStationMargin],Field(max_length=32)]
    groupMargins: Annotated[list[CalculationStationMargin],Field(max_length=32)]
    fuelRuleMargins: Annotated[list[CalculationFuelMargin],Field(max_length=8192)]


class CalculationMissionPatch(CalculationDTO):
    occupant_seat_ids: Annotated[list[Token],Field(min_length=1,max_length=8)]
    baggage_station_weights_lb: Annotated[dict[Token,Mass],Field(max_length=32,json_schema_extra={'additionalProperties':False})]
    fuel_states: Annotated[list[MissionFuelState],Field(max_length=128)]
    takeoff_progress: Annotated[float,Field(ge=0,le=1)] | None
    planned_burn_gallons: Literal[0] | None=None
    type_id: WBID | None=None
    configuration_id: WBID | None=None
    tail_id: WBID | None=None


class CalculationAllocation(CalculationDTO):
    origin: Literal['saved','proposed-not-saved']
    fuel_origin: Literal['saved','no-fuel-configuration','proposed-not-saved']
    mission_patch: CalculationMissionPatch


class TailSourceRecord(CalculationDTO):
    id: WBID
    kind: Literal['type','configuration','tail','empty_record']
    revision: APIRevision
    receipt: Digest


class TailSourceBinding(CalculationDTO):
    record_id: WBID
    source_id: WBID
    source_revision: APIRevision
    fingerprint: Digest


class TailSourceQualification(CalculationDTO):
    status: Literal['admitted','refused','indeterminate']
    missing: Annotated[list[Code],Field(max_length=512)]
    records: Annotated[list[TailSourceRecord],Field(max_length=4)]
    sources: Annotated[list[TailSourceBinding],Field(max_length=256)]
    fingerprint: Digest | None
    flight_approval: Literal[False]
    independent_value_verification: Literal[False]

    @model_validator(mode='after')
    def admission_identity(self):
        if self.status=='admitted':
            kinds={row.kind for row in self.records}
            ids={row.id for row in self.records}
            if (self.missing or self.fingerprint is None
                    or not {'configuration','tail','empty_record'}.issubset(kinds)
                    or len(ids)!=len(self.records)
                    or any(sum(row.kind==kind for row in self.records)!=1
                        for kind in ['configuration','tail','empty_record'])
                    or any(row.record_id not in ids for row in self.sources)
                    or len({(row.record_id,row.source_id) for row in self.sources})!=len(self.sources)):
                raise ValueError('Complete actual-tail source bindings are required')
            sourced={row.record_id for row in self.sources}
            if any(row.id not in sourced for row in self.records if row.kind in {'configuration','empty_record'}):
                raise ValueError('Configuration and empty records require actual source bindings')
        elif not self.missing or self.records or self.sources or self.fingerprint is not None:
            raise ValueError('Refused/exhausted qualification cannot expose partial admission')
        return self


class CalculationReport(CalculationDTO):
    schema_version: Literal['aviation/wb-calculation@1']
    mission: CalculationBinding
    aircraft: CalculationAircraft
    bindings: Annotated[list[CalculationBinding],Field(max_length=5)]
    catalog_revision: Generation
    context_origin: Literal['saved-mission','proposed-target']
    source_target: CalculationSourceTarget | None
    calculation_mode: Literal['planning','flight']
    fuel_path_mode: Literal['mission','static-carried']
    total_occupants: Annotated[int,Field(ge=1,le=8)]
    occupants_include_crew: Literal[True]
    units: CalculationUnits
    status: Literal['within-supplied-limits','constraint-violation','allocation-violation','insufficient-data','indeterminate']
    data_basis: Literal['tail-record','compatible-cohort-mean','manual-assumption','published-typical','handbook-example','unresolved-estimate']
    source_admission: Literal['not-evaluated','admitted','refused','indeterminate']
    flight_eligibility: Literal['not-evaluated','ineligible-estimated-condition','eligible-tail-data','ineligible-source-data','ineligible-loading']
    tail_source_qualification: TailSourceQualification | None=None
    estimate_basis: EstimateBasis | None
    cohort_summary: CalculationCohortSummary | None
    coverage: CalculationCoverage
    assumptions: Annotated[list[CalculationAssumption],Field(max_length=16)]
    fuel: MissionFuelPreview | None
    envelope: Annotated[list[CalculationEnvelopeRow],Field(max_length=256)]
    result_role: Literal['witness','example-failure'] | None
    result: LoadingCalculation | None
    allocation: CalculationAllocation | None
    missing: Annotated[list[Code],Field(max_length=512)]
    violations: Annotated[list[Code],Field(max_length=512)]

    @model_validator(mode='after')
    def witness_identity(self):
        if self.status=='within-supplied-limits':
            if self.result_role!='witness' or self.result is None or not self.result.withinLimits or self.allocation is None:
                raise ValueError('A passing report requires a complete numeric witness and allocation')
        elif self.result_role=='witness' or self.allocation is not None:
            raise ValueError('A failed or incomplete report cannot contain a witness allocation')
        if self.data_basis!='tail-record':
            if self.flight_eligibility!='ineligible-estimated-condition' or (self.calculation_mode=='flight' and self.result is not None):
                raise ValueError('Estimated conditions cannot qualify a flight calculation')
        qualification=self.tail_source_qualification
        flight=self.calculation_mode=='flight' and self.data_basis=='tail-record'
        if flight:
            if qualification is None or self.source_admission!=qualification.status:
                raise ValueError('Actual flight reports require their source qualification')
            if qualification.status!='admitted':
                if (self.flight_eligibility!='ineligible-source-data' or self.result is not None
                        or self.status not in {'insufficient-data','indeterminate'}
                        or not set(qualification.missing).issubset(self.missing)):
                    raise ValueError('Refused actual sources cannot enter flight arithmetic')
            else:
                bindings={(row.id,row.kind,row.revision) for row in self.bindings}
                if any((row.id,row.kind,row.revision) not in bindings for row in qualification.records):
                    raise ValueError('Source qualification must bind the actual loading records')
                passing=self.status=='within-supplied-limits'
                if self.flight_eligibility!=('eligible-tail-data' if passing else 'ineligible-loading'):
                    raise ValueError('Flight data eligibility must reflect the loading outcome')
                if passing and (not self.aircraft.tail_id or not self.aircraft.registration
                        or self.fuel_path_mode!='mission' or self.context_origin!='saved-mission'
                        or self.allocation.origin!='saved'
                        or self.allocation.fuel_origin=='proposed-not-saved'):
                    raise ValueError('Flight eligibility requires actual saved aircraft/load placements')
        elif (qualification is not None or self.source_admission!='not-evaluated'
                or self.flight_eligibility not in {'not-evaluated','ineligible-estimated-condition'}):
            raise ValueError('Nonflight results cannot carry actual-tail flight qualification')
        if self.context_origin=='proposed-target':
            if self.calculation_mode!='planning' or self.source_target is None:
                raise ValueError('Proposed target reports require a planning source identity')
            if self.allocation is not None:
                patch=self.allocation.mission_patch
                if (self.allocation.origin!='proposed-not-saved'
                        or not {'type_id','configuration_id','tail_id'}.issubset(patch.model_fields_set)
                        or patch.type_id!=self.aircraft.type_id or patch.configuration_id!=self.aircraft.configuration_id
                        or patch.tail_id!=self.aircraft.tail_id):
                    raise ValueError('Proposed target allocations must retain the real target patch')
        if (self.result is None)!=(self.result_role is None):
            raise ValueError('Numeric results require an explicit witness or example role')
        return self
