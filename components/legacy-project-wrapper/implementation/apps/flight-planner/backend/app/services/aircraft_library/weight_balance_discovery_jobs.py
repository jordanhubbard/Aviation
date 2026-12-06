"""Atomic catalog-bound jobs in the existing library queue; no model path."""
from __future__ import annotations
from dataclasses import asdict
import hashlib
import json
from pydantic import ValidationError

from .discovery import AcquisitionError,Search
from .weight_balance_discovery import DiscoveryLimits,query_plan,discover_weight_balance
from .weight_balance_discovery_models import (SourceDiscoveryInput,SourceDiscoveryJobRequest,SourceDiscoveryPlan,
    SourceDiscoveryJob,SourceDiscoveryJobSummary,SourceDiscoveryJobPage,SourceAcquisitionResult,
    SourceDiscoveryResult,QueuedSourceDiscovery)
from . import weight_balance_catalog as catalog_module
from .weight_balance_models import validate_record

MAX_QUEUE_BYTES=65536
MAX_RESULT_BYTES=2097152

class DiscoveryUnavailable(AcquisitionError):
    pass

def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()

def search_state():
    try:
        search=Search(maximum_response_bytes=DiscoveryLimits().search_response_bytes,maximum_results=20)
        caps=search.capabilities()
        configured=caps['configured'] is True
        provider=caps['provider'] if isinstance(caps['provider'],str) else None
        if provider is not None and len(provider)>80:raise ValueError('Invalid provider label')
        capability=dict(configured=configured,provider=provider,status='configured' if configured else 'unconfigured')
        binding=digest(dict(provider=provider,endpoint=getattr(search,'endpoint','') if not getattr(search,'key','') else 'brave-fixed'))
        return search,capability,binding
    except Exception:
        return None,dict(configured=False,provider=None,status='unavailable'),digest(dict(status='unavailable'))

def _base_input(request):
    return SourceDiscoveryInput.model_validate(request.model_dump(mode='json',exclude={'expected_plan_sha256'}))

def prepare(catalog,request,*,provider=None,connection=None):
    request=_base_input(request)
    row=catalog.get(request.type_id) if connection is None else catalog._normal(catalog._row(connection,request.type_id))
    if row['kind']!='type':raise catalog_module.InvalidRecord('Discovery requires an aircraft type')
    if row['revision']!=request.expected_revision:raise catalog_module.RecordConflict('The source-search type changed')
    if row['data']['state'] in {'archived','rejected'}:raise catalog_module.InvalidRecord('Inactive aircraft types cannot start discovery')
    values=row['data']
    metadata=dict(icao=values['icao'],title='W&B sources: '+(values['name'] or values['icao']),
        manufacturer=(values['manufacturer'] or '')[:200],model=(values['model_family'] or values['name'] or '')[:200],
        variant=request.variant)
    from .store import metadata as normalize
    metadata=normalize(metadata)
    search,capability,provider_binding=search_state() if provider is None else provider
    value=dict(schema_version='aviation/wb-discovery-plan@1',input=request.model_dump(mode='json'),
        type=dict(id=row['id'],kind='type',revision=row['revision'],icao=values['icao'],name=values['name']),
        source_plan=query_plan(metadata),limits=asdict(DiscoveryLimits()),provider=capability,
        index_policy='native-text-only-new-originals',automatic_model_processing=False)
    value['plan_sha256']=digest(dict(plan=value,metadata=metadata,provider_binding_sha256=provider_binding))
    plan=SourceDiscoveryPlan.model_validate(value).model_dump(mode='json')
    return plan,metadata,provider_binding,search

def create(store,catalog,request,*,provider=None):
    if not isinstance(request,SourceDiscoveryJobRequest):raise catalog_module.InvalidRecord('Closed discovery job input required')
    if catalog.connect!=store.connection:raise catalog_module.InvalidRecord('Discovery must use the owning library Store')
    provider=search_state() if provider is None else provider
    if not provider[1]['configured']:raise DiscoveryUnavailable('Configure a search provider before queuing targeted discovery')
    attempted=False
    try:
        with store.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            plan,metadata,binding,_=prepare(catalog,request,provider=provider,connection=connection)
            if request.expected_plan_sha256!=plan['plan_sha256']:raise catalog_module.RecordConflict('The discovery plan changed; preview it again')
            queued=QueuedSourceDiscovery.model_validate(dict(schema_version='aviation/wb-discovery-queue@1',
                input=request.model_dump(mode='json'),plan=plan,metadata=metadata,provider_binding_sha256=binding)).model_dump(mode='json')
            if len(json.dumps(queued).encode())>MAX_QUEUE_BYTES:raise catalog_module.InvalidRecord('Discovery queue input exceeds its bound')
            attempted=True
            identifier=store._insert_job(connection,'wb_discover',queued)
        return get(store,identifier)
    except catalog_module.CatalogError as error:
        if attempted:raise catalog_module.UnconfirmedWrite('Discovery queue write could not be confirmed') from error
        raise
    except Exception as error:
        if attempted:raise catalog_module.UnconfirmedWrite('Discovery queue write could not be confirmed') from error
        raise catalog_module.CatalogUnavailable('Discovery queue is unavailable') from error

def _queued(value):
    try:
        queued=QueuedSourceDiscovery.model_validate(value)
        raw=queued.model_dump(mode='json');plan=raw['plan'];sha=plan.pop('plan_sha256')
        expected=digest(dict(plan=plan,metadata=raw['metadata'],provider_binding_sha256=raw['provider_binding_sha256']))
        if sha!=expected or sha!=queued.input.expected_plan_sha256 or _base_input(queued.input)!=queued.plan.input:
            raise ValueError('Discovery queue binding changed')
        return queued
    except (ValueError,TypeError,KeyError) as error:
        raise catalog_module.CatalogUnavailable('Discovery queue binding is invalid') from error

def _view(row,*,result):
    if row['request'] is None:raise catalog_module.CatalogUnavailable('Discovery queue input is oversized')
    queued=_queued(json.loads(row['request']))
    value=dict(id=row['id'],kind='wb_discover',state=row['state'],error=row['error'][:512] if row['error'] else None,
        created_at=row['created_at'],updated_at=row['updated_at'],request=queued.input.model_dump(mode='json'),
        type=queued.plan.type.model_dump(mode='json'),has_result=bool(row['has_result']))
    if result:
        if row['has_result'] and row['result'] is None:raise catalog_module.CatalogUnavailable('Discovery result is oversized')
        value['result']=json.loads(row['result']) if row['result'] is not None else None
    try:
        model=SourceDiscoveryJob if result else SourceDiscoveryJobSummary
        return model.model_validate(value).model_dump(mode='json',exclude_unset=True)
    except (ValueError,TypeError) as error:raise catalog_module.CatalogUnavailable('Discovery job cannot be qualified') from error

def _columns(result):
    return ("id,state,error,created_at,updated_at,CASE WHEN result IS NULL OR json_type(result)='null' THEN 0 ELSE 1 END AS has_result,"
        "CASE WHEN length(CAST(request AS BLOB))<=65536 THEN request ELSE NULL END AS request"+
        (",CASE WHEN length(CAST(result AS BLOB))<=2097152 THEN result ELSE NULL END AS result" if result else ''))

def get(store,identifier):
    with store.connection() as connection:
        row=connection.execute('SELECT '+_columns(True)+" FROM jobs WHERE id=? AND kind='wb_discover'",(identifier,)).fetchone()
    if row is None:raise catalog_module.MissingRecord('Discovery job not found')
    return _view(row,result=True)

def page(store,*,limit=20,offset=0,type_id=None,plan_sha256=None):
    where=["kind='wb_discover'"];args=[]
    if type_id is not None:where.append("json_extract(request,'$.input.type_id')=?");args.append(type_id)
    if plan_sha256 is not None:where.append("json_extract(request,'$.input.expected_plan_sha256')=?");args.append(plan_sha256)
    with store.connection() as connection:
        connection.execute('BEGIN')
        rows=connection.execute('SELECT '+_columns(False)+' FROM jobs WHERE '+' AND '.join(where)+
            ' ORDER BY created_at DESC,id LIMIT ? OFFSET ?',(*args,limit+1,offset)).fetchall()
    return SourceDiscoveryJobPage.model_validate(dict(scope='weight-balance-discovery-jobs',
        items=[_view(row,result=False) for row in rows[:limit]],next_offset=offset+limit if len(rows)>limit else None)).model_dump(mode='json',exclude_unset=True)

def execute(store,job):
    """One write-ahead acquisition, then restartable local native indexing."""
    queued=_queued(job['request'])
    checkpoint=store.checkpoint(job['id'])
    if checkpoint.get('source_acquisition') is None:
        if checkpoint.get('source_started'):
            raise ValueError('Discovery was interrupted after starting; inspect retained originals before explicitly requesting another search')
        catalog=catalog_module.Catalog(store.connection,validate_record)
        try:plan,metadata,_binding,search=prepare(catalog,queued.input)
        except (catalog_module.RecordConflict,catalog_module.MissingRecord,catalog_module.InvalidRecord) as error:
            raise ValueError('The aircraft type changed before discovery; preview a new plan') from error
        if not plan['provider']['configured']:raise DiscoveryUnavailable('The configured discovery search provider is unavailable')
        if plan['plan_sha256']!=queued.plan.plan_sha256:
            raise ValueError('The aircraft type or search provider changed; preview a new discovery plan')
        checkpoint['source_started']=True
        store.checkpoint(job['id'],checkpoint)
        acquired=discover_weight_balance(store,metadata,maximum=queued.input.maximum,search=search)
        acquired=SourceAcquisitionResult.model_validate(acquired).model_dump(mode='json',exclude_unset=True)
        checkpoint['source_acquisition']=acquired
        store.checkpoint(job['id'],checkpoint)
    else:
        acquired=SourceAcquisitionResult.model_validate(checkpoint['source_acquisition']).model_dump(mode='json',exclude_unset=True)
    if acquired['plan']!=queued.plan.source_plan.model_dump(mode='json') or acquired['batch_limit']!=queued.input.maximum:
        raise ValueError('The acquisition checkpoint does not match the approved discovery plan')
    indexed=checkpoint.get('native_indexing',[])
    seen_ids={row['document_id'] for row in indexed}
    representatives={row['sha256']:row['document_id'] for row in indexed if row['action']!='duplicate-original'}
    for outcome in acquired['results']:
        identifier=outcome.get('document_id')
        if not identifier or identifier in seen_ids:continue
        sha=outcome['sha256'];seen_ids.add(identifier)
        document=store.get(identifier)
        result=dict(document_id=identifier,sha256=sha,status=document['status'],action='retained-existing',
            index_identity=None,representative_document_id=None,error=None)
        if sha in representatives:
            result.update(action='duplicate-original',representative_document_id=representatives[sha])
        else:
            representatives[sha]=identifier
            if document['status']=='stored':
                try:
                    document=store.index(identifier,ocr=False)
                    result.update(status=document['status'],action='native-indexed' if document['status']!='failed' else 'native-index-unavailable')
                except Exception:
                    result.update(action='native-index-unavailable',error='Native text indexing unavailable; original retained')
            if document['status'] in {'indexed','partial'}:result['index_identity']=store.index_identity(identifier)
            if document['status']=='failed':result['error']='Native text indexing failed; original retained'
        indexed.append(result);checkpoint['native_indexing']=indexed
        store.checkpoint(job['id'],checkpoint)
    value=SourceDiscoveryResult.model_validate(dict(acquired,indexing=indexed,index_policy='native-text-only-new-originals')).model_dump(mode='json',exclude_unset=True)
    return value
