"""Actual retained-library cohorts feed planning calculations without fake tails."""
from copy import deepcopy
from dataclasses import FrozenInstanceError
import hashlib
import importlib
import json
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_sources as base
basis_module=importlib.import_module(base.PACKAGE+'.weight_balance_basis')
loading=importlib.import_module(base.PACKAGE+'.weight_balance_loading')
fuel_search=importlib.import_module(base.PACKAGE+'.weight_balance_fuel_search')


class PlanningBasisTests(unittest.TestCase):
    review=base.LibraryCohortTests.review
    update=base.LibraryCohortTests.update
    derive=base.LibraryCohortTests.derive

    def setUp(self):
        base.LibraryCohortTests.setUp(self)
        geometry=dict(seat_count=2,minimum_crew=1,
            stations=[dict(station_id='front',name='Front',kind='occupant',arm_in=10,maximum_weight_lb=500),
                      dict(station_id='bags',name='Bags',kind='baggage',arm_in=30,maximum_weight_lb=100)],
            seats=[dict(seat_id='pilot',station_id='front',role='pilot'),dict(seat_id='pax',station_id='front')],
            required_crew_seat_ids=['pilot'],
            envelope=[dict(weight_lb=1000,forward_in=0,aft_in=30),dict(weight_lb=3000,forward_in=0,aft_in=30)],
            weight_limits=dict(ramp_lb=3000,takeoff_lb=3000,landing_lb=3000,
                not_applicable=dict(zero_fuel_lb='No separate zero-fuel limit in this owned fixture')),
            fuel_type='avgas',fuel_quantity_basis='usable',
            fuel_tanks=[dict(tank_id=key,name=key,usable_capacity_gal=20,density_lb_per_gal=6,arm_in=20) for key in ['left','right']],
            fuel_loading_rules=[dict(rule_id='equal',name='Equal tanks',tank_ids=['left','right'],kind='equal-quantity')])
        self.config=self.review(self.update(self.config,**geometry))
        self.observation=self.review(self.update(self.observation,configuration_revision=self.config['revision']))
        data=b'%PDF-1.7\nSecond independent owned synthetic measured source\n'
        digest=hashlib.sha256(data).hexdigest();self.second_path=self.store.objects/(digest+'.pdf')
        self.second_path.write_bytes(data);document='doc_'+'8'*32
        with self.store.connection() as c:
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                (document,digest,'ZZ78',json.dumps(self.metadata),base.library.now(),json.dumps(dict(page_count=1))))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                (document,'Owned independent empty weight 1200 lb and moment 18000 lb-in'))
        self.second_source=self.review(self.catalog.create('source',dict(self.source['data'],document_id=document,
            document_sha256=digest,document_index_identity=self.store.index_identity(document),review=None,state='candidate')))
        self.second=self.review(self.catalog.create('observation',dict(self.observation['data'],source_id=self.second_source['id'],
            independent_sample_id='owned-second-airframe',empty_weight_lb=1200,
            empty_position=dict(kind='moment',moment_lb_in=18000),review=None,state='candidate')))
        self.mission=self.catalog.create('mission',dict(name='Owned configuration planning',configuration_id=self.config['id'],
            occupants=2,occupant_seat_ids=['pilot','pax'],baggage_weight_lb=20,baggage_station_weights_lb=dict(bags=20),
            fuel_gallons=20,taxi_fuel_gallons=2,planned_burn_gallons=10,takeoff_progress=.5,
            fuel_states=[dict(progress=0,tank_gallons=dict(left=10,right=10)),
                         dict(progress=.5,tank_gallons=dict(left=9,right=9)),
                         dict(progress=1,tank_gallons=dict(left=5,right=5))]))
        self.refresh()

    def refresh(self):
        self.snapshot=self.catalog.loading_snapshot(self.mission['id'],self.mission['revision'])
        self.cohort=self.derive()
        self.basis=basis_module.PlanningBasis(self.cohort)

    def test_real_paired_mean_loads_without_tail_or_empty_record(self):
        snapshot=deepcopy(self.snapshot);original=deepcopy(snapshot)
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')):
            result=loading.assess(snapshot,planning_basis=self.basis)
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['data_basis'],'compatible-cohort-mean')
        self.assertEqual(result['kernel_input']['empty'],dict(weight=1100,moment=14000))
        self.assertEqual(result['estimate_basis']['condition']['cg'],14000/1100)
        self.assertNotEqual(result['estimate_basis']['condition']['cg'],(10+15)/2)
        self.assertEqual(result['estimate_basis']['empirical_sample_count'],2)
        self.assertEqual(result['estimate_basis']['paired_sample_covariance'],800000)
        self.assertEqual(result['estimate_basis']['fingerprint'],self.cohort['fingerprint'])
        self.assertEqual(result['flight_eligibility'],'ineligible-estimated-condition')
        self.assertEqual(result['source_admission'],'not-evaluated')
        self.assertEqual({row['kind'] for row in result['bindings']},{'mission','configuration','type'})
        self.assertIsNone(snapshot['empty_record']);self.assertNotIn('tail',snapshot['context'])
        self.assertEqual(snapshot,original)

    def test_default_actual_tail_policy_never_falls_back_to_available_statistics(self):
        result=loading.assess(self.snapshot)
        self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['calculation'])
        self.assertIn('specific-tail',result['missing']);self.assertIn('current-tail-empty-record',result['missing'])
        self.assertNotIn('estimate_basis',result)
        tail=self.catalog.create('tail',dict(registration='OWN-BASIS',configuration_id=self.config['id'],
            configuration_revision=self.config['revision'],state='entered'))
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],tail_id=tail['id']),
            expected_revision=self.mission['revision'])
        self.refresh()
        with self.assertRaises(ValueError):loading.assess(self.snapshot,planning_basis=self.basis)
        result=loading.assess(self.snapshot);self.assertIn('current-tail-empty-record',result['missing'])

    def test_estimates_cannot_produce_flight_calculations_or_flight_witnesses(self):
        snapshot=deepcopy(self.snapshot);snapshot['mission']['data'].update(calculation_mode='flight',
            occupant_weight_mode='individual',assumed_occupant_weight_lb=None,occupant_weights_lb=[180,180])
        result=loading.assess(snapshot,planning_basis=self.basis)
        self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['calculation'])
        self.assertIn('planning-only-estimated-empty-condition',result['missing'])
        result=fuel_search.search_fuel(snapshot,planning_basis=self.basis)
        self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['witness'])
        self.assertEqual(result['flight_eligibility'],'ineligible-estimated-condition')

    def test_estimated_basis_flows_through_all_three_placement_searches(self):
        snapshot=deepcopy(self.snapshot);snapshot['mission']['data'].update(occupant_seat_ids=[],
            baggage_station_weights_lb={},fuel_states=[],takeoff_progress=None)
        original=deepcopy(snapshot);stored=self.catalog.get(self.mission['id'])
        result=fuel_search.search_fuel(snapshot,planning_basis=self.basis)
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['scope'],'single-configuration-estimated-loading-with-planning-fuel-proposals')
        self.assertEqual(result['flight_eligibility'],'ineligible-estimated-condition')
        self.assertEqual(result['witness']['assessment']['data_basis'],'compatible-cohort-mean')
        self.assertEqual(result['witness']['assessment']['kernel_input']['empty'],dict(weight=1100,moment=14000))
        self.assertEqual(len(result['witness']['mission_patch']['occupant_seat_ids']),2)
        self.assertEqual(sum(result['witness']['mission_patch']['baggage_station_weights_lb'].values()),20)
        self.assertEqual(snapshot,original);self.assertEqual(self.catalog.get(self.mission['id']),stored)

    def test_immutable_basis_and_returned_metadata_do_not_alias_input(self):
        cohort=deepcopy(self.cohort);basis=basis_module.PlanningBasis(cohort)
        cohort['representative']['weight']=9999
        result=loading.assess(self.snapshot,planning_basis=basis)
        self.assertEqual(result['kernel_input']['empty']['weight'],1100)
        result['estimate_basis']['condition']['weight']=8888
        self.assertEqual(loading.assess(self.snapshot,planning_basis=basis)['kernel_input']['empty']['weight'],1100)
        with self.assertRaises(FrozenInstanceError):basis.reference_id=self.source['id']

    def test_configuration_revision_and_catalog_generation_binding_refuse_drift(self):
        for edit in [lambda s:s.update(catalog_revision=s['catalog_revision']+1),
                     lambda s:s['context']['configuration'].update(revision=self.config['revision']+1),
                     lambda s:s['context']['configuration'].update(id=self.type['id'])]:
            snapshot=deepcopy(self.snapshot);edit(snapshot)
            with self.assertRaises(ValueError):loading.assess(snapshot,planning_basis=self.basis)

    def test_incoherent_means_and_missing_or_refused_admission_are_rejected(self):
        edits=[
            lambda c:c['representative'].update(cg=12),
            lambda c:c['empty_weight_lb'].update(count=1),
            lambda c:c['empty_moment_lb_in'].update(mean=14001),
            lambda c:c.update(empirical_sample_count=1),
            lambda c:c.update(fingerprint=None),
            lambda c:c.update(paired_sample_covariance=None),
            lambda c:c['record_admissions'][0].update(accepted=False),
            lambda c:c['source_admissions'][0].update(identity=None),
            lambda c:c['contributors']['empty'].append(deepcopy(c['contributors']['empty'][0])),
            lambda c:c.update(record_admissions=[]),
        ]
        for edit in edits:
            cohort=deepcopy(self.cohort);edit(cohort)
            with self.subTest(edit=edit),self.assertRaises(ValueError):basis_module.PlanningBasis(cohort)
        with self.assertRaises(ValueError):loading.assess(self.snapshot,planning_basis=dict(self.cohort))

    def reference(self,basis='manual-assumption',condition=True):
        row=self.catalog.create('estimate',dict(name='Explicit owned reference',configuration_id=self.config['id'],
            configuration_revision=self.config['revision'],basis=basis,datum_id='owned-datum',
            empty_weight_convention='basic-empty-includes-unusable',
            empty_weight_lb=900 if condition else None,
            empty_position=dict(kind='arm',arm_in=8) if condition else None,
            source_ids=[] if basis=='manual-assumption' else [self.source['id']]))
        row=self.review(row);self.refresh();return row

    def test_explicit_manual_reference_is_not_reported_as_empirical_mean(self):
        reference=self.reference()
        chosen=basis_module.PlanningBasis(self.cohort,reference_id=reference['id'],reference_revision=reference['revision'])
        result=loading.assess(self.snapshot,planning_basis=chosen)
        self.assertEqual(result['status'],'within-supplied-limits')
        self.assertEqual(result['data_basis'],'manual-assumption')
        self.assertEqual(result['kernel_input']['empty'],dict(weight=900,moment=7200))
        self.assertEqual(result['estimate_basis']['empirical_sample_count'],0)
        self.assertEqual(result['estimate_basis']['reference']['id'],reference['id'])
        self.assertEqual(loading.assess(self.snapshot,planning_basis=self.basis)['kernel_input']['empty']['weight'],1100)
        for kwargs in [dict(reference_id=reference['id']),dict(reference_revision=reference['revision']),
                       dict(reference_id=reference['id'],reference_revision=reference['revision']+1),
                       dict(reference_id=self.source['id'],reference_revision=1)]:
            with self.assertRaises(ValueError):basis_module.PlanningBasis(self.cohort,**kwargs)

    def test_published_reference_preserves_retained_source_and_basis_label(self):
        reference=self.reference('published-typical')
        chosen=basis_module.PlanningBasis(self.cohort,reference_id=reference['id'],reference_revision=reference['revision'])
        result=loading.assess(self.snapshot,planning_basis=chosen)
        self.assertEqual(result['status'],'within-supplied-limits');self.assertEqual(result['data_basis'],'published-typical')
        self.assertEqual(result['estimate_basis']['reference']['source_ids'],[self.source['id']])

    def test_absent_mean_does_not_silently_choose_available_reference(self):
        reference=self.reference()
        for observation in [self.observation,self.second]:self.update(observation,state='archived')
        self.refresh()
        self.assertEqual(self.cohort['status'],'references-available')
        result=loading.assess(self.snapshot,planning_basis=self.basis)
        self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['calculation'])
        self.assertIn('admitted-compatible-cohort-mean',result['missing'])
        chosen=basis_module.PlanningBasis(self.cohort,reference_id=reference['id'],reference_revision=reference['revision'])
        self.assertEqual(loading.assess(self.snapshot,planning_basis=chosen)['status'],'within-supplied-limits')

    def test_selected_reference_without_empty_condition_stays_insufficient(self):
        reference=self.reference(condition=False)
        chosen=basis_module.PlanningBasis(self.cohort,reference_id=reference['id'],reference_revision=reference['revision'])
        result=loading.assess(self.snapshot,planning_basis=chosen)
        self.assertEqual(result['status'],'insufficient-data');self.assertIsNone(result['calculation'])
        self.assertIn('selected-reference-empty-condition',result['missing'])

    def test_library_work_exhaustion_cannot_turn_into_an_estimated_loading(self):
        cohort=self.derive(limits=base.service.ReadLimits(original_bytes=1))
        self.assertEqual(cohort['status'],'indeterminate')
        result=loading.assess(self.snapshot,planning_basis=basis_module.PlanningBasis(cohort))
        self.assertEqual(result['status'],'indeterminate');self.assertIsNone(result['calculation'])
        self.assertIsNone(result['estimate_basis']['condition'])
        searched=fuel_search.search_fuel(self.snapshot,planning_basis=basis_module.PlanningBasis(cohort))
        self.assertEqual(searched['status'],'indeterminate');self.assertIsNone(searched['witness'])


if __name__=='__main__':unittest.main(verbosity=2)
