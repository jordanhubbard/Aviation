"""Actual owned tail snapshots compose bounded seating with shared CG checks."""
from copy import deepcopy
import importlib
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_loading as base
seating=importlib.import_module(base.PACKAGE+'.weight_balance_seating')


class SeatingSearchTests(unittest.TestCase):
    setUp=base.LoadingTests.setUp
    snapshot=base.LoadingTests.snapshot
    change_mission=base.LoadingTests.change_mission

    def unplaced(self):
        self.change_mission(occupant_seat_ids=[],occupant_weight_mode='individual',
                            assumed_occupant_weight_lb=None,occupant_weights_lb=[100,300])
        snapshot=self.snapshot();config=snapshot['context']['configuration']['data']
        config['stations'].append(dict(station_id='rear',name='Owned rear',kind='occupant',arm_in=20,maximum_weight_lb=500))
        config['seats'][1]['station_id']='rear'
        for row in config['envelope']:row['forward_in']=11
        return snapshot

    def test_finds_a_later_cg_witness_without_mutation_or_hidden_pilot(self):
        snapshot=self.unplaced();original=deepcopy(snapshot)
        stored=self.catalog.get(self.mission['id'])
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['evaluated_assignments'],2)
        self.assertEqual(result['witness']['occupant_seat_ids'],['pilot','pax'])
        self.assertEqual(result['witness']['origin'],'proposed-not-saved')
        self.assertEqual(result['witness']['assessment']['calculation']['zeroFuel']['weight'],1420)
        self.assertEqual(result['source_mission'],dict(id=stored['id'],revision=stored['revision']))
        self.assertEqual(snapshot,original);self.assertEqual(self.catalog.get(self.mission['id']),stored)
        self.assertEqual(result['source_admission'],'not-evaluated')
        self.assertEqual(result['flight_eligibility'],'not-evaluated')

    def test_complete_failed_seating_scope_is_not_whole_aircraft_feasibility(self):
        snapshot=self.unplaced()
        for row in snapshot['context']['configuration']['data']['envelope']:
            row.update(forward_in=0,aft_in=5)
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'no-seating-solution');self.assertTrue(result['search_complete'])
        self.assertEqual(result['evaluated_assignments'],2)
        self.assertEqual(result['scope'],'occupant-seating-with-fixed-baggage-and-fuel')
        self.assertIsNone(result['witness'])
        self.assertFalse(result['example_failure']['calculation']['envelope']['withinEnvelope'])

    def test_assignment_or_node_exhaustion_never_proves_no_solution(self):
        for limits in [dict(max_evaluations=1),dict(max_nodes=1)]:
            result=seating.search_occupants(self.unplaced(),**limits)
            self.assertEqual(result['status'],'indeterminate')
            self.assertFalse(result['search_complete'])
            self.assertIsNone(result['witness'])

    def test_first_valid_witness_does_not_claim_exhaustive_or_optimal_search(self):
        snapshot=self.unplaced()
        for row in snapshot['context']['configuration']['data']['envelope']:row['forward_in']=0
        result=seating.search_occupants(snapshot,max_evaluations=1)
        self.assertEqual(result['status'],'witness-found')
        self.assertFalse(result['enumeration_complete']);self.assertFalse(result['search_complete'])
        self.assertEqual(result['evaluated_assignments'],1)

    def test_unknown_seat_geometry_cannot_become_no_solution(self):
        snapshot=self.unplaced();snapshot['context']['configuration']['data']['stations'][-1]['arm_in']=None
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'indeterminate');self.assertTrue(result['enumeration_complete']);self.assertFalse(result['search_complete'])
        self.assertIn('station-arm:rear',result['missing']);self.assertIsNone(result['witness'])

    def test_later_valid_witness_retains_unknown_alternative_coverage(self):
        snapshot=self.unplaced();snapshot['mission']['data'].update(occupants=1,occupant_weights_lb=[180])
        config=snapshot['context']['configuration']['data']
        config['seats'][1]['role']='crew';config['required_crew_seat_ids']=[]
        config['stations'][-1]['arm_in']=None
        for row in config['envelope']:row['forward_in']=0
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['witness']['occupant_seat_ids'],['pilot'])
        self.assertTrue(result['enumeration_complete']);self.assertFalse(result['search_complete'])
        self.assertEqual(result['unresolved_assignments'],1);self.assertEqual(result['evaluated_assignments'],2)
        self.assertEqual(result['missing'],[])

    def test_fixed_seating_is_assessed_once_and_never_rearranged(self):
        result=seating.search_occupants(self.snapshot())
        self.assertEqual(result['status'],'witness-found');self.assertTrue(result['fixed_seating'])
        self.assertEqual(result['evaluated_assignments'],1)
        self.assertEqual(result['witness']['origin'],'saved')
        snapshot=self.unplaced()
        snapshot['mission']['data']['occupant_seat_ids']=['pax','pilot']
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'fixed-allocation-violation')
        self.assertEqual(result['evaluated_assignments'],1);self.assertIsNone(result['witness'])
        self.assertTrue(result['fixed_seating'])
        snapshot=self.snapshot();snapshot['mission']['data'].update(planned_burn_gallons=None,occupant_seat_ids=['pilot','pax'])
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'insufficient-data')
        self.assertTrue(result['enumeration_complete']);self.assertFalse(result['search_complete'])

    def test_incomplete_global_inputs_and_crew_topology_are_visible(self):
        snapshot=self.unplaced();snapshot['context']['configuration']['data']['weight_limits']['landing_lb']=None
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertEqual(result['evaluated_assignments'],0)
        self.assertIn('weight-limit:landing_lb',result['missing'])
        snapshot=self.unplaced();config=snapshot['context']['configuration']['data']
        config['seats'][0]['role']='occupant';config['required_crew_seat_ids']=[]
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertIn('known-crew-seat-topology',result['missing'])

    def test_flight_mode_cannot_invent_unsaved_individual_seat_placements(self):
        snapshot=self.unplaced();snapshot['mission']['data']['calculation_mode']='flight'
        result=seating.search_occupants(snapshot)
        self.assertEqual(result['status'],'insufficient-data')
        self.assertIn('explicit-occupant-seats-for-flight',result['missing'])
        self.assertEqual(result['evaluated_assignments'],0)

    def test_invalid_work_bounds_refuse_before_loading_assessment(self):
        with patch.object(seating,'assess',side_effect=AssertionError('Forbidden assessment')) as assess:
            for values in [dict(max_evaluations=0),dict(max_evaluations=True),dict(max_evaluations=4097),
                           dict(max_nodes=0),dict(max_nodes=200001)]:
                with self.subTest(values=values),self.assertRaises(ValueError):
                    seating.search_occupants({},**values)
            assess.assert_not_called()


if __name__=='__main__':unittest.main(verbosity=2)
