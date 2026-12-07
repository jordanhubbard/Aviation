"""Actual owned SQLite snapshots and synthetic source-admitted cohort acceptance."""
from contextlib import contextmanager
from copy import deepcopy
import hashlib
import importlib
import json
import math
from pathlib import Path
import socket
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

APP=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(APP.parents[1]/'packages/shared-sdk/python'))
PACKAGE='owned_wb_cohort'
package=types.ModuleType(PACKAGE);package.__path__=[str(APP/'backend/app/services/aircraft_library')]
sys.modules[PACKAGE]=package
with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network during import')):
    models=importlib.import_module(PACKAGE+'.weight_balance_models')
    catalog=importlib.import_module(PACKAGE+'.weight_balance_catalog')
    cohorts=importlib.import_module(PACKAGE+'.weight_balance_cohorts')
from aviation.weight_balance import resolve_empty_condition

REVIEW=dict(reviewer='Owned fixture reviewer',reviewed_at='2026-01-01T00:00:00Z',method='reviewed-transcription',note='Synthetic qualification only')


class CohortTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.path=Path(self.temp.name)/'owned.sqlite'
        with sqlite3.connect(self.path) as c:c.execute('PRAGMA journal_mode=WAL')
        @contextmanager
        def connection():
            c=sqlite3.connect(self.path,timeout=2)
            try:
                with c:yield c
            finally:c.close()
        self.connection=connection
        self.catalog=catalog.Catalog(connection,models.validate_record)
        self.type=self.catalog.create('type',dict(icao='ZZ78'))
        self.config=self.catalog.create('configuration',dict(type_id=self.type['id'],name='Synthetic cohort geometry',
            seat_count=4,datum_id='owned-datum',empty_weight_convention='basic-empty-includes-unusable',state='reviewed',review=REVIEW))
        self.source=self.catalog.create('source',dict(title='Owned synthetic source',source_kind='manual-entry',state='reviewed',review=REVIEW))
        self.calls=[]

    def admit(self,source,row,config):
        self.calls.append((source['id'],row['id']))
        identity=hashlib.sha256(json.dumps([source,row['id'],config['id']],sort_keys=True).encode()).hexdigest()
        return cohorts.SourceAdmission(True,identity,'owned synthetic source admission')

    def observation(self,**updates):
        data=dict(configuration_id=self.config['id'],configuration_revision=self.config['revision'],source_id=self.source['id'],
            sample_class='measured-aircraft',independent_sample_id='owned-airframe-a',datum_id='owned-datum',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1000,
            empty_position=dict(kind='moment',moment_lb_in=10000),observed_on='2026-01-01',state='reviewed',review=REVIEW)
        data.update(updates)
        return self.catalog.create('observation',data)

    def derive(self,**kwargs):
        return cohorts.derive_cohort(self.catalog.cohort_snapshot(self.config['id']),admit_source=self.admit,**kwargs)

    def test_zero_samples_is_not_a_mean_or_zero_rate(self):
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],0)
        self.assertIsNone(result['empty_weight_lb']['mean']);self.assertIsNone(result['representative'])
        self.assertIsNone(result['fuel_burn_gph']['mean']);self.assertTrue(result['planning_only'])

    def test_one_sample_does_not_invent_dispersion(self):
        self.observation();result=self.derive()
        self.assertEqual(result['empirical_sample_count'],1)
        self.assertIsNone(result['empty_weight_lb']['sample_stddev'])
        self.assertIsNone(result['paired_sample_covariance'])
        self.assertEqual(result['representative'],dict(weight=1000,moment=10000,cg=10))

    def test_paired_means_covariance_and_consistent_representative(self):
        self.observation(empty_position=dict(kind='arm',arm_in=0),fuel_burn_gph=9,fuel_burn_phase='cruise')
        self.observation(independent_sample_id='owned-b',empty_weight_lb=2000,empty_position=dict(kind='arm',arm_in=50),fuel_burn_gph=11,fuel_burn_phase='cruise')
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],2)
        self.assertEqual(result['empty_weight_lb']['mean'],1500)
        self.assertEqual(result['empty_moment_lb_in']['mean'],50000)
        self.assertAlmostEqual(result['representative']['cg'],100/3)
        self.assertNotEqual(result['representative']['cg'],25) # Mean arms would break pairing.
        self.assertEqual(result['paired_sample_covariance'],50000000)
        self.assertAlmostEqual(result['empty_weight_lb']['sample_stddev'],math.sqrt(500000))
        self.assertEqual(result['fuel_burn_gph']['mean'],10)

    def test_overlapping_airframe_identities_are_transitively_one_sample(self):
        tail=self.catalog.create('tail',dict(registration='OWN-780',configuration_id=self.config['id'],configuration_revision=1))
        self.observation(tail_id=tail['id'],independent_sample_id='alpha')
        self.observation(tail_id=tail['id'],independent_sample_id='beta',observed_on='2026-01-02',empty_weight_lb=1100)
        latest=self.observation(independent_sample_id='beta',observed_on='2026-01-03',empty_weight_lb=1200)
        result=self.derive()
        self.assertEqual(result['empirical_sample_count'],1);self.assertEqual(result['empty_weight_lb']['mean'],1200)
        self.assertEqual(result['contributors']['empty'][0]['id'],latest['id'])

    def test_conflicting_latest_values_are_visible_and_not_arbitrarily_chosen(self):
        self.observation();self.observation(empty_weight_lb=1100)
        other=self.observation(independent_sample_id='other',empty_weight_lb=1400)
        result=self.derive();self.assertEqual(result['empirical_sample_count'],1)
        self.assertEqual(result['contributors']['empty'][0]['id'],other['id'])
        self.assertEqual(sum(e['reason']=='conflicting-latest-independent-sample' and e['field']=='empty' for e in result['exclusions']),2)

    def test_exact_copied_source_location_counts_once(self):
        data=dict(self.source['data'],source_kind='manufacturer-reference',lineage_id='same-reviewed-sheet')
        first=self.catalog.create('source',data);second=self.catalog.create('source',data)
        self.observation(source_id=first['id'],independent_sample_id='claimed-a')
        self.observation(source_id=second['id'],independent_sample_id='claimed-b')
        self.assertEqual(self.derive()['empirical_sample_count'],1)

    def test_retained_hash_cannot_be_hidden_by_manual_kind_or_changed_lineage(self):
        for kind in ['manual-entry','manufacturer-reference']:
            with self.subTest(kind=kind):
                srcs=[self.catalog.create('source',dict(self.source['data'],source_kind=kind,
                    document_sha256='a'*64,lineage_id=lineage)) for lineage in ['copy-a','copy-b']]
                self.observation(source_id=srcs[0]['id'],independent_sample_id=kind+'-first')
                self.observation(source_id=srcs[1]['id'],independent_sample_id=kind+'-second')
        self.assertEqual(self.derive()['empirical_sample_count'],1)

    def test_reference_copies_join_document_and_lineage_identities_transitively(self):
        for index,(digest,lineage) in enumerate([('a'*64,'first'),('a'*64,'second'),('b'*64,'second')]):
            source=self.catalog.create('source',dict(self.source['data'],source_kind='manufacturer-reference',
                document_sha256=digest,lineage_id=lineage))
            self.observation(source_id=source['id'],sample_class='handbook-example',independent_sample_id='copy-'+str(index))
        result=self.derive()
        self.assertEqual(result['status'],'references-available')
        self.assertEqual(len(result['references']),1)
        self.assertEqual(len(result['references'][0]['aliases']),2)
        self.assertEqual(result['empirical_sample_count'],0)

    def test_handbook_examples_are_one_reference_with_zero_empirical_samples(self):
        src=self.catalog.create('source',dict(self.source['data'],source_kind='manufacturer-reference',lineage_id='same-handbook-example'))
        self.observation(source_id=src['id'],sample_class='handbook-example')
        self.observation(source_id=src['id'],sample_class='handbook-example',independent_sample_id='copy')
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertEqual(result['status'],'references-available');self.assertEqual(len(result['references']),1)
        self.assertEqual(result['references'][0]['basis'],'handbook-example')
        self.assertEqual(len(result['references'][0]['aliases']),1)

    def test_conflicting_reference_copies_need_review(self):
        src=self.catalog.create('source',dict(self.source['data'],source_kind='manufacturer-reference',lineage_id='one-example'))
        self.observation(source_id=src['id'],sample_class='handbook-example')
        self.observation(source_id=src['id'],sample_class='handbook-example',empty_weight_lb=1500)
        result=self.derive();self.assertFalse(result['references'])
        self.assertTrue(any(e['reason']=='conflicting-copied-source-reference' for e in result['exclusions']))

    def test_manual_assumption_is_not_an_empirical_edit(self):
        self.catalog.create('estimate',dict(configuration_id=self.config['id'],configuration_revision=1,name='Owned assumption',
            basis='manual-assumption',datum_id='owned-datum',empty_weight_convention='basic-empty-includes-unusable',
            empty_weight_lb=1234,empty_position=dict(kind='arm',arm_in=-2),state='reviewed',review=REVIEW))
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertEqual(result['references'][0]['condition']['moment'],-2468)
        self.assertFalse(self.calls)

    def test_unknown_or_mismatched_context_never_pools(self):
        for updates in [dict(datum_id=None),dict(datum_id='other'),dict(empty_weight_convention='unknown'),
                        dict(configuration_revision=2),dict(state='candidate'),dict(observed_on=None)]:
            self.observation(**updates)
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertTrue(result['exclusions'])

    def test_gph_uses_separate_count_phase_conditions_and_latest_known_field(self):
        self.observation(fuel_burn_gph=9,fuel_burn_phase='cruise',fuel_burn_conditions='65 percent')
        self.observation(independent_sample_id='b',fuel_burn_gph=18,fuel_burn_phase='climb',fuel_burn_conditions='65 percent')
        self.observation(independent_sample_id='c',fuel_burn_gph=12,fuel_burn_phase='cruise',fuel_burn_conditions='75 percent')
        self.observation(independent_sample_id='d')
        result=self.derive(fuel_conditions='65 percent')
        self.assertEqual(result['empirical_sample_count'],4);self.assertEqual(result['fuel_burn_gph']['count'],1)
        self.assertEqual(result['fuel_burn_gph']['mean'],9)
        self.assertIsNone(result['fuel_burn_gph']['sample_stddev'])
        self.assertIsNone(self.derive()['fuel_burn_gph']['mean'])

    def test_gph_can_be_known_when_empty_pair_is_missing(self):
        self.observation(empty_weight_lb=None,empty_position=None,fuel_burn_gph=8,fuel_burn_phase='cruise')
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertEqual(result['fuel_burn_gph']['mean'],8)

    def test_source_admission_is_mandatory_and_catalog_review_is_not_enough(self):
        self.observation();snapshot=self.catalog.cohort_snapshot(self.config['id'])
        with self.assertRaises(ValueError):cohorts.derive_cohort(snapshot,admit_source=None)
        with self.assertRaises(ValueError):cohorts.derive_cohort(snapshot,admit_source=lambda *args:True)
        result=cohorts.derive_cohort(snapshot,admit_source=lambda *args:cohorts.SourceAdmission(False,None,'revoked source use'))
        self.assertEqual(result['empirical_sample_count'],0)
        self.assertTrue(any('revoked source use' in e['reason'] for e in result['exclusions']))

    def test_external_admission_exhaustion_discards_all_partial_results(self):
        # There is enough catalog/callback-count budget; the *document boundary*
        # exhausts its own work after admitting an earlier empirical sample.
        self.observation(fuel_burn_gph=9,fuel_burn_phase='cruise')
        self.observation(independent_sample_id='second-airframe',empty_weight_lb=2000)
        self.catalog.create('estimate',dict(configuration_id=self.config['id'],configuration_revision=1,
            name='Owned reference',basis='manual-assumption',datum_id='owned-datum',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1234,
            empty_position=dict(kind='arm',arm_in=5),state='reviewed',review=REVIEW))
        snapshot=self.catalog.cohort_snapshot(self.config['id'])
        for exhaust_at in (1,2):
            calls=[]
            def bounded(source,row,config):
                calls.append(row['id'])
                if len(calls)==exhaust_at:
                    return cohorts.SourceAdmission(False,None,'document-byte-budget',exhausted=True)
                return self.admit(source,row,config)
            result=cohorts.derive_cohort(snapshot,admit_source=bounded)
            self.assertEqual(len(calls),exhaust_at)
            self.assertEqual(result['status'],'indeterminate')
            self.assertEqual(result['warnings'],['source-admission-work-exhausted:document-byte-budget'])
            self.assertIsNone(result['representative']);self.assertIsNone(result['fingerprint'])
            self.assertEqual(result['empirical_sample_count'],0)
            self.assertIsNone(result['empty_weight_lb']['mean'])
            self.assertIsNone(result['empty_moment_lb_in']['mean'])
            self.assertIsNone(result['fuel_burn_gph']['mean'])
            self.assertIsNone(result['paired_sample_covariance'])
            self.assertEqual(result['contributors'],dict(empty=[],fuel=[]))
            self.assertEqual(result['references'],[])
            self.assertEqual(result['source_admissions'],[])
            self.assertEqual(result['exclusions'],[])

    def test_exhausted_admission_cannot_claim_acceptance_or_evidence(self):
        for arguments in (
            dict(accepted=True,identity='a'*64,exhausted=True),
            dict(accepted=False,identity='a'*64,exhausted=True),
            dict(accepted=False,identity=None,exhausted=1),
            dict(accepted=False,identity=None,exhausted='true'),
        ):
            with self.subTest(arguments=arguments),self.assertRaises(ValueError):
                cohorts.SourceAdmission(reason='owned budget',**arguments)
        self.assertTrue(cohorts.SourceAdmission(False,None,'owned budget',exhausted=True).exhausted)
        self.assertFalse(cohorts.SourceAdmission(False,None,'ordinary refused source').exhausted)

    def test_source_registration_restriction_precedes_external_admission(self):
        src=self.catalog.create('source',dict(self.source['data'],registrations=['OWN-OTHER']))
        self.observation(source_id=src['id']);result=self.derive()
        self.assertEqual(result['empirical_sample_count'],0);self.assertFalse(self.calls)

    def test_source_revocation_and_catalog_change_invalidate_fingerprint(self):
        self.observation();before=self.derive()
        self.catalog.update(self.source['id'],dict(self.source['data'],state='archived'),expected_revision=1)
        after=self.derive();self.assertEqual(after['empirical_sample_count'],0)
        self.assertNotEqual(before['fingerprint'],after['fingerprint'])
        self.assertGreater(after['catalog_revision'],before['catalog_revision'])

    def test_external_admission_identity_alone_changes_fingerprint(self):
        self.observation();snapshot=self.catalog.cohort_snapshot(self.config['id'])
        a=cohorts.derive_cohort(snapshot,admit_source=lambda *args:cohorts.SourceAdmission(True,'a'*64,'owned'))
        b=cohorts.derive_cohort(snapshot,admit_source=lambda *args:cohorts.SourceAdmission(True,'b'*64,'owned'))
        self.assertNotEqual(a['fingerprint'],b['fingerprint'])

    def test_order_does_not_change_result_identity(self):
        self.observation();self.observation(independent_sample_id='other')
        snapshot=self.catalog.cohort_snapshot(self.config['id']);other=deepcopy(snapshot);other['records'].reverse()
        self.assertEqual(cohorts.derive_cohort(snapshot,admit_source=self.admit),cohorts.derive_cohort(other,admit_source=self.admit))

    def test_configuration_revision_invalidates_old_observations(self):
        self.observation();self.config=self.catalog.update(self.config['id'],dict(self.config['data'],notes='New revision'),expected_revision=1)
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertTrue(any(e['reason']=='configuration-revision-mismatch' for e in result['exclusions']))

    def test_snapshot_budget_is_explicit_and_never_calls_source_admission(self):
        self.observation()
        for bounds in [dict(record_limit=1),dict(byte_limit=1024)]:
            snapshot=self.catalog.cohort_snapshot(self.config['id'],**bounds);self.assertFalse(snapshot['complete'])
            result=cohorts.derive_cohort(snapshot,admit_source=lambda *args:self.fail('Forbidden admission for incomplete snapshot'))
            self.assertEqual(result['status'],'indeterminate');self.assertIsNone(result['representative'])
        for bad in [dict(record_limit=True),dict(byte_limit=1),dict(record_limit=4097)]:
            with self.assertRaises(catalog.InvalidRecord):self.catalog.cohort_snapshot(self.config['id'],**bad)

    def test_snapshot_keeps_one_generation_during_concurrent_wal_commit(self):
        self.observation();original=catalog.Catalog._generation;triggered=False
        def advance(connection):
            nonlocal triggered
            generation=original(connection)
            if not triggered:
                triggered=True
                self.catalog.update(self.source['id'],dict(self.source['data'],state='archived'),expected_revision=1)
            return generation
        with patch.object(catalog.Catalog,'_generation',staticmethod(advance)):
            snapshot=self.catalog.cohort_snapshot(self.config['id'])
        old=next(r for r in snapshot['records'] if r['id']==self.source['id'])
        self.assertEqual(old['revision'],1);self.assertEqual(old['data']['state'],'reviewed')
        self.assertEqual(cohorts.derive_cohort(snapshot,admit_source=self.admit)['empirical_sample_count'],1)
        current=self.catalog.cohort_snapshot(self.config['id'])
        self.assertGreater(current['catalog_revision'],snapshot['catalog_revision'])
        self.assertEqual(cohorts.derive_cohort(current,admit_source=self.admit)['empirical_sample_count'],0)

    def test_duplicate_or_malformed_snapshot_rows_refuse(self):
        self.observation();snapshot=self.catalog.cohort_snapshot(self.config['id'])
        bad=deepcopy(snapshot);bad['records'].append(deepcopy(bad['records'][0]))
        with self.assertRaises(ValueError):cohorts.derive_cohort(bad,admit_source=self.admit)
        bad=deepcopy(snapshot);bad['records'][0]['revision']=True
        with self.assertRaises(ValueError):cohorts.derive_cohort(bad,admit_source=self.admit)
        bad=deepcopy(snapshot);bad['records'][0]['data']['invented']=True
        with self.assertRaises(ValueError):cohorts.derive_cohort(bad,admit_source=self.admit)

    def test_admission_work_budget_yields_indeterminate_not_partial_mean(self):
        observation=self.observation();snapshot=self.catalog.cohort_snapshot(self.config['id'])
        source=next(r for r in snapshot['records'] if r['id']==self.source['id'])
        observed=next(r for r in snapshot['records'] if r['id']==observation['id'])
        sources=[dict(deepcopy(source),id='wb_'+format(10000+i,'032x')) for i in range(64)]
        observations=[]
        for i in range(65):
            row=dict(deepcopy(observed),id='wb_'+format(20000+i,'032x'))
            row['data'].update(source_id=sources[0]['id'],source_ids=[s['id'] for s in sources],independent_sample_id='owned-'+str(i))
            observations.append(row)
        snapshot['records']=[r for r in snapshot['records'] if r['kind'] not in {'source','observation'}]+sources+observations
        result=cohorts.derive_cohort(snapshot,admit_source=self.admit)
        self.assertEqual(len(self.calls),4096);self.assertEqual(result['status'],'indeterminate')
        self.assertIsNone(result['representative']);self.assertEqual(result['empirical_sample_count'],0)

    def test_empty_record_pair_binding_is_checked_before_inclusion(self):
        tail=self.catalog.create('tail',dict(registration='OWN-781',configuration_id=self.config['id'],configuration_revision=1))
        empty=self.catalog.create('empty_record',dict(tail_id=tail['id'],configuration_id=self.config['id'],configuration_revision=1,
            datum_id='owned-datum',empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1000,
            empty_position=dict(kind='arm',arm_in=-2),state='reviewed',review=REVIEW))
        self.observation(tail_id=tail['id'],empty_record_id=empty['id'])
        result=self.derive();self.assertEqual(result['empirical_sample_count'],0)
        self.assertTrue(any(e['reason']=='empty-record-binding-mismatch' for e in result['exclusions']))
        self.observation(tail_id=tail['id'],empty_record_id=empty['id'],empty_position=dict(kind='moment',moment_lb_in=-2000),observed_on='2026-01-02')
        result=self.derive();self.assertEqual(result['empirical_sample_count'],1)
        self.assertEqual(result['representative']['cg'],-2)

    def test_explicit_historical_context_survives_tail_configuration_change(self):
        tail=self.catalog.create('tail',dict(registration='OWN-782',configuration_id=self.config['id'],configuration_revision=1))
        observation=self.observation(tail_id=tail['id'],airframe_context='historical')
        other=self.catalog.create('configuration',dict(self.config['data'],name='Other owned geometry'))
        self.catalog.update(tail['id'],dict(tail['data'],configuration_id=other['id']),expected_revision=1)
        self.assertEqual(self.derive()['empirical_sample_count'],1)
        snapshot=self.catalog.cohort_snapshot(self.config['id'])
        next(r for r in snapshot['records'] if r['id']==observation['id'])['data']['airframe_context']='current'
        result=cohorts.derive_cohort(snapshot,admit_source=self.admit)
        self.assertEqual(result['empirical_sample_count'],0)
        self.assertTrue(any(e['reason']=='tail-current-configuration-mismatch' for e in result['exclusions']))

    def test_gph_conflicts_do_not_fall_back_to_an_older_rate(self):
        self.observation(observed_on='2025-12-31',fuel_burn_gph=8,fuel_burn_phase='cruise')
        self.observation(fuel_burn_gph=9,fuel_burn_phase='cruise')
        self.observation(fuel_burn_gph=11,fuel_burn_phase='cruise')
        result=self.derive();self.assertEqual(result['empirical_sample_count'],1)
        self.assertEqual(result['fuel_burn_gph']['count'],0)
        self.assertTrue(any(e['field']=='fuel' and e['reason']=='conflicting-latest-independent-sample' for e in result['exclusions']))

    def test_admission_callback_cannot_mutate_snapshot_or_derived_values(self):
        self.observation();snapshot=self.catalog.cohort_snapshot(self.config['id']);original=deepcopy(snapshot)
        def mutate(source,row,config):
            row['data']['empty_weight_lb']=99999;config['data']['datum_id']='bad'
            source['data']['state']='archived'
            return cohorts.SourceAdmission(True,'a'*64,'owned test mutation')
        result=cohorts.derive_cohort(snapshot,admit_source=mutate)
        self.assertEqual(result['representative']['weight'],1000);self.assertEqual(snapshot,original)
        self.assertEqual(result['observation_dates']['empty'],dict(first='2026-01-01',last='2026-01-01'))

    def test_empty_normalization_rejects_ambiguous_or_nonfinite_positions(self):
        self.assertEqual(resolve_empty_condition(10,dict(arm=-2)),dict(weight=10,moment=-20,cg=-2))
        self.assertEqual(resolve_empty_condition(10,dict(moment=0)),dict(weight=10,moment=0,cg=0))
        for weight,position in [(True,dict(arm=1)),(0,dict(arm=1)),(1,{}),(1,dict(arm=1,moment=1)),
                                (1,dict(arm=True)),(1,dict(moment='2')),(1e308,dict(arm=10))]:
            with self.assertRaises(ValueError):resolve_empty_condition(weight,position)


if __name__=='__main__':unittest.main(verbosity=2)
