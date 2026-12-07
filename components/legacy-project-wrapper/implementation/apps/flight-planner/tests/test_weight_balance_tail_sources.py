"""Actual-tail evidence: real owned SQLite, receipts, bytes and restrictions."""
import hashlib
import importlib
import json
from pathlib import Path
import socket
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import test_weight_balance_loading as fixture
import test_weight_balance_sources as source_fixture
import test_weight_balance_context as context_fixture
service = importlib.import_module(fixture.PACKAGE + '.weight_balance_tail_sources')


class ActualTailSourceTests(unittest.TestCase):
    review = source_fixture.LibraryCohortTests.review

    def setUp(self):
        fixture.LoadingTests.setUp(self)
        self.document = 'doc_' + 'a' * 32
        self.original = b'%PDF-1.7\\nOwned synthetic actual-tail evidence, not flight data\\n'
        self.sha = hashlib.sha256(self.original).hexdigest()
        self.path = self.store.objects / (self.sha + '.pdf')
        self.path.write_bytes(self.original)
        self.metadata = fixture.library.metadata(dict(icao='Z8LD', title='Owned actual-tail evidence',
            scope='aircraft', tails=['OWN-780'], revision='A', serial_applicability='owned-serial'))
        with self.store.connection() as c:
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                (self.document,self.sha,'Z8LD',json.dumps(self.metadata),fixture.library.now(),
                 json.dumps(dict(page_count=1))))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                (self.document,'Owned synthetic empty and configuration evidence, no real aircraft claim'))
        self.source = self.catalog.create('source', dict(title='Owned actual evidence', source_kind='aircraft-document',
            document_id=self.document, document_sha256=self.sha,
            document_index_identity=self.store.index_identity(self.document), document_revision='A',
            page=1, icao='Z8LD', extraction_method='native-text', registrations=['OWN-780']))
        self.source = self.review(self.source)
        self.config = self.review(self.update(self.config, source_ids=[self.source['id']]))
        self.tail = self.update(self.tail, current_empty_record_id=None,
            configuration_revision=self.config['revision'], serial_number='owned-serial')
        self.empty = self.update(self.empty, configuration_revision=self.config['revision'],
            source_ids=[self.source['id']], measured_on='2026-01-01', equipment_revision='Owned equipment A')
        self.tail = self.update(self.tail, current_empty_record_id=self.empty['id'])
        self.empty = self.review(self.empty)
        self.tail = self.review(self.tail)
        self.mission = self.update(self.mission, calculation_mode='flight',
            occupant_weight_mode='individual', assumed_occupant_weight_lb=None, occupant_weights_lb=[160,200])

    def update(self, row, **values):
        row = self.catalog.get(row['id'])
        return self.catalog.update(row['id'], dict(row['data'], **values), expected_revision=row['revision'])

    def refresh_bindings(self):
        self.tail = self.update(self.tail, current_empty_record_id=None,
            configuration_revision=self.config['revision'])
        self.empty = self.update(self.empty, configuration_revision=self.config['revision'])
        self.tail = self.update(self.tail, current_empty_record_id=self.empty['id'])
        self.empty = self.review(self.empty)
        self.tail = self.review(self.tail)

    def capture(self, **options):
        with (patch.object(socket, 'create_connection', side_effect=AssertionError('Forbidden network')),
              patch.object(socket, 'getaddrinfo', side_effect=AssertionError('Forbidden DNS'))):
            return service.capture_qualified_tail_loading(self.store, self.catalog,
                self.mission['id'], self.mission['revision'], **options)

    def refused(self, result, reason):
        self.assertEqual(result['status'], 'insufficient-data')
        self.assertEqual(result['qualification']['status'], 'refused')
        self.assertIsNone(result['qualification']['fingerprint'])
        self.assertEqual(result['qualification']['sources'], [])
        self.assertTrue(any(reason in item for item in result['qualification']['missing']),
                        result['qualification']['missing'])

    def test_real_tail_evidence_and_numeric_calculation_remain_separate(self):
        result = self.capture()
        self.assertEqual(result['status'], 'captured')
        q = result['qualification']
        self.assertEqual(q['status'], 'admitted')
        self.assertEqual(len(q['records']), 3)
        self.assertEqual(len(q['sources']), 2)
        self.assertEqual(len(q['fingerprint']), 64)
        self.assertFalse(q['flight_approval'])
        self.assertFalse(q['independent_value_verification'])
        numeric = fixture.loading.assess(result['snapshot'])
        self.assertEqual(numeric['status'], 'within-supplied-limits')
        self.assertEqual(numeric['kernel_input']['stations'][0]['weight'], 360)
        self.assertEqual(numeric['flight_eligibility'], 'not-evaluated')
        self.assertEqual(self.capture(), result)

    def test_one_query_only_snapshot_no_writes_and_restored_limits(self):
        tracked = context_fixture.TrackedStore(self.store)
        catalog = fixture.storage.Catalog(tracked.connection, fixture.models.validate_record)
        tracked.calls.clear(); tracked.traces.clear(); tracked.cleanup.clear()
        result = service.capture_qualified_tail_loading(tracked, catalog,
            self.mission['id'], self.mission['revision'])
        self.assertEqual(result['status'], 'captured')
        self.assertEqual(tracked.calls, ['connection'])
        self.assertEqual(sum(sql.strip().upper() == 'BEGIN' for sql in tracked.traces), 1)
        self.assertTrue(any('QUERY_ONLY=ON' in sql.upper() for sql in tracked.traces))
        self.assertFalse(any(sql.lstrip().split()[0].upper() in
            {'INSERT','UPDATE','DELETE','CREATE','ALTER','DROP','REPLACE'} for sql in tracked.traces))
        self.assertTrue(all(before == after and probe == 1 for before,after,probe in tracked.cleanup))

    def test_changed_original_and_same_generation_index_change_rechecked(self):
        before = self.capture()
        self.path.write_bytes(b'changed')
        self.refused(self.capture(), 'source-integrity-or-availability-refused')
        self.path.write_bytes(self.original)
        with self.store.connection() as c:
            c.execute("UPDATE passages SET text=text||' changed' WHERE document_id=?", (self.document,))
        result = self.capture()
        self.assertEqual(result['snapshot']['catalog_revision'], before['snapshot']['catalog_revision'])
        self.refused(result, 'document-or-index-pin-mismatch')

    def test_missing_and_symlink_original_refused(self):
        self.path.unlink()
        self.refused(self.capture(), 'source-integrity-or-availability-refused')
        other = self.path.with_suffix('.other'); other.write_bytes(self.original); self.path.symlink_to(other)
        self.refused(self.capture(), 'source-integrity-or-availability-refused')

    def test_entered_or_stale_receipt_is_not_current_qualification(self):
        self.tail = self.update(self.tail, state='entered', review=None)
        self.refused(self.capture(), 'current-issued-review-required:tail')
        self.tail = self.review(self.tail)
        self.empty = self.update(self.empty, empty_weight_lb=1001)
        self.refused(self.capture(), 'current-issued-review-required:empty_record')

    def test_url_or_review_claim_does_not_replace_aircraft_evidence(self):
        self.source = self.review(self.update(self.source, document_id=None, document_sha256=None,
            document_index_identity=None, source_url='https://owned.example/OWN-780.pdf'))
        self.config = self.review(self.config)
        self.refresh_bindings()
        self.refused(self.capture(), 'retained-document-required')

    def test_generic_handbook_or_tail_in_url_is_not_actual_empty(self):
        metadata = dict(self.metadata, scope='type', tails=[], serial_applicability=None)
        with self.store.connection() as c:
            c.execute('UPDATE documents SET metadata=? WHERE id=?', (json.dumps(metadata), self.document))
        self.source = self.review(self.update(self.source,
            document_index_identity=self.store.index_identity(self.document)))
        self.config = self.review(self.config)
        self.refresh_bindings()
        self.refused(self.capture(), 'aircraft-specific-empty-source-required')

    def test_tail_or_serial_mismatch_cannot_pass(self):
        for updates,reason in [(dict(tails=['OWN-OTHER']), 'source-tail-applicability-mismatch'),
                               (dict(serial_applicability='other'), 'source-serial-applicability-unresolved')]:
            with self.subTest(updates=updates):
                with self.store.connection() as c:
                    c.execute('UPDATE documents SET metadata=? WHERE id=?',
                              (json.dumps(dict(self.metadata, **updates)), self.document))
                self.source = self.review(self.update(self.source,
                    document_index_identity=self.store.index_identity(self.document)))
                self.config = self.review(self.config)
                self.refresh_bindings()
                self.refused(self.capture(), reason)

    def test_missing_measurement_equipment_or_sources_remain_unknown(self):
        for values,reason in [(dict(measured_on=None),'measurement-date'),
                              (dict(equipment_revision=None),'equipment-revision'),
                              (dict(source_ids=[]),'retained-sources-required:empty_record')]:
            with self.subTest(values=values):
                old = self.catalog.get(self.empty['id'])['data']
                self.empty = self.review(self.update(self.empty, **values))
                self.tail = self.review(self.tail)
                self.refused(self.capture(), reason)
                self.empty = self.review(self.catalog.update(self.empty['id'], old,
                    expected_revision=self.empty['revision']))
                self.tail = self.review(self.tail)

    def test_late_budget_exhaustion_discards_all_partial_admission(self):
        result = self.capture(limits=service.ReadLimits(original_bytes=1))
        self.assertEqual(result['status'], 'indeterminate')
        self.assertEqual(result['qualification']['status'], 'indeterminate')
        self.assertEqual(result['qualification']['records'], [])
        self.assertEqual(result['qualification']['sources'], [])
        self.assertIsNone(result['qualification']['fingerprint'])
        self.assertIsNotNone(result['snapshot'])

    def test_early_budget_exhaustion_unavailable_and_stale_request_conflicts(self):
        with self.assertRaises(fixture.storage.CatalogUnavailable):
            self.capture(limits=service.ReadLimits(vm_steps=1))
        with self.assertRaises(fixture.storage.RecordConflict):
            service.capture_qualified_tail_loading(self.store,self.catalog,self.mission['id'],self.mission['revision']+1)

    def test_no_actual_tail_or_current_empty_never_uses_estimates(self):
        self.tail = self.update(self.tail, current_empty_record_id=None)
        self.refused(self.capture(), 'current-tail-empty-record')
        self.mission = self.update(self.mission, tail_id=None, configuration_id=self.config['id'])
        self.refused(self.capture(), 'specific-tail')

    def test_concurrent_commit_cannot_mix_loading_and_evidence_generations(self):
        before = self.capture()
        read = self.catalog._loading_snapshot
        def concurrent(*args, **options):
            value = read(*args, **options)
            self.empty = self.update(self.empty, empty_weight_lb=1001)
            return value
        with patch.object(self.catalog, '_loading_snapshot', side_effect=concurrent):
            during = self.capture()
        self.assertEqual(during, before)
        self.refused(self.capture(), 'current-issued-review-required:empty_record')

    def test_selected_rate_requires_explicit_source_and_current_binding(self):
        self.config = self.review(self.update(self.config, fuel_burn_gph=9,
            fuel_burn_phase='cruise', fuel_burn_conditions='Owned cruise'))
        self.refresh_bindings()
        self.refused(self.capture(rate_record_id=self.config['id'],
            rate_expected_revision=self.config['revision']), 'selected-rate-source-required')
        self.config = self.review(self.update(self.config, fuel_burn_source_id=self.source['id']))
        self.refresh_bindings()
        result = self.capture(rate_record_id=self.config['id'],
            rate_expected_revision=self.config['revision'])
        self.assertEqual(result['status'], 'captured')
        self.assertEqual(result['snapshot']['rate_record']['id'], self.config['id'])
        with self.assertRaises(fixture.storage.RecordConflict):
            self.capture(rate_record_id=self.config['id'],
                rate_expected_revision=self.config['revision']+1)

    def test_missing_physical_geometry_is_not_granted_by_source_admission(self):
        self.config = self.review(self.update(self.config, envelope=[]))
        self.refresh_bindings()
        captured = self.capture()
        self.assertEqual(captured['status'], 'captured')
        numeric = fixture.loading.assess(captured['snapshot'])
        self.assertEqual(numeric['status'], 'insufficient-data')
        self.assertIn('cg-envelope', numeric['missing'])
        self.assertIsNone(numeric['calculation'])

    def test_unknown_extraction_and_damaged_restriction_ledger_refuse(self):
        self.source = self.review(self.update(self.source, extraction_method='unknown'))
        self.config = self.review(self.config)
        self.refresh_bindings()
        self.refused(self.capture(), 'source-page-method-or-restriction-refused')
        self.source = self.review(self.update(self.source, extraction_method='native-text'))
        self.config = self.review(self.config)
        self.refresh_bindings()
        with self.store.connection() as c:
            c.execute('UPDATE documents SET extraction=? WHERE id=?',
                (json.dumps(dict(page_count=1,source_limit_reviews=['source_limit_missing'])),self.document))
        self.refused(self.capture(), 'source-integrity-or-availability-refused')

    def test_failure_restores_limits_and_catalog_mismatch_refuses_before_acquisition(self):
        tracked = context_fixture.TrackedStore(self.store)
        catalog = fixture.storage.Catalog(tracked.connection, fixture.models.validate_record)
        tracked.calls.clear(); tracked.cleanup.clear()
        result = service.capture_qualified_tail_loading(tracked,catalog,self.mission['id'],
            self.mission['revision'],limits=service.ReadLimits(original_bytes=1))
        self.assertEqual(result['status'], 'indeterminate')
        self.assertTrue(all(before == after and probe == 1 for before,after,probe in tracked.cleanup))
        with self.assertRaises(fixture.storage.InvalidRecord):
            service.capture_qualified_tail_loading(tracked,self.catalog,self.mission['id'],self.mission['revision'])

    def test_invalid_options_refused_before_store_acquisition(self):
        tracked = context_fixture.TrackedStore(self.store)
        catalog = fixture.storage.Catalog(tracked.connection, fixture.models.validate_record)
        tracked.calls.clear()
        for options in [dict(limits={}), dict(rate_record_id=self.config['id']),
                        dict(rate_expected_revision=1), dict(rate_record_id='bad',rate_expected_revision=1)]:
            with self.subTest(options=options), self.assertRaises(fixture.storage.InvalidRecord):
                service.capture_qualified_tail_loading(tracked,catalog,self.mission['id'],self.mission['revision'],**options)
        self.assertEqual(tracked.calls, [])


if __name__ == '__main__':
    unittest.main()
