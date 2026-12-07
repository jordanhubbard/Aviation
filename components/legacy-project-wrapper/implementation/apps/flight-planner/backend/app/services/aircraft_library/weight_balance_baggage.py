"""Private proposed luggage splits with fixed occupants/fuel and full recheck."""
from __future__ import annotations
from copy import deepcopy

from aviation.weight_balance import allocate_payload, payload_moment_window, resolve_empty_condition
from .weight_balance_loading import assess
from .weight_balance_models import validate_record


def search_baggage(snapshot, *, planning_basis=None, max_nodes=4096, max_work=2000000):
    if type(max_nodes) is not int or not 1<=max_nodes<=4096:
        raise ValueError('A bounded baggage node count is required')
    if type(max_work) is not int or not 1<=max_work<=2000000:
        raise ValueError('A bounded baggage work count is required')
    def evaluate(value):
        return assess(value) if planning_basis is None else assess(value,planning_basis=planning_basis)
    baseline=evaluate(snapshot)
    mission=snapshot['mission'];data=validate_record('mission',mission['data'])
    result=dict(scope='baggage-with-fixed-occupants-and-fuel',
        catalog_revision=snapshot['catalog_revision'],
        source_mission=dict(id=mission['id'],revision=mission['revision']),
        status='insufficient-data',fixed_baggage=bool(data['baggage_station_weights_lb']) or data['baggage_weight_lb']==0,
        source_admission='not-evaluated',flight_eligibility='not-evaluated',
        search_complete=False,limits=dict(nodes=max_nodes,work=max_work),
        excluded_station_ids=[],allocator=None,moment_window=None,
        evaluated_proposals=0,witness=None,example_failure=None,missing=[],violations=[])
    if planning_basis is not None:
        result.update(data_basis=baseline['data_basis'],flight_eligibility=baseline['flight_eligibility'])
        if 'estimate_basis' in baseline:result['estimate_basis']=deepcopy(baseline['estimate_basis'])
    if result['fixed_baggage']:
        result['evaluated_proposals']=1
        if baseline['status']=='within-supplied-limits':
            result.update(status='witness-found',search_complete=True,witness=dict(origin='saved',
                baggage_station_weights_lb=dict(data['baggage_station_weights_lb']),assessment=baseline))
        else:
            determinate=baseline['status'] in {'allocation-violation','constraint-violation'}
            result.update(status='fixed-allocation-violation' if determinate else
                'indeterminate' if baseline['status']=='numerical-refusal' else 'insufficient-data',
                search_complete=determinate,example_failure=baseline,missing=list(baseline['missing']),
                violations=list(baseline['violations']))
        return result
    if data['calculation_mode']=='flight':
        result['missing']=['explicit-baggage-placement-for-flight'];return result
    missing=[code for code in baseline['missing'] if code!='explicit-baggage-placement']
    if missing or baseline['violations']:
        result.update(status='fixed-input-violation' if baseline['violations'] else 'indeterminate' if baseline['status']=='indeterminate' else 'insufficient-data',
            missing=missing,violations=list(baseline['violations']),example_failure=baseline)
        return result
    if baseline['status']=='numerical-refusal':
        result.update(status='indeterminate',example_failure=baseline);return result
    config=validate_record('configuration',snapshot['context']['configuration']['data'])
    bags=[row for row in config['stations'] if row['kind']=='baggage']
    known=[row for row in bags if row['arm_in'] is not None and row['maximum_weight_lb'] is not None]
    result['excluded_station_ids']=[row['station_id'] for row in bags if row not in known]
    if not known:
        result['missing']=['known-baggage-compartment-geometry-and-limits'];return result
    seed=deepcopy(snapshot);seed_id=known[0]['station_id']
    seed['mission']['data']['baggage_station_weights_lb']={seed_id:data['baggage_weight_lb']}
    checked=evaluate(seed);result['evaluated_proposals']+=1
    if checked['calculation'] is None:
        result.update(status='indeterminate',example_failure=checked,
            missing=list(checked['missing']),violations=list(checked['violations']));return result
    try:
        assigned=resolve_empty_condition(data['baggage_weight_lb'],dict(arm=known[0]['arm_in']))['moment']
        result['moment_window']=payload_moment_window(dict(knots=checked['calculation']['knots'],
            envelope=checked['kernel_input']['envelope'],assignedMoment=assigned))
        if result['moment_window']['status']!='available':
            result.update(status='indeterminate',example_failure=checked);return result
        ids={row['station_id'] for row in known}
        fixed={row['id']:row['weight'] for row in checked['kernel_input']['stations'] if row['id'] not in ids}
        groups=[dict(id=row['group_id'],stationIds=[key for key in row['station_ids'] if key in ids],
            maximum=row['maximum_weight_lb'],fixedWeights=[fixed[key] for key in row['station_ids'] if key in fixed])
            for row in config['station_group_limits']]
        window=result['moment_window']
        allocation=allocate_payload(dict(totalWeight=data['baggage_weight_lb'],
            stations=[dict(id=row['station_id'],arm=row['arm_in'],maximum=row['maximum_weight_lb']) for row in known],
            groups=groups,momentWindow=dict(minimum=window['minimum'],maximum=window['maximum']),
            maxNodes=max_nodes,maxWork=max_work))
        result['allocator']=allocation
    except (ValueError,ArithmeticError):
        result.update(status='indeterminate',example_failure=checked);return result
    if allocation['status']!='witness-found':
        result.update(status='indeterminate',example_failure=checked);return result
    placements={row['id']:row['weight'] for row in allocation['allocation'] if row['weight']>0}
    proposed=deepcopy(snapshot);proposed['mission']['data']['baggage_station_weights_lb']=placements
    final=evaluate(proposed);result['evaluated_proposals']+=1
    if final['status']=='within-supplied-limits':
        result.update(status='witness-found',witness=dict(origin='proposed-not-saved',
            baggage_station_weights_lb=placements,assessment=final))
    else:
        result.update(status='indeterminate',example_failure=final,
            missing=list(final['missing']),violations=list(final['violations']))
    return result
