"""Private catalog-to-kernel loading composition; no IO or source/flight grant."""
from __future__ import annotations

from copy import deepcopy
import math

from aviation.weight_balance import evaluate_loading, resolve_empty_condition
from .weight_balance_fuel import preview as preview_fuel
from .weight_balance_models import validate_record
from .weight_balance_basis import PlanningBasis
from .weight_balance_catalog import identifier, revision


def assess(snapshot, *, planning_basis=None):
    """Assess one explicitly placed tail loading, not reverse-search completeness.

    Record/source admission is deliberately separate from this numeric adapter.
    The exact returned kernel input/result can be shared by calculator and solver.
    """
    if not isinstance(snapshot,dict) or set(snapshot)!={'catalog_revision','mission','rate_record','context','empty_record'}:
        raise ValueError('An exact catalog loading snapshot is required')
    generation=snapshot['catalog_revision']
    if type(generation) is not int or not 0<=generation<=2**63-1:
        raise ValueError('A catalog generation is required')
    if planning_basis is not None and not isinstance(planning_basis,PlanningBasis):
        raise ValueError('A private immutable planning basis is required')
    snapshot=deepcopy(snapshot)
    def normal(row,kind):
        if not isinstance(row,dict) or row.get('kind')!=kind:
            raise ValueError('Unexpected loading context kind')
        identifier(row['id']);revision(row['revision'])
        row['data']=validate_record(kind,row['data'])
        return row
    mission=normal(snapshot['mission'],'mission');data=mission['data']
    context=snapshot['context']
    if not isinstance(context,dict) or set(context)-{'tail','configuration','type'}:
        raise ValueError('Unexpected loading context')
    for kind,row in context.items():normal(row,kind)
    if snapshot['empty_record'] is not None:normal(snapshot['empty_record'],'empty_record')
    if snapshot['rate_record'] is not None:
        rate=snapshot['rate_record']
        if not any(rate==row for row in context.values()):
            raise ValueError('A selected loading rate must belong to the saved context')
    config=context.get('configuration');tail=context.get('tail');empty=snapshot['empty_record']
    bindings=[{key:row[key] for key in ('id','kind','revision')}
              for row in [mission,*context.values(),*([empty] if empty else [])]]
    result=dict(status='insufficient-data',catalog_revision=generation,bindings=bindings,
        data_basis='tail-record',source_admission='not-evaluated',flight_eligibility='not-evaluated',
        kernel_input=None,calculation=None,resolved_fuel=None,missing=[],violations=[],assumptions=[],
        unloaded_station_ids=[],inactive_group_ids=[],fuel=preview_fuel(snapshot))
    def missing(code):
        if code not in result['missing']:result['missing'].append(code)
    def violation(code):
        if code not in result['violations']:result['violations'].append(code)
    def finish():
        if result['violations']:result['status']='allocation-violation'
        return result
    estimate=None
    if planning_basis is not None:
        if tail is not None or empty is not None or data['tail_id'] is not None:
            raise ValueError('Actual-tail loading must not fall back to an estimated condition')
        result.update(data_basis='estimated-condition',flight_eligibility='ineligible-estimated-condition')
        if config is not None:
            estimate=planning_basis.resolve(config,generation)
            result.update(data_basis=estimate['data_basis'],estimate_basis=estimate['metadata'])
            result['assumptions'].append(estimate['metadata'])
            for code in estimate['missing']:missing(code)
            if estimate['indeterminate']:result['status']='indeterminate'
        if data['calculation_mode']=='flight':missing('planning-only-estimated-empty-condition')
    if data['state'] in {'rejected','archived'}:missing('mission-inactive')
    if planning_basis is None and tail is None:missing('specific-tail')
    if config is None:missing('configuration')
    if planning_basis is None and empty is None:missing('current-tail-empty-record')
    if result['missing']:return finish()
    geometry=config['data']
    if planning_basis is None:
        tail_data=tail['data'];base=empty['data']
        if (data['tail_id']!=tail['id'] or tail_data['configuration_id']!=config['id']
                or tail_data['configuration_revision']!=config['revision']
                or tail_data['current_empty_record_id']!=empty['id']
                or base['tail_id']!=tail['id'] or base['configuration_id']!=config['id']
                or base['configuration_revision']!=config['revision']):
            violation('tail-empty-configuration-binding');return finish()
    if data['configuration_id'] is not None and data['configuration_id']!=config['id']:
        violation('mission-configuration-binding')
    if data['type_id'] is not None and data['type_id']!=geometry['type_id']:
        violation('mission-type-binding')
    type_row=context.get('type')
    if type_row is None or type_row['id']!=geometry['type_id']:missing('aircraft-type-context')
    owned=[('configuration',config)] if planning_basis is not None else [('tail',tail),('configuration',config),('empty-record',empty)]
    for name,row in owned:
        if row['data']['state'] not in {'entered','reviewed'}:missing(name+'-entered-values')
    if not geometry['datum_id'] or (planning_basis is None and base['datum_id']!=geometry['datum_id']):missing('compatible-datum')
    if (geometry['empty_weight_convention']!='basic-empty-includes-unusable'
            or (planning_basis is None and base['empty_weight_convention']!=geometry['empty_weight_convention'])):
        missing('supported-compatible-empty-convention')
    if planning_basis is None and (base['empty_weight_lb'] is None or base['empty_position'] is None):missing('empty-weight-and-position')
    if geometry['seat_count'] is None or not geometry['seats']:missing('known-seat-topology')
    elif data['occupants']>geometry['seat_count']:violation('occupants-exceed-seats')
    if geometry['minimum_crew'] is None:missing('known-minimum-crew')
    seats={row['seat_id']:row for row in geometry['seats']}
    occupied=data['occupant_seat_ids']
    if not occupied:missing('explicit-occupant-seats')
    elif any(key not in seats for key in occupied):violation('unknown-occupant-seat')
    else:
        if any(key not in occupied for key in geometry['required_crew_seat_ids']):
            violation('required-crew-seat-unoccupied')
        crew=sum(seats[key]['role'] in {'pilot','crew'} for key in occupied)
        if geometry['minimum_crew'] is not None and crew<geometry['minimum_crew']:
            violation('occupied-crew-positions-below-minimum')
    if data['calculation_mode']=='flight' and data['occupant_weight_mode']!='individual':
        missing('individual-occupant-weights-for-flight')
    if data['occupant_weight_mode']=='assumed-average':
        result['assumptions'].append(dict(kind='occupant-average',weight_lb=data['assumed_occupant_weight_lb'],
                                          occupants=data['occupants'],includes_pilot_and_crew=True))
        weights=[data['assumed_occupant_weight_lb']]*data['occupants']
    else:weights=data['occupant_weights_lb']
    stations={row['station_id']:row for row in geometry['stations']}
    placed={key:[] for key in stations}
    if occupied and all(key in seats for key in occupied):
        for seat,weight in zip(occupied,weights):
            placed[seats[seat]['station_id']].append(weight)
    bags=data['baggage_station_weights_lb']
    if data['baggage_weight_lb']>0 and not bags:missing('explicit-baggage-placement')
    for key,weight in bags.items():
        if key not in stations or stations[key]['kind']!='baggage':
            violation('unknown-or-non-baggage-station:'+key)
        else:placed[key].append(weight)
    loaded=[]
    for key,parts in placed.items():
        weight=math.fsum(parts)
        if any(part>0 and math.fsum(parts[:index]+parts[index+1:])==weight for index,part in enumerate(parts)):
            result['status']='numerical-refusal';return result
        if weight==0:
            result['unloaded_station_ids'].append(key);continue
        station=stations[key]
        if station['arm_in'] is None:missing('station-arm:'+key)
        if station['maximum_weight_lb'] is None:missing('station-maximum:'+key)
        if station['arm_in'] is not None and station['maximum_weight_lb'] is not None:
            loaded.append(dict(id=key,weight=weight,arm=station['arm_in'],limit=dict(maximum=station['maximum_weight_lb'])))
    phase_limits={}
    for source,target in [('ramp_lb','ramp'),('takeoff_lb','takeoff'),('landing_lb','landing'),('zero_fuel_lb','zeroFuel')]:
        maximum=geometry['weight_limits'][source]
        reason=geometry['weight_limits']['not_applicable'].get(source)
        if maximum is not None:phase_limits[target]=dict(maximum=maximum)
        elif reason:phase_limits[target]=dict(notApplicable=reason)
        else:missing('weight-limit:'+source)
    if not geometry['envelope']:missing('cg-envelope')
    fuel=result['fuel']['fuel']
    if fuel is None:missing('resolved-mission-fuel')
    else:fuel=dict(fuel)
    if geometry['fuel_type']=='unknown':missing('known-fuel-type')
    no_fuel=geometry['fuel_type']=='none'
    if not no_fuel and geometry['fuel_quantity_basis']!='usable':missing('usable-fuel-quantity-basis')
    if not no_fuel and not geometry['fuel_tanks']:missing('fuel-tank-topology')
    tanks=[]
    for tank in geometry['fuel_tanks']:
        key=tank['tank_id']
        if tank['usable_capacity_gal'] is None:missing('tank-capacity:'+key)
        if tank['density_lb_per_gal'] is None:missing('tank-density:'+key)
        if tank['arm_in'] is None and not tank['moment_curve']:missing('tank-arm-or-curve:'+key)
        if tank['moment_curve']:
            curve=tank['moment_curve']
            if (curve[0]['usable_gallons']!=0 or curve[0]['moment_lb_in']!=0
                    or curve[-1]['usable_gallons']!=tank['usable_capacity_gal']):
                missing('complete-tank-moment-curve:'+key)
        definition=dict(id=key,capacity=tank['usable_capacity_gal'],density=tank['density_lb_per_gal'])
        if tank['arm_in'] is not None:definition['arm']=tank['arm_in']
        else:definition['curve']=[dict(gallons=row['usable_gallons'],moment=row['moment_lb_in']) for row in tank['moment_curve']]
        tanks.append(definition)
    states=[dict(progress=row['progress'],fuel=dict(row['tank_gallons'])) for row in data['fuel_states']]
    takeoff=data['takeoff_progress']
    if no_fuel and fuel and fuel['rampGallons']==0 and fuel['takeoffGallons']==0:
        if fuel['landingGallons'] is None:
            fuel['landingGallons']=0
            result['assumptions'].append(dict(kind='no-fuel-configuration',zero_landing_from_zero_carried=True))
        if not states:
            states=[dict(progress=0,fuel={}),dict(progress=1,fuel={})];takeoff=0
    if not states:missing('explicit-per-tank-fuel-path')
    if fuel is not None and fuel['landingGallons'] is None:missing('known-landing-fuel')
    if states:
        ids={row['id'] for row in tanks}
        if any(set(row['fuel'])!=ids for row in states):violation('fuel-path-tank-identities')
        else:
            for row in states:
                for tank in tanks:
                    if tank['capacity'] is not None and row['fuel'][tank['id']]>tank['capacity']:
                        violation('fuel-capacity:'+tank['id'])
        if takeoff is None or not any(row['progress']==takeoff for row in states):missing('entered-takeoff-fuel-state')
        elif fuel is not None and fuel['landingGallons'] is not None:
            phases=[('ramp',states[0],fuel['rampGallons']),
                    ('takeoff',next(row for row in states if row['progress']==takeoff),fuel['takeoffGallons']),
                    ('landing',states[-1],fuel['landingGallons'])]
            for name,row,total in phases:
                if not math.isclose(math.fsum(row['fuel'].values()),total,rel_tol=1e-9,abs_tol=1e-6):
                    violation('fuel-phase-total-mismatch:'+name)
    result['resolved_fuel']=fuel
    if result['missing'] or result['violations']:return finish()
    groups=[]
    loaded_ids={row['id'] for row in loaded}
    for group in geometry['station_group_limits']:
        members=[key for key in group['station_ids'] if key in loaded_ids]
        if not members:result['inactive_group_ids'].append(group['group_id']);continue
        groups.append(dict(id=group['group_id'],stationIds=members,maximum=group['maximum_weight_lb']))
    try:
        if planning_basis is None:
            position=base['empty_position']
            empty_condition=resolve_empty_condition(base['empty_weight_lb'],
                dict(arm=position['arm_in']) if position['kind']=='arm' else dict(moment=position['moment_lb_in']))
        else:empty_condition=estimate['condition']
        kernel=dict(empty={key:empty_condition[key] for key in ('weight','moment')},stations=loaded,tanks=tanks,states=states,
            envelope=[dict(weight=row['weight_lb'],forward=row['forward_in'],aft=row['aft_in']) for row in geometry['envelope']],
            stationGroups=groups,fuelRules=[dict(id=row['rule_id'],tankIds=row['tank_ids'],
                maximumImbalance=0 if row['kind']=='equal-quantity' else row['maximum_imbalance_gal']) for row in geometry['fuel_loading_rules']],
            phaseLimits=phase_limits,takeoffProgress=takeoff)
        result['kernel_input']=kernel
        result['calculation']=evaluate_loading(kernel)
    except (ValueError,ArithmeticError):
        result.update(status='numerical-refusal',calculation=None)
        return result
    result['status']='within-supplied-limits' if result['calculation']['withinLimits'] else 'constraint-violation'
    return result
