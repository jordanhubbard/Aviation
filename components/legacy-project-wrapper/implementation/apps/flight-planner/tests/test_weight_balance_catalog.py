"""Real owned-SQLite catalog invariants; no aircraft/flight/API acceptance."""
from contextlib import contextmanager
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys
import types
from unittest.mock import patch
import tempfile
import threading
import unittest

FILE = Path(__file__).resolve().parents[1] / 'backend/app/services/aircraft_library/weight_balance_catalog.py'
package=types.ModuleType('owned_wb_storage');package.__path__=[str(FILE.parent)];sys.modules[package.__name__]=package
spec = importlib.util.spec_from_file_location(package.__name__+'.weight_balance_catalog', FILE)
wb = importlib.util.module_from_spec(spec)
spec.loader.exec_module(wb)


class CatalogTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='aviation-owned-wb-')
        self.addCleanup(self.temp.cleanup)
        self.db = Path(self.temp.name) / 'owned.sqlite3'
        self.connections = 0
        self.after_commit_fault = False
        self.before_commit_fault = False
        with self.connection() as connection:
            connection.execute('PRAGMA user_version=1')
            connection.execute('CREATE TABLE documents (id TEXT PRIMARY KEY, value TEXT)')
            connection.execute("INSERT INTO documents VALUES ('preserved','original source')")
        self.catalog = wb.Catalog(self.connection, self.validate)

    @contextmanager
    def connection(self):
        self.connections += 1
        connection = sqlite3.connect(self.db, timeout=5)
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys=ON')
        try:
            with connection:
                yield connection
                if self.before_commit_fault:
                    raise RuntimeError('Owned synthetic precommit failure')
            if self.after_commit_fault:
                raise RuntimeError('Owned synthetic postcommit failure')
        finally:
            connection.close()

    @staticmethod
    def validate(kind, value):
        # The substrate deliberately requires an injected domain validator;
        # these fixtures are not actual W&B domain or flight eligibility data.
        if value.get('reject'):
            raise ValueError('Synthetic domain refusal')
        if kind == 'type' and isinstance(value.get('icao'), str):
            value['icao'] = value['icao'].upper()
        if kind == 'tail' and isinstance(value.get('registration'), str):
            value['registration'] = value['registration'].upper()
        return value

    def graph(self):
        records = {}
        records['type'] = self.catalog.create('type', {'icao': 'TEST'})
        records['configuration'] = self.catalog.create('configuration', {'type_id': records['type']['id'], 'seats': 4})
        records['source'] = self.catalog.create('source', {'label': 'Owned synthetic evidence'})
        records['tail'] = self.catalog.create('tail', {'configuration_id': records['configuration']['id'], 'registration': 'TEST-001', 'gph': None})
        records['empty_record'] = self.catalog.create('empty_record', {'tail_id': records['tail']['id'], 'configuration_id': records['configuration']['id'], 'source_ids': [records['source']['id']], 'empty_weight_lb': 1500})
        records['observation'] = self.catalog.create('observation', {'configuration_id': records['configuration']['id'], 'source_id': records['source']['id'], 'tail_id': records['tail']['id'], 'empty_record_id': records['empty_record']['id']})
        records['estimate'] = self.catalog.create('estimate', {'configuration_id': records['configuration']['id'], 'source_ids': [records['source']['id']], 'mode': 'manual-planning'})
        records['mission'] = self.catalog.create('mission', {'type_id': records['type']['id'], 'configuration_id': records['configuration']['id'], 'tail_id': records['tail']['id'], 'occupants': 3})
        return records

    def snapshot(self):
        with self.connection() as connection:
            return [list(row) for row in connection.execute('SELECT * FROM wb_catalog_records ORDER BY id')], [list(row) for row in connection.execute('SELECT * FROM wb_catalog_edges ORDER BY source_id,target_id')], connection.execute('SELECT generation FROM wb_catalog_schema').fetchone()[0]

    def test_migration_is_idempotent_and_preserves_document_schema_and_rows(self):
        wb.Catalog(self.connection, self.validate)
        with self.connection() as connection:
            self.assertEqual(connection.execute('PRAGMA user_version').fetchone()[0], 1)
            self.assertEqual(tuple(connection.execute('SELECT * FROM documents').fetchone()), ('preserved', 'original source'))
            self.assertEqual(tuple(connection.execute('SELECT * FROM wb_catalog_schema').fetchone()), (1, 2, 0))

    def test_schema_one_migration_keeps_payloads_edges_generation_and_originals(self):
        records=self.graph();before=self.snapshot()
        with self.connection() as connection:
            connection.execute('DROP TABLE wb_catalog_reviews')
            connection.execute('UPDATE wb_catalog_schema SET version=1')
        catalog=wb.Catalog(self.connection,self.validate)
        self.assertEqual(self.snapshot(),before)
        self.assertEqual(catalog.get(records['type']['id']),records['type']|{'catalog_revision':before[2]})
        with self.connection() as connection:
            self.assertEqual(connection.execute('SELECT version FROM wb_catalog_schema').fetchone()[0],2)
            self.assertEqual(connection.execute('SELECT COUNT(*) FROM wb_catalog_reviews').fetchone()[0],0)
            self.assertEqual(connection.execute('PRAGMA user_version').fetchone()[0],1)
            self.assertEqual(tuple(connection.execute('SELECT * FROM documents').fetchone()),('preserved','original source'))

    def test_incomplete_review_table_is_refused_without_repair(self):
        with self.connection() as connection:
            connection.execute('DROP TABLE wb_catalog_reviews')
            connection.execute('CREATE TABLE wb_catalog_reviews(id TEXT,record_id TEXT,record_revision INTEGER,value TEXT,integrity_sha256 TEXT,recorded_at TEXT)')
            before=connection.execute("SELECT sql FROM sqlite_master WHERE name='wb_catalog_reviews'").fetchone()[0]
        with self.assertRaises(wb.CatalogSchemaError):wb.Catalog(self.connection,self.validate)
        with self.connection() as connection:
            self.assertEqual(connection.execute("SELECT sql FROM sqlite_master WHERE name='wb_catalog_reviews'").fetchone()[0],before)
            self.assertEqual(connection.execute('SELECT version FROM wb_catalog_schema').fetchone()[0],2)

    def test_failed_schema_one_upgrade_rolls_back_ddl_and_version(self):
        with self.connection() as connection:
            connection.execute('DROP TABLE wb_catalog_reviews')
            connection.execute('UPDATE wb_catalog_schema SET version=1')
            connection.execute('ALTER TABLE wb_catalog_records RENAME COLUMN updated_at TO wrong_name')
        with self.assertRaises(wb.CatalogSchemaError):wb.Catalog(self.connection,self.validate)
        with self.connection() as connection:
            self.assertIsNone(connection.execute("SELECT name FROM sqlite_master WHERE name='wb_catalog_reviews'").fetchone())
            self.assertEqual(connection.execute('SELECT version FROM wb_catalog_schema').fetchone()[0],1)
            self.assertEqual(connection.execute('PRAGMA user_version').fetchone()[0],1)
            self.assertEqual(tuple(connection.execute('SELECT * FROM documents').fetchone()),('preserved','original source'))

    def test_actual_library_store_connection_preserves_documents_and_originals(self):
        # Actual Store constructor/connection/lease code; unused PDF import is
        # isolated and cannot perform extraction, model or provider acquisition.
        name = 'owned_existing_aircraft_library'
        package, pdf = types.ModuleType(name), types.ModuleType(name + '.pdf')
        package.__path__ = [str(FILE.parent)]
        package.pdf = pdf
        store_spec = importlib.util.spec_from_file_location(name + '.store', FILE.with_name('store.py'))
        store_module = importlib.util.module_from_spec(store_spec)
        with patch.dict(sys.modules, {name: package, name + '.pdf': pdf, name + '.store': store_module}):
            store_spec.loader.exec_module(store_module)
            library = store_module.Store(Path(self.temp.name) / 'actual-library')
            original = library.objects / ('a' * 64 + '.pdf')
            original.write_bytes(b'%PDF-owned-synthetic-original-preserved')
            with library.connection() as connection:
                connection.execute("INSERT INTO documents VALUES (?,?,?,?,?,'stored',NULL,NULL)",
                                   ('doc_owned', 'a' * 64, 'TEST', '{"scope":"type","icao":"TEST"}', '2026-01-01'))
                before = [tuple(row) for row in connection.execute('SELECT * FROM documents')]
            catalog = wb.Catalog(library.connection, self.validate)
            row = catalog.create('source', {'label': 'Owned catalog source'})
            catalog.update(row['id'], {'label': 'Updated'}, expected_revision=1)
            catalog.delete(row['id'], expected_revision=2)
            with library.connection() as connection:
                self.assertEqual([tuple(row) for row in connection.execute('SELECT * FROM documents')], before)
                self.assertEqual(connection.execute('PRAGMA user_version').fetchone()[0], 1)
                self.assertEqual(connection.execute('SELECT generation FROM wb_catalog_schema').fetchone()[0], 3)
            self.assertEqual(original.read_bytes(), b'%PDF-owned-synthetic-original-preserved')

    def test_unknown_feature_version_is_refused_without_repairing_it(self):
        with self.connection() as connection:
            connection.execute('UPDATE wb_catalog_schema SET version=99')
        with self.assertRaises(wb.CatalogSchemaError):
            wb.Catalog(self.connection, self.validate)
        with self.connection() as connection:
            self.assertEqual(connection.execute('SELECT version FROM wb_catalog_schema').fetchone()[0], 99)

    def test_partial_feature_schema_is_not_silently_reinitialized(self):
        with self.connection() as connection:
            connection.execute('DROP TABLE wb_catalog_edges')
        with self.assertRaises(wb.CatalogSchemaError):
            wb.Catalog(self.connection, self.validate)

    def test_crud_all_record_kinds_and_catalog_revision_invalidation(self):
        graph = self.graph()
        self.assertEqual(set(graph), wb.KINDS)
        self.assertEqual(self.snapshot()[-1], 8)
        for kind, row in graph.items():
            with self.subTest(kind=kind):
                fetched = self.catalog.get(row['id'])
                self.assertEqual(fetched['data'], row['data'])
                updated = self.catalog.update(row['id'], {**row['data'], 'notes': 'Edited'}, expected_revision=1)
                self.assertEqual(updated['revision'], 2)
                self.assertEqual(updated['created_at'], row['created_at'])
                self.assertEqual(updated['data']['notes'], 'Edited')
                self.assertEqual(self.catalog.list(kind)['items'][0]['id'], row['id'])
        self.assertEqual(self.snapshot()[-1], 16)
        for kind in ['mission', 'observation', 'estimate', 'empty_record', 'tail', 'source', 'configuration', 'type']:
            self.assertTrue(self.catalog.delete(graph[kind]['id'], expected_revision=2)['deleted'])
            with self.assertRaises(wb.MissingRecord):
                self.catalog.get(graph[kind]['id'])
        self.assertEqual(self.snapshot(), ([], [], 24))

    def test_duplicate_type_and_registration_roll_back_generation_and_rows(self):
        graph = self.graph()
        before = self.snapshot()
        for kind, data in [('type', {'icao': 'test'}), ('tail', {**graph['tail']['data'], 'registration': 'test-001'})]:
            with self.subTest(kind=kind), self.assertRaises(wb.RecordConflict):
                self.catalog.create(kind, data)
            self.assertEqual(self.snapshot(), before)

    def test_stale_update_and_delete_preserve_current_data_and_generation(self):
        row = self.catalog.create('source', {'label': 'original'})
        self.catalog.update(row['id'], {'label': 'winner'}, expected_revision=1)
        before = self.snapshot()
        with self.assertRaises(wb.RecordConflict):
            self.catalog.update(row['id'], {'label': 'stale'}, expected_revision=1)
        with self.assertRaises(wb.RecordConflict):
            self.catalog.delete(row['id'], expected_revision=1)
        self.assertEqual(self.snapshot(), before)

    def test_referenced_deletion_refuses_without_detaching_or_recomputing(self):
        graph = self.graph()
        before = self.snapshot()
        for kind in ['type', 'configuration', 'tail', 'empty_record', 'source']:
            with self.subTest(kind=kind), self.assertRaises(wb.RecordConflict):
                self.catalog.delete(graph[kind]['id'], expected_revision=1)
            self.assertEqual(self.snapshot(), before)

    def test_missing_wrong_kind_and_duplicate_source_references_refuse(self):
        source = self.catalog.create('source', {'label': 'source'})
        before = self.snapshot()
        for data in [{'type_id': 'wb_' + 'f' * 32}, {'type_id': source['id']}, {'type_id': source['id'], 'source_ids': [source['id'], source['id']]}]:
            with self.subTest(data=data), self.assertRaises(wb.InvalidRecord):
                self.catalog.create('configuration', data)
            self.assertEqual(self.snapshot(), before)

    def test_cross_tail_empty_record_and_observation_refuse(self):
        graph = self.graph()
        other = self.catalog.create('tail', {**graph['tail']['data'], 'registration': 'TEST-002'})
        before = self.snapshot()
        with self.assertRaises(wb.InvalidRecord):
            self.catalog.update(other['id'], {**other['data'], 'current_empty_record_id': graph['empty_record']['id']}, expected_revision=1)
        with self.assertRaises(wb.InvalidRecord):
            self.catalog.create('observation', {**graph['observation']['data'], 'tail_id': other['id']})
        self.assertEqual(self.snapshot(), before)

    def test_reparenting_refuses_if_it_would_break_incoming_bindings(self):
        graph = self.graph()
        config = self.catalog.create('configuration', {'type_id': graph['type']['id'], 'seats': 6})
        before = self.snapshot()
        with self.assertRaises(wb.InvalidRecord):
            self.catalog.update(graph['tail']['id'], {**graph['tail']['data'], 'configuration_id': config['id']}, expected_revision=1)
        self.assertEqual(self.snapshot(), before)

    def test_current_empty_record_cannot_be_reassigned_to_another_tail(self):
        graph = self.graph()
        self.catalog.update(graph['tail']['id'], {**graph['tail']['data'], 'current_empty_record_id': graph['empty_record']['id']}, expected_revision=1)
        other = self.catalog.create('tail', {**graph['tail']['data'], 'registration': 'TEST-002'})
        before = self.snapshot()
        with self.assertRaises(wb.InvalidRecord):
            self.catalog.update(graph['empty_record']['id'], {**graph['empty_record']['data'], 'tail_id': other['id']}, expected_revision=1)
        self.assertEqual(self.snapshot(), before)

    def test_empty_optional_gph_and_nested_data_are_preserved_without_aliasing(self):
        data = {'label': 'record', 'gph': None, 'values': [0, -3.5, True, None, {'notes': 'é\nquote"'}]}
        row = self.catalog.create('source', data)
        data['values'][4]['notes'] = 'outside mutation'
        self.assertNotEqual(self.catalog.get(row['id'])['data']['values'][4]['notes'], 'outside mutation')
        self.assertIsNone(self.catalog.get(row['id'])['data']['gph'])

    def test_finite_size_depth_width_and_unicode_admission_precede_acquisition(self):
        deep = {}
        cursor = deep
        for _ in range(18):
            cursor['next'] = {}
            cursor = cursor['next']
        for data in [{'v': float('nan')}, {'v': float('inf')}, {'v': 'x' * 131073}, {'v': ['x'] * 8193}, deep, {'v': '\ud800'}, {'\ud800': 'bad'}]:
            with self.subTest(data_type=type(data)), self.assertRaises(wb.InvalidRecord):
                before = self.connections
                self.catalog.create('source', data)
            self.assertEqual(self.connections, before)
        self.assertEqual(self.snapshot()[-1], 0)

    def test_corrupt_stored_nonfinite_data_is_not_returned_as_a_valid_record(self):
        row = self.catalog.create('source', {'label': 'record'})
        with self.connection() as connection:
            connection.execute('UPDATE wb_catalog_records SET payload=? WHERE id=?', ('{\"value\":NaN}', row['id']))
        with self.assertRaises(wb.CatalogUnavailable):
            self.catalog.get(row['id'])
        with self.assertRaises(wb.CatalogUnavailable):
            self.catalog.list('source')

    def test_bad_input_kind_revision_and_identifier_refuse_before_connection(self):
        for key in ['not-an-id', None]:
            before = self.connections
            with self.assertRaises(wb.InvalidRecord):
                self.catalog.get(key)
            self.assertEqual(before, self.connections)
        for kind in ['unknown', None, []]:
            before = self.connections
            with self.assertRaises(wb.InvalidRecord):
                self.catalog.create(kind, {})
            self.assertEqual(before, self.connections)
        row = self.catalog.create('source', {'label': 'source'})
        for revision in [0, -1, True, '1']:
            before = self.connections
            with self.assertRaises(wb.InvalidRecord):
                self.catalog.delete(row['id'], expected_revision=revision)
            self.assertEqual(before, self.connections)

    def test_validator_is_required_and_its_refusal_cannot_be_bypassed(self):
        with self.assertRaises(wb.InvalidRecord):
            wb.Catalog(self.connection, None)
        before = self.connections
        with self.assertRaises(wb.InvalidRecord):
            self.catalog.create('source', {'reject': True})
        self.assertEqual(before, self.connections)

    def test_two_real_writers_cannot_both_save_the_same_revision(self):
        row = self.catalog.create('source', {'label': 'initial'})
        barrier, outcomes = threading.Barrier(2), []
        def save(label):
            barrier.wait(timeout=5)
            try:
                self.catalog.update(row['id'], {'label': label}, expected_revision=1)
                outcomes.append('saved')
            except wb.RecordConflict:
                outcomes.append('conflict')
        threads = [threading.Thread(target=save, args=(label,)) for label in ['one', 'two']]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=10)
            self.assertFalse(thread.is_alive())
        self.assertEqual(sorted(outcomes), ['conflict', 'saved'])
        self.assertEqual(self.catalog.get(row['id'])['revision'], 2)
        self.assertEqual(self.snapshot()[-1], 2)

    def test_postcommit_failure_is_unconfirmed_even_when_the_row_persisted(self):
        self.after_commit_fault = True
        with self.assertRaises(wb.UnconfirmedWrite):
            self.catalog.create('source', {'label': 'uncertain'})
        self.after_commit_fault = False
        self.assertEqual(len(self.catalog.list('source')['items']), 1)
        self.assertEqual(self.snapshot()[-1], 1)

    def test_precommit_failure_is_unconfirmed_and_owned_transaction_rolls_back(self):
        self.before_commit_fault = True
        with self.assertRaises(wb.UnconfirmedWrite):
            self.catalog.create('source', {'label': 'uncertain'})
        self.before_commit_fault = False
        self.assertEqual(self.snapshot(), ([], [], 0))

    def test_statement_integrity_fault_rolls_back_the_complete_mutation(self):
        with self.connection() as connection:
            connection.execute("CREATE TRIGGER owned_generation_fault BEFORE UPDATE ON wb_catalog_schema BEGIN SELECT RAISE(ABORT,'synthetic storage refusal'); END")
        with self.assertRaises(wb.RecordConflict):
            self.catalog.create('source', {'label': 'not committed'})
        self.assertEqual(self.snapshot(), ([], [], 0))

    def test_pagination_is_bounded_and_keeps_catalog_revision(self):
        for index in range(3):
            self.catalog.create('source', {'label': str(index)})
        first = self.catalog.list('source', limit=2)
        second = self.catalog.list('source', limit=2, offset=first['next_offset'])
        self.assertEqual(len(first['items']) + len(second['items']), 3)
        self.assertIsNone(second['next_offset'])
        self.assertEqual(first['catalog_revision'], second['catalog_revision'])
        for kwargs in [{'limit': 0}, {'limit': True}, {'limit': 101}, {'offset': -1}]:
            with self.subTest(kwargs=kwargs), self.assertRaises(wb.InvalidRecord):
                self.catalog.list('source', **kwargs)


if __name__ == '__main__':
    unittest.main(verbosity=2)
