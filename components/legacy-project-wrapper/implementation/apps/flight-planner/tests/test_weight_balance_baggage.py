"""Owned catalog snapshots; proposed splits rechecked by the common kernel."""
from copy import deepcopy
import importlib
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_loading as base
baggage=importlib.import_module(base.PACKAGE+'.weight_balance_baggage')


class BaggageSearchTests(unittest.TestCase):
    setUp=base.LoadingTests.setUp
    snapshot=base.LoadingTests.snapshot
    change_mission=base.LoadingTests.change_mission

    def unplaced(self):
        self.change_mission(baggage_station_weights_lb={})
        snapshot=self.snapshot();config=snapshot['context']['configuration']['data']
        config['stations'][1]['arm_in']=0
        config['stations'].append(dict(station_id='rear',name='Rear luggage',kind='baggage',arm_in=100,maximum_weight_lb=100))
        for row in config['envelope']:row.update(forward_in=8.5,aft_in=9.3)
        return snapshot

    def test_split_passes_full_path_when_both_endpoint_loadings_fail(self):
        snapshot=self.unplaced();original=deepcopy(snapshot);stored=self.catalog.get(self.mission['id'])
        for station in ['bags','rear']:
            endpoint=deepcopy(snapshot);endpoint['mission']['data']['baggage_station_weights_lb']={station:20}
            self.assertEqual(base.loading.assess(endpoint)['status'],'constraint-violation')
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')):
            result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'witness-found')
        weights=result['witness']['baggage_station_weights_lb']
        self.assertTrue(0<weights['bags']<20);self.assertTrue(0<weights['rear']<20)
        self.assertEqual(sum(weights.values()),20)
        self.assertTrue(result['witness']['assessment']['calculation']['withinLimits'])
        self.assertEqual(result['witness']['origin'],'proposed-not-saved')
        self.assertEqual(result['source_mission'],dict(id=stored['id'],revision=stored['revision']))
        self.assertEqual(result['source_admission'],'not-evaluated');self.assertEqual(result['flight_eligibility'],'not-evaluated')
        self.assertFalse(result['search_complete'])
        self.assertEqual(snapshot,original);self.assertEqual(self.catalog.get(self.mission['id']),stored)

    def test_saved_baggage_is_never_silently_moved(self):
        result=baggage.search_baggage(self.snapshot())
        self.assertEqual(result['status'],'witness-found');self.assertEqual(result['witness']['origin'],'saved')
        self.assertTrue(result['fixed_baggage']);self.assertTrue(result['search_complete'])
        snapshot=self.unplaced();snapshot['mission']['data']['baggage_station_weights_lb']={'bags':20}
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'fixed-allocation-violation')
        self.assertEqual(result['evaluated_proposals'],1);self.assertIsNone(result['allocator'])

    def test_budget_and_failed_guides_remain_indeterminate(self):
        snapshot=self.unplaced()
        result=baggage.search_baggage(snapshot,max_work=1)
        self.assertEqual(result['status'],'indeterminate');self.assertEqual(result['allocator']['reason'],'work-limit')
        for row in snapshot['context']['configuration']['data']['envelope']:row.update(forward_in=20,aft_in=25)
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'indeterminate');self.assertFalse(result['search_complete'])

    def test_unknown_compartments_are_excluded_without_fabrication(self):
        snapshot=self.unplaced();config=snapshot['context']['configuration']['data']
        config['stations'].append(dict(station_id='unknown',name='Unknown luggage',kind='baggage'))
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'witness-found');self.assertEqual(result['excluded_station_ids'],['unknown'])
        self.assertNotIn('unknown',result['witness']['baggage_station_weights_lb'])
        for row in config['stations']:
            if row['kind']=='baggage':row['arm_in']=None
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'insufficient-data')
        self.assertIn('known-baggage-compartment-geometry-and-limits',result['missing'])

    def test_flight_missing_seats_and_fuel_do_not_get_invented(self):
        snapshot=self.unplaced();snapshot['mission']['data']['calculation_mode']='flight'
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertIn('explicit-baggage-placement-for-flight',result['missing'])
        snapshot=self.unplaced();snapshot['mission']['data']['occupant_seat_ids']=[]
        result=baggage.search_baggage(snapshot)
        self.assertIn('explicit-occupant-seats',result['missing']);self.assertIsNone(result['allocator'])
        snapshot=self.unplaced();snapshot['mission']['data']['planned_burn_gallons']=None
        result=baggage.search_baggage(snapshot)
        self.assertIn('known-landing-fuel',result['missing'])

    def test_shared_group_fixed_occupant_weights_are_preserved(self):
        snapshot=self.unplaced();config=snapshot['context']['configuration']['data']
        config['station_group_limits'].append(dict(group_id='shared',name='Occupants and rear',
            station_ids=['front','rear'],maximum_weight_lb=365))
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'indeterminate')
        self.assertIsNone(result['witness'])
        config['station_group_limits'][-1]['maximum_weight_lb']=380
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'witness-found')
        self.assertTrue(all(row['withinLimit'] for row in result['witness']['assessment']['calculation']['groupMargins']))

    def test_recheck_refusal_cannot_be_promoted_to_witness(self):
        snapshot=self.unplaced();real=baggage.assess;calls=[]
        def refuse_last(value):
            checked=real(value);calls.append(checked)
            if len(calls)==3:
                checked.update(status='numerical-refusal',calculation=None)
            return checked
        with patch.object(baggage,'assess',side_effect=refuse_last):
            result=baggage.search_baggage(snapshot)
        self.assertEqual(len(calls),3)
        self.assertEqual(result['status'],'indeterminate');self.assertIsNone(result['witness'])

    def test_zero_luggage_needs_no_fake_compartment(self):
        snapshot=self.snapshot();snapshot['mission']['data'].update(baggage_weight_lb=0,baggage_station_weights_lb={})
        result=baggage.search_baggage(snapshot)
        self.assertEqual(result['status'],'witness-found');self.assertEqual(result['witness']['baggage_station_weights_lb'],{})
        self.assertIsNone(result['allocator'])

    def test_invalid_bounds_refuse_before_snapshot_assessment(self):
        with patch.object(baggage,'assess',side_effect=AssertionError('Forbidden assessment')) as assess:
            for values in [dict(max_nodes=0),dict(max_nodes=True),dict(max_nodes=4097),dict(max_work=0),dict(max_work=2000001)]:
                with self.subTest(values=values),self.assertRaises(ValueError):baggage.search_baggage({},**values)
            assess.assert_not_called()


if __name__=='__main__':unittest.main(verbosity=2)
