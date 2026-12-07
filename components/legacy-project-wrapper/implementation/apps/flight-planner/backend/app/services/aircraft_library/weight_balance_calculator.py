"""Project a coherent captured loading search into the closed calculator report."""
from __future__ import annotations
import json
from .weight_balance_context import capture_library_loading
from .weight_balance_fuel_search import search_fuel
from .weight_balance_fuel import preview as fuel_preview
from .weight_balance_calculation_models import CalculationRequest,CalculationReport,CALCULATION_LIMITS
from .weight_balance_catalog import CatalogUnavailable


def calculate_mission(store,catalog,mission_id,request):
    if not isinstance(request,CalculationRequest):raise ValueError('A validated closed calculator request is required')
    choice=request.basis
    captured=capture_library_loading(store,catalog,mission_id,request.expected_revision,basis_mode=choice.kind,
        configuration_expected_revision=choice.configuration_expected_revision,
        reference_id=getattr(choice,'reference_id',None),
        reference_expected_revision=getattr(choice,'reference_expected_revision',None),
        rate_record_id=request.rate_record_id,rate_expected_revision=request.rate_expected_revision,
        fuel_phase=request.fuel_phase,fuel_conditions=request.fuel_conditions,
        target=request.target.model_dump(mode='json') if request.target is not None else None)
    return report_captured_loading(captured,request)


def report_captured_loading(captured,request):
    """Numeric search runs only on a fully captured context, outside its read."""
    choice=request.basis
    snapshot=captured['snapshot'];mission=snapshot['mission'];data=mission['data'];rows=snapshot['context']
    config=rows.get('configuration');tail=rows.get('tail');aircraft=rows.get('type');cohort=captured['cohort']
    basis=captured['planning_basis']
    estimate=basis.resolve(config,snapshot['catalog_revision']) if basis is not None else None
    report=dict(schema_version='aviation/wb-calculation@1',mission={key:mission[key] for key in ['id','kind','revision']},
        aircraft=dict(type_id=aircraft['id'] if aircraft else None,icao=aircraft['data']['icao'] if aircraft else None,
            configuration_id=config['id'] if config else None,configuration_revision=config['revision'] if config else None,
            configuration_name=config['data']['name'] if config else None,seat_count=config['data']['seat_count'] if config else None,
            tail_id=tail['id'] if tail else None,registration=tail['data']['registration'] if tail else None),
        bindings=[{key:row[key] for key in ['id','kind','revision']} for row in
            [mission,*rows.values(),*([snapshot['empty_record']] if snapshot['empty_record'] else [])]],
        catalog_revision=snapshot['catalog_revision'],context_origin=captured.get('context_origin','saved-mission'),
        source_target=captured.get('source_target'),calculation_mode=data['calculation_mode'],fuel_path_mode=request.mode,
        total_occupants=data['occupants'],occupants_include_crew=True,
        units=dict(mass='lb',arm='in',moment='lb-in',fuel='US-gal',fuel_rate='US-gal/h'),
        status='insufficient-data',data_basis='tail-record' if choice.kind=='actual-tail' else
            estimate['data_basis'] if estimate else 'unresolved-estimate',
        source_admission='not-evaluated',flight_eligibility='not-evaluated' if choice.kind=='actual-tail' else 'ineligible-estimated-condition',
        estimate_basis=estimate['metadata'] if estimate else None,
        cohort_summary=dict(status=cohort['status'],fingerprint=cohort['fingerprint'],
            empirical_sample_count=cohort['empirical_sample_count'],exclusion_count=len(cohort['exclusions']),warnings=cohort['warnings']) if cohort else None,
        coverage=dict(scope='one-saved-mission-and-selected-aircraft-context',complete=False,
            entered_fuel_path=bool(data['fuel_states']),evaluated_fuel_paths=0,evaluated_assignments=0,
            examined_seat_nodes=0,payload_work=0,fuel_proposals=None,limits=dict(CALCULATION_LIMITS)),
        assumptions=[],fuel=None,envelope=[],result_role=None,result=None,allocation=None,
        missing=list(captured['missing']),violations=[])
    qualification=captured.get('tail_source_qualification')
    if qualification is not None:
        report.update(tail_source_qualification=qualification,source_admission=qualification['status'],
            flight_eligibility='ineligible-loading' if qualification['status']=='admitted' else 'ineligible-source-data')
    if data['calculation_mode']=='flight' and request.mode!='mission':
        captured=dict(captured,status='insufficient-data',missing=[*captured['missing'],'mission-fuel-path-required-for-flight'])
        report['missing']=list(captured['missing'])
    proposed_target=captured.get('context_origin')=='proposed-target'
    if proposed_target:report['assumptions'].append(dict(kind='proposed-aircraft-context',saved_placements_ignored=True))
    if captured['status']!='captured':
        report['status']=captured['status']
    else:
        checked=search_fuel(snapshot,planning_basis=basis,mode=request.mode,
            max_fuel_plans=CALCULATION_LIMITS['fuel_plans'],max_fuel_nodes=CALCULATION_LIMITS['fuel_nodes'],
            max_fuel_work=CALCULATION_LIMITS['fuel_work'],max_evaluations=CALCULATION_LIMITS['evaluations'],
            max_seat_nodes=CALCULATION_LIMITS['seat_nodes'],max_payload_nodes=CALCULATION_LIMITS['payload_nodes'],
            max_payload_work=CALCULATION_LIMITS['payload_work'])
        report['coverage'].update(complete=checked['search_complete'],
            **{key:checked[key] for key in ['evaluated_fuel_paths','evaluated_assignments','examined_seat_nodes','payload_work']})
        proposals=checked['fuel_proposals']
        if proposals is not None:
            report['coverage']['fuel_proposals']=dict(complete=False,proposals=len(proposals['plans']),
                examined_nodes=proposals['examinedNodes'],work=proposals['work'],reason=proposals['reason'])
        witness=checked['witness']
        assessment=witness['assessment'] if witness else checked['example_failure']
        for _ in range(4):
            if assessment is None or 'kernel_input' in assessment:break
            assessment=assessment.get('example_failure')
        if assessment is not None:
            report['fuel']=assessment['fuel']
            if assessment['calculation'] is not None:
                report.update(result=assessment['calculation'],result_role='witness' if witness else 'example-failure',
                    envelope=assessment['kernel_input']['envelope'])
        else:report['fuel']=fuel_preview(snapshot)
        report['missing']=list(checked['missing']);report['violations']=list(checked['violations'])
        known={'occupant-average','no-fuel-configuration','static-carried-load','proposed-fuel-management'}
        seen=set()
        for assumption in [*checked['assumptions'],*(assessment['assumptions'] if assessment else [])]:
            key=json.dumps(assumption,sort_keys=True,separators=(',',':'))
            if assumption['kind'] in known and key not in seen:
                seen.add(key);report['assumptions'].append(assumption)
        if witness:
            patch=witness['mission_patch']
            complete_patch={key:patch.get(key,data[key]) for key in
                ['occupant_seat_ids','baggage_station_weights_lb','fuel_states','takeoff_progress']}
            if 'planned_burn_gallons' in patch:complete_patch['planned_burn_gallons']=patch['planned_burn_gallons']
            if proposed_target:
                complete_patch.update({key:data[key] for key in ['type_id','configuration_id','tail_id']})
            report.update(status='within-supplied-limits',
                allocation=dict(origin='proposed-not-saved' if proposed_target else witness['origin'],fuel_origin=witness['fuel_origin'],mission_patch=complete_patch))
        elif checked['status'] in {'fixed-input-violation','fixed-allocation-violation'}:
            report['status']='allocation-violation'
        elif checked['status']=='no-loading-solution':
            report['status']='constraint-violation' if report['result'] is not None else 'allocation-violation'
        elif checked['status']=='insufficient-data':report['status']='insufficient-data'
        else:report['status']='indeterminate'
        if report['status']=='indeterminate' and not report['missing']:
            report['missing']=['bounded-search-incomplete']
    if qualification is not None and qualification['status']=='admitted' and report['status']=='within-supplied-limits':
        report['flight_eligibility']='eligible-tail-data'
    try:return CalculationReport.model_validate(report).model_dump(mode='json',exclude_unset=True)
    except (ValueError,ArithmeticError) as error:raise CatalogUnavailable('Calculated loading report cannot be qualified') from error
