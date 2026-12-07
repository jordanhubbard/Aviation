"""Private bounded occupant seating search over fixed luggage/fuel inputs."""
from __future__ import annotations
from copy import deepcopy

from aviation.weight_balance import enumerate_seating
from .weight_balance_loading import assess
from .weight_balance_models import validate_record


def search_occupants(snapshot, *, max_evaluations=4096, max_nodes=200000):
    """Return one numeric witness or honest fixed-scope search coverage.

    No Store, provider, user data write or source/flight admission occurs here.
    Anonymous equal-weight planning occupants may share a numeric symmetry.
    """
    if type(max_evaluations) is not int or not 1<=max_evaluations<=4096:
        raise ValueError('A bounded seating evaluation count is required')
    if type(max_nodes) is not int or not 1<=max_nodes<=200000:
        raise ValueError('A bounded seating node count is required')
    baseline=assess(snapshot)  # validates exact snapshot/domain before enumeration
    mission=snapshot['mission']
    data=validate_record('mission',mission['data'])
    result=dict(scope='occupant-seating-with-fixed-baggage-and-fuel',
        source_mission=dict(id=mission['id'],revision=mission['revision']),
        catalog_revision=snapshot['catalog_revision'],status='insufficient-data',
        source_admission='not-evaluated',flight_eligibility='not-evaluated',
        occupant_eligibility='not-evaluated',
        fixed_seating=bool(data['occupant_seat_ids']),search_complete=False,
        enumeration_complete=None,examined_nodes=0,evaluated_assignments=0,unresolved_assignments=0,
        limits=dict(evaluations=max_evaluations,nodes=max_nodes),
        witness=None,example_failure=None,missing=[],violations=[])
    def record_missing(values):
        for value in values:
            if value not in result['missing']:result['missing'].append(value)
    if data['occupant_seat_ids']:
        determinate=baseline['status'] in {'within-supplied-limits','allocation-violation','constraint-violation'}
        result.update(evaluated_assignments=1,search_complete=determinate,enumeration_complete=True,unresolved_assignments=0 if determinate else 1)
        if baseline['status']=='within-supplied-limits':
            result.update(status='witness-found',witness=dict(origin='saved',occupant_seat_ids=list(data['occupant_seat_ids']),assessment=baseline))
        else:
            result.update(status='fixed-allocation-violation' if baseline['status'] in {'allocation-violation','constraint-violation'}
                          else 'indeterminate' if baseline['status']=='numerical-refusal' else 'insufficient-data',
                          example_failure=baseline,missing=list(baseline['missing']),violations=list(baseline['violations']))
        return result
    if data['calculation_mode']=='flight':
        result['missing']=['explicit-occupant-seats-for-flight'];return result
    global_missing=[value for value in baseline['missing'] if value!='explicit-occupant-seats']
    if global_missing:
        result.update(missing=global_missing,example_failure=baseline);return result
    if baseline['violations']:
        result.update(status='fixed-input-violation',violations=list(baseline['violations']),example_failure=baseline)
        return result
    config=validate_record('configuration',snapshot['context']['configuration']['data'])
    seats=config['seats'];crew=[row['seat_id'] for row in seats if row['role'] in {'pilot','crew'}]
    if config['minimum_crew'] is None or len(crew)<config['minimum_crew']:
        result['missing']=['known-crew-seat-topology'];return result
    weights=([data['assumed_occupant_weight_lb']]*data['occupants']
             if data['occupant_weight_mode']=='assumed-average' else data['occupant_weights_lb'])
    enumeration=enumerate_seating(dict(seatIds=[row['seat_id'] for row in seats],occupantWeights=weights,
        crewSeatIds=crew,minimumCrew=config['minimum_crew'],requiredSeatIds=config['required_crew_seat_ids'],
        maxAssignments=max_evaluations,maxNodes=max_nodes))
    result.update(enumeration_complete=enumeration['complete'],examined_nodes=enumeration['examinedNodes'])
    unknown=False
    for assignment in enumeration['assignments']:
        proposed=deepcopy(snapshot)
        proposed['mission']['data']['occupant_seat_ids']=list(assignment)
        checked=assess(proposed);result['evaluated_assignments']+=1
        if checked['status']=='within-supplied-limits':
            result.update(status='witness-found',missing=[],violations=[],example_failure=None,
                search_complete=enumeration['complete'] and not unknown and result['evaluated_assignments']==len(enumeration['assignments']),
                witness=dict(origin='proposed-not-saved',occupant_seat_ids=list(assignment),assessment=checked))
            return result
        if result['example_failure'] is None:result['example_failure']=checked
        record_missing(checked['missing'])
        for reason in checked['violations']:
            if reason not in result['violations']:result['violations'].append(reason)
        if checked['status'] not in {'allocation-violation','constraint-violation'}:
            unknown=True;result['unresolved_assignments']+=1
    result['search_complete']=enumeration['complete'] and not unknown
    result['status']='no-seating-solution' if enumeration['complete'] and not unknown else 'indeterminate'
    return result
