"""Closed public DTOs for read-only retained W&B numeric candidates."""
from __future__ import annotations
from typing import Annotated,Literal
from pydantic import BaseModel,ConfigDict,Field,model_validator
from .weight_balance_models import WBID,Digest,Revision

class CandidateDTO(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)

Page=Annotated[int,Field(ge=1,le=1500)]
Reason=Annotated[str,Field(min_length=1,max_length=256)]
DocumentID=Annotated[str,Field(pattern=r'^doc_[0-9a-f]{32}$')]

class CandidatePreviewRequest(CandidateDTO):
    type_id: WBID
    expected_revision: Revision
    document_id: DocumentID
    expected_sha256: Digest
    expected_index_identity: Digest
    pages: Annotated[list[Page],Field(min_length=1,max_length=10)]|None=None
    after_page: Annotated[int,Field(ge=0,le=1500)]=0

    @model_validator(mode='after')
    def selection(self):
        if self.pages is not None and (len(set(self.pages))!=len(self.pages) or self.after_page!=0):
            raise ValueError('Choose unique pages or an automatic page cursor')
        return self

class CandidateWorkLimits(CandidateDTO):
    pages: Literal[10]
    page_bytes: Literal[262144]
    text_bytes: Literal[1048576]
    lines: Literal[4096]
    line_characters: Literal[4096]
    facts: Literal[128]

class CandidateType(CandidateDTO):
    id: WBID
    revision: Revision
    icao: Annotated[str,Field(pattern=r'^[A-Z0-9]{2,4}$')]
    name: Annotated[str,Field(max_length=256)]|None

class CandidateDocumentContext(CandidateDTO):
    title: Annotated[str,Field(max_length=2000)]
    kind: Annotated[str,Field(max_length=2000)]
    variant: Annotated[str,Field(max_length=2000)]
    revision: Annotated[str,Field(max_length=2000)]
    serial_applicability: Annotated[str,Field(max_length=2000)]
    scope: Annotated[str,Field(max_length=2000)]
    notes: Annotated[str,Field(max_length=2000)]
    tails: Annotated[list[Annotated[str,Field(max_length=12)]],Field(max_length=100)]

class CandidateDocument(CandidateDTO):
    id: DocumentID
    sha256: Digest
    index_identity: Digest
    page_count: Page|None=None
    context: CandidateDocumentContext|None=None

class CandidateCanonical(CandidateDTO):
    value: int|float
    decimal: Annotated[str,Field(min_length=1,max_length=256)]
    numerator: Annotated[str,Field(pattern=r'^-?(?:0|[1-9][0-9]{0,255})$')]
    denominator: Annotated[str,Field(pattern=r'^[1-9][0-9]{0,255}$')]
    unit: Literal['lb','in','lb-in','USgal','USgal/h','count']
    dimension: Literal['mass','length','moment','volume','rate','count']
    warnings: Annotated[list[Reason],Field(max_length=16)]

class CandidateFieldHint(CandidateDTO):
    kind: Literal['configuration','empty-condition','fuel-rate','fuel-quantity']
    field: Literal['weight_limits.takeoff_lb','weight_limits.ramp_lb','weight_limits.landing_lb',
        'weight_limits.zero_fuel_lb','empty_weight_lb','empty_position.arm_in',
        'empty_position.moment_lb_in','fuel_burn_gph','usable_capacity_gal','seat_count']

    @model_validator(mode='after')
    def pair(self):
        expected=('configuration' if self.field.startswith('weight_limits.') or self.field=='seat_count'
            else 'empty-condition' if self.field.startswith('empty_')
            else 'fuel-rate' if self.field=='fuel_burn_gph' else 'fuel-quantity')
        if self.kind!=expected:raise ValueError('Inconsistent candidate field hint')
        return self

class CandidateQuantity(CandidateDTO):
    id: Annotated[str,Field(pattern=r'^wbf_[0-9a-f]{32}$')]
    page: Page
    page_label: Annotated[str,Field(max_length=128)]
    passage_id: Annotated[int,Field(ge=1,le=2**53-1)]
    method: Literal['native-text','ocr','reviewed-transcription']
    start: Annotated[int,Field(ge=0,le=1048576)]
    end: Annotated[int,Field(ge=1,le=1048576)]
    document_text_offset: Annotated[int,Field(ge=0,le=2**53-1)]
    raw_number: Annotated[str,Field(min_length=1,max_length=96)]
    raw_unit: Annotated[str,Field(min_length=1,max_length=64)]
    quote: Annotated[str,Field(max_length=4096)]
    context: Annotated[str,Field(max_length=2048)]
    context_truncated: bool
    canonical: CandidateCanonical
    field_hints: Annotated[list[CandidateFieldHint],Field(max_length=2)]
    warnings: Annotated[list[Reason],Field(max_length=16)]
    review_status: Literal['unreviewed']

    @model_validator(mode='after')
    def exact_quantity(self):
        from .weight_balance_candidates import _canonical
        if self.end<=self.start:raise ValueError('Invalid source quantity offsets')
        if self.raw_unit=='seats':
            if not self.raw_number.isascii() or not self.raw_number.isdigit() or len(self.raw_number)>8:
                raise ValueError('Invalid seat quantity')
            count=int(self.raw_number)
            expected=dict(value=count,decimal=str(count),numerator=str(count),denominator='1',
                unit='count',dimension='count',warnings=[])
        else:expected=_canonical(self.raw_number,self.raw_unit)
        if expected is None or self.canonical.model_dump()!=expected:
            raise ValueError('Candidate quantity does not match its exact source units')
        return self

class CandidatePage(CandidateDTO):
    page: Page
    eligible_passages: Annotated[int,Field(ge=0,le=100000)]
    refused_passages: Annotated[int,Field(ge=0,le=100000)]
    limitations: Annotated[list[Reason],Field(max_length=16)]

class CandidatePreview(CandidateDTO):
    schema_version: Literal['aviation/wb-numeric-candidates@1']
    planning_only: Literal[True]
    candidate_only: Literal[True]
    automatic_numeric_promotion: Literal[False]
    source_admission: Literal['not-evaluated']
    flight_eligibility: Literal['ineligible']
    request: CandidatePreviewRequest
    limits: CandidateWorkLimits
    type: CandidateType|None
    document: CandidateDocument
    facts: Annotated[list[CandidateQuantity],Field(max_length=128)]
    pages: Annotated[list[CandidatePage],Field(max_length=10)]
    next_after_page: Page|None
    limitations: Annotated[list[Reason],Field(max_length=16)]
    fingerprint: Digest|None
    status: Literal['indeterminate','candidates','no-candidates']
    coverage_complete: Literal[False]
    numeric_records_created: Literal[0]

    @model_validator(mode='after')
    def binding(self):
        request=self.request;document=self.document
        if (document.id!=request.document_id or document.sha256!=request.expected_sha256
            or document.index_identity!=request.expected_index_identity):
            raise ValueError('Mismatched candidate source binding')
        if self.type and (self.type.id!=request.type_id or self.type.revision!=request.expected_revision):
            raise ValueError('Mismatched candidate type binding')
        if self.status=='indeterminate':
            if self.facts or self.pages or self.fingerprint is not None or self.next_after_page is not None:
                raise ValueError('Indeterminate verification cannot retain candidate facts')
        else:
            if self.type is None or document.page_count is None or document.context is None:
                raise ValueError('Finished candidate preview needs verified document/type context')
            if (self.status=='candidates')!=bool(self.facts):raise ValueError('Inconsistent candidate outcome')
            selected=[p.page for p in self.pages]
            if len(set(selected))!=len(selected) or any(p>document.page_count for p in selected):
                raise ValueError('Invalid candidate page coverage')
            if any(f.page not in selected for f in self.facts):raise ValueError('Quantity is outside selected source pages')
            if request.pages is not None:
                if selected!=sorted(request.pages) or self.next_after_page is not None:
                    raise ValueError('Mismatched explicit page selection')
            elif any(p<=request.after_page for p in selected) or self.next_after_page is not None and (
                    not selected or self.next_after_page!=selected[-1]):
                raise ValueError('Mismatched automatic page cursor')
        return self
