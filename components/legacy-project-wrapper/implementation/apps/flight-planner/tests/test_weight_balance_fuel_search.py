"""Owned tail snapshots compose fuel, seats and luggage without saved-data writes."""
from copy import deepcopy
import importlib
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_loading as base
import test_weight_balance_search as joint
search=importlib.import_module(base.PACKAGE+'.weight_balance_fuel_search')


class FuelSearchTests(unittest.TestCase):
    setUp=base.LoadingTests.setUp
    snapshot=base.LoadingTests.snapshot
    change_mission=base.LoadingTests.change_mission
    unplaced_baggage=joint.CombinedSearchTests.unplaced_baggage
    unplaced_joint=joint.CombinedSearchTests.unplaced

    def unplaced(self):
        self.change_mission(fuel_states=[],takeoff_progress=None)
        return self.snapshot()

    def late_fuel(self):
        snapshot=self.unplaced();config=snapshot['context']['configuration']['data']
        config['fuel_loading_rules']=[]
        config['fuel_tanks'][0]['arm_in']=0;config['fuel_tanks'][1]['arm_in']=100
        for row in config['envelope']:row.update(forward_in=11,aft_in=20)
        return snapshot

    def test_equal_tank_plan_rechecks_whole_loading_and_preserves_saved_revision(self):
        snapshot=self.unplaced();original=deepcopy(snapshot);stored=self.catalog.get(self.mission['id'])
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')):
            result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'witness-found');self.assertFalse(result['search_complete'])
        self.assertEqual(result['witness']['fuel_origin'],'proposed-not-saved')
        patch_data=result['witness']['mission_patch']
        self.assertEqual(patch_data['fuel_states'],[
            dict(progress=0,tank_gallons=dict(left=10,right=10)),
            dict(progress=.5,tank_gallons=dict(left=9,right=9)),
            dict(progress=1,tank_gallons=dict(left=5,right=5))])
        self.assertEqual(patch_data['takeoff_progress'],.5)
        self.assertTrue(result['witness']['assessment']['calculation']['withinLimits'])
        self.assertEqual(result['source_admission'],'not-evaluated');self.assertEqual(result['flight_eligibility'],'not-evaluated')
        self.assertEqual(snapshot,original);self.assertEqual(self.catalog.get(self.mission['id']),stored)

    def test_later_fuel_management_path_can_pass_after_proportional_burn_fails_cg(self):
        result=search.search_fuel(self.late_fuel())
        self.assertEqual(result['status'],'witness-found')
        self.assertGreater(result['evaluated_fuel_paths'],1)
        self.assertEqual(result['witness']['mission_patch']['fuel_states'][-1]['tank_gallons'],dict(left=0,right=10))
        self.assertIsNone(result['example_failure']);self.assertEqual(result['missing'],[]);self.assertEqual(result['violations'],[])
        self.assertTrue(result['witness']['assessment']['calculation']['envelope']['withinEnvelope'])

    def test_all_three_placements_can_be_proposed_together(self):
        snapshot=self.unplaced_joint()
        snapshot['mission']['data'].update(fuel_states=[],takeoff_progress=None)
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['witness']['mission_patch']['occupant_seat_ids'],['pilot','pax'])
        self.assertEqual(sum(result['witness']['mission_patch']['baggage_station_weights_lb'].values()),20)
        self.assertTrue(result['witness']['assessment']['calculation']['withinLimits'])

    def test_saved_path_is_fixed_and_not_replaced_when_it_fails(self):
        snapshot=self.snapshot();result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'witness-found');self.assertEqual(result['witness']['fuel_origin'],'saved')
        self.assertEqual(result['witness']['origin'],'saved');self.assertIsNone(result['fuel_proposals'])
        self.assertEqual(result['evaluated_fuel_paths'],1);self.assertTrue(result['search_complete'])
        for row in snapshot['context']['configuration']['data']['envelope']:row.update(forward_in=20,aft_in=25)
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'no-loading-solution');self.assertIsNone(result['witness'])
        self.assertEqual(result['evaluated_fuel_paths'],1);self.assertIsNone(result['fuel_proposals'])

    def test_unknown_trip_burn_remains_unknown_without_static_mode(self):
        snapshot=self.unplaced()
        snapshot['mission']['data'].update(taxi_fuel_gallons=0,planned_burn_gallons=None)
        original=deepcopy(snapshot)
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertIn('known-landing-fuel',result['missing'])
        self.assertIsNone(result['fuel_proposals']);self.assertEqual(snapshot,original)
        result=search.search_fuel(snapshot,mode='static-carried')
        self.assertEqual(result['status'],'witness-found');self.assertEqual(snapshot,original)
        self.assertEqual(result['witness']['mission_patch']['planned_burn_gallons'],0)
        self.assertEqual(result['assumptions'][0],dict(kind='static-carried-load',trip_burn_modelled=False,
            taxi_burn_modelled=False,zero_burn_for_static_calculation=True,flight_range_or_endurance_calculated=False))
        states=result['witness']['mission_patch']['fuel_states']
        self.assertEqual(states[0]['tank_gallons'],states[-1]['tank_gallons'])

    def test_static_mode_never_discards_declared_trip_taxi_or_flight_inputs(self):
        for updates in [dict(taxi_fuel_gallons=2,planned_burn_gallons=None),
                        dict(taxi_fuel_gallons=0,planned_burn_gallons=10),
                        dict(calculation_mode='flight',taxi_fuel_gallons=0,planned_burn_gallons=None)]:
            snapshot=self.unplaced();snapshot['mission']['data'].update(updates)
            result=search.search_fuel(snapshot,mode='static-carried')
            self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['fuel_proposals'])
        snapshot=self.snapshot();result=search.search_fuel(snapshot,mode='static-carried')
        self.assertEqual(result['status'],'insufficient-data')

    def test_flight_requires_entered_tank_path(self):
        snapshot=self.unplaced();snapshot['mission']['data'].update(calculation_mode='flight',
            occupant_weight_mode='individual',assumed_occupant_weight_lb=None,occupant_weights_lb=[180,180])
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'insufficient-data')
        self.assertIn('explicit-per-tank-fuel-path-for-flight',result['missing'])

    def test_aggregate_budgets_do_not_reset_for_each_fuel_candidate(self):
        result=search.search_fuel(self.late_fuel(),max_evaluations=1)
        self.assertEqual(result['status'],'indeterminate');self.assertEqual(result['evaluated_assignments'],1)
        self.assertEqual(result['evaluated_fuel_paths'],1);self.assertIsNone(result['witness'])
        result=search.search_fuel(self.unplaced(),max_fuel_work=1)
        self.assertEqual(result['status'],'indeterminate')
        self.assertEqual(result['fuel_proposals']['reason'],'work-limit')
        self.assertEqual(result['evaluated_fuel_paths'],0)

    def test_seat_node_and_payload_work_budgets_are_global(self):
        for limits,field in [(dict(max_seat_nodes=1),'examined_seat_nodes'),(dict(max_payload_work=1),'payload_work')]:
            snapshot=self.unplaced_joint();snapshot['mission']['data'].update(fuel_states=[],takeoff_progress=None)
            result=search.search_fuel(snapshot,**limits)
            self.assertEqual(result['status'],'indeterminate');self.assertIsNone(result['witness'])
            self.assertLessEqual(result[field],1);self.assertLessEqual(result['evaluated_fuel_paths'],1)

    def test_unknown_geometry_and_capacity_do_not_get_fabricated(self):
        for field,reason in [('usable_capacity_gal','tank-capacity:left'),('density_lb_per_gal','tank-density:left')]:
            snapshot=self.unplaced();snapshot['context']['configuration']['data']['fuel_tanks'][0][field]=None
            result=search.search_fuel(snapshot)
            self.assertEqual(result['status'],'insufficient-data');self.assertIn(reason,result['missing'])
            self.assertIsNone(result['fuel_proposals'])

    def test_nonlinear_tank_curve_interior_is_rechecked_not_just_phase_endpoints(self):
        snapshot=self.unplaced();config=snapshot['context']['configuration']['data']
        tank=config['fuel_tanks'][1];tank['arm_in']=None
        tank['moment_curve']=[dict(usable_gallons=q,moment_lb_in=m) for q,m in [(0,0),(5,600),(7.5,30000),(10,1200),(20,2400)]]
        for row in config['envelope']:row['aft_in']=20
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'indeterminate');self.assertIsNone(result['witness'])
        failure=result['example_failure']['example_failure']['example_failure']
        calculation=failure['calculation']
        self.assertFalse(calculation['envelope']['withinEnvelope'])
        self.assertTrue(all(row['withinLimit'] for row in calculation['phaseConditions']))
        self.assertGreater(len(calculation['knots']),3)
        self.assertTrue(all(row['withinEnvelope'] for row in calculation['envelope']['checks'] if row['progress'] in {0,.5,1}))

    def test_duration_derived_total_aircraft_gph_can_drive_proposed_tank_paths(self):
        snapshot=self.unplaced();data=snapshot['mission']['data']
        data.update(fuel_input_mode='duration',fuel_gallons=None,planned_burn_gallons=None,
            duration_hours=1,fuel_burn_gph=10,fuel_burn_phase='cruise',fuel_burn_conditions='Owned synthetic cruise',
            reserve_minutes=30,reserve_rate_mode='same-as-cruise',taxi_fuel_gallons=2,climb_fuel_gallons=3)
        result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['witness']['assessment']['resolved_fuel']['rampGallons'],20)
        self.assertEqual(result['witness']['assessment']['resolved_fuel']['landingGallons'],5)
        self.assertEqual(result['witness']['assessment']['fuel']['selected_rate']['gph'],10)

    def test_known_no_fuel_configuration_does_not_invent_empty_tank_states(self):
        snapshot=self.unplaced()
        snapshot['mission']['data'].update(fuel_gallons=0,taxi_fuel_gallons=0,planned_burn_gallons=None)
        config=snapshot['context']['configuration']['data']
        config.update(fuel_type='none',fuel_quantity_basis='unknown',fuel_tanks=[],fuel_loading_rules=[])
        original=deepcopy(snapshot);result=search.search_fuel(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['witness']['fuel_origin'],'no-fuel-configuration')
        self.assertNotIn('fuel_states',result['witness']['mission_patch'])
        self.assertIsNone(result['fuel_proposals']);self.assertEqual(snapshot,original)
        self.assertEqual(result['witness']['assessment']['resolved_fuel']['landingGallons'],0)

    def test_bounds_refuse_before_any_snapshot_assessment(self):
        with patch.object(search,'assess',side_effect=AssertionError('Forbidden assessment')) as assess:
            for limits in [dict(max_fuel_plans=0),dict(max_fuel_nodes=8193),dict(max_fuel_work=True),
                           dict(max_evaluations=4097),dict(max_seat_nodes=0),dict(max_payload_work=2000001),
                           dict(mode='unselected'),dict(mode=[])]:
                with self.subTest(limits=limits),self.assertRaises(ValueError):search.search_fuel({},**limits)
            assess.assert_not_called()


if __name__=='__main__':unittest.main(verbosity=2)
