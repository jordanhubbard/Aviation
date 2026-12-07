"""Strict JSON W&B records; no store, provider, clock or flight approval.

The same models supply persistence validation and the forthcoming HTTP schema.
Partial records remain representable. Calculation admission must separately bind
current source/configuration revisions and complete loading constraints.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
import ipaddress
import math
from typing import Annotated, Literal
from urllib.parse import urlsplit

from pydantic import AfterValidator, BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from .identity import icao, tail
from .weight_balance_catalog import payload


def nonblank(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError('Text must not be blank')
    return value


def iso_date(value: str) -> str:
    if date.fromisoformat(value).isoformat() != value:
        raise ValueError('Use an ISO calendar date')
    return value


def utc_timestamp(value: str) -> str:
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError('A source timestamp must include its timezone')
    return parsed.astimezone(timezone.utc).isoformat()


def public_url(value: str) -> str:
    parsed = urlsplit(value)
    if (parsed.scheme not in {'http', 'https'} or not parsed.hostname
            or parsed.username is not None or parsed.password is not None
            or any(ord(char) <= 32 or ord(char) == 127 for char in value)):
        raise ValueError('A source URL must be an uncredentialed HTTP(S) URL')
    host = parsed.hostname.rstrip('.').lower()
    if host == 'localhost' or host.endswith(('.localhost', '.local', '.internal')):
        raise ValueError('Private source hosts are not accepted')
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if not address.is_global:
            raise ValueError('Private source addresses are not accepted')
    # Parsing is deliberately network-free. Actual acquisition must reuse the
    # library's resolved-address, redirect, size, robots and pacing protections.
    _ = parsed.port
    return value


def normalized_icao(value):
    return icao(value) if isinstance(value, str) else value


def normalized_tail(value):
    return tail(value) if isinstance(value, str) else value


WBID = Annotated[str, Field(pattern=r'^wb_[0-9a-f]{32}$')]
Digest = Annotated[str, Field(pattern=r'^[0-9a-f]{64}$')]
Token = Annotated[str, Field(min_length=1, max_length=48, pattern=r'^[a-zA-Z0-9][a-zA-Z0-9_.-]*$')]
Text = Annotated[str, Field(min_length=1, max_length=256), AfterValidator(nonblank)]
Notes = Annotated[str, Field(max_length=8192)]
Icao = Annotated[str, BeforeValidator(normalized_icao), Field(pattern=r'^[A-Z0-9]{2,4}$')]
Registration = Annotated[str, BeforeValidator(normalized_tail), Field(pattern=r'^[A-Z0-9][A-Z0-9-]{0,11}$')]
DateText = Annotated[str, Field(pattern=r'^\d{4}-\d{2}-\d{2}$', json_schema_extra={'format': 'date'}), AfterValidator(iso_date)]
Timestamp = Annotated[str, Field(min_length=20, max_length=64, json_schema_extra={'format': 'date-time'}), AfterValidator(utc_timestamp)]
SourceURL = Annotated[str, Field(min_length=1, max_length=4096, json_schema_extra={'format': 'uri'}), AfterValidator(public_url)]
Number = Annotated[float, Field(ge=-1e12, le=1e12)]
Arm = Annotated[float, Field(ge=-1e6, le=1e6)]
Mass = Annotated[float, Field(ge=0, le=1e6)]
PositiveMass = Annotated[float, Field(gt=0, le=1e6)]
Gallons = Annotated[float, Field(ge=0, le=100000)]
GPH = Annotated[float, Field(gt=0, le=100000)]
Revision = Annotated[int, Field(ge=1, le=2**63 - 1)]
RecordState = Literal['draft', 'candidate', 'entered', 'reviewed', 'rejected', 'archived']
Convention = Literal['basic-empty-includes-unusable', 'empty-excludes-unusable', 'unknown']


class Model(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, allow_inf_nan=False, validate_default=True)

    @model_validator(mode='before')
    @classmethod
    def bounded_json(cls, value):
        if isinstance(value, BaseModel):
            value = value.model_dump(mode='json')
        if isinstance(value, dict):
            payload(value)
        return value


class Review(Model):
    reviewer: Text
    reviewed_at: Timestamp
    method: Literal['operator-entry', 'source-review', 'reviewed-transcription']
    note: Text
    receipt_id: Annotated[str, Field(pattern=r'^wbr_[0-9a-f]{32}$')] | None = None
    subject_sha256: Digest | None = None


class Record(Model):
    notes: Notes = ''
    source_ids: Annotated[list[WBID], Field(max_length=64)] = Field(default_factory=list)
    state: RecordState = 'draft'
    review: Review | None = None

    @model_validator(mode='after')
    def record_consistency(self):
        if len(set(self.source_ids)) != len(self.source_ids):
            raise ValueError('Source references must be unique')
        if self.state == 'reviewed' and self.review is None:
            raise ValueError('Reviewed data needs attributed review metadata')
        return self


class BurnRecord(Record):
    fuel_burn_gph: GPH | None = Field(default=None, description='Total aircraft fuel consumption across all engines, in US gallons/hour; missing is unknown, not zero.')
    fuel_burn_phase: Literal['cruise', 'climb', 'taxi', 'mixed', 'unspecified'] = 'unspecified'
    fuel_burn_conditions: Text | None = None
    fuel_burn_source_id: WBID | None = None

    @model_validator(mode='after')
    def burn_reference(self):
        if self.fuel_burn_source_id is not None:
            known = set(self.source_ids)
            primary = getattr(self, 'source_id', None)
            if primary:
                known.add(primary)
            if self.fuel_burn_source_id not in known:
                raise ValueError('The GPH source must be an explicit record source')
        return self


class AircraftType(BurnRecord):
    icao: Icao
    name: Text | None = None
    manufacturer: Text | None = None
    model_family: Text | None = None


class Station(Model):
    station_id: Token
    name: Text
    kind: Literal['occupant', 'baggage', 'equipment']
    arm_in: Arm | None = None
    maximum_weight_lb: Mass | None = None


class Seat(Model):
    seat_id: Token
    station_id: Token
    role: Literal['pilot', 'crew', 'occupant'] = 'occupant'


class StationGroup(Model):
    group_id: Token
    name: Text
    station_ids: Annotated[list[Token], Field(min_length=1, max_length=32)]
    maximum_weight_lb: Mass


class EnvelopeRow(Model):
    weight_lb: PositiveMass
    forward_in: Arm
    aft_in: Arm

    @model_validator(mode='after')
    def ordered_limits(self):
        if self.forward_in > self.aft_in:
            raise ValueError('Forward CG limit cannot exceed aft limit')
        return self


class FuelMomentRow(Model):
    usable_gallons: Gallons
    moment_lb_in: Number


class FuelTank(Model):
    tank_id: Token
    name: Text
    usable_capacity_gal: Gallons | None = None
    unusable_capacity_gal: Gallons | None = None
    density_lb_per_gal: Annotated[float, Field(gt=0, le=100)] | None = None
    arm_in: Arm | None = None
    moment_curve: Annotated[list[FuelMomentRow], Field(max_length=128)] = Field(default_factory=list)

    @model_validator(mode='after')
    def curve_consistency(self):
        if self.moment_curve:
            if self.arm_in is not None:
                raise ValueError('Select a fuel arm or a fuel moment curve, not both')
            amounts = [row.usable_gallons for row in self.moment_curve]
            if len(amounts) < 2 or len(set(amounts)) != len(amounts):
                raise ValueError('Fuel moment curves need at least two distinct quantities')
            if self.usable_capacity_gal is not None and max(amounts) > self.usable_capacity_gal:
                raise ValueError('Fuel curve exceeds the declared usable capacity')
            self.moment_curve = sorted(self.moment_curve, key=lambda row: row.usable_gallons)
        return self


LimitName = Literal['ramp_lb', 'takeoff_lb', 'landing_lb', 'zero_fuel_lb']


class WeightLimits(Model):
    ramp_lb: PositiveMass | None = None
    takeoff_lb: PositiveMass | None = None
    landing_lb: PositiveMass | None = None
    zero_fuel_lb: PositiveMass | None = None
    not_applicable: dict[LimitName, Text] = Field(default_factory=dict)

    @model_validator(mode='after')
    def applicability(self):
        for name in self.not_applicable:
            if getattr(self, name) is not None:
                raise ValueError('A weight limit cannot be numeric and not applicable')
        return self


class FuelRule(Model):
    rule_id: Token
    name: Text
    tank_ids: Annotated[list[Token], Field(min_length=1, max_length=8)]
    kind: Literal['equal-quantity', 'maximum-imbalance']
    maximum_imbalance_gal: Gallons | None = None

    @model_validator(mode='after')
    def known_rule(self):
        if len(set(self.tank_ids)) != len(self.tank_ids):
            raise ValueError('Fuel-rule tanks must be unique')
        if self.kind == 'maximum-imbalance' and self.maximum_imbalance_gal is None:
            raise ValueError('An imbalance rule needs its actual limit')
        if self.kind == 'equal-quantity' and self.maximum_imbalance_gal is not None:
            raise ValueError('Equal quantities cannot carry a separate imbalance limit')
        return self


class Configuration(BurnRecord):
    type_id: WBID
    name: Text
    variant: Text | None = None
    seat_count: Annotated[int, Field(ge=1, le=8)] | None = None
    minimum_crew: Annotated[int, Field(ge=1, le=8)] | None = None
    datum_id: Text | None = None
    empty_weight_convention: Convention = 'unknown'
    stations: Annotated[list[Station], Field(max_length=32)] = Field(default_factory=list)
    seats: Annotated[list[Seat], Field(max_length=8)] = Field(default_factory=list)
    required_crew_seat_ids: Annotated[list[Token], Field(max_length=8)] = Field(default_factory=list)
    station_group_limits: Annotated[list[StationGroup], Field(max_length=32)] = Field(default_factory=list)
    weight_limits: WeightLimits = Field(default_factory=WeightLimits)
    envelope: Annotated[list[EnvelopeRow], Field(max_length=128)] = Field(default_factory=list)
    fuel_type: Literal['avgas', 'jet-a', 'mogas', 'diesel', 'none', 'other', 'unknown'] = 'unknown'
    fuel_quantity_basis: Literal['usable', 'total', 'unknown'] = 'unknown'
    fuel_tanks: Annotated[list[FuelTank], Field(max_length=8)] = Field(default_factory=list)
    fuel_loading_rules: Annotated[list[FuelRule], Field(max_length=16)] = Field(default_factory=list)

    @model_validator(mode='after')
    def topology(self):
        def unique(values, label):
            if len(set(values)) != len(values):
                raise ValueError(label + ' identifiers must be unique')
        stations = {station.station_id: station for station in self.stations}
        unique([station.station_id for station in self.stations], 'Station')
        unique([seat.seat_id for seat in self.seats], 'Seat')
        unique([group.group_id for group in self.station_group_limits], 'Group')
        unique([tank.tank_id for tank in self.fuel_tanks], 'Tank')
        unique([rule.rule_id for rule in self.fuel_loading_rules], 'Fuel rule')
        if self.seats and (self.seat_count is None or len(self.seats) != self.seat_count):
            raise ValueError('Detailed seats must match the known total seat count')
        if self.minimum_crew is not None and self.seat_count is not None and self.minimum_crew > self.seat_count:
            raise ValueError('Minimum crew cannot exceed total seats')
        seats = {seat.seat_id: seat for seat in self.seats}
        for seat in self.seats:
            if seat.station_id not in stations or stations[seat.station_id].kind != 'occupant':
                raise ValueError('Seats require known occupant stations')
        unique(self.required_crew_seat_ids, 'Required crew seat')
        if any(seat not in seats or seats[seat].role not in {'pilot', 'crew'} for seat in self.required_crew_seat_ids):
            raise ValueError('Required crew seats must identify known crew positions')
        if self.minimum_crew is not None and len(self.required_crew_seat_ids) > self.minimum_crew:
            raise ValueError('Required crew positions exceed minimum crew')
        for group in self.station_group_limits:
            unique(group.station_ids, 'Group station')
            if any(station not in stations for station in group.station_ids):
                raise ValueError('Station groups must reference known stations')
        if self.envelope:
            weights = [row.weight_lb for row in self.envelope]
            if len(weights) < 2 or len(set(weights)) != len(weights):
                raise ValueError('Envelopes need at least two distinct weights')
            self.envelope = sorted(self.envelope, key=lambda row: row.weight_lb)
        tanks = {tank.tank_id for tank in self.fuel_tanks}
        if any(any(tank not in tanks for tank in rule.tank_ids) for rule in self.fuel_loading_rules):
            raise ValueError('Fuel rules must reference known tanks')
        if self.fuel_type == 'none' and self.fuel_tanks:
            raise ValueError('A no-fuel configuration cannot declare fuel tanks')
        return self


class Tail(BurnRecord):
    registration: Registration
    configuration_id: WBID
    configuration_revision: Revision
    name: Text | None = None
    serial_number: Text | None = None
    current_empty_record_id: WBID | None = None


class ArmPosition(Model):
    kind: Literal['arm']
    arm_in: Arm


class MomentPosition(Model):
    kind: Literal['moment']
    moment_lb_in: Number


EmptyPosition = Annotated[ArmPosition | MomentPosition, Field(discriminator='kind')]


class EmptyRecord(Record):
    tail_id: WBID
    configuration_id: WBID
    configuration_revision: Revision
    empty_weight_lb: PositiveMass | None = None
    empty_position: EmptyPosition | None = None
    datum_id: Text | None = None
    empty_weight_convention: Convention = 'unknown'
    measured_on: DateText | None = None
    equipment_revision: Text | None = None


class Source(Record):
    title: Text
    source_kind: Literal['aircraft-document', 'manufacturer-reference', 'web-candidate', 'manual-entry']
    source_ids: Annotated[list[WBID], Field(max_length=0)] = Field(default_factory=list)
    source_url: SourceURL | None = None
    document_id: Annotated[str, Field(pattern=r'^doc_[0-9a-f]{32}$')] | None = None
    document_sha256: Digest | None = None
    document_index_identity: Digest | None = None
    retrieved_at: Timestamp | None = None
    effective_date: DateText | None = None
    document_revision: Text | None = None
    page: Annotated[int, Field(ge=1, le=100000)] | None = None
    section: Text | None = None
    icao: Icao | None = None
    registrations: Annotated[list[Registration], Field(max_length=100)] = Field(default_factory=list)
    lineage_id: Text | None = None
    extraction_method: Literal['manual-entry', 'native-text', 'ocr', 'reviewed-transcription', 'unknown'] = 'unknown'

    @model_validator(mode='after')
    def evidence(self):
        if len(set(self.registrations)) != len(self.registrations):
            raise ValueError('Applicable registrations must be unique after normalization')
        if self.source_kind == 'web-candidate' and self.source_url is None:
            raise ValueError('A web candidate needs its source URL')
        if self.document_id is not None and self.document_sha256 is None:
            raise ValueError('A document association needs its exact source digest')
        if self.document_index_identity is not None and self.document_id is None:
            raise ValueError('An extraction identity needs a document association')
        if self.page is not None and self.document_id is None and self.source_url is None:
            raise ValueError('A page needs a source document or URL')
        return self


class Observation(BurnRecord):
    configuration_id: WBID
    configuration_revision: Revision
    source_id: WBID
    tail_id: WBID | None = None
    empty_record_id: WBID | None = None
    airframe_context: Literal['current', 'historical'] = 'current'
    sample_class: Literal['candidate', 'measured-aircraft', 'published-typical', 'handbook-example', 'manual-assumption'] = 'candidate'
    independent_sample_id: Text | None = None
    datum_id: Text | None = None
    empty_weight_convention: Convention = 'unknown'
    empty_weight_lb: PositiveMass | None = None
    empty_position: EmptyPosition | None = None
    observed_on: DateText | None = None

    @model_validator(mode='after')
    def sample_identity(self):
        if self.airframe_context == 'historical' and self.observed_on is None:
            raise ValueError('A historical observation needs its observation date')
        if self.empty_record_id is not None and self.tail_id is None:
            raise ValueError('A tail empty record needs its tail identity')
        if (self.state in {'entered', 'reviewed'} and self.sample_class == 'measured-aircraft'
                and self.tail_id is None and self.independent_sample_id is None):
            raise ValueError('Measured samples need an independent aircraft identity')
        return self


class Estimate(BurnRecord):
    configuration_id: WBID
    configuration_revision: Revision
    name: Text
    basis: Literal['manual-assumption', 'published-typical', 'handbook-example']
    datum_id: Text | None = None
    empty_weight_convention: Convention = 'unknown'
    empty_weight_lb: PositiveMass | None = None
    empty_position: EmptyPosition | None = None


class MissionFuelState(Model):
    progress: Annotated[float,Field(ge=0,le=1)]
    tank_gallons: Annotated[dict[Token,Gallons],Field(min_length=1,max_length=8,json_schema_extra={'additionalProperties':False})]


class Mission(BurnRecord):
    name: Text
    type_id: WBID | None = None
    configuration_id: WBID | None = None
    tail_id: WBID | None = None
    calculation_mode: Literal['planning', 'flight'] = 'planning'
    occupants: Annotated[int, Field(ge=1, le=8)]
    occupant_weight_mode: Literal['assumed-average', 'individual'] = 'assumed-average'
    assumed_occupant_weight_lb: PositiveMass | None = 180.0
    occupant_weights_lb: Annotated[list[PositiveMass], Field(max_length=8)] = Field(default_factory=list)
    occupant_seat_ids: Annotated[list[Token], Field(max_length=8)] = Field(default_factory=list)
    baggage_weight_lb: Mass = 0.0
    baggage_station_weights_lb: Annotated[dict[Token, Mass], Field(max_length=32,json_schema_extra={'additionalProperties':False})] = Field(default_factory=dict)
    fuel_input_mode: Literal['explicit-gallons', 'duration'] = 'explicit-gallons'
    fuel_gallons: Gallons | None = 0.0
    duration_hours: Annotated[float, Field(gt=0, le=10000)] | None = None
    planned_burn_gallons: Gallons | None = None
    taxi_fuel_gallons: Gallons = 0.0
    climb_fuel_gallons: Gallons = 0.0
    reserve_minutes: Annotated[float, Field(ge=0, le=10000)] = 0.0
    reserve_rate_mode: Literal['unknown', 'same-as-cruise', 'explicit'] = 'unknown'
    reserve_fuel_burn_gph: GPH | None = Field(default=None, description='Explicit reserve planning rate across all engines in US gallons/hour; unknown is not zero.')
    reserve_fuel_burn_conditions: Text | None = None
    reserve_fuel_burn_source_id: WBID | None = None
    fuel_states: Annotated[list[MissionFuelState],Field(max_length=128)] = Field(default_factory=list)
    takeoff_progress: Annotated[float,Field(ge=0,le=1)] | None = None


    @model_validator(mode='after')
    def mission_inputs(self):
        if self.fuel_states:
            if (len(self.fuel_states)<2 or self.fuel_states[0].progress!=0 or self.fuel_states[-1].progress!=1
                    or self.takeoff_progress is None or not any(row.progress==self.takeoff_progress for row in self.fuel_states)):
                raise ValueError('An explicit fuel path needs endpoints and an entered takeoff marker')
            keys=set(self.fuel_states[0].tank_gallons)
            for previous,current in zip(self.fuel_states,self.fuel_states[1:]):
                if (set(current.tank_gallons)!=keys or current.progress<=previous.progress
                        or any(current.tank_gallons[key]>previous.tank_gallons[key] for key in keys)):
                    raise ValueError('Fuel states need fixed tanks, increasing progress and nonincreasing quantities')
        elif self.takeoff_progress is not None:
            raise ValueError('A takeoff marker needs its explicit fuel path')
        if self.reserve_fuel_burn_source_id is not None and self.reserve_fuel_burn_source_id not in self.source_ids:
            raise ValueError('The reserve GPH source must be an explicit mission source')
        if self.occupant_weight_mode == 'individual':
            if len(self.occupant_weights_lb) != self.occupants:
                raise ValueError('Individual weights must include every occupant, including crew')
            if 'assumed_occupant_weight_lb' in self.model_fields_set and self.assumed_occupant_weight_lb is not None:
                raise ValueError('Do not supply an average with individual occupant weights')
            self.assumed_occupant_weight_lb = None
        elif self.assumed_occupant_weight_lb is None or self.occupant_weights_lb:
            raise ValueError('Average-weight planning requires its assumption and no conflicting individual weights')
        if self.occupant_seat_ids and (len(self.occupant_seat_ids) != self.occupants or len(set(self.occupant_seat_ids)) != len(self.occupant_seat_ids)):
            raise ValueError('Explicit occupant seating must identify one unique seat per occupant')
        if self.baggage_station_weights_lb and not math.isclose(math.fsum(self.baggage_station_weights_lb.values()), self.baggage_weight_lb, rel_tol=1e-9, abs_tol=1e-6):
            raise ValueError('Baggage allocations must match the declared luggage weight')
        if self.fuel_input_mode == 'duration':
            if self.duration_hours is None:
                raise ValueError('Duration-derived fuel needs a duration')
            if 'fuel_gallons' in self.model_fields_set and self.fuel_gallons is not None:
                raise ValueError('Duration-derived fuel cannot silently discard explicit gallons')
            self.fuel_gallons = None
        elif self.fuel_gallons is None:
            raise ValueError('Explicit fuel input needs a gallons value')
        if self.fuel_gallons is not None and self.planned_burn_gallons is not None and self.planned_burn_gallons > self.fuel_gallons:
            raise ValueError('Planned burn cannot exceed explicitly carried fuel')
        return self


class ReviewReference(Model):
    id: WBID
    kind: Literal['type','configuration','tail','empty_record','source','observation','estimate','mission']
    revision: Revision
    subject_sha256: Digest


class ReviewCandidate(Model):
    """Exact normalized subject/reference values from one saved read."""
    subject_sha256: Digest
    references: Annotated[list[ReviewReference],Field(max_length=68)]


class RecordReviewRequest(Model):
    """Echo the saved binding; attribution records a client-supplied assertion."""
    expected_revision: Revision
    expected_subject_sha256: Digest
    expected_references: Annotated[list[ReviewReference],Field(max_length=68)]
    reviewer: Text
    method: Literal['operator-entry', 'source-review', 'reviewed-transcription']
    note: Text
    attest_values_reviewed: Literal[True]

    @model_validator(mode='after')
    def unique_references(self):
        if len({ref.id for ref in self.expected_references})!=len(self.expected_references):
            raise ValueError('Review reference bindings must be unique')
        return self

    @model_validator(mode='before')
    @classmethod
    def explicit_attestation(cls, value):
        if not isinstance(value,dict) or value.get('attest_values_reviewed') is not True:
            raise ValueError('An explicit true review attestation is required')
        return value


class RecordReviewReceipt(Model):
    id: Annotated[str, Field(pattern=r'^wbr_[0-9a-f]{32}$')]
    record_id: WBID
    kind: Literal['type','configuration','tail','empty_record','source','observation','estimate','mission']
    record_revision: Revision
    subject_sha256: Digest
    review: Review
    recorded_at: Timestamp
    references: Annotated[list[ReviewReference],Field(max_length=68)]
    integrity_sha256: Digest


class RecordReviewPage(BaseModel):
    """Immutable receipt metadata, not an archive of complete former values."""
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)
    items: Annotated[list[RecordReviewReceipt], Field(max_length=100)]
    next_offset: Annotated[int, Field(ge=0,le=1000100)] | None
    catalog_revision: Annotated[int,Field(ge=0,le=2**63-1)]
    record_present: bool


class FuelNumbers(Model):
    rampGallons: Annotated[float, Field(ge=0)]
    takeoffGallons: Annotated[float, Field(ge=0)]
    landingGallons: Annotated[float, Field(ge=0)] | None
    totalBurnGallons: Annotated[float, Field(ge=0)] | None
    taxiGallons: Annotated[float, Field(ge=0)]
    climbGallons: Annotated[float, Field(ge=0)] | None
    cruiseGallons: Annotated[float, Field(ge=0)] | None
    reserveGallons: Annotated[float, Field(ge=0)] | None


class FuelRecordBinding(Model):
    id: WBID
    revision: Revision
    kind: Literal['mission', 'tail', 'configuration', 'type']


class FuelRateBinding(FuelRecordBinding):
    origin: Literal['mission-override', 'selected-catalog', 'reserve-explicit', 'same-as-cruise']
    label: Text
    gph: GPH | None
    phase: Literal['cruise', 'climb', 'taxi', 'mixed', 'unspecified', 'reserve-planning']
    conditions: Text | None
    source_ids: Annotated[list[WBID], Field(max_length=64)]
    state: RecordState


class MissionFuelPreview(Model):
    schema_version: Literal['aviation/wb-mission-fuel@1']
    planning_only: Literal[True]
    status: Literal['calculated', 'partial', 'insufficient-data']
    catalog_revision: Annotated[int, Field(ge=0, le=2**63-1)]
    mission: FuelRecordBinding
    context: Annotated[list[FuelRecordBinding], Field(max_length=3)]
    selected_rate: FuelRateBinding | None
    reserve_rate: FuelRateBinding | None
    fuel: FuelNumbers | None
    missing: Annotated[list[Text], Field(max_length=16)]
    warnings: Annotated[list[Text], Field(max_length=16)]
    unused_fields: Annotated[list[Text], Field(max_length=16)]


class CohortDTO(BaseModel):
    """Bounded response value, separate from the editable record-size boundary."""
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)


class CohortStatistics(CohortDTO):
    count: Annotated[int,Field(ge=0,le=4096)]
    mean: float | None
    minimum: float | None
    maximum: float | None
    sample_stddev: Annotated[float,Field(ge=0)] | None


class CohortCondition(CohortDTO):
    """Canonical empty condition: weight in lb, moment in lb-in, cg in signed inches."""
    weight: PositiveMass
    moment: Number
    cg: float


class CohortContributor(CohortDTO):
    id: WBID
    revision: Revision
    observed_on: DateText
    source_id: WBID


class CohortContributors(CohortDTO):
    empty: Annotated[list[CohortContributor],Field(max_length=4096)]
    fuel: Annotated[list[CohortContributor],Field(max_length=4096)]


class CohortDates(CohortDTO):
    first: DateText | None
    last: DateText | None


class CohortObservationDates(CohortDTO):
    empty: CohortDates
    fuel: CohortDates


class CohortAlias(CohortDTO):
    id: WBID
    revision: Revision


class CohortReference(CohortAlias):
    basis: Literal['manual-assumption','published-typical','handbook-example']
    condition: CohortCondition | None
    fuel_burn_gph: GPH | None
    fuel_phase: Literal['cruise','climb','taxi','mixed','unspecified']
    fuel_conditions: Text | None
    source_ids: Annotated[list[WBID],Field(max_length=4096)]
    aliases: Annotated[list[CohortAlias],Field(max_length=4096)]


class CohortExclusion(CohortAlias):
    field: Literal['all','empty','fuel','reference']
    reason: Annotated[str,Field(min_length=1,max_length=512)]


class CohortRecordAdmission(CohortDTO):
    record_id: WBID
    accepted: bool
    identity: Digest | None
    reason: Text


class CohortSourceAdmission(CohortRecordAdmission):
    source_id: WBID


class CohortPreview(CohortDTO):
    schema_version: Literal['aviation/wb-cohort@1']
    configuration_id: WBID
    configuration_revision: Revision
    catalog_revision: Annotated[int,Field(ge=0,le=2**63-1)]
    planning_only: Literal[True]
    status: Literal['insufficient-data','references-available','empirical-mean','indeterminate']
    empirical_sample_count: Annotated[int,Field(ge=0,le=4096)]
    representative: CohortCondition | None
    empty_weight_lb: CohortStatistics
    empty_moment_lb_in: CohortStatistics
    paired_sample_covariance: float | None
    fuel_burn_gph: CohortStatistics
    fuel_phase: Literal['cruise','climb','taxi','mixed','unspecified']
    fuel_conditions: Text | None
    contributors: CohortContributors
    observation_dates: CohortObservationDates
    references: Annotated[list[CohortReference],Field(max_length=4096)]
    exclusions: Annotated[list[CohortExclusion],Field(max_length=16384)]
    warnings: Annotated[list[Annotated[str,Field(min_length=1,max_length=512)]],Field(max_length=16)]
    source_admissions: Annotated[list[CohortSourceAdmission],Field(max_length=4096)]
    record_admissions: Annotated[list[CohortRecordAdmission],Field(max_length=4096)]
    fingerprint: Digest | None


RECORD_MODELS = {'type': AircraftType, 'configuration': Configuration, 'tail': Tail,
                 'empty_record': EmptyRecord, 'source': Source, 'observation': Observation,
                 'estimate': Estimate, 'mission': Mission}


def validate_record(kind: str, data: dict) -> dict:
    if not isinstance(kind, str) or kind not in RECORD_MODELS:
        raise ValueError('Unknown W&B record kind')
    return RECORD_MODELS[kind].model_validate(data).model_dump(mode='json')
