"""W&B catalog over an explicit authenticated aircraft-library transport.

Paths are relative to /api/aircraft-library. No provider/fetch/store acquisition,
credential persistence, automatic resubmission or background polling occurs here.
"""
from __future__ import annotations

import json
import re
from typing import TYPE_CHECKING, Any, Literal, NotRequired, TypedDict
from urllib.parse import urlencode
from .weight_balance_calculation import WBCandidatePreviewRequest,WBCandidatePreview,WBCalculationRequest,WBCalculationReport,WBMissionSearchRequest,WBMissionSearchPage,WBSourceDiscoveryInput,WBSourceDiscoveryJobRequest,WBSourceDiscoveryPlan,WBSourceDiscoveryJob,WBSourceDiscoveryJobPage

if TYPE_CHECKING:
    from .aircraft_library import LibraryTransport

WBKind = Literal['type','configuration','tail','empty_record','source','observation','estimate','mission']
KINDS = {'type','configuration','tail','empty_record','source','observation','estimate','mission'}


class WBReviewReference(TypedDict):
    id: str
    kind: WBKind
    revision: int
    subject_sha256: str


class WBReviewCandidate(TypedDict):
    subject_sha256: str
    references: list[WBReviewReference]


class WBReviewMetadata(TypedDict):
    reviewer: str
    reviewed_at: str
    method: Literal['operator-entry','source-review','reviewed-transcription']
    note: str
    receipt_id: NotRequired[str | None]
    subject_sha256: NotRequired[str | None]


class WBReviewReceipt(TypedDict):
    id: str
    record_id: str
    kind: WBKind
    record_revision: int
    subject_sha256: str
    review: WBReviewMetadata
    references: list[WBReviewReference]
    recorded_at: str
    integrity_sha256: str


class WBReviewPage(TypedDict):
    items: list[WBReviewReceipt]
    next_offset: int | None
    catalog_revision: int
    record_present: bool


class WBCohortStatistics(TypedDict):
    count: int
    mean: float | None
    minimum: float | None
    maximum: float | None
    sample_stddev: float | None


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


class WBCohortAlias(TypedDict):
    id: str
    revision: int


class WBCohortReference(WBCohortAlias):
    basis: Literal['manual-assumption','published-typical','handbook-example']
    condition: WBCohortCondition | None
    fuel_burn_gph: float | None
    fuel_phase: str
    fuel_conditions: str | None
    source_ids: list[str]
    aliases: list[WBCohortAlias]


class WBCohortExclusion(WBCohortAlias):
    field: Literal['all','empty','fuel','reference']
    reason: str


class WBCohortRecordAdmission(TypedDict):
    record_id: str
    accepted: bool
    identity: str | None
    reason: str


class WBCohortSourceAdmission(WBCohortRecordAdmission):
    source_id: str


class WBCohortPreview(TypedDict):
    schema_version: Literal['aviation/wb-cohort@1']
    configuration_id: str
    configuration_revision: int
    catalog_revision: int
    planning_only: Literal[True]
    status: Literal['insufficient-data','references-available','empirical-mean','indeterminate']
    empirical_sample_count: int
    representative: WBCohortCondition | None
    empty_weight_lb: WBCohortStatistics
    empty_moment_lb_in: WBCohortStatistics
    paired_sample_covariance: float | None
    fuel_burn_gph: WBCohortStatistics
    fuel_phase: str
    fuel_conditions: str | None
    contributors: dict[Literal['empty','fuel'],list[WBCohortContributor]]
    observation_dates: dict[Literal['empty','fuel'],WBCohortDates]
    references: list[WBCohortReference]
    exclusions: list[WBCohortExclusion]
    warnings: list[str]
    source_admissions: list[WBCohortSourceAdmission]
    record_admissions: list[WBCohortRecordAdmission]
    fingerprint: str | None


class WBRecord(TypedDict):
    id: str
    kind: WBKind
    data: dict[str,Any]
    revision: int
    created_at: str
    updated_at: str
    review_status: NotRequired[Literal['none','unbound','current','stale']]


class WBCurrentRecord(WBRecord):
    catalog_revision: int
    review_candidate: NotRequired[WBReviewCandidate]


class WBRecordPage(TypedDict):
    items: list[WBRecord]
    catalog_revision: int
    next_offset: int | None


def _id(value):
    if not isinstance(value,str) or not re.fullmatch(r'wb_[0-9a-f]{32}',value):
        raise ValueError('Invalid W&B record identifier')
    return value


def _revision(value):
    if type(value) is not int or not 1 <= value <= 2**63-1:
        raise ValueError('W&B revision must be a positive exact integer')
    return value


def _kind(value):
    if not isinstance(value,str) or value not in KINDS:raise ValueError('Invalid W&B record kind')
    return value


def _body(value):
    try:
        encoded=json.dumps(value,allow_nan=False,ensure_ascii=False)
        if len(encoded.encode('utf-8'))>1000000:raise ValueError('W&B request exceeds its byte bound')
    except (TypeError,ValueError,OverflowError,RecursionError,UnicodeError) as error:
        raise ValueError('W&B request must be bounded finite JSON') from error
    return value


class WeightBalanceCatalogClient:
    def __init__(self,transport: LibraryTransport):
        if not callable(transport):raise ValueError('An explicit library transport is required')
        self._request=transport

    def schemas(self) -> dict[str,Any]:
        return self._request('/weight-balance/schemas')

    def list(self,kind:WBKind,*,limit=50,offset=0,q=None,type_id=None,configuration_id=None) -> WBRecordPage:
        if type(limit) is not int or not 1<=limit<=100 or type(offset) is not int or not 0<=offset<=1000000:
            raise ValueError('Invalid W&B page')
        params=dict(kind=_kind(kind),limit=limit,offset=offset)
        if q is not None:
            if not isinstance(q,str) or len(q)>128 or any(ord(c)<32 or ord(c)==127 for c in q):
                raise ValueError('Invalid W&B search')
            params['q']=q
        if type_id is not None:params['type_id']=_id(type_id)
        if configuration_id is not None:params['configuration_id']=_id(configuration_id)
        return self._request('/weight-balance/records?'+urlencode(params))

    def review(self,identifier:str,expected_revision:int,*,expected_subject_sha256:str,expected_references:list[WBReviewReference],reviewer:str,method:str,note:str,attest_values_reviewed:bool) -> WBCurrentRecord:
        if attest_values_reviewed is not True:raise ValueError('Explicit review attestation required')
        return self._request('/weight-balance/records/'+_id(identifier)+'/review',method='POST',
                             json=_body(dict(expected_revision=_revision(expected_revision),expected_subject_sha256=expected_subject_sha256,expected_references=expected_references,reviewer=reviewer,method=method,note=note,attest_values_reviewed=True)))

    def reviews(self,identifier:str,*,limit=20,offset=0) -> WBReviewPage:
        if type(limit) is not int or not 1<=limit<=100 or type(offset) is not int or not 0<=offset<=1000000:
            raise ValueError('Invalid review history page')
        return self._request('/weight-balance/records/'+_id(identifier)+'/reviews?'+urlencode(dict(limit=limit,offset=offset)))

    def mission_fuel(self,identifier:str,expected_revision:int,*,rate_record_id=None,rate_expected_revision=None) -> dict[str,Any]:
        params=dict(expected_revision=_revision(expected_revision))
        if (rate_record_id is None)!=(rate_expected_revision is None):
            raise ValueError('Rate record and expected revision must be supplied together')
        if rate_record_id is not None:
            params.update(rate_record_id=_id(rate_record_id),rate_expected_revision=_revision(rate_expected_revision))
        return self._request('/weight-balance/missions/'+_id(identifier)+'/fuel?'+urlencode(params))

    def cohort(self,identifier:str,expected_revision:int,*,fuel_phase=None,fuel_conditions=None) -> WBCohortPreview:
        params=dict(expected_revision=_revision(expected_revision))
        if fuel_phase is not None:
            if not isinstance(fuel_phase,str) or fuel_phase not in {'cruise','climb','taxi','mixed','unspecified'}:
                raise ValueError('Invalid cohort fuel phase')
            params['fuel_phase']=fuel_phase
        if fuel_conditions is not None:
            if (not isinstance(fuel_conditions,str) or not fuel_conditions.strip() or len(fuel_conditions)>256
                    or any(ord(c)<32 or ord(c)==127 for c in fuel_conditions)):
                raise ValueError('Invalid cohort fuel conditions')
            params['fuel_conditions']=fuel_conditions.strip()
        return self._request('/weight-balance/configurations/'+_id(identifier)+'/cohort?'+urlencode(params))

    def source_candidates(self,body:WBCandidatePreviewRequest)->WBCandidatePreview:
        keys={'type_id','expected_revision','document_id','expected_sha256','expected_index_identity','pages','after_page'}
        if not isinstance(body,dict) or set(body)-keys:raise ValueError('Closed candidate input required')
        value=dict(body,type_id=_id(body.get('type_id')),expected_revision=_revision(body.get('expected_revision')))
        if not isinstance(body.get('document_id'),str) or not re.fullmatch('doc_[0-9a-f]{32}',body['document_id']):raise ValueError('Retained document ID required')
        for field in ('expected_sha256','expected_index_identity'):
            if not isinstance(body.get(field),str) or not re.fullmatch('[0-9a-f]{64}',body[field]):raise ValueError('Exact source pins required')
        after=body.get('after_page',0);pages=body.get('pages')
        if type(after) is not int or not 0<=after<=1500:raise ValueError('Invalid candidate page cursor')
        if pages is not None and (not isinstance(pages,list) or not 1<=len(pages)<=10 or
            any(type(p) is not int or not 1<=p<=1500 for p in pages) or len(set(pages))!=len(pages) or after!=0):
            raise ValueError('Choose unique pages or a page cursor')
        return self._request('/weight-balance/sources/candidates',method='POST',json=_body(value))

    @staticmethod
    def _discovery_input(body,queued=False):
        keys={'type_id','expected_revision','variant','maximum'}|({'expected_plan_sha256'} if queued else set())
        if not isinstance(body,dict) or set(body)-keys:
            raise ValueError('Closed discovery input required')
        value=dict(body,type_id=_id(body.get('type_id')),expected_revision=_revision(body.get('expected_revision')))
        if 'variant' in body:
            variant=body['variant']
            if not isinstance(variant,str) or len(variant)>80 or any(ord(c)<32 or ord(c)==127 for c in variant):
                raise ValueError('Control-free discovery variant required')
            value['variant']=variant.strip()
        if 'maximum' in body and (type(body['maximum']) is not int or not 1<=body['maximum']<=5):
            raise ValueError('Discovery originals must be 1 to 5')
        if queued and (not isinstance(body.get('expected_plan_sha256'),str) or not re.fullmatch('[0-9a-f]{64}',body['expected_plan_sha256'])):
            raise ValueError('Expected discovery plan SHA256 required')
        return value

    def discovery_plan(self,body:WBSourceDiscoveryInput)->WBSourceDiscoveryPlan:
        return self._request('/weight-balance/discovery/plan',method='POST',json=_body(self._discovery_input(body)))

    def create_discovery_job(self,body:WBSourceDiscoveryJobRequest)->WBSourceDiscoveryJob:
        return self._request('/weight-balance/discovery/jobs',method='POST',json=_body(self._discovery_input(body,True)))

    def discovery_job(self,identifier:str)->WBSourceDiscoveryJob:
        if not isinstance(identifier,str) or not re.fullmatch('job_[0-9a-f]{32}',identifier):
            raise ValueError('Invalid discovery job ID')
        return self._request('/weight-balance/discovery/jobs/'+identifier)

    def discovery_jobs(self,*,limit=20,offset=0,type_id=None,plan_sha256=None)->WBSourceDiscoveryJobPage:
        if type(limit) is not int or not 1<=limit<=20 or type(offset) is not int or not 0<=offset<=1000000:
            raise ValueError('Invalid discovery pagination')
        params=dict(limit=limit,offset=offset)
        if type_id is not None:params['type_id']=_id(type_id)
        if plan_sha256 is not None:
            if not isinstance(plan_sha256,str) or not re.fullmatch('[0-9a-f]{64}',plan_sha256):raise ValueError('Invalid plan SHA256')
            params['plan_sha256']=plan_sha256
        return self._request('/weight-balance/discovery/jobs?'+urlencode(params))

    def calculate_mission(self,identifier:str,body:WBCalculationRequest) -> WBCalculationReport:
        allowed={'expected_revision','basis','target','mode','rate_record_id','rate_expected_revision','fuel_phase','fuel_conditions'}
        if type(body) is not dict or set(body)-allowed:raise ValueError('Invalid calculator request')
        value=dict(body,expected_revision=_revision(body.get('expected_revision')))
        if 'basis' in body:
            basis=body['basis']
            if type(basis) is not dict or not isinstance(basis.get('kind'),str) or basis['kind'] not in {'actual-tail','empirical-mean','reference'}:
                raise ValueError('Invalid calculation basis')
            keys={'kind','configuration_expected_revision'}
            if basis['kind']=='reference':keys|={'reference_id','reference_expected_revision'}
            if set(basis)-keys:raise ValueError('Unknown calculation basis field')
            if basis['kind']!='actual-tail' or basis.get('configuration_expected_revision') is not None:
                _revision(basis.get('configuration_expected_revision'))
            if basis['kind']=='reference':
                _id(basis.get('reference_id'));_revision(basis.get('reference_expected_revision'))
        if body.get('target') is not None:
            target=body['target']
            if (type(target) is not dict or set(target)!={'kind','id','expected_revision'}
                    or not isinstance(target['kind'],str) or target['kind'] not in {'tail','configuration'}):
                raise ValueError('Invalid proposed target')
            _id(target['id']);_revision(target['expected_revision'])
            basis=body.get('basis',dict(kind='actual-tail'))
            if (target['kind']=='tail')!=(basis['kind']=='actual-tail'):raise ValueError('Target and basis disagree')
            if target['kind']=='configuration' and target['expected_revision']!=basis.get('configuration_expected_revision'):
                raise ValueError('Target revisions disagree')
        if 'mode' in body and (not isinstance(body['mode'],str) or body['mode'] not in {'mission','static-carried'}):
            raise ValueError('Invalid fuel path mode')
        if (body.get('rate_record_id') is None)!=(body.get('rate_expected_revision') is None):
            raise ValueError('Paired linked rate required')
        if body.get('rate_record_id') is not None:
            _id(body['rate_record_id']);_revision(body['rate_expected_revision'])
        if 'fuel_phase' in body and (not isinstance(body['fuel_phase'],str) or body['fuel_phase'] not in {'cruise','climb','taxi','mixed','unspecified'}):
            raise ValueError('Invalid cohort fuel phase')
        if body.get('fuel_conditions') is not None:
            text=body['fuel_conditions']
            if not isinstance(text,str) or not text.strip() or len(text)>256 or any(ord(c)<32 or ord(c)==127 for c in text):
                raise ValueError('Invalid cohort fuel conditions')
            value['fuel_conditions']=text.strip()
        return self._request('/weight-balance/missions/'+_id(identifier)+'/calculate',method='POST',json=_body(value))

    def search_mission(self,identifier:str,body:WBMissionSearchRequest) -> WBMissionSearchPage:
        keys={'expected_revision','reference_policy','mode','rate_policy','candidate_kinds','type_id','page_size','cursor'}
        if type(body) is not dict or set(body)-keys:raise ValueError('Invalid mission search')
        _revision(body.get('expected_revision'))
        if not isinstance(body.get('reference_policy'),str) or body['reference_policy'] not in {'empirical-only','published-reference','include-manual-assumptions'}:
            raise ValueError('Explicit reference policy required')
        if 'mode' in body and (not isinstance(body['mode'],str) or body['mode'] not in {'mission','static-carried'}):raise ValueError('Invalid fuel path mode')
        if 'rate_policy' in body and (not isinstance(body['rate_policy'],str) or body['rate_policy'] not in {'mission-inputs','candidate-cruise-rate'}):raise ValueError('Invalid candidate rate policy')
        kinds=body.get('candidate_kinds',['tail','configuration'])
        if (type(kinds) is not list or not 1<=len(kinds)<=2 or any(not isinstance(kind,str) or kind not in {'tail','configuration'} for kind in kinds)
                or len(set(kinds))!=len(kinds)):raise ValueError('Invalid candidate scope')
        if body.get('type_id') is not None:_id(body['type_id'])
        if 'page_size' in body and (type(body['page_size']) is not int or not 1<=body['page_size']<=4):raise ValueError('Invalid mission search page')
        if body.get('cursor') is not None:
            cursor=body['cursor']
            if type(cursor) is not dict or set(cursor)!={'after_kind','after_id','catalog_revision','query_sha256'} or cursor['after_kind'] not in kinds:
                raise ValueError('Invalid mission search cursor')
            _id(cursor['after_id'])
            if (type(cursor['catalog_revision']) is not int or not 0<=cursor['catalog_revision']<=2**63-1
                    or not isinstance(cursor['query_sha256'],str) or re.fullmatch('[a-f0-9]{64}',cursor['query_sha256']) is None):
                raise ValueError('Invalid cursor binding')
        return self._request('/weight-balance/missions/'+_id(identifier)+'/search',method='POST',json=_body(body))

    def get(self,identifier:str) -> WBCurrentRecord:
        return self._request('/weight-balance/records/'+_id(identifier))

    def create(self,kind:WBKind,data:dict[str,Any]) -> WBCurrentRecord:
        return self._request('/weight-balance/records',method='POST',json=_body(dict(kind=_kind(kind),data=data)))

    def update(self,identifier:str,kind:WBKind,data:dict[str,Any],expected_revision:int) -> WBCurrentRecord:
        return self._request('/weight-balance/records/'+_id(identifier),method='PUT',
                             json=_body(dict(kind=_kind(kind),data=data,expected_revision=_revision(expected_revision))))

    def delete(self,identifier:str,expected_revision:int) -> dict[str,Any]:
        return self._request('/weight-balance/records/'+_id(identifier)+'?expected_revision='+str(_revision(expected_revision)),method='DELETE')
