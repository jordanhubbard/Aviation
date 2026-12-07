"""Private W&B catalog API, registered under Planner HTTP/MCP discovery."""
from __future__ import annotations

from dataclasses import asdict
import json
import math
from threading import Lock
import time
from typing import Annotated, Any, Literal, Union

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from fastapi.security import HTTPBearer
from pydantic import BaseModel, ConfigDict, Field, create_model

from .aircraft_library import PrivateRoute
from ..services.aircraft_library.weight_balance_sources import derive_library_cohort, ReadLimits
from ..services.aircraft_library.weight_balance_fuel import preview as fuel_preview
from ..services.aircraft_library.weight_balance_calculation_models import CalculationRequest,CalculationReport,CALCULATION_LIMITS
from ..services.aircraft_library.weight_balance_calculator import calculate_mission
from ..services.aircraft_library.weight_balance_reverse_models import MissionSearchRequest,MissionSearchPage,SEARCH_LIMITS
from ..services.aircraft_library.weight_balance_reverse import search_mission,SearchResponseTooLarge
from ..services.aircraft_library import weight_balance_discovery_jobs as discovery_jobs
from ..services.aircraft_library.weight_balance_discovery_models import SourceDiscoveryInput,SourceDiscoveryJobRequest,SourceDiscoveryPlan,SourceDiscoveryJob,SourceDiscoveryJobPage,JobID
from ..services.aircraft_library.weight_balance_discovery import DiscoveryLimits
from ..services.aircraft_library import weight_balance_candidates as candidates
from ..services.aircraft_library.weight_balance_candidate_models import CandidatePreviewRequest,CandidatePreview
from ..services.aircraft_library import weight_balance_catalog as storage
from ..services.aircraft_library.weight_balance_models import RECORD_MODELS, WBID, Timestamp, MissionFuelPreview, RecordReviewRequest, RecordReviewPage, ReviewCandidate, CohortPreview, Digest, validate_record

Kind = Literal['type','configuration','tail','empty_record','source','observation','estimate','mission']
APIRevision = Annotated[int,Field(strict=True,ge=1,le=storage.MAX_REVISION)]
Generation = Annotated[int,Field(strict=True,ge=0,le=storage.MAX_REVISION)]
PREFIX = '/api/aircraft-library/weight-balance'
MAX_RESPONSE_BYTES = 2*1024*1024


API_POLICY={
    'x-aviation-private':True,
    'x-aviation-limits':{'requestBytes':1000000,'recordJSONBytes':131072,'recordJSONDepth':16,
                         'recordJSONNodes':8192,'responseBytes':MAX_RESPONSE_BYTES,'mutationIncomingReferences':storage.MAX_DEPENDENTS,'reviewReceiptJSONBytes':storage.reviews.MAX_RECEIPT_BYTES,
                         'reviewReceiptsPerRecord':storage.reviews.MAX_RECORD_REVIEWS},
    'x-aviation-rate-limits':{'scope':'per-process per-installed-router single-operator',
                             'windowSeconds':60,'reads':240,'writes':60},
    'x-aviation-write-policy':{'automaticRetry':False,'unconfirmedStatus':503,'unconfirmedCode':'write-unconfirmed',
                              'recovery':'Read back records before any explicit retry'},
}


class APIModel(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True,allow_inf_nan=False)


class RecordMetadata(APIModel):
    id: WBID
    revision: APIRevision
    created_at: Timestamp
    updated_at: Timestamp
    review_status: Literal['none','unbound','current','stale'] = 'none'


def _models(prefix,base,**fields):
    return [create_model(prefix+''.join(part.title() for part in kind.split('_')),
                         __base__=base,kind=(Literal[kind],...),data=(model,...),**fields)
            for kind,model in RECORD_MODELS.items()]


CreateRecord=Annotated[Union[tuple(_models('WBCreate',APIModel))],Field(discriminator='kind')]
UpdateRecord=Annotated[Union[tuple(_models('WBUpdate',APIModel,expected_revision=(APIRevision,...)))],Field(discriminator='kind')]
ListedRecord=Annotated[Union[tuple(_models('WBListed',RecordMetadata))],Field(discriminator='kind')]
CurrentRecord=Annotated[Union[tuple(_models('WBCurrent',RecordMetadata,catalog_revision=(Generation,...),review_candidate=(ReviewCandidate,...)))],Field(discriminator='kind')]


class RecordPage(APIModel):
    items: Annotated[list[ListedRecord],Field(max_length=100)]
    next_offset: Annotated[int,Field(ge=0,le=1000100)] | None
    catalog_revision: Generation


class DeletedRecord(APIModel):
    id: WBID
    deleted: Literal[True]
    catalog_revision: Generation


class RecordSchemas(APIModel):
    schema_version: Literal['aviation/wb-records@1']
    schemas: dict[Kind,dict[str,Any]]
    units: dict[str,str]
    maximum_seats: Literal[8]
    occupants_include_crew: Literal[True]
    fuel_rate_basis: Literal['total-aircraft-US-gallons-per-hour']


class Refusal(APIModel):
    code: Annotated[str,Field(max_length=64)]
    message: Annotated[str,Field(max_length=512)]


class ValidationIssue(APIModel):
    loc: Annotated[list[str|int],Field(max_length=12)]
    msg: Annotated[str,Field(max_length=256)]
    type: Annotated[str,Field(max_length=128)]


class ErrorEnvelope(APIModel):
    detail: Annotated[str,Field(max_length=512)] | Refusal | Annotated[list[ValidationIssue],Field(max_length=64)]
    truncated: bool | None = None


ERRORS={code:dict(model=ErrorEnvelope,description=description) for code,description in {
    401:'Configured downstream aircraft-library Bearer required.',
    404:'Record not found.',409:'Stale revision, immutable kind or referenced record conflict.',
    413:'Request, record, response or affected reference work cannot fit its declared bound.',
    422:'Input refused without a catalog mutation.',
    429:'Per-router process-local read/write window exhausted; Retry-After is supplied.',
    503:'Access unconfigured, catalog unavailable, or write-unconfirmed; never retry automatically.'}.items()}


class CatalogRoute(PrivateRoute):
    async def validation_response(self,request,error):
        errors=error.errors()
        issues=[dict(loc=[part[:64] if isinstance(part,str) else part for part in item['loc'][:12]],
                     msg=str(item['msg'])[:256],type=str(item['type'])[:128]) for item in errors[:64]]
        # Do not echo supplied bodies, NaNs, nested error contexts or secrets.
        return JSONResponse(status_code=422,content=dict(detail=issues,truncated=len(errors)>64))

    def get_route_handler(self):
        handler=super().get_route_handler()
        async def mapped(request):
            try:
                return await handler(request)
            except storage.CatalogError as error:
                status,code,message=503,'catalog-unavailable','The W&B catalog is unavailable'
                if isinstance(error,storage.InvalidRecord):
                    status,code,message=422,'invalid-record','The W&B record or reference is invalid'
                elif isinstance(error,storage.MissingRecord):
                    status,code,message=404,'record-not-found','The W&B record was not found'
                elif isinstance(error,storage.RecordConflict):
                    status,code,message=409,'record-conflict','The W&B record changed or is still referenced; reload before editing'
                elif isinstance(error,storage.CatalogWorkLimit):
                    status,code,message=413,'catalog-work-limit','The change exceeds a supported W&B work or history bound; no change was admitted'
                elif isinstance(error,storage.UnconfirmedWrite):
                    code,message='write-unconfirmed','The W&B change could not be confirmed; read back records before any explicit retry'
                raise HTTPException(status,dict(code=code,message=message),headers={
                    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}) from error
        return mapped


class RateLimits:
    """Two fixed bounded counters, shared by the private single operator."""
    def __init__(self,*,clock=time.monotonic,reads=240,writes=60):
        if not callable(clock) or type(reads) is not int or type(writes) is not int or reads<1 or writes<1:
            raise ValueError('Valid W&B rate limits are required')
        self.clock=clock;self.limits={'read':reads,'write':writes};self.windows={};self.lock=Lock()

    def admit(self,request:Request):
        key='read' if request.method=='GET' else 'write'
        now=self.clock()
        with self.lock:
            start,count=self.windows.get(key,(now,0))
            if now-start>=60:start,count=now,0
            if count>=self.limits[key]:
                raise HTTPException(429,dict(code='rate-limit',message='W&B request limit reached'),
                                    headers={'Retry-After':str(max(1,math.ceil(60-(now-start))))})
            self.windows[key]=(start,count+1)


def install(app,*,store_factory,limiter=None):
    if not callable(store_factory):raise ValueError('An explicit library storage boundary is required')
    state={'catalog':None,'store':None};lock=Lock();limiter=limiter or RateLimits()

    def catalog():
        with lock:
            if state['catalog'] is None:
                try:
                    owned_store=store_factory()
                    current=storage.Catalog(owned_store.connection,validate_record)
                    state.update(catalog=current,store=owned_store)
                except storage.CatalogError:raise
                except Exception as error:raise storage.CatalogUnavailable('W&B catalog acquisition failed') from error
            return state['catalog']

    def query_contract(request:Request):
        if request.method in {'GET','DELETE'} and getattr(request,'_body',b''):
            raise HTTPException(422,dict(code='unexpected-body',message='This W&B operation does not accept a request body'))
        path=request.url.path
        allowed=set()
        if path==PREFIX+'/records' and request.method=='GET':
            allowed={'kind','limit','offset','q','type_id','configuration_id'}
        elif path.startswith(PREFIX+'/missions/') and path.endswith('/fuel') and request.method=='GET':
            allowed={'expected_revision','rate_record_id','rate_expected_revision'}
        elif path.startswith(PREFIX+'/records/') and path.endswith('/reviews') and request.method=='GET':
            allowed={'limit','offset'}
        elif path.startswith(PREFIX+'/configurations/') and path.endswith('/cohort') and request.method=='GET':
            allowed={'expected_revision','fuel_phase','fuel_conditions'}
        elif path==PREFIX+'/discovery/jobs' and request.method=='GET':allowed={'limit','offset','type_id','plan_sha256'}
        elif request.method=='DELETE':allowed={'expected_revision'}
        pairs=list(request.query_params.multi_items())
        if any(key not in allowed for key,_ in pairs) or len({key for key,_ in pairs})!=len(pairs):
            raise HTTPException(422,dict(code='invalid-query',message='Unknown or repeated W&B query parameter'))

    router=APIRouter(prefix=PREFIX,tags=['Aircraft weight and balance'],route_class=CatalogRoute,
        dependencies=[Depends(HTTPBearer(auto_error=False)),Depends(limiter.admit),Depends(query_contract)],responses=ERRORS)

    discovery_policy={**API_POLICY,'x-aviation-discovery-limits':asdict(DiscoveryLimits()),
        'x-aviation-discovery-policy':{'automaticRetry':False,'automaticModelProcessing':False,
            'indexPolicy':'native-text-only-new-originals','numericPromotion':False,'maximumInstalledSeatsScope':8}}

    @router.post('/discovery/plan',operation_id='weight_balance_discovery_plan',response_model=SourceDiscoveryPlan,
        openapi_extra={**discovery_policy,'x-aviation-read-only':True})
    def discovery_plan(body:SourceDiscoveryInput):
        current=catalog()
        try:return discovery_jobs.prepare(current,body)[0]
        except storage.CatalogError:raise
        except Exception as error:raise storage.CatalogUnavailable('Discovery plan unavailable') from error

    @router.post('/discovery/jobs',operation_id='weight_balance_create_discovery_job',response_model=SourceDiscoveryJob,
        status_code=202,openapi_extra=discovery_policy)
    def create_discovery_job(body:SourceDiscoveryJobRequest):
        provider=discovery_jobs.search_state()
        if not provider[1]['configured']:
            raise HTTPException(503,dict(code='discovery-unavailable',message='Configure a search provider before queuing targeted discovery'))
        current=catalog()
        try:return discovery_jobs.create(state['store'],current,body,provider=provider)
        except discovery_jobs.DiscoveryUnavailable as error:
            raise HTTPException(503,dict(code='discovery-unavailable',message='The configured search provider is unavailable')) from error

    @router.get('/discovery/jobs',operation_id='weight_balance_list_discovery_jobs',response_model=SourceDiscoveryJobPage,
        response_model_exclude_unset=True,openapi_extra=discovery_policy)
    def list_discovery_jobs(limit:int=Query(default=20,ge=1,le=20),offset:int=Query(default=0,ge=0,le=1000000),
        type_id:WBID|None=Query(default=None),plan_sha256:Digest|None=Query(default=None)):
        catalog()
        try:return discovery_jobs.page(state['store'],limit=limit,offset=offset,type_id=type_id,plan_sha256=plan_sha256)
        except storage.CatalogError:raise
        except Exception as error:raise storage.CatalogUnavailable('Discovery jobs unavailable') from error

    @router.get('/discovery/jobs/{job_id}',operation_id='weight_balance_get_discovery_job',response_model=SourceDiscoveryJob,
        response_model_exclude_unset=True,openapi_extra=discovery_policy)
    def get_discovery_job(job_id:JobID):
        catalog()
        try:return discovery_jobs.get(state['store'],job_id)
        except storage.CatalogError:raise
        except Exception as error:raise storage.CatalogUnavailable('Discovery job unavailable') from error

    @router.post('/sources/candidates',operation_id='weight_balance_preview_source_candidates',response_model=CandidatePreview,
        response_model_exclude_unset=True,openapi_extra={**API_POLICY,'x-aviation-read-only':True,'x-aviation-planning-only':True,
            'x-aviation-candidate-limits':asdict(candidates.CandidateLimits()),
            'x-aviation-verification-limits':asdict(ReadLimits(documents=1))})
    def source_candidates(body:CandidatePreviewRequest):
        current=catalog()
        try:
            raw=candidates.preview(state['store'],current,**body.model_dump())
            raw.update(request=body.model_dump(mode='json'),limits=asdict(candidates.CandidateLimits()))
            value=CandidatePreview.model_validate(raw).model_dump(mode='json',exclude_unset=True)
            if value['status']!='indeterminate':
                value['fingerprint']=storage.reviews.digest({key:item for key,item in value.items() if key!='fingerprint'})
            if len(json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8'))>MAX_RESPONSE_BYTES:
                raise HTTPException(413,'The complete numeric candidate preview cannot fit its response bound')
            return value
        except storage.CatalogError:raise
        except (ValueError,ArithmeticError,TypeError,KeyError) as error:
            raise storage.CatalogUnavailable('Numeric candidate preview data is invalid') from error

    @router.get('/schemas',operation_id='weight_balance_record_schemas',response_model=RecordSchemas,openapi_extra=API_POLICY)
    def schemas():
        return dict(schema_version='aviation/wb-records@1',schemas={kind:model.model_json_schema() for kind,model in RECORD_MODELS.items()},
                    units=dict(mass='lb',arm='in',moment='lb-in',fuel='US-gal',fuel_rate='US-gal/h'),
                    maximum_seats=8,occupants_include_crew=True,fuel_rate_basis='total-aircraft-US-gallons-per-hour')

    @router.get('/records',operation_id='weight_balance_list_records',response_model=RecordPage,openapi_extra=API_POLICY)
    def records(kind:Kind,limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0,le=1000000),
                q:str|None=Query(None,max_length=128,pattern=r'^[^\x00-\x1f\x7f]*$'),
                type_id:WBID|None=None,configuration_id:WBID|None=None):
        result=catalog().list(kind,limit=limit,offset=offset,query=q,type_id=type_id,configuration_id=configuration_id,include_review_status=True)
        kept=[];size=4096
        for row in result['items']:
            encoded=len(json.dumps(row,ensure_ascii=False,allow_nan=False).encode('utf-8'))
            if size+encoded>MAX_RESPONSE_BYTES:break
            kept.append(row);size+=encoded
        if result['items'] and not kept:raise HTTPException(413,'W&B record cannot fit the response bound')
        if len(kept)<len(result['items']):result['next_offset']=offset+len(kept)
        result['items']=kept
        return result

    @router.post('/records',operation_id='weight_balance_create_record',status_code=201,response_model=CurrentRecord,openapi_extra=API_POLICY)
    def create(body:CreateRecord):
        return catalog().create(body.kind,body.data.model_dump(mode='json'),include_review_status=True)

    @router.get('/records/{record_id}',operation_id='weight_balance_get_record',response_model=CurrentRecord,openapi_extra=API_POLICY)
    def get(record_id:WBID):
        return catalog().get(record_id,include_review_status=True)

    @router.put('/records/{record_id}',operation_id='weight_balance_update_record',response_model=CurrentRecord,openapi_extra=API_POLICY)
    def update(record_id:WBID,body:UpdateRecord):
        current=catalog()
        if current.get(record_id)['kind']!=body.kind:raise storage.RecordConflict('W&B kind is immutable')
        return current.update(record_id,body.data.model_dump(mode='json'),expected_revision=body.expected_revision,include_review_status=True)

    @router.delete('/records/{record_id}',operation_id='weight_balance_delete_record',response_model=DeletedRecord,openapi_extra=API_POLICY)
    def delete(record_id:WBID,expected_revision:int=Query(...,ge=1,le=storage.MAX_REVISION)):
        return catalog().delete(record_id,expected_revision=expected_revision)

    @router.post('/records/{record_id}/review',operation_id='weight_balance_review_record',response_model=CurrentRecord,openapi_extra=API_POLICY)
    def review_record(record_id:WBID,body:RecordReviewRequest):
        """Bind an explicit attributed review to saved values; unseen reference changes refuse."""
        return catalog().review(record_id,expected_revision=body.expected_revision,expected_subject_sha256=body.expected_subject_sha256,
                                expected_references=[ref.model_dump(mode='json') for ref in body.expected_references],reviewer=body.reviewer,method=body.method,note=body.note)

    @router.get('/records/{record_id}/reviews',operation_id='weight_balance_review_history',response_model=RecordReviewPage,openapi_extra=API_POLICY)
    def review_history(record_id:WBID,limit:int=Query(20,ge=1,le=100),offset:int=Query(0,ge=0,le=1000000)):
        """Read bounded receipt history, including for a deleted record; no source or flight grant."""
        result=catalog().review_history(record_id,limit=limit,offset=offset)
        kept=[];size=4096
        for row in result['items']:
            encoded=len(json.dumps(row,ensure_ascii=False,allow_nan=False).encode('utf-8'))
            if size+encoded>MAX_RESPONSE_BYTES:break
            kept.append(row);size+=encoded
        if result['items'] and not kept:raise HTTPException(413,'Review receipt cannot fit the response bound')
        if len(kept)<len(result['items']):result['next_offset']=offset+len(kept)
        result['items']=kept
        try:return RecordReviewPage.model_validate(result).model_dump(mode='json')
        except ValueError as error:raise storage.CatalogUnavailable('Stored review receipts are invalid') from error

    @router.get('/missions/{mission_id}/fuel',operation_id='weight_balance_mission_fuel',response_model=MissionFuelPreview,
                openapi_extra={**API_POLICY,'x-aviation-units':{'fuel':'US-gal','fuelRate':'total-aircraft-US-gal/h'},
                               'x-aviation-planning-only':True,'x-aviation-read-only':True})
    def mission_fuel(mission_id:WBID,expected_revision:int=Query(...,ge=1,le=storage.MAX_REVISION),
                     rate_record_id:WBID|None=None,rate_expected_revision:int|None=Query(None,ge=1,le=storage.MAX_REVISION)):
        if (rate_record_id is None)!=(rate_expected_revision is None):
            raise HTTPException(422,dict(code='invalid-rate-reference',message='Rate record and expected revision must be supplied together'))
        snapshot=catalog().mission_fuel_snapshot(mission_id,expected_revision,rate_record_id=rate_record_id,rate_expected_revision=rate_expected_revision)
        return fuel_preview(snapshot)

    @router.get('/configurations/{configuration_id}/cohort',operation_id='weight_balance_configuration_cohort',response_model=CohortPreview,
                openapi_extra={**API_POLICY,'x-aviation-planning-only':True,'x-aviation-read-only':True,
                               'x-aviation-verification-limits':asdict(ReadLimits()),
                               'x-aviation-units':{'mass':'lb','arm':'in','moment':'lb-in','fuelRate':'total-aircraft-US-gal/h'}})
    def configuration_cohort(configuration_id:WBID,expected_revision:int=Query(...,ge=1,le=storage.MAX_REVISION),
                             fuel_phase:Literal['cruise','climb','taxi','mixed','unspecified']='cruise',
                             fuel_conditions:str|None=Query(None,min_length=1,max_length=256,pattern=r'^[^\x00-\x1f\x7f]*$')):
        if fuel_conditions is not None:
            fuel_conditions=fuel_conditions.strip()
            if not fuel_conditions:raise HTTPException(422,'Fuel conditions must be nonblank')
        current=catalog()
        try:
            result=derive_library_cohort(state['store'],current,configuration_id,expected_revision=expected_revision,
                                         fuel_phase=fuel_phase,fuel_conditions=fuel_conditions)
            value=CohortPreview.model_validate(result).model_dump(mode='json')
            if len(json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8'))>MAX_RESPONSE_BYTES:
                raise HTTPException(413,'The complete W&B cohort cannot fit its response bound')
            return value
        except storage.CatalogError:raise
        except (ValueError,ArithmeticError) as error:raise storage.CatalogUnavailable('Derived cohort data is invalid') from error

    @router.post('/missions/{mission_id}/calculate',operation_id='weight_balance_calculate_mission',
                 response_model=CalculationReport,response_model_exclude_unset=True,
                 openapi_extra={**API_POLICY,'x-aviation-read-only':True,
                    'x-aviation-calculation-limits':CALCULATION_LIMITS,
                    'x-aviation-flight-data-policy':'saved flight missions require coherent retained actual-tail evidence and entered individual placements; no operational flight approval',
                    'x-aviation-verification-limits':asdict(ReadLimits()),
                    'x-aviation-units':{'mass':'lb','arm':'in','moment':'lb-in','fuel':'US-gal','fuelRate':'total-aircraft-US-gal/h'}})
    def mission_calculation(mission_id:WBID,body:CalculationRequest):
        """Read one coherent saved loading; POST uses the existing non-GET60 window.

        Flight missions require fresh actual-tail source qualification before
        arithmetic. Eligible tail data is not operational flight approval.
        Planning retains its numeric/estimate policy. No mission/review is saved.
        """
        current=catalog()
        try:
            value=calculate_mission(state['store'],current,mission_id,body)
            if len(json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8'))>MAX_RESPONSE_BYTES:
                raise HTTPException(413,'The complete W&B calculation cannot fit its response bound')
            return value
        except storage.CatalogError:raise
        except (ValueError,ArithmeticError,TypeError,KeyError) as error:
            raise storage.CatalogUnavailable('Calculated loading data is invalid') from error

    @router.post('/missions/{mission_id}/search',operation_id='weight_balance_search_mission',
                 response_model=MissionSearchPage,response_model_exclude_unset=True,
                 openapi_extra={**API_POLICY,'x-aviation-read-only':True,'x-aviation-planning-only':True,
                    'x-aviation-search-limits':SEARCH_LIMITS,'x-aviation-verification-limits':asdict(ReadLimits())})
    def mission_search(mission_id:WBID,body:MissionSearchRequest):
        """Match aggregate loading against one bounded real-aircraft page.

        Ranking covers this returned page, not a global optimum. Saved aircraft
        placements are intentionally ignored; all proposed inputs stay unsaved.
        """
        current=catalog()
        try:return search_mission(state['store'],current,mission_id,body,response_limit=MAX_RESPONSE_BYTES)
        except SearchResponseTooLarge as error:
            raise HTTPException(413,'A complete W&B search candidate cannot fit the response bound') from error
        except storage.CatalogError:raise
        except (ValueError,ArithmeticError,TypeError,KeyError) as error:
            raise storage.CatalogUnavailable('Calculated mission search data is invalid') from error

    app.include_router(router)
    return state
