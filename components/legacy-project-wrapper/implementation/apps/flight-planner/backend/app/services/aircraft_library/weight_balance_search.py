"""Private bounded seat/baggage planning search; supplied fuel stays fixed."""
from __future__ import annotations
from copy import deepcopy

from aviation.weight_balance import enumerate_seating
from .weight_balance_baggage import search_baggage
from .weight_balance_loading import assess
from .weight_balance_models import validate_record


def search_loading(snapshot, *, planning_basis=None, max_evaluations=128, max_seat_nodes=200000,
                   max_payload_nodes=4096, max_payload_work=2000000):
    limits=dict(evaluations=max_evaluations,seat_nodes=max_seat_nodes,
                payload_nodes=max_payload_nodes,payload_work=max_payload_work)
    for key,maximum in [('evaluations',4096),('seat_nodes',200000),('payload_nodes',4096),('payload_work',2000000)]:
        if type(limits[key]) is not int or not 1<=limits[key]<=maximum:
            raise ValueError('A bounded combined loading search is required')
    def evaluate(value):
        return assess(value) if planning_basis is None else assess(value,planning_basis=planning_basis)
    baseline=evaluate(snapshot);mission=snapshot['mission']
    data=validate_record('mission',mission['data'])
    fixed=bool(data['occupant_seat_ids'])
    result=dict(scope='occupants-and-baggage-with-fixed-fuel',
        source_mission=dict(id=mission['id'],revision=mission['revision']),
        catalog_revision=snapshot['catalog_revision'],status='insufficient-data',
        source_admission='not-evaluated',flight_eligibility='not-evaluated',occupant_eligibility='not-evaluated',
        fixed_seating=fixed,fixed_baggage=bool(data['baggage_station_weights_lb']) or data['baggage_weight_lb']==0,
        limits=limits,enumeration_complete=None,search_complete=False,
        examined_seat_nodes=0,evaluated_assignments=0,unresolved_assignments=0,payload_work=0,evaluated_proposals=0,
        witness=None,example_failure=None,missing=[],violations=[])
    if planning_basis is not None:
        result.update(data_basis=baseline['data_basis'],flight_eligibility=baseline['flight_eligibility'])
        if 'estimate_basis' in baseline:result['estimate_basis']=deepcopy(baseline['estimate_basis'])
    def append_unique(key,values):
        for value in values:
            if value not in result[key]:result[key].append(value)
    if data['calculation_mode']=='flight':
        if not fixed:result['missing'].append('explicit-occupant-seats-for-flight')
        if not result['fixed_baggage']:result['missing'].append('explicit-baggage-placement-for-flight')
        if result['missing']:return result
    missing=[code for code in baseline['missing'] if code not in {'explicit-occupant-seats','explicit-baggage-placement'}]
    if missing:
        result.update(status='indeterminate' if baseline['status']=='indeterminate' else 'insufficient-data',missing=missing,example_failure=baseline);return result
    if baseline['violations']:
        result.update(status='fixed-input-violation',violations=list(baseline['violations']),example_failure=baseline)
        return result
    if baseline['status']=='numerical-refusal':
        result.update(status='indeterminate',example_failure=baseline);return result
    if fixed:
        enumeration=dict(assignments=[list(data['occupant_seat_ids'])],complete=True,examinedNodes=0)
    else:
        config=validate_record('configuration',snapshot['context']['configuration']['data'])
        crew=[row['seat_id'] for row in config['seats'] if row['role'] in {'pilot','crew'}]
        if config['minimum_crew'] is None or len(crew)<config['minimum_crew']:
            result['missing']=['known-crew-seat-topology'];return result
        weights=([data['assumed_occupant_weight_lb']]*data['occupants']
                 if data['occupant_weight_mode']=='assumed-average' else data['occupant_weights_lb'])
        enumeration=enumerate_seating(dict(seatIds=[row['seat_id'] for row in config['seats']],
            occupantWeights=weights,crewSeatIds=crew,minimumCrew=config['minimum_crew'],
            requiredSeatIds=config['required_crew_seat_ids'],maxAssignments=max_evaluations,maxNodes=max_seat_nodes))
    result.update(enumeration_complete=enumeration['complete'],examined_seat_nodes=enumeration['examinedNodes'])
    covered=True
    for assignment in enumeration['assignments']:
        remaining=max_payload_work-result['payload_work']
        if remaining==0:covered=False;break
        proposed=deepcopy(snapshot);proposed['mission']['data']['occupant_seat_ids']=list(assignment)
        checked=search_baggage(proposed,planning_basis=planning_basis,max_nodes=max_payload_nodes,max_work=remaining)
        result['evaluated_assignments']+=1;result['evaluated_proposals']+=checked['evaluated_proposals']
        if checked['allocator'] is not None:result['payload_work']+=checked['allocator']['work']
        if not checked['search_complete']:
            covered=False;result['unresolved_assignments']+=1
        if checked['status']=='witness-found':
            witness=checked['witness']
            result.update(status='witness-found',missing=[],violations=[],example_failure=None,
                search_complete=enumeration['complete'] and covered and result['evaluated_assignments']==len(enumeration['assignments']),
                witness=dict(origin='saved' if fixed and witness['origin']=='saved' else 'proposed-not-saved',
                    occupant_seat_ids=list(assignment),
                    baggage_station_weights_lb=dict(witness['baggage_station_weights_lb']),
                    assessment=witness['assessment']))
            return result
        if result['example_failure'] is None:result['example_failure']=checked
        append_unique('missing',checked['missing']);append_unique('violations',checked['violations'])
    result['search_complete']=enumeration['complete'] and covered and result['evaluated_assignments']==len(enumeration['assignments'])
    result['status']='no-loading-solution' if result['search_complete'] else 'indeterminate'
    return result
