"""Closed paged aggregate-mission matching values; no IO or provider policy."""
from __future__ import annotations
from typing import Annotated,Literal
from pydantic import Field,model_validator
from .weight_balance_models import WBID,Digest,Mass,Gallons
from .weight_balance_calculation_models import (CalculationDTO,CalculationReport,CalculationBinding,CalculationUnits,
    APIRevision,Generation,Code,CALCULATION_LIMITS)

SEARCH_LIMITS=dict(candidates=4,perCandidate=dict(CALCULATION_LIMITS),maximumFuelWork=800000,
    maximumPayloadWork=800000,maximumSeatingEvaluations=128,maximumSeatingNodes=80000)


class MissionSearchCursor(CalculationDTO):
    after_kind: Literal['tail','configuration']
    after_id: WBID
    catalog_revision: Generation
    query_sha256: Digest


class MissionSearchRequest(CalculationDTO):
    expected_revision: APIRevision
    reference_policy: Literal['empirical-only','published-reference','include-manual-assumptions']
    mode: Literal['mission','static-carried']='mission'
    rate_policy: Literal['mission-inputs','candidate-cruise-rate']='mission-inputs'
    candidate_kinds: Annotated[list[Literal['tail','configuration']],Field(min_length=1,max_length=2)]=Field(default_factory=lambda:['tail','configuration'])
    type_id: WBID | None=None
    page_size: Annotated[int,Field(ge=1,le=4)]=4
    cursor: MissionSearchCursor | None=None

    @model_validator(mode='after')
    def candidate_scope(self):
        if len(set(self.candidate_kinds))!=len(self.candidate_kinds):raise ValueError('Candidate kinds must be unique')
        self.candidate_kinds=[kind for kind in ['tail','configuration'] if kind in self.candidate_kinds]
        if self.cursor is not None and self.cursor.after_kind not in self.candidate_kinds:
            raise ValueError('Cursor kind is outside the candidate scope')
        return self


class MissionSearchTarget(CalculationDTO):
    kind: Literal['tail','configuration']
    id: WBID
    revision: APIRevision
    label: Annotated[str,Field(min_length=1,max_length=256)]


class MissionSearchRankMetric(CalculationDTO):
    status_group: Literal['fit','violation','insufficient-data','indeterminate']
    data_quality: Literal['actual-tail','empirical-mean','published-typical','handbook-example','manual-assumption','unresolved']
    minimum_weight_margin_lb: float | None


class MissionSearchCandidate(CalculationDTO):
    target: MissionSearchTarget
    status: Literal['within-supplied-limits','constraint-violation','allocation-violation','insufficient-data','indeterminate']
    rank: Annotated[int,Field(ge=1,le=4)]
    rank_metric: MissionSearchRankMetric
    report: CalculationReport | None
    missing: Annotated[list[Code],Field(max_length=512)]


class MissionSearchCoverage(CalculationDTO):
    scope: Literal['one-cursor-bounded-page']
    starts_at_catalog_beginning: bool
    all_remaining_enumerated: bool
    verification_complete: bool
    outcomes_complete: bool
    response_limited: bool
    enumerated_candidates: Annotated[int,Field(ge=0,le=4)]
    captured_contexts: Annotated[int,Field(ge=0,le=4)]
    calculated_reports: Annotated[int,Field(ge=0,le=4)]
    returned_candidates: Annotated[int,Field(ge=0,le=4)]
    ranking_scope: Literal['returned-page']
    enumeration_order: Literal['tail-first-then-ASCII-record-id']
    rank_ties: Literal['equal-status-group-quality-and-margin-share-rank']


class MissionSearchLoad(CalculationDTO):
    total_occupants: Annotated[int,Field(ge=1,le=8)]
    occupant_weight_mode: Literal['assumed-average','individual']
    assumed_occupant_weight_lb: Mass | None
    occupant_weights_lb: Annotated[list[Mass],Field(max_length=8)]
    baggage_weight_lb: Mass
    fuel_input_mode: Literal['explicit-gallons','duration']
    fuel_gallons: Gallons | None
    duration_hours: Annotated[float,Field(ge=0)] | None


class MissionSearchPage(CalculationDTO):
    schema_version: Literal['aviation/wb-mission-search@1']
    planning_only: Literal[True]
    mission: CalculationBinding
    catalog_revision: Generation
    query_sha256: Digest
    reference_policy: Literal['empirical-only','published-reference','include-manual-assumptions']
    rate_policy: Literal['mission-inputs','candidate-cruise-rate']
    fuel_path_mode: Literal['mission','static-carried']
    occupants_include_crew: Literal[True]
    units: CalculationUnits
    load: MissionSearchLoad
    ignored_saved_fields: Annotated[list[Literal['type_id','configuration_id','tail_id','occupant_seat_ids','baggage_station_weights_lb','fuel_states','takeoff_progress']],Field(min_length=7,max_length=7)]
    items: Annotated[list[MissionSearchCandidate],Field(max_length=4)]
    has_more: bool
    next_cursor: MissionSearchCursor | None
    coverage: MissionSearchCoverage

    @model_validator(mode='after')
    def page_identity(self):
        if self.has_more!=(self.next_cursor is not None):raise ValueError('Continuation requires an exact cursor')
        if self.coverage.returned_candidates!=len(self.items):raise ValueError('Returned candidate count disagrees')
        if self.next_cursor is not None and (self.next_cursor.catalog_revision!=self.catalog_revision
                or self.next_cursor.query_sha256!=self.query_sha256):
            raise ValueError('Continuation must bind this query and catalog generation')
        for item in self.items:
            if item.status=='within-supplied-limits' and (item.report is None or item.report.result_role!='witness'):
                raise ValueError('A passing search candidate requires an actual numeric witness')
            if item.report is not None:
                if (item.report.catalog_revision!=self.catalog_revision or item.report.mission.id!=self.mission.id
                        or item.report.mission.revision!=self.mission.revision or item.report.status!=item.status
                        or item.report.context_origin!='proposed-target'):
                    raise ValueError('Candidate report belongs to another source query')
                identity=item.report.aircraft.tail_id if item.target.kind=='tail' else item.report.aircraft.configuration_id
                if identity!=item.target.id or not any(binding.id==item.target.id and binding.kind==item.target.kind
                        and binding.revision==item.target.revision for binding in item.report.bindings):
                    raise ValueError('Candidate report belongs to another aircraft target')

        return self
