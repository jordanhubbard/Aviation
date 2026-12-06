"""Closed, generated wire values for targeted source-discovery jobs."""
from __future__ import annotations
from typing import Annotated,Literal
from pydantic import BaseModel,BeforeValidator,ConfigDict,Field,model_validator
from .weight_balance_models import WBID,Digest,Icao,Text,Timestamp

Revision=Annotated[int,Field(strict=True,ge=1,le=2**63-1)]
JobID=Annotated[str,Field(pattern=r'^job_[0-9a-f]{32}$')]
DocumentID=Annotated[str,Field(pattern=r'^doc_[0-9a-f]{32}$')]
Label=Annotated[str,Field(max_length=512)]
URL=Annotated[str,Field(min_length=1,max_length=4000,pattern=r'^https?://[^\s\x00-\x1f\x7f]+$')]
Query=Annotated[str,Field(min_length=1,max_length=500)]

class DTO(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)

def _variant(value):
    if isinstance(value,str):
        if any(ord(c)<32 or ord(c)==127 for c in value):raise ValueError('Control-free variant required')
        return value.strip()
    return value

class SourceDiscoveryInput(DTO):
    type_id:WBID
    expected_revision:Revision
    variant:Annotated[str,BeforeValidator(_variant),Field(max_length=80,pattern=r'^[^\x00-\x1f\x7f]*$')]=''
    maximum:Annotated[int,Field(strict=True,ge=1,le=5)]=5

class SourceDiscoveryJobRequest(SourceDiscoveryInput):
    expected_plan_sha256:Digest

class SourceDiscoveryType(DTO):
    id:WBID
    kind:Literal['type']
    revision:Revision
    icao:Icao
    name:Text|None

class SourceDiscoveryCapability(DTO):
    configured:bool
    provider:Annotated[str,Field(max_length=80)]|None
    status:Literal['configured','unconfigured','unavailable']

class SourceDiscoveryLimits(DTO):
    queries:Literal[4]
    results_per_query:Literal[20]
    candidates:Literal[40]
    search_response_bytes:Literal[1048576]
    source_requests:Literal[24]
    requests_per_host:Literal[6]
    candidate_attempts:Literal[24]
    links_per_page:Literal[4]
    pdf_bytes:Literal[16777216]
    html_bytes:Literal[1048576]
    source_bytes:Literal[33554432]
    deadline_seconds:Literal[180]
    host_interval_seconds:Literal[1]

class SourceQueryPlan(DTO):
    schema_version:Literal['aviation/wb-source-plan@1']
    icao:Icao
    purpose:Literal['weight-balance']
    maximum_installed_seats_scope:Literal[8]
    aircraft_scope_verified:Literal[False]
    queries:Annotated[list[Query],Field(min_length=4,max_length=4)]
    candidate_only:Literal[True]
    automatic_numeric_promotion:Literal[False]

class SourceDiscoveryPlan(DTO):
    schema_version:Literal['aviation/wb-discovery-plan@1']
    input:SourceDiscoveryInput
    type:SourceDiscoveryType
    source_plan:SourceQueryPlan
    limits:SourceDiscoveryLimits
    provider:SourceDiscoveryCapability
    index_policy:Literal['native-text-only-new-originals']
    automatic_model_processing:Literal[False]
    plan_sha256:Digest

    @model_validator(mode='after')
    def binding(self):
        if self.input.type_id!=self.type.id or self.input.expected_revision!=self.type.revision or self.source_plan.icao!=self.type.icao:
            raise ValueError('Source plan type identity must agree')
        if self.provider.configured!=(self.provider.status=='configured'):
            raise ValueError('Source plan provider status must agree')
        return self

class SourceCandidate(DTO):
    url:URL
    title:Annotated[str,Field(max_length=500)]
    query:Query
    provider:Annotated[str,Field(max_length=80)]
    purpose:Literal['weight-balance']
    maximum_installed_seats_scope:Literal[8]
    aircraft_match:Literal['unverified']

class SourceOutcome(DTO):
    url:URL|None=None
    document_id:DocumentID|None=None
    sha256:Digest|None=None
    status:Literal['stored','indexed','partial','failed','page','not_pdf','rejected-url']
    pdf_links:Annotated[int,Field(ge=0,le=1000000)]|None=None
    error:Label|None=None

class SourceQueryError(DTO):
    query:Query
    error:Annotated[str,Field(max_length=128)]

class SourceCoverage(DTO):
    complete:Literal[False]
    scope:Literal['one-bounded-type-source-search']
    source_request_attempts:Annotated[int,Field(ge=0,le=24)]
    consumed_source_body_bytes:Annotated[int,Field(ge=0,le=33554432)]
    hosts:Annotated[int,Field(ge=0,le=24)]
    maximum_host_request_attempts:Annotated[int,Field(ge=0,le=6)]
    bound_refusals:Annotated[list[Literal['clock','deadline','requests','host-requests','pacing-clock','body-bytes']],Field(max_length=6)]

class SourceAcquisitionResult(DTO):
    icao:Icao
    candidates:Annotated[list[SourceCandidate],Field(max_length=40)]
    results:Annotated[list[SourceOutcome],Field(max_length=24)]
    unique_originals:Annotated[int,Field(ge=0,le=5)]
    batch_limit:Annotated[int,Field(ge=1,le=5)]
    limit_reached:bool
    next_action:Label
    candidate_attempts:Annotated[int,Field(ge=0,le=24)]
    attempt_limit:Literal[24]
    attempt_limit_reached:bool
    plan:SourceQueryPlan
    queries_attempted:Annotated[int,Field(ge=0,le=4)]
    search_errors:Annotated[list[SourceQueryError],Field(max_length=4)]
    rejected_candidates:Annotated[int,Field(ge=0,le=80)]
    coverage:SourceCoverage
    limits:SourceDiscoveryLimits
    numeric_records_created:Literal[0]
    automatic_model_processing:Literal[False]

class SourceIndexOutcome(DTO):
    document_id:DocumentID
    sha256:Digest
    status:Literal['stored','indexed','partial','failed']
    action:Literal['native-indexed','retained-existing','duplicate-original','native-index-unavailable']
    index_identity:Digest|None
    representative_document_id:DocumentID|None
    error:Label|None

class SourceDiscoveryResult(SourceAcquisitionResult):
    indexing:Annotated[list[SourceIndexOutcome],Field(max_length=24)]
    index_policy:Literal['native-text-only-new-originals']

class SourceDiscoveryJobSummary(DTO):
    id:JobID
    kind:Literal['wb_discover']
    state:Literal['queued','running','completed','failed']
    error:Label|None
    created_at:Timestamp
    updated_at:Timestamp
    request:SourceDiscoveryJobRequest
    type:SourceDiscoveryType
    has_result:bool

class SourceDiscoveryJob(SourceDiscoveryJobSummary):
    result:SourceDiscoveryResult|None

    @model_validator(mode='after')
    def result_binding(self):
        if self.has_result!=(self.result is not None):raise ValueError('Discovery result presence must agree')
        if self.result is not None and (self.result.icao!=self.type.icao or self.result.batch_limit!=self.request.maximum):
            raise ValueError('Discovery result request identity must agree')
        return self

class SourceDiscoveryJobPage(DTO):
    scope:Literal['weight-balance-discovery-jobs']
    items:Annotated[list[SourceDiscoveryJobSummary],Field(max_length=20)]
    next_offset:Annotated[int,Field(ge=0,le=1000020)]|None

class QueuedSourceDiscovery(DTO):
    schema_version:Literal['aviation/wb-discovery-queue@1']
    input:SourceDiscoveryJobRequest
    plan:SourceDiscoveryPlan
    metadata:dict[str,str|list[str]]
    provider_binding_sha256:Digest
