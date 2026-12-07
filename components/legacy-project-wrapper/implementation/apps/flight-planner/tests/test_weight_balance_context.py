"""One real bounded Store snapshot for loading context and source-admitted basis."""
from contextlib import contextmanager
from copy import copy
import importlib
from pathlib import Path
import socket
import sqlite3
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_basis as fixture
import test_weight_balance_loading as actual
base=fixture.base
context=importlib.import_module(base.PACKAGE+'.weight_balance_context')


class TrackedStore:
    def __init__(self,store):
        self.store=store;self.calls=[];self.traces=[];self.cleanup=[]
    def __getattr__(self,key):return getattr(self.store,key)
    @contextmanager
    def connection(self):
        self.calls.append('connection')
        with self.store.connection() as connection:
            before=connection.getlimit(sqlite3.SQLITE_LIMIT_LENGTH)
            connection.set_trace_callback(self.traces.append)
            try:yield connection
            finally:
                # This succeeds only after any interrupting progress callback
                # was removed, and observes the restored per-connection limit.
                self.cleanup.append((before,connection.getlimit(sqlite3.SQLITE_LIMIT_LENGTH),
                                     connection.execute('SELECT 1').fetchone()[0]))


class LoadingContextTests(unittest.TestCase):
    setUp=fixture.PlanningBasisTests.setUp
    review=fixture.PlanningBasisTests.review
    update=fixture.PlanningBasisTests.update
    derive=fixture.PlanningBasisTests.derive
    refresh=fixture.PlanningBasisTests.refresh
    reference=fixture.PlanningBasisTests.reference

    def capture(self,**kwargs):
        with patch.object(socket,'create_connection',side_effect=AssertionError('Forbidden network')), \
             patch.object(socket,'getaddrinfo',side_effect=AssertionError('Forbidden DNS')):
            return context.capture_library_loading(self.store,self.catalog,self.mission['id'],self.mission['revision'],
                **dict(dict(basis_mode='empirical-mean'),**kwargs))

    def tracked(self):
        store=TrackedStore(self.store);catalog=base.storage.Catalog(store.connection,base.models.validate_record)
        store.calls.clear();store.traces.clear();store.cleanup.clear()
        return store,catalog

    def test_fresh_empirical_capture_drives_full_estimated_loading(self):
        captured=self.capture(configuration_expected_revision=self.config['revision'])
        self.assertEqual(captured['status'],'captured');self.assertEqual(captured['missing'],[])
        self.assertEqual(captured['snapshot'],self.snapshot)
        self.assertEqual(captured['snapshot']['catalog_revision'],captured['cohort']['catalog_revision'])
        self.assertEqual(captured['cohort']['empirical_sample_count'],2)
        result=fixture.fuel_search.search_fuel(captured['snapshot'],planning_basis=captured['planning_basis'])
        self.assertEqual(result['status'],'witness-found')
        self.assertEqual(result['witness']['assessment']['kernel_input']['empty'],dict(weight=1100,moment=14000))
        self.assertEqual(result['flight_eligibility'],'ineligible-estimated-condition')

    def test_exactly_one_query_only_connection_and_no_catalog_writes(self):
        store,catalog=self.tracked()
        captured=context.capture_library_loading(store,catalog,self.mission['id'],self.mission['revision'],basis_mode='empirical-mean')
        self.assertEqual(captured['status'],'captured');self.assertEqual(store.calls,['connection'])
        self.assertEqual(sum(sql.strip().upper()=='BEGIN' for sql in store.traces),1)
        self.assertTrue(any('QUERY_ONLY=ON' in sql.upper() for sql in store.traces))
        self.assertFalse(any(sql.lstrip().split()[0].upper() in {'INSERT','UPDATE','DELETE','CREATE','ALTER','DROP','REPLACE'} for sql in store.traces))
        self.assertTrue(all(before==after and probe==1 for before,after,probe in store.cleanup))

    def test_wal_commit_cannot_mix_new_observation_with_old_mission_generation(self):
        before=self.capture();read=self.catalog._cohort_snapshot;changed=False
        def concurrent(reader,key,**kwargs):
            nonlocal changed
            if not changed:
                changed=True
                self.observation=self.review(self.update(self.observation,empty_weight_lb=1300))
                self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],name='Later owned mission'),
                    expected_revision=self.mission['revision'])
            return read(reader,key,**kwargs)
        with patch.object(self.catalog,'_cohort_snapshot',side_effect=concurrent):
            during=self.capture()
        self.assertTrue(changed);self.assertEqual(during,before)
        after=self.capture()
        self.assertNotEqual(after['snapshot']['catalog_revision'],before['snapshot']['catalog_revision'])
        self.assertEqual(after['cohort']['representative']['weight'],1250)
        self.assertEqual(after['snapshot']['mission']['revision'],self.mission['revision'])

    def test_same_catalog_generation_does_not_reuse_stale_document_admission(self):
        before=self.capture()
        with self.store.connection() as writer:
            writer.execute("UPDATE passages SET text=text||' changed' WHERE document_id=?",(self.document,))
        after=self.capture()
        self.assertEqual(after['snapshot']['catalog_revision'],before['snapshot']['catalog_revision'])
        self.assertNotEqual(after['cohort']['fingerprint'],before['cohort']['fingerprint'])
        self.assertEqual(after['cohort']['empirical_sample_count'],1)
        self.assertEqual(after['cohort']['representative']['weight'],1200)

    def test_explicit_reference_is_captured_and_never_silently_replaced(self):
        reference=self.reference('published-typical')
        captured=self.capture(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision'])
        self.assertEqual(captured['status'],'captured')
        checked=fixture.loading.assess(captured['snapshot'],planning_basis=captured['planning_basis'])
        self.assertEqual(checked['data_basis'],'published-typical');self.assertEqual(checked['kernel_input']['empty']['weight'],900)
        self.path.write_bytes(b'changed source')
        refused=self.capture(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision'])
        self.assertEqual(refused['status'],'insufficient-data');self.assertIsNone(refused['planning_basis'])
        self.assertEqual(refused['missing'],['selected-reference-not-admitted-or-independent'])
        self.assertEqual(refused['cohort']['empirical_sample_count'],1)

    def test_late_source_exhaustion_has_no_basis_or_partial_mean(self):
        reference=self.reference()
        for options in [dict(),dict(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision'])]:
            captured=self.capture(limits=context.ReadLimits(original_bytes=1),**options)
            self.assertEqual(captured['status'],'indeterminate');self.assertIsNone(captured['planning_basis'])
            self.assertIsNotNone(captured['snapshot'])
            self.assertEqual(captured['cohort']['catalog_revision'],captured['snapshot']['catalog_revision'])
            self.assertEqual(captured['cohort']['empirical_sample_count'],0)
            self.assertIsNone(captured['cohort']['representative']);self.assertIsNone(captured['cohort']['fingerprint'])

    def test_rows_are_cumulative_across_loading_and_cohort_reads(self):
        captured=self.capture(limits=context.ReadLimits(rows=4))
        self.assertEqual(captured['status'],'indeterminate');self.assertIsNotNone(captured['snapshot'])
        self.assertIsNone(captured['planning_basis']);self.assertEqual(captured['cohort']['empirical_sample_count'],0)
        with self.assertRaises(base.storage.CatalogUnavailable):self.capture(limits=context.ReadLimits(rows=3))

    def test_early_limits_refuse_without_inventing_context_and_restore_sqlite_state(self):
        for limits in [context.ReadLimits(vm_steps=1),context.ReadLimits(value_bytes=100)]:
            store,catalog=self.tracked()
            with self.assertRaises(base.storage.CatalogUnavailable):
                context.capture_library_loading(store,catalog,self.mission['id'],self.mission['revision'],
                    basis_mode='empirical-mean',limits=limits)
            self.assertEqual(store.calls,['connection'])
            self.assertEqual(len(store.cleanup),1)
            self.assertTrue(all(before==after and probe==1 for before,after,probe in store.cleanup))

    def test_stale_mission_configuration_rate_and_reference_selections_conflict(self):
        with self.assertRaises(base.storage.RecordConflict):
            context.capture_library_loading(self.store,self.catalog,self.mission['id'],self.mission['revision']+1)
        with self.assertRaises(base.storage.RecordConflict):
            self.capture(configuration_expected_revision=self.config['revision']+1)
        with self.assertRaises(base.storage.RecordConflict):
            self.capture(rate_record_id=self.config['id'],rate_expected_revision=self.config['revision']+1)
        reference=self.reference()
        with self.assertRaises(base.storage.RecordConflict):
            self.capture(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision']+1)

    def test_linked_rate_is_explicitly_bound_in_same_loading_snapshot(self):
        self.config=self.update(self.config,fuel_burn_gph=10,fuel_burn_phase='cruise',
            fuel_burn_conditions='Owned cruise conditions')
        captured=self.capture(basis_mode='actual-tail',rate_record_id=self.config['id'],rate_expected_revision=self.config['revision'])
        self.assertEqual(captured['status'],'captured');self.assertIsNone(captured['planning_basis'])
        self.assertEqual(captured['snapshot']['rate_record'],captured['snapshot']['context']['configuration'])

    def test_actual_tail_capture_matches_existing_snapshot_and_does_not_derive_mean(self):
        case=actual.LoadingTests();case.setUp();self.addCleanup(case.doCleanups)
        with patch.object(context.cohorts,'derive_cohort',side_effect=AssertionError('Forbidden estimate fallback')):
            captured=context.capture_library_loading(case.store,case.catalog,case.mission['id'],case.mission['revision'])
        self.assertEqual(captured['status'],'captured');self.assertEqual(captured['snapshot'],case.snapshot())
        self.assertIsNone(captured['cohort']);self.assertIsNone(captured['planning_basis'])
        self.assertEqual(actual.loading.assess(captured['snapshot'])['status'],'within-supplied-limits')
        with self.assertRaises(base.storage.InvalidRecord):
            context.capture_library_loading(case.store,case.catalog,case.mission['id'],case.mission['revision'],basis_mode='empirical-mean')

    def test_estimated_capture_rejects_flight_and_missing_configuration(self):
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],calculation_mode='flight'),
            expected_revision=self.mission['revision'])
        with self.assertRaises(base.storage.InvalidRecord):self.capture()
        self.mission=self.catalog.update(self.mission['id'],dict(self.mission['data'],calculation_mode='planning',
            configuration_id=None,type_id=self.type['id']),expected_revision=self.mission['revision'])
        with self.assertRaises(base.storage.InvalidRecord):self.capture()
        with self.assertRaises(base.storage.InvalidRecord):self.capture(basis_mode='actual-tail',configuration_expected_revision=1)

    def test_invalid_arguments_are_refused_before_connection_acquisition(self):
        store,catalog=self.tracked()
        invalid=[dict(basis_mode='unknown'),dict(basis_mode=[]),dict(configuration_expected_revision=True),
            dict(reference_id=self.source['id']),dict(basis_mode='reference'),dict(rate_record_id=self.config['id']),
            dict(rate_expected_revision=1),dict(limits={}),dict(fuel_phase=[]),dict(fuel_phase='unknown'),
            dict(fuel_conditions=' '),dict(fuel_conditions=' x'),dict(fuel_conditions='x\ny'),dict(fuel_conditions='x'*257)]
        for options in invalid:
            with self.subTest(options=options),self.assertRaises(base.storage.InvalidRecord):
                context.capture_library_loading(store,catalog,self.mission['id'],self.mission['revision'],**options)
        for key,rev in [('invalid',1),(self.mission['id'],False)]:
            with self.assertRaises(base.storage.InvalidRecord):context.capture_library_loading(store,catalog,key,rev)
        self.assertEqual(store.calls,[])
        with self.assertRaises(TypeError):
            context.capture_library_loading(store,catalog,self.mission['id'],self.mission['revision'],cohort=self.cohort)
        self.assertEqual(store.calls,[])

    def test_reference_identity_kind_and_configuration_cannot_cross_the_selected_context(self):
        with self.assertRaises(base.storage.InvalidRecord):
            self.capture(basis_mode='reference',reference_id=self.source['id'],reference_expected_revision=self.source['revision'])
        with self.assertRaises(base.storage.MissingRecord):
            self.capture(basis_mode='reference',reference_id='wb_'+'f'*32,reference_expected_revision=1)
        foreign=self.catalog.create('configuration',dict(type_id=self.type['id'],name='Other owned configuration'))
        reference=self.catalog.create('estimate',dict(name='Other owned reference',configuration_id=foreign['id'],
            configuration_revision=foreign['revision'],basis='manual-assumption'))
        with self.assertRaises(base.storage.InvalidRecord):
            self.capture(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision'])
        reference=self.reference()
        self.config=self.update(self.config,name='Changed owned configuration')
        with self.assertRaises(base.storage.RecordConflict):
            self.capture(basis_mode='reference',reference_id=reference['id'],reference_expected_revision=reference['revision'])

    def test_store_catalog_mismatch_is_refused_before_acquisition(self):
        catalog=copy(self.catalog);catalog.connect=lambda:(_ for _ in ()).throw(AssertionError('Forbidden connection'))
        with self.assertRaises(base.storage.InvalidRecord):
            context.capture_library_loading(self.store,catalog,self.mission['id'],self.mission['revision'])


if __name__=='__main__':unittest.main(verbosity=2)
