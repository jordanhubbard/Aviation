"""Joint seat/luggage proposals against owned tail snapshots, fixed fuel."""
from copy import deepcopy
import importlib
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_loading as base
import test_weight_balance_baggage as bag
search=importlib.import_module(base.PACKAGE+'.weight_balance_search')


class CombinedSearchTests(unittest.TestCase):
    setUp=base.LoadingTests.setUp
    snapshot=base.LoadingTests.snapshot
    change_mission=base.LoadingTests.change_mission
    unplaced_baggage=bag.BaggageSearchTests.unplaced

    def unplaced(self):
        snapshot=self.unplaced_baggage()
        snapshot['mission']['data'].update(occupant_seat_ids=[],occupant_weight_mode='individual',
            assumed_occupant_weight_lb=None,occupant_weights_lb=[100,300])
        config=snapshot['context']['configuration']['data']
        config['stations'].append(dict(station_id='rear-seat',name='Rear seat',kind='occupant',arm_in=20,maximum_weight_lb=500))
        config['seats'][1]['station_id']='rear-seat'
        for row in config['envelope']:row.update(forward_in=12,aft_in=13)
        return snapshot

    def test_later_seating_with_proposed_bags_passes_whole_loading(self):
        snapshot=self.unplaced();original=deepcopy(snapshot);stored=self.catalog.get(self.mission['id'])
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['evaluated_assignments'],2)
        self.assertEqual(result['witness']['occupant_seat_ids'],['pilot','pax'])
        self.assertEqual(sum(result['witness']['baggage_station_weights_lb'].values()),20)
        self.assertTrue(result['witness']['assessment']['calculation']['withinLimits'])
        self.assertEqual(result['witness']['assessment']['calculation']['zeroFuel']['weight'],1420)
        self.assertEqual(result['witness']['origin'],'proposed-not-saved')
        self.assertEqual(snapshot,original);self.assertEqual(self.catalog.get(self.mission['id']),stored)
        self.assertEqual(result['source_admission'],'not-evaluated');self.assertEqual(result['flight_eligibility'],'not-evaluated')
        self.assertFalse(result['search_complete'])

    def test_assignment_node_and_aggregate_work_bounds_leave_honest_coverage(self):
        for limits in [dict(max_evaluations=1),dict(max_seat_nodes=1),dict(max_payload_work=1)]:
            result=search.search_loading(self.unplaced(),**limits)
            self.assertEqual(result['status'],'indeterminate');self.assertFalse(result['search_complete'])
            self.assertIsNone(result['witness'])
            self.assertLessEqual(result['payload_work'],limits.get('max_payload_work',2000000))

    def test_saved_positions_are_fixed_and_assessed_once(self):
        snapshot=self.snapshot()
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'witness-found');self.assertEqual(result['witness']['origin'],'saved')
        self.assertTrue(result['search_complete']);self.assertEqual(result['evaluated_assignments'],1)
        self.assertEqual(result['evaluated_proposals'],1);self.assertEqual(result['payload_work'],0)

    def test_complete_no_loading_solution_is_limited_to_fixed_fuel_scope(self):
        snapshot=self.unplaced()
        snapshot['mission']['data']['baggage_station_weights_lb']={'bags':20}
        for row in snapshot['context']['configuration']['data']['envelope']:row.update(forward_in=20,aft_in=25)
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'no-loading-solution');self.assertTrue(result['search_complete'])
        self.assertEqual(result['evaluated_assignments'],2);self.assertEqual(result['unresolved_assignments'],0)
        self.assertEqual(result['scope'],'occupants-and-baggage-with-fixed-fuel')

    def test_unknown_geometry_cannot_become_infeasible(self):
        snapshot=self.unplaced()
        snapshot['context']['configuration']['data']['stations'][-1]['arm_in']=None
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'indeterminate');self.assertFalse(result['search_complete'])
        self.assertGreater(result['unresolved_assignments'],0)

    def test_flight_needs_actual_seat_and_luggage_placements(self):
        snapshot=self.unplaced();snapshot['mission']['data']['calculation_mode']='flight'
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'insufficient-data')
        self.assertEqual(result['missing'],['explicit-occupant-seats-for-flight','explicit-baggage-placement-for-flight'])
        self.assertEqual(result['evaluated_assignments'],0)

    def test_missing_global_context_and_known_fixed_violations_stop_before_search(self):
        snapshot=self.unplaced();snapshot['context']['configuration']['data']['weight_limits']['landing_lb']=None
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertIn('weight-limit:landing_lb',result['missing'])
        snapshot=self.snapshot();snapshot['mission']['data'].update(occupants=3,occupant_seat_ids=['pilot','pax','other'])
        result=search.search_loading(snapshot)
        self.assertEqual(result['status'],'fixed-input-violation')
        self.assertIn('occupants-exceed-seats',result['violations']);self.assertEqual(result['evaluated_assignments'],0)

    def test_limits_are_refused_before_snapshot_assessment(self):
        with patch.object(search,'assess',side_effect=AssertionError('Forbidden assessment')) as assess:
            for values in [dict(max_evaluations=True),dict(max_evaluations=4097),dict(max_seat_nodes=0),
                           dict(max_payload_nodes=4097),dict(max_payload_work=0)]:
                with self.subTest(values=values),self.assertRaises(ValueError):search.search_loading({},**values)
            assess.assert_not_called()


if __name__=='__main__':unittest.main(verbosity=2)
