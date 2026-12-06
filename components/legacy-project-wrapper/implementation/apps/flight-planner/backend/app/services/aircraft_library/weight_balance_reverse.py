"""Paged aggregate mission matching over real, coherently captured aircraft."""
from __future__ import annotations
import hashlib
import json
import math

from .weight_balance_basis import PlanningBasis
from .weight_balance_calculation_models import CalculationRequest
from .weight_balance_calculator import report_captured_loading
from .weight_balance_context import _bounded_read,_capture_loading_on_reader
from .weight_balance_sources import ReadLimits,VerificationExhausted
from .weight_balance_catalog import CatalogUnavailable,InvalidRecord,RecordConflict,identifier
from .weight_balance_reverse_models import MissionSearchRequest,MissionSearchPage


class SearchResponseTooLarge(RuntimeError):
    pass


def _fingerprint(mission_id,request):
    value=dict(mission_id=mission_id,criteria=request.model_dump(mode='json',exclude={'cursor','page_size'}))
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()


def capture_mission_page(store,catalog,mission_id,request,*,limits=None):
    identifier(mission_id)
    if not isinstance(request,MissionSearchRequest):raise InvalidRecord('A closed mission search request is required')
    limits=ReadLimits() if limits is None else limits
    if not isinstance(limits,ReadLimits):raise InvalidRecord('Explicit private verification limits are required')
    if catalog.connect!=store.connection:raise InvalidRecord('The catalog must belong to the injected Store')
    fingerprint=_fingerprint(mission_id,request);cursor=request.cursor
    if cursor is not None and cursor.query_sha256!=fingerprint:raise RecordConflict('The search criteria changed before continuation')
    try:
        with _bounded_read(store,limits) as reader:
            generation=catalog._generation(reader)
            if cursor is not None and cursor.catalog_revision!=generation:
                raise RecordConflict('The catalog changed before search continuation')
            mission=catalog._normal(catalog._row(reader,mission_id))
            if mission['kind']!='mission':raise InvalidRecord('A saved mission is required')
            if mission['revision']!=request.expected_revision:raise RecordConflict('The mission changed before search')
            data=mission['data']
            if data['calculation_mode']!='planning':raise InvalidRecord('Aggregate mission matching is planning only')
            if (request.rate_policy=='candidate-cruise-rate' and data['fuel_input_mode']=='duration'
                    and data['fuel_burn_gph'] is not None):
                raise InvalidRecord('Clear the mission GPH before selecting candidate cruise rates')
            if request.type_id is not None:
                aircraft=catalog._normal(catalog._row(reader,request.type_id))
                if aircraft['kind']!='type':raise InvalidRecord('A type filter requires an aircraft type')
            page=catalog._loading_candidates(reader,kinds=request.candidate_kinds,limit=request.page_size,
                after_kind=cursor.after_kind if cursor else None,after_id=cursor.after_id if cursor else None,
                type_id=request.type_id)
            entries=[];exhausted=False
            for record in page['records']:
                target=dict(kind=record['kind'],id=record['id'],expected_revision=record['revision'])
                item=dict(record=record,captured=None,status='indeterminate',missing=['page-verification-limit'],request=None)
                entries.append(item)
                if exhausted:continue
                mode='actual-tail' if record['kind']=='tail' else 'empirical-mean'
                try:
                    captured=_capture_loading_on_reader(store,catalog,reader,mission_id,request.expected_revision,
                        basis_mode=mode,configuration_expected_revision=record['revision'] if record['kind']=='configuration' else None,
                        target=target,rate_policy=request.rate_policy,mission_row=mission)
                except RecordConflict:
                    item.update(status='insufficient-data',missing=['stale-tail-configuration-or-empty-binding']);continue
                except CatalogUnavailable as error:
                    if isinstance(error.__cause__,VerificationExhausted):
                        exhausted=True;continue
                    raise
                cohort=captured['cohort']
                if (record['kind']=='configuration' and captured['status']=='captured' and cohort is not None
                        and cohort['representative'] is None and request.reference_policy!='empirical-only'):
                    allowed={'published-typical':0,'handbook-example':1}
                    if request.reference_policy=='include-manual-assumptions':allowed['manual-assumption']=2
                    references=sorted((row for row in cohort['references'] if row['basis'] in allowed and row['condition'] is not None),
                        key=lambda row:(allowed[row['basis']],row['id']))
                    if references:
                        selected=references[0]
                        captured['planning_basis']=PlanningBasis(cohort,reference_id=selected['id'],reference_revision=selected['revision'])
                calculation=CalculationRequest(expected_revision=request.expected_revision,
                    basis=dict(kind=mode,**({'configuration_expected_revision':record['revision']} if record['kind']=='configuration' else {})),
                    target=target,mode=request.mode)
                item.update(captured=captured,request=calculation,status=captured['status'],missing=list(captured['missing']))
            return dict(mission=mission,catalog_revision=generation,query_sha256=fingerprint,entries=entries,
                has_more=page['has_more'])
    except VerificationExhausted as error:
        raise CatalogUnavailable('Search page binding verification exhausted') from error


def _rank(row):
    report=row['report'];status=row['status']
    status_group='fit' if status=='within-supplied-limits' else 'violation' if status in {'constraint-violation','allocation-violation'} else status
    quality='unresolved';margin=None
    if report is not None:
        basis=report['data_basis']
        if basis=='tail-record' and report['result'] is not None:quality='actual-tail'
        elif basis=='compatible-cohort-mean' and report['estimate_basis'] and report['estimate_basis']['condition'] is not None:quality='empirical-mean'
        elif basis in {'published-typical','handbook-example','manual-assumption'}:quality=basis
        if report['result'] is not None:
            margins=[value['margin'] for value in report['result']['phaseConditions']
                if value['phase'] in {'ramp','takeoff','landing'} and value['margin'] is not None]
            if margins:margin=min(margins)
    row['rank_metric']=dict(status_group=status_group,data_quality=quality,minimum_weight_margin_lb=margin)
    return ({'fit':0,'violation':1,'insufficient-data':2,'indeterminate':3}[status_group],
        {'actual-tail':0,'empirical-mean':1,'published-typical':2,'handbook-example':3,'manual-assumption':4,'unresolved':5}[quality],
        -margin if margin is not None else math.inf)


def search_mission(store,catalog,mission_id,request,*,limits=None,response_limit=2097152):
    if type(response_limit) is not int or not 1<=response_limit<=2097152:raise InvalidRecord('A bounded complete search response is required')
    captured=capture_mission_page(store,catalog,mission_id,request,limits=limits)
    mission=captured['mission'];data=mission['data'];entries=captured['entries'];reports=0
    kept=[];response_limited=False
    def page(rows,*,limited=False):
        # Cursor follows enumeration, independently of visible fit ranking.
        more=captured['has_more'] or len(rows)<len(entries)
        cursor=None
        if more and rows:
            last=rows[-1]['target']
            cursor=dict(after_kind=last['kind'],after_id=last['id'],catalog_revision=captured['catalog_revision'],
                query_sha256=captured['query_sha256'])
        ranked=[]
        for row in rows:
            copied=dict(row);score=_rank(copied);ranked.append((score,copied))
        ranked.sort(key=lambda pair:(pair[0],0 if pair[1]['target']['kind']=='tail' else 1,pair[1]['target']['id']))
        prior=None;rank=0;items=[]
        for score,row in ranked:
            if score!=prior:rank+=1;prior=score
            row['rank']=rank;items.append(row)
        verified=all(item['captured'] is not None and item['captured']['status']!='indeterminate' for item in entries)
        return dict(schema_version='aviation/wb-mission-search@1',planning_only=True,
            mission={key:mission[key] for key in ['id','kind','revision']},catalog_revision=captured['catalog_revision'],
            query_sha256=captured['query_sha256'],reference_policy=request.reference_policy,rate_policy=request.rate_policy,
            fuel_path_mode=request.mode,occupants_include_crew=True,
            units=dict(mass='lb',arm='in',moment='lb-in',fuel='US-gal',fuel_rate='US-gal/h'),
            load=dict(total_occupants=data['occupants'],**{key:data[key] for key in ['occupant_weight_mode',
                'assumed_occupant_weight_lb','occupant_weights_lb','baggage_weight_lb','fuel_input_mode','fuel_gallons','duration_hours']}),
            ignored_saved_fields=['type_id','configuration_id','tail_id','occupant_seat_ids','baggage_station_weights_lb','fuel_states','takeoff_progress'],
            items=items,has_more=more,next_cursor=cursor,coverage=dict(scope='one-cursor-bounded-page',
                starts_at_catalog_beginning=request.cursor is None,all_remaining_enumerated=not captured['has_more'],
                verification_complete=verified,outcomes_complete=len(rows)==len(entries) and all(row['status'] in
                    {'within-supplied-limits','constraint-violation','allocation-violation'} for row in rows),
                response_limited=limited,enumerated_candidates=len(entries),
                captured_contexts=sum(item['captured'] is not None for item in entries),calculated_reports=reports,
                returned_candidates=len(rows),ranking_scope='returned-page',enumeration_order='tail-first-then-ASCII-record-id',
                rank_ties='equal-status-group-quality-and-margin-share-rank'))
    for item in entries:
        record=item['record'];context=item['captured'];report=None
        if context is not None:
            report=report_captured_loading(context,item['request']);reports+=1
        row=dict(target=dict(kind=record['kind'],id=record['id'],revision=record['revision'],
            label=record['data']['registration'] if record['kind']=='tail' else record['data']['name']),
            status=report['status'] if report else item['status'],rank=1,rank_metric={},report=report,
            missing=list(report['missing'] if report else item['missing']))
        trial=page([*kept,row])
        if len(json.dumps(trial,ensure_ascii=False,allow_nan=False).encode('utf-8'))>response_limit:
            if not kept:raise SearchResponseTooLarge('A complete candidate cannot fit the response bound')
            response_limited=True;break
        kept.append(row)
    value=page(kept,limited=response_limited)
    if len(json.dumps(value,ensure_ascii=False,allow_nan=False).encode('utf-8'))>response_limit:
        raise SearchResponseTooLarge('Complete search metadata cannot fit the response bound')
    try:return MissionSearchPage.model_validate(value).model_dump(mode='json',exclude_unset=True)
    except (ValueError,ArithmeticError) as error:raise CatalogUnavailable('Calculated mission search cannot be qualified') from error
