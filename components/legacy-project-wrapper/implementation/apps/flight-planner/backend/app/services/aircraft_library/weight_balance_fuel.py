"""Read-only revision-bound mission fuel preview; no source/provider admission."""
from __future__ import annotations

from aviation.weight_balance import plan_mission_fuel
from .weight_balance_models import MissionFuelPreview


def binding(row):
    return {key:row[key] for key in ('id','revision','kind')}


def _rate(row, origin, *, reserve=False):
    data=row['data']
    return dict(**binding(row),origin=origin,label=data.get('registration') or data.get('name') or data.get('icao') or 'Catalog rate',
                gph=data.get('reserve_fuel_burn_gph' if reserve else 'fuel_burn_gph'),
                phase='reserve-planning' if reserve else data['fuel_burn_phase'],
                conditions=data.get('reserve_fuel_burn_conditions' if reserve else 'fuel_burn_conditions'),
                source_ids=data['source_ids'],state=data['state'])


def preview(snapshot):
    """Consumes Catalog.mission_fuel_snapshot, never obtains its own store."""
    row=snapshot['mission'];mission=row['data'];selected=snapshot['rate_record']
    result=dict(schema_version='aviation/wb-mission-fuel@1',planning_only=True,status='insufficient-data',
                catalog_revision=snapshot['catalog_revision'],mission=binding(row),
                context=[binding(item) for item in snapshot['context'].values()],selected_rate=None,reserve_rate=None,
                fuel=None,missing=[],warnings=[],unused_fields=[])
    def finish():
        return MissionFuelPreview.model_validate(result).model_dump(mode='json')
    if mission['state'] in {'rejected','archived'}:
        result['missing'].append('This mission is rejected or archived.');return finish()
    origin=selected or (row if mission['fuel_burn_gph'] is not None else None)
    if origin:
        result['selected_rate']=_rate(origin,'selected-catalog' if selected else 'mission-override')
    if mission['fuel_input_mode']=='explicit-gallons':
        inactive=['duration_hours','reserve_minutes','reserve_fuel_burn_gph','reserve_fuel_burn_conditions','reserve_fuel_burn_source_id','fuel_burn_gph','climb_fuel_gallons']
        result['unused_fields']=[key for key in inactive if mission.get(key) not in (None,0,'')]
        if mission['reserve_rate_mode']!='unknown':result['unused_fields'].append('reserve_rate_mode')
        if selected:result['unused_fields'].append('rate_record_id')
        if result['unused_fields']:result['warnings'].append('Explicit gallons are used; duration, phase-rate and reserve-time inputs are not applied.')
        try:
            result['fuel']=plan_mission_fuel(dict(mode='explicit',rampGallons=mission['fuel_gallons'],taxiGallons=mission['taxi_fuel_gallons'],totalBurnGallons=mission['planned_burn_gallons']))
        except ValueError:
            result['missing'].append('Taxi fuel must not exceed carried fuel or the total trip burn.');return finish()
        result['status']='calculated'
        if mission['planned_burn_gallons'] is None:
            result['status']='partial';result['missing'].append('Total trip burn is unknown; landing fuel is not calculated.')
        result['warnings'].append('Fuel remaining after an explicit trip burn is not a declared reserve calculation.')
        return finish()
    if mission['planned_burn_gallons'] is not None:
        result['missing'].append('Clear the manual trip-burn override before deriving fuel from cruise time.')
    if origin is None or origin['data']['fuel_burn_gph'] is None:
        result['missing'].append('Enter a total-aircraft cruise GPH or explicitly select a linked aircraft rate.')
    elif origin['data']['state'] in {'rejected','archived'}:
        result['missing'].append('The selected rate record is rejected or archived.')
    elif origin['data']['fuel_burn_phase']!='cruise':
        result['missing'].append('Duration-derived fuel needs a rate explicitly identified as cruise GPH.')
    if selected and selected['kind']=='tail':
        config=snapshot['context'].get('configuration')
        if config is None or selected['data']['configuration_revision']!=config['revision']:
            result['missing'].append('The selected tail rate references an older configuration revision.')
    reserve_mode=mission['reserve_rate_mode'];reserve_gph=None
    if reserve_mode!='explicit' and mission['reserve_fuel_burn_gph'] is not None:
        result['missing'].append('Choose the explicit reserve rate or clear the separate reserve GPH.')
    if mission['reserve_minutes']>0:
        if reserve_mode=='same-as-cruise' and origin and origin['data']['fuel_burn_gph'] is not None:
            reserve_gph=origin['data']['fuel_burn_gph'];result['reserve_rate']=_rate(origin,'same-as-cruise')
            result['warnings'].append('Reserve uses the selected cruise rate as your explicit planning assumption.')
        elif reserve_mode=='explicit' and mission['reserve_fuel_burn_gph'] is not None:
            reserve_gph=mission['reserve_fuel_burn_gph'];result['reserve_rate']=_rate(row,'reserve-explicit',reserve=True)
        else:result['missing'].append('Choose an explicit reserve GPH policy for the entered reserve time.')
    elif reserve_mode!='unknown' or mission['reserve_fuel_burn_gph'] is not None:
        result['unused_fields'].extend(['reserve_rate_mode','reserve_fuel_burn_gph'])
        result['warnings'].append('Reserve time is zero; no reserve fuel is added.')
    if result['missing']:return finish()
    try:
        result['fuel']=plan_mission_fuel(dict(mode='duration',cruiseHours=mission['duration_hours'],cruiseGPH=origin['data']['fuel_burn_gph'],
                                            taxiGallons=mission['taxi_fuel_gallons'],climbGallons=mission['climb_fuel_gallons'],
                                            reserveMinutes=mission['reserve_minutes'],reserveGPH=reserve_gph))
    except ValueError:
        result['missing'].append('Fuel arithmetic cannot retain finite, resolved phase quantities.');return finish()
    result['status']='calculated'
    result['warnings'].append('Rates are catalog planning inputs; source applicability and aircraft loading are not established by this fuel preview.')
    if not origin['data']['fuel_burn_conditions']:result['warnings'].append('Cruise-rate conditions are not recorded.')
    return finish()
