"""Private loading composition over actual owned Store snapshots and shared math."""
from copy import deepcopy
import importlib
from pathlib import Path
import socket
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

APP=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(APP.parents[1]/'packages/shared-sdk/python'))
PACKAGE='owned_wb_loading'
package=types.ModuleType(PACKAGE);package.__path__=[str(APP/'backend/app/services/aircraft_library')]
sys.modules[PACKAGE]=package
with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network during import')):
    models=importlib.import_module(PACKAGE+'.weight_balance_models')
    storage=importlib.import_module(PACKAGE+'.weight_balance_catalog')
    library=importlib.import_module(PACKAGE+'.store')
    loading=importlib.import_module(PACKAGE+'.weight_balance_loading')


class LoadingTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.store=library.Store(Path(self.temp.name)/'owned')
        self.catalog=storage.Catalog(self.store.connection,models.validate_record)
        self.type=self.catalog.create('type',dict(icao='Z8LD'))
        config=dict(type_id=self.type['id'],name='Owned synthetic two-place',state='entered',seat_count=2,
            minimum_crew=1,datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',
            stations=[dict(station_id='front',name='Front',kind='occupant',arm_in=0,maximum_weight_lb=500),
                      dict(station_id='bags',name='Bags',kind='baggage',arm_in=30,maximum_weight_lb=100)],
            seats=[dict(seat_id='pilot',station_id='front',role='pilot'),dict(seat_id='pax',station_id='front')],
            required_crew_seat_ids=['pilot'],
            station_group_limits=[dict(group_id='bag-group',name='Bags group',station_ids=['bags'],maximum_weight_lb=100)],
            envelope=[dict(weight_lb=1000,forward_in=0,aft_in=30),dict(weight_lb=3000,forward_in=0,aft_in=30)],
            weight_limits=dict(ramp_lb=3000,takeoff_lb=3000,landing_lb=3000,
                               not_applicable=dict(zero_fuel_lb='No separate zero-fuel maximum in this synthetic fixture')),
            fuel_type='avgas',fuel_quantity_basis='usable',
            fuel_tanks=[dict(tank_id=key,name=key,usable_capacity_gal=20,density_lb_per_gal=6,arm_in=20) for key in ['left','right']],
            fuel_loading_rules=[dict(rule_id='equal',name='Equal tanks',tank_ids=['left','right'],kind='equal-quantity')])
        self.config=self.catalog.create('configuration',config)
        self.tail=self.catalog.create('tail',dict(registration='OWN-780',configuration_id=self.config['id'],configuration_revision=1,state='entered'))
        self.empty=self.catalog.create('empty_record',dict(tail_id=self.tail['id'],configuration_id=self.config['id'],
            configuration_revision=1,empty_weight_lb=1000,empty_position=dict(kind='arm',arm_in=10),
            datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',state='entered'))
        self.tail=self.catalog.update(self.tail['id'],dict(self.tail['data'],current_empty_record_id=self.empty['id']),expected_revision=1)
        self.mission=self.catalog.create('mission',dict(name='Owned loading',tail_id=self.tail['id'],occupants=2,
            occupant_seat_ids=['pilot','pax'],baggage_weight_lb=20,baggage_station_weights_lb=dict(bags=20),
            fuel_gallons=20,planned_burn_gallons=10,taxi_fuel_gallons=2,takeoff_progress=.25,
            fuel_states=[dict(progress=0,tank_gallons=dict(left=10,right=10)),
                         dict(progress=.25,tank_gallons=dict(left=9,right=9)),
                         dict(progress=1,tank_gallons=dict(left=5,right=5))]))

    def snapshot(self):
        return self.catalog.loading_snapshot(self.mission['id'],self.mission['revision'])

    def assess(self,snapshot=None):
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')):
            return loading.assess(self.snapshot() if snapshot is None else snapshot)

    def change_mission(self,**updates):
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],**updates),expected_revision=self.mission['revision'])
        return self.mission

    def test_supplied_numeric_loading_uses_shared_kernel_and_preserves_snapshot(self):
        snapshot=self.snapshot();original=deepcopy(snapshot)
        result=self.assess(snapshot)
        self.assertEqual(snapshot,original)
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['source_admission'],'not-evaluated')
        self.assertEqual(result['flight_eligibility'],'not-evaluated')
        self.assertEqual(result['calculation']['zeroFuel']['weight'],1380)
        self.assertEqual(result['calculation']['phaseConditions'][0]['weight'],1500)
        self.assertEqual(result['calculation']['phaseConditions'][0]['moment'],13000)
        self.assertEqual(result['kernel_input']['stations'][0]['weight'],360)
        self.assertEqual(result['assumptions'][0]['occupants'],2)
        self.assertTrue(result['assumptions'][0]['includes_pilot_and_crew'])
        self.assertEqual(len(result['bindings']),5)

    def test_missing_tail_or_current_empty_never_falls_back_to_type_values(self):
        self.change_mission(tail_id=None,configuration_id=self.config['id'])
        result=self.assess()
        self.assertIn('specific-tail',result['missing']);self.assertIsNone(result['calculation'])
        self.change_mission(tail_id=self.tail['id'])
        tail=self.catalog.get(self.tail['id'])
        self.catalog.update(tail['id'],dict(tail['data'],current_empty_record_id=None),expected_revision=tail['revision'])
        result=self.assess()
        self.assertIn('current-tail-empty-record',result['missing']);self.assertIsNone(result['calculation'])

    def test_flight_request_requires_actual_individual_weights_and_no_hidden_pilot(self):
        self.change_mission(calculation_mode='flight')
        self.assertIn('individual-occupant-weights-for-flight',self.assess()['missing'])
        self.change_mission(occupant_weight_mode='individual',assumed_occupant_weight_lb=None,occupant_weights_lb=[160,200])
        result=self.assess()
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['kernel_input']['stations'][0]['weight'],360)
        self.assertEqual(result['assumptions'],[])
        self.assertEqual(result['flight_eligibility'],'not-evaluated')

    def test_known_capacity_and_crew_witness_violations_are_distinct(self):
        self.change_mission(occupants=3,occupant_seat_ids=['pilot','pax','third'])
        result=self.assess()
        self.assertEqual(result['status'],'allocation-violation');self.assertIn('occupants-exceed-seats',result['violations'])
        self.change_mission(occupants=1,occupant_seat_ids=['pax'])
        result=self.assess()
        self.assertIn('required-crew-seat-unoccupied',result['violations'])
        self.assertIn('occupied-crew-positions-below-minimum',result['violations'])

    def test_positive_baggage_requires_baggage_station_placement(self):
        self.change_mission(baggage_station_weights_lb={})
        self.assertIn('explicit-baggage-placement',self.assess()['missing'])
        self.change_mission(baggage_station_weights_lb=dict(front=20))
        result=self.assess()
        self.assertEqual(result['status'],'allocation-violation')
        self.assertIn('unknown-or-non-baggage-station:front',result['violations'])

    def test_missing_limits_geometry_and_incompatible_conventions_are_unresolved(self):
        for edit,reason in [
            (lambda s:s['context']['configuration']['data']['weight_limits'].update(landing_lb=None),'weight-limit:landing_lb'),
            (lambda s:s['context']['configuration']['data']['stations'][0].update(arm_in=None),'station-arm:front'),
            (lambda s:s['context']['configuration']['data']['stations'][0].update(maximum_weight_lb=None),'station-maximum:front'),
            (lambda s:s['context']['configuration']['data'].update(envelope=[]),'cg-envelope'),
            (lambda s:s['empty_record']['data'].update(datum_id='other'),'compatible-datum'),
            (lambda s:s['context']['configuration']['data'].update(empty_weight_convention='empty-excludes-unusable'),'supported-compatible-empty-convention'),
        ]:
            with self.subTest(reason=reason):
                snapshot=self.snapshot();edit(snapshot);result=self.assess(snapshot)
                self.assertEqual(result['status'],'insufficient-data');self.assertIn(reason,result['missing'])
                self.assertIsNone(result['calculation'])

    def test_unloaded_unknown_station_does_not_invent_arm_or_maximum(self):
        snapshot=self.snapshot();config=snapshot['context']['configuration']['data']
        config['stations'].append(dict(station_id='unused',name='Unloaded equipment',kind='equipment'))
        config['station_group_limits'].append(dict(group_id='unused-group',name='Unused',station_ids=['unused'],maximum_weight_lb=0))
        result=self.assess(snapshot)
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['unloaded_station_ids'],['unused']);self.assertEqual(result['inactive_group_ids'],['unused-group'])
        self.assertFalse(any(row['id']=='unused' for row in result['kernel_input']['stations']))

    def test_group_and_cg_violations_come_from_common_kernel(self):
        snapshot=self.snapshot();snapshot['context']['configuration']['data']['station_group_limits'][0]['maximum_weight_lb']=10
        result=self.assess(snapshot)
        self.assertEqual(result['status'],'constraint-violation')
        self.assertFalse(result['calculation']['groupMargins'][0]['withinLimit'])
        snapshot=self.snapshot();config=snapshot['context']['configuration']['data']
        config['stations'][1]['arm_in']=1000
        for row in config['envelope']:row['aft_in']=10
        result=self.assess(snapshot)
        self.assertEqual(result['status'],'constraint-violation')
        self.assertTrue(all(row['withinLimit'] for row in result['calculation']['phaseConditions']))
        self.assertFalse(result['calculation']['envelope']['withinEnvelope'])

    def test_explicit_path_phase_totals_and_tank_capacity_are_not_adjusted(self):
        self.change_mission(takeoff_progress=0)
        result=self.assess()
        self.assertIn('fuel-phase-total-mismatch:takeoff',result['violations'])
        self.assertIsNone(result['calculation'])
        states=deepcopy(self.mission['data']['fuel_states'])
        states[0]['tank_gallons']['left']=21
        self.change_mission(fuel_states=states,takeoff_progress=.25)
        self.assertIn('fuel-capacity:left',self.assess()['violations'])

    def test_missing_landing_and_fuel_path_and_geometry_are_unresolved(self):
        self.change_mission(planned_burn_gallons=None)
        self.assertIn('known-landing-fuel',self.assess()['missing'])
        self.change_mission(planned_burn_gallons=10,fuel_states=[],takeoff_progress=None)
        self.assertIn('explicit-per-tank-fuel-path',self.assess()['missing'])
        snapshot=self.snapshot();snapshot['context']['configuration']['data']['fuel_tanks'][0]['density_lb_per_gal']=None
        self.assertIn('tank-density:left',self.assess(snapshot)['missing'])

    def test_fuel_curve_coverage_and_equal_tank_constraints_are_preserved(self):
        snapshot=self.snapshot();tank=snapshot['context']['configuration']['data']['fuel_tanks'][0]
        tank.update(arm_in=None,moment_curve=[dict(usable_gallons=1,moment_lb_in=120),dict(usable_gallons=20,moment_lb_in=2400)])
        self.assertIn('complete-tank-moment-curve:left',self.assess(snapshot)['missing'])
        states=deepcopy(self.mission['data']['fuel_states'])
        states[0]['tank_gallons'].update(left=11,right=9)
        self.change_mission(fuel_states=states)
        result=self.assess();self.assertEqual(result['status'],'constraint-violation')
        self.assertTrue(any(not row['withinLimit'] for row in result['calculation']['fuelRuleMargins']))

    def test_known_no_fuel_zero_path_is_explicit_and_positive_fuel_cannot_hide(self):
        snapshot=self.snapshot();config=snapshot['context']['configuration']['data']
        config.update(fuel_type='none',fuel_tanks=[],fuel_loading_rules=[],fuel_quantity_basis='unknown')
        snapshot['mission']['data'].update(fuel_gallons=0,planned_burn_gallons=None,taxi_fuel_gallons=0,fuel_states=[],takeoff_progress=None)
        result=self.assess(snapshot)
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['resolved_fuel']['landingGallons'],0)
        self.assertEqual(result['kernel_input']['states'],[dict(progress=0,fuel={}),dict(progress=1,fuel={})])
        snapshot['mission']['data']['fuel_gallons']=10
        self.assertNotEqual(self.assess(snapshot)['status'],'within-supplied-limits')

    def test_nonzero_mass_cannot_disappear_within_station_or_against_empty(self):
        self.change_mission(occupant_weight_mode='individual',assumed_occupant_weight_lb=None,occupant_weights_lb=[180,1e-300])
        self.assertEqual(self.assess()['status'],'numerical-refusal')
        self.change_mission(occupant_weights_lb=[1e-300,1e-300])
        self.assertEqual(self.assess()['status'],'numerical-refusal')

    def test_loading_request_validation_precedes_connection_acquisition(self):
        with patch.object(self.catalog,'connect',side_effect=AssertionError('Forbidden acquisition for invalid input')) as connect:
            for key,rev,options in [('bad',1,{}),(self.mission['id'],True,{}),(self.mission['id'],1,dict(rate_expected_revision=1)),
                                    (self.mission['id'],1,dict(rate_record_id='bad',rate_expected_revision=1))]:
                with self.subTest(key=key,rev=rev),self.assertRaises(storage.InvalidRecord):
                    self.catalog.loading_snapshot(key,rev,**options)
            connect.assert_not_called()

    def test_stale_revision_and_changed_tail_configuration_conflict(self):
        with self.assertRaises(storage.RecordConflict):
            self.catalog.loading_snapshot(self.mission['id'],2)
        config=self.catalog.get(self.config['id'])
        self.catalog.update(config['id'],dict(config['data'],name='Changed geometry revision'),expected_revision=config['revision'])
        with self.assertRaises(storage.RecordConflict):self.snapshot()

    def test_loading_snapshot_retains_one_generation_during_wal_commit(self):
        original=self.catalog._row;changed=False
        before=self.snapshot()
        def concurrent(connection,key):
            nonlocal changed
            row=original(connection,key)
            if key==self.mission['id'] and not changed:
                changed=True
                self.catalog.update(self.empty['id'],dict(self.empty['data'],empty_weight_lb=1100),expected_revision=1)
            return row
        with patch.object(self.catalog,'_row',side_effect=concurrent):during=self.snapshot()
        self.assertEqual(during,before)
        self.assertEqual(self.snapshot()['empty_record']['data']['empty_weight_lb'],1100)


if __name__=='__main__':unittest.main(verbosity=2)
