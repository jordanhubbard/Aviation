"""Private full tail loading search over bounded proposed planning fuel paths."""
from __future__ import annotations
from copy import deepcopy

from aviation.weight_balance import propose_fuel_paths
from .weight_balance_loading import assess
from .weight_balance_models import validate_record
from .weight_balance_search import search_loading


def search_fuel(snapshot, *, planning_basis=None, mode='mission',max_fuel_plans=32,max_fuel_nodes=2048,max_fuel_work=2000000,
                max_evaluations=128,max_seat_nodes=200000,max_payload_nodes=4096,max_payload_work=2000000):
    limits=dict(fuel_plans=max_fuel_plans,fuel_nodes=max_fuel_nodes,fuel_work=max_fuel_work,
        evaluations=max_evaluations,seat_nodes=max_seat_nodes,payload_nodes=max_payload_nodes,payload_work=max_payload_work)
    for key,maximum in [('fuel_plans',128),('fuel_nodes',8192),('fuel_work',2000000),
                        ('evaluations',4096),('seat_nodes',200000),('payload_nodes',4096),('payload_work',2000000)]:
        if type(limits[key]) is not int or not 1<=limits[key]<=maximum:raise ValueError('Bounded fuel loading search required')
    if not isinstance(mode,str) or mode not in {'mission','static-carried'}:raise ValueError('Explicit planning fuel-path mode required')
    def evaluate(value):
        return assess(value) if planning_basis is None else assess(value,planning_basis=planning_basis)
    baseline=evaluate(snapshot)
    mission=snapshot['mission'];data=validate_record('mission',mission['data'])
    result=dict(scope='single-tail-loading-with-planning-fuel-proposals',mode=mode,
        source_mission=dict(id=mission['id'],revision=mission['revision']),
        catalog_revision=snapshot['catalog_revision'],status='insufficient-data',limits=limits,
        source_admission='not-evaluated',flight_eligibility='not-evaluated',occupant_eligibility='not-evaluated',
        fixed_fuel=bool(data['fuel_states']),search_complete=False,fuel_proposals=None,
        evaluated_fuel_paths=0,evaluated_assignments=0,examined_seat_nodes=0,payload_work=0,
        assumptions=[],witness=None,example_failure=None,missing=[],violations=[])
    if planning_basis is not None:
        result['scope']='single-configuration-estimated-loading-with-planning-fuel-proposals'
        result.update(data_basis=baseline['data_basis'],flight_eligibility=baseline['flight_eligibility'])
        if 'estimate_basis' in baseline:result['estimate_basis']=deepcopy(baseline['estimate_basis'])
    prepared=deepcopy(snapshot);static_patch={}
    if mode=='static-carried':
        if data['calculation_mode']=='flight':
            result['missing']=['static-carried-is-planning-only'];return result
        if (data['fuel_states'] or data['fuel_input_mode']!='explicit-gallons' or
                data['taxi_fuel_gallons']!=0 or data['planned_burn_gallons'] not in (None,0)):
            result['missing']=['static-carried-requires-unplaced-explicit-gallons-zero-taxi-and-no-declared-burn'];return result
        static_patch=dict(planned_burn_gallons=0)
        prepared['mission']['data'].update(static_patch)
        result['assumptions']=[dict(kind='static-carried-load',trip_burn_modelled=False,
            taxi_burn_modelled=False,zero_burn_for_static_calculation=True,
            flight_range_or_endurance_calculated=False)]
        baseline=evaluate(prepared)
    config_row=prepared['context'].get('configuration')
    config=validate_record('configuration',config_row['data']) if config_row is not None else None
    fixed=bool(data['fuel_states']) or (config is not None and config['fuel_type']=='none')
    if not fixed and data['calculation_mode']=='flight':
        result['missing']=['explicit-per-tank-fuel-path-for-flight'];return result
    allowed={'explicit-occupant-seats','explicit-baggage-placement'}
    if not fixed:allowed.update({'explicit-per-tank-fuel-path','entered-takeoff-fuel-state'})
    missing=[code for code in baseline['missing'] if code not in allowed]
    if missing or baseline['violations']:
        result.update(status='fixed-input-violation' if baseline['violations'] else 'indeterminate' if baseline['status']=='indeterminate' else 'insufficient-data',
            missing=missing,violations=list(baseline['violations']),example_failure=baseline);return result
    if baseline['status']=='numerical-refusal':
        result.update(status='indeterminate',example_failure=baseline);return result
    if fixed:
        paths=[None]
    else:
        fuel=baseline['resolved_fuel']
        if fuel is None or fuel['landingGallons'] is None:
            result['missing']=['known-fuel-phase-totals'];return result
        # A singleton rule is tautologically satisfied. Keep it in the catalog
        # and full loading evaluation, but the shared proposer takes multi-tank constraints.
        proposals=propose_fuel_paths(dict(rampGallons=fuel['rampGallons'],takeoffGallons=fuel['takeoffGallons'],
            landingGallons=fuel['landingGallons'],
            tanks=[dict(id=row['tank_id'],capacity=row['usable_capacity_gal']) for row in config['fuel_tanks']],
            rules=[dict(id=row['rule_id'],tankIds=row['tank_ids'],
                maximumImbalance=0 if row['kind']=='equal-quantity' else row['maximum_imbalance_gal'])
                for row in config['fuel_loading_rules'] if len(row['tank_ids']) > 1],
            maxPlans=max_fuel_plans,maxNodes=max_fuel_nodes,maxWork=max_fuel_work))
        result['fuel_proposals']=proposals;paths=proposals['plans']
        result['assumptions'].append(dict(kind='proposed-fuel-management',approved_procedure=False,
            abstract_progress_not_elapsed_time=True))
    for path in paths:
        remaining_evaluations=max_evaluations-result['evaluated_assignments']
        remaining_seats=max_seat_nodes-result['examined_seat_nodes']
        remaining_payload=max_payload_work-result['payload_work']
        if min(remaining_evaluations,remaining_seats,remaining_payload)<=0:break
        proposed=deepcopy(prepared)
        patch=dict(static_patch)
        if path is not None:
            patch.update(fuel_states=[dict(progress=row['progress'],tank_gallons=dict(row['fuel'])) for row in path['states']],
                         takeoff_progress=path['takeoffProgress'])
        proposed['mission']['data'].update(patch)
        checked=search_loading(proposed,planning_basis=planning_basis,max_evaluations=remaining_evaluations,max_seat_nodes=remaining_seats,
            max_payload_nodes=max_payload_nodes,max_payload_work=remaining_payload)
        result['evaluated_fuel_paths']+=1
        result['evaluated_assignments']+=checked['evaluated_assignments']
        result['examined_seat_nodes']+=checked['examined_seat_nodes']
        result['payload_work']+=checked['payload_work']
        if checked['status']=='witness-found':
            found=checked['witness']
            patch.update(occupant_seat_ids=list(found['occupant_seat_ids']),
                         baggage_station_weights_lb=dict(found['baggage_station_weights_lb']))
            result.update(status='witness-found',missing=[],violations=[],example_failure=None,
                search_complete=fixed and checked['search_complete'],
                witness=dict(origin='saved' if not static_patch and path is None and found['origin']=='saved' else 'proposed-not-saved',
                    fuel_origin='saved' if data['fuel_states'] else 'no-fuel-configuration' if fixed else 'proposed-not-saved',
                    mission_patch=patch,assessment=found['assessment']))
            return result
        if result['example_failure'] is None:result['example_failure']=checked
        for key in ['missing','violations']:
            for code in checked[key]:
                if code not in result[key]:result[key].append(code)
        if fixed:
            result.update(status=checked['status'],search_complete=checked['search_complete']);return result
    result['status']='indeterminate'
    return result
