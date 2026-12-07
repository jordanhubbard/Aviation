"""Actual selected maintenance routes/models/admission in owned SQLite only.
No normal application factory, existing account/store, listener or provider access.
Templates use actual source and a declared minimal base; full-base/browser/factory
qualification remains separate. Temporary import bindings restore caller modules.
"""
import ast
from datetime import date, datetime
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
from flask import render_template, send_file
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import Column, ForeignKey, Integer, Table, event, text
from sqlalchemy.exc import IntegrityError

APP = Path(__file__).resolve().parents[1]

def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value

source = module('owned_maintenance_existing_source', APP / 'tests/bounded_forms_source.py')
if source.legacy.APP.resolve() != APP.resolve():
    raise RuntimeError('Maintenance source fixture refuses a different application root')


def normalized(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, float) and not math.isfinite(value):
        return {'storedNonfinite': str(value)}
    if isinstance(value, dict):
        return {key: normalized(item) for key, item in value.items()}
    if isinstance(value, (tuple, list)):
        return [normalized(item) for item in value]
    return value


class Fixture(source.Fixture):
    def __init__(self):
        super().__init__()
        self.unexpected_effects = []
        self._closed = False
        try:
            self._prepare()
        except BaseException:
            self.close()
            raise

    def _prepare(self):
        def refuse_effect(*args, **kwargs):
            self.unexpected_effects.append('normal-factory-or-provider')
            raise AssertionError('Maintenance fixture attempted a normal factory/provider effect')
        app = ModuleType('app')
        app.__path__ = [str(APP / 'app')]
        app.db = self.db
        app.create_app = refuse_effect
        models = ModuleType('app.models')
        models.__dict__.update(vars(self.models))
        self.bindings = {'app': app, 'app.models': models, 'app.form_admission': source.policy}
        with patch.dict(sys.modules, self.bindings):
            self.management = module('owned_maintenance_management_' + str(id(self)), APP / 'app/maintenance_management.py')
        self.bindings['app.maintenance_management'] = self.management
        self.scope.update(render_template=render_template, send_file=send_file, __file__=str(APP / 'app/routes/admin.py'))
        self.models.Aircraft.image_url.fget.__globals__['ensure_aircraft_image'] = refuse_effect
        names = {'admin_required', 'maintenance_records', 'maintenance_types', 'maintenance_add', 'maintenance_edit', 'maintenance_delete', '_audit_response', 'audit_openapi'}
        nodes = [n for n in ast.parse((APP / 'app/routes/admin.py').read_text()).body if isinstance(n, ast.FunctionDef) and n.name in names or isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'admin_bp' for t in n.targets)]
        exec(compile(ast.Module(body=nodes, type_ignores=[]), '<actual-maintenance-admin-routes>', 'exec'), self.scope)
        self.app.root_path = str(APP / 'app')
        self.app.jinja_loader = ChoiceLoader([DictLoader({'base.html': '<!doctype html><html><head><title>{% block title %}{% endblock %}</title></head><body>{% block content %}{% endblock %}</body></html>'}), FileSystemLoader(str(APP / 'app/templates'))])
        self.app.register_blueprint(self.scope['admin_bp'], url_prefix='/admin')
        for endpoint, path in [('main.index', '/'), ('admin.dashboard', '/admin/dashboard'), ('admin.users', '/admin/users'), ('admin.aircraft', '/admin/aircraft'), ('admin.schedule', '/admin/schedule'), ('admin.settings', '/admin/settings'), ('static', '/static/<path:filename>')]:
            self.app.add_url_rule(path, endpoint=endpoint, build_only=True)
        for ident in [1, 2]:
            self.db.session.add(self.models.MaintenanceType(id=ident, name='Owned type ' + str(ident), description='Synthetic only', created_by_id=3))
            self.db.session.add(self.models.EquipmentStatus(id=ident, aircraft_id=ident, equipment_type='radio', equipment_name='Owned equipment ' + str(ident)))
        self.db.session.commit()
        self.login(3)

    def open(self, path, **kwargs):
        with patch.dict(sys.modules, self.bindings), self.app.app_context():
            return self.client.open(path, **kwargs)

    def get(self, path):
        if not hasattr(self, 'bindings'):
            return super().get(path)
        return self.open(path, method='GET')

    def post_record(self, kind='create', identifier=1, *, csrf=True, raw=None, content_type='application/x-www-form-urlencoded', environ_overrides=None, **changes):
        path = '/api/v2/forms/admin/maintenance-records' + ('' if kind == 'create' else '/' + str(identifier) + '/' + kind)
        values = dict(aircraft_id='1', maintenance_type_id='1', performed_at='2024-02-29', hobbs_hours='12.5', notes='Owned record\r\nDraft', status='completed') if kind != 'delete' else dict(confirm='delete')
        values.update(changes)
        headers = {}
        if csrf:
            headers['X-CSRFToken'] = self.get('/fixture-token').get_data(as_text=True) if csrf is True else csrf
        return self.open(path, method='POST', data=urlencode(values) if raw is None else raw, content_type=content_type, headers=headers, environ_overrides=environ_overrides or {})

    def seed(self, **changes):
        values = dict(aircraft_id=1, maintenance_type_id=1, performed_at=datetime(2020, 2, 29, 15, 45, 30), performed_by_id=1, hobbs_hours=14.5, notes='Stored notes', status='completed', tach_hours=90.5, labor_hours=2.25, cost=42.5, parts_replaced=['owned-part'], next_due_date=datetime(2027, 1, 1), next_due_hours=88.5)
        values.update(changes)
        row = self.models.MaintenanceRecord(**values)
        self.db.session.add(row)
        self.db.session.commit()
        if 'status' in changes and changes['status'] is None:
            # INSERT defaults replace None; an imported NULL needs an explicit write.
            self.db.session.execute(self.models.MaintenanceRecord.__table__.update().where(self.models.MaintenanceRecord.id == row.id).values(status=None))
            self.db.session.commit()
        self.db.session.refresh(row)
        return row.id

    def snapshot(self):
        self.db.session.expire_all()
        result = {}
        for table in self.db.metadata.sorted_tables:
            query = table.select()
            if list(table.primary_key.columns):
                query = query.order_by(*table.primary_key.columns)
            rows = []
            for row in self.db.session.execute(query).mappings():
                record = {}
                for key, value in row.items():
                    if value is not None and any(marker in key.lower() for marker in ['password', 'secret', 'token', 'api_key']):
                        record[key] = {'sha256': hashlib.sha256(str(value).encode()).hexdigest()}
                    else:
                        record[key] = normalized(value)
                rows.append(record)
            result[table.name] = rows
        return result

    def records(self):
        return self.snapshot()['maintenance_record']

    def close(self):
        if self._closed:
            return
        try:
            super().close()
        finally:
            self._closed = True
        if self.unexpected_effects:
            raise AssertionError('Maintenance fixture observed forbidden effects: ' + repr(self.unexpected_effects))


class MaintenanceRecords(unittest.TestCase):
    def fixture(self):
        f = Fixture()
        self.addCleanup(f.close)
        return f

    def refused(self, f, code, **kwargs):
        before = f.snapshot()
        response = f.post_record(**kwargs)
        self.assertEqual(response.status_code, code, response.get_data(as_text=True)[:500])
        self.assertEqual(f.snapshot(), before)
        return response

    def unrelated(self, before, after):
        self.assertEqual({k: v for k, v in before.items() if k != 'maintenance_record'}, {k: v for k, v in after.items() if k != 'maintenance_record'})

    def test_fixture_setup_failure_closes_its_owned_context_and_engine(self):
        closed = []; original = source.Fixture.close
        def observed_close(f):
            original(f); closed.append(f)
        with patch.object(Fixture, '_prepare', side_effect=RuntimeError('owned-setup-failure')), patch.object(source.Fixture, 'close', observed_close):
            with self.assertRaisesRegex(RuntimeError, 'owned-setup-failure'): Fixture()
        self.assertEqual(len(closed), 1); self.assertTrue(closed[0]._closed)

    def test_forbidden_factory_attempt_cannot_hide_behind_an_unconfirmed_response(self):
        f = Fixture()
        try:
            before = f.snapshot()
            with patch.object(f.management, '_fields', side_effect=f.bindings['app'].create_app): response = f.post_record()
            self.assertEqual(response.status_code, 503); self.assertEqual(f.snapshot(), before)
            with self.assertRaisesRegex(AssertionError, 'forbidden effects'): f.close()
            self.assertTrue(f._closed)
        finally:
            if not f._closed: f.close()

    def test_visible_fields_save_only_after_commit_with_current_performer(self):
        f = self.fixture(); before = f.snapshot(); response = f.post_record(status='due', hobbs_hours='0', notes='Café\r\n<owned>')
        self.assertEqual(response.status_code, 201)
        row = f.records()[0]
        self.assertEqual((row['aircraft_id'], row['maintenance_type_id'], row['performed_by_id'], row['status'], row['hobbs_hours'], row['notes']), (1, 1, 3, 'due', 0.0, 'Café\r\n<owned>'))
        self.assertEqual(row['performed_at'], '2024-02-29T00:00:00')
        self.assertEqual(response.get_json(), dict(status='success', outcome='saved', message='Maintenance record change saved. Review the current record list.', next='/admin/maintenance/records'))
        self.assertEqual(response.headers['Cache-Control'], 'no-store'); self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff'); self.assertLessEqual(len(response.data), 8192)
        self.unrelated(before, f.snapshot())

    def test_edit_preserves_every_unowned_column_and_other_table(self):
        f = self.fixture(); ident = f.seed(equipment_id=1); before = f.snapshot(); response = f.post_record('edit', ident, maintenance_type_id='2', performed_at='2023-01-02', hobbs_hours='0', notes='', status='pending')
        self.assertEqual(response.status_code, 201); after = f.snapshot(); self.unrelated(before, after)
        old, new = before['maintenance_record'][0], after['maintenance_record'][0]
        owned = {'maintenance_type_id', 'performed_at', 'hobbs_hours', 'notes', 'status'}
        self.assertEqual({k: v for k, v in old.items() if k not in owned}, {k: v for k, v in new.items() if k not in owned})
        self.assertEqual((new['maintenance_type_id'], new['performed_at'], new['hobbs_hours'], new['notes'], new['status']), (2, '2023-01-02T00:00:00', 0.0, None, 'pending'))

    def test_optional_omission_preserves_all_three_stored_fields(self):
        f = self.fixture(); ident = f.seed(); before = f.snapshot()
        raw = urlencode(dict(aircraft_id='1', maintenance_type_id='1', performed_at='2020-02-29'))
        self.assertEqual(f.post_record('edit', ident, raw=raw).status_code, 201); self.assertEqual(f.snapshot(), before)

    def test_optional_blank_clears_and_zero_stays_a_value(self):
        f = self.fixture(); ident = f.seed()
        self.assertEqual(f.post_record('edit', ident, hobbs_hours='', notes='').status_code, 201)
        self.assertIsNone(f.records()[0]['hobbs_hours']); self.assertIsNone(f.records()[0]['notes'])
        self.assertEqual(f.post_record('edit', ident, hobbs_hours='0', notes='0').status_code, 201)
        self.assertEqual((f.records()[0]['hobbs_hours'], f.records()[0]['notes']), (0.0, '0'))

    def test_create_omitted_optionals_are_null_and_default_completed(self):
        f = self.fixture(); raw = urlencode(dict(aircraft_id='1', maintenance_type_id='1', performed_at='2024-01-01'))
        self.assertEqual(f.post_record(raw=raw).status_code, 201); row = f.records()[0]
        self.assertEqual((row['hobbs_hours'], row['notes'], row['status']), (None, None, 'completed'))

    def test_valid_historical_leap_and_future_calendar_dates(self):
        for value in ['0001-02-03', '1900-01-01', '2024-02-29', '3010-12-31']:
            with self.subTest(date=value):
                f = self.fixture(); self.assertEqual(f.post_record(performed_at=value).status_code, 201); self.assertEqual(f.records()[0]['performed_at'], value + 'T00:00:00')

    def test_unchanged_calendar_date_preserves_stored_time(self):
        f = self.fixture(); ident = f.seed(); self.assertEqual(f.post_record('edit', ident, performed_at='2020-02-29').status_code, 201)
        self.assertEqual(f.records()[0]['performed_at'], '2020-02-29T15:45:30')

    def test_invalid_calendar_inputs_never_write(self):
        f = self.fixture()
        for value in ['', '2023-02-29', '0000-01-01', '2024-2-03', '2024-01-01T12:00', '2024-01-01Z', 'x' * 100]:
            with self.subTest(date=value): self.refused(f, 422, performed_at=value)

    def test_new_nonfinite_negative_overflow_and_underflow_hours_refuse(self):
        f = self.fixture()
        for value in ['NaN', 'inf', '-inf', '1e9999', '1e-9999', '-1', '1000000001', 'bad', '1' * 65]:
            with self.subTest(hours=value): self.refused(f, 422, hobbs_hours=value)

    def test_new_zero_upper_bound_and_small_positive_hours(self):
        for value in ['0', '1000000000', '1e-100']:
            with self.subTest(hours=value):
                f = self.fixture(); self.assertEqual(f.post_record(hobbs_hours=value).status_code, 201); self.assertEqual(f.records()[0]['hobbs_hours'], float(value))

    def test_exact_imported_hour_outlier_is_preserved_without_migration(self):
        for value in [-12.5, 1000000001.0, float('inf')]:
            with self.subTest(hours=str(value)):
                f = self.fixture(); ident = f.seed(hobbs_hours=value); old = f.records()[0]['hobbs_hours']
                self.assertEqual(f.post_record('edit', ident, hobbs_hours=str(value)).status_code, 201); self.assertEqual(f.records()[0]['hobbs_hours'], old)
                body = f.get('/admin/maintenance/edit/' + str(ident)).get_data(as_text=True); self.assertIn('type="text"', body); self.assertIn('imported value', body)

    def test_status_known_and_exact_imported_values_remain_explicit(self):
        f = self.fixture(); self.refused(f, 422, status='unknown')
        for value in ['legacy-status', None]:
            f = self.fixture(); ident = f.seed(status=value)
            self.assertEqual(f.records()[0]['status'], value, 'Imported-status precondition must be real stored state')
            self.assertEqual(f.post_record('edit', ident, status='' if value is None else value).status_code, 201); self.assertEqual(f.records()[0]['status'], value)
            body = f.get('/admin/maintenance/edit/' + str(ident)).get_data(as_text=True); self.assertIn('Stored status:', body); self.assertIn('— unchanged', body)

    def test_field_reference_ids_require_existing_canonical_records(self):
        f = self.fixture()
        for key in ['aircraft_id', 'maintenance_type_id']:
            for value in ['0', '-1', '01', '1.0', '999', '9223372036854775808']:
                with self.subTest(field=key, value=value): self.refused(f, 422, **{key: value})

    def test_url_identity_preserves_full_signed64_bit_decimal(self):
        f = self.fixture(); ident = f.seed(id=9223372036854775807)
        self.assertEqual(f.post_record('edit', str(ident), notes='Full range').status_code, 201); self.assertEqual(f.records()[0]['id'], ident)
        self.assertEqual(f.post_record('delete', str(ident)).status_code, 201); self.assertEqual(f.records(), [])
        self.refused(f, 404, kind='delete', identifier=str(ident))

    def test_noncanonical_or_missing_url_target_is_404(self):
        f = self.fixture(); f.seed()
        for value in ['0', '-1', '01', '1.0', 'x', '999', '9223372036854775808', '9' * 80, '１']:
            with self.subTest(id=value):
                response = self.refused(f, 404, kind='edit', identifier=value); self.assertEqual(response.get_json()['outcome'], 'refused')

    def test_guest_inactive_and_nonadministrator_do_not_mutate(self):
        for actor, expected in [(0, 401), (1, 403), (2, 403)]:
            f = self.fixture(); f.login(actor); self.refused(f, expected)
        f = self.fixture(); f.db.session.get(f.models.User, 3).status = 'inactive'; f.db.session.commit(); self.refused(f, 401)

    def test_missing_and_invalid_csrf_refuse(self):
        f = self.fixture(); self.refused(f, 400, csrf=False); self.refused(f, 400, csrf='owned-invalid')

    def test_unowned_actor_equipment_and_metadata_fields_are_not_admitted(self):
        f = self.fixture()
        for name in ['performed_by_id', 'equipment_id', 'cost', 'tach_hours', 'parts_replaced', 'next_due_hours', 'created_at', 'is_admin']:
            with self.subTest(field=name): self.refused(f, 400, **{name: 'owned-unadmitted'})

    def test_equipment_aircraft_ownership_is_checked_without_reassignment(self):
        f = self.fixture(); ident = f.seed(equipment_id=1)
        self.refused(f, 409, kind='edit', identifier=ident, aircraft_id='2')
        self.assertEqual(f.post_record('edit', ident).status_code, 201); self.assertEqual(f.records()[0]['equipment_id'], 1)

    def test_missing_equipment_reference_refuses_without_silent_clear(self):
        f = self.fixture(); ident = f.seed(equipment_id=999); self.refused(f, 409, kind='edit', identifier=ident)

    def test_incoming_mapped_reference_blocks_deletion_before_orm_delete(self):
        f = self.fixture(); ident = f.seed()
        table = Table('owned_maintenance_reference', f.db.metadata, Column('id', Integer, primary_key=True), Column('record_id', Integer, ForeignKey('maintenance_record.id'), nullable=False))
        table.create(f.db.engine); f.db.session.execute(table.insert().values(id=1, record_id=ident)); f.db.session.commit()
        self.refused(f, 409, kind='delete', identifier=ident)

    def test_deletion_requires_explicit_confirmation(self):
        f = self.fixture(); ident = f.seed()
        for value in ['', 'yes', 'DELETE']: self.refused(f, 422, kind='delete', identifier=ident, confirm=value)
        self.refused(f, 400, kind='delete', identifier=ident, raw='csrf_token=unused')

    def test_confirmed_delete_removes_only_the_selected_record(self):
        f = self.fixture(); first = f.seed(equipment_id=1); second = f.seed(); before = f.snapshot()
        self.assertEqual(f.post_record('delete', first).status_code, 201); after = f.snapshot(); self.unrelated(before, after)
        self.assertEqual(after['maintenance_record'], [row for row in before['maintenance_record'] if row['id'] == second])

    def test_precommit_failures_roll_back_without_echo_or_replay(self):
        for action in ['create', 'edit', 'delete']:
            f = self.fixture(); ident = f.seed() if action != 'create' else 1; before = f.snapshot()
            with patch.object(f.db.session, 'commit', side_effect=RuntimeError('owned-private-commit')):
                response = f.post_record(action, ident)
            self.assertEqual(response.status_code, 503); self.assertEqual(response.get_json()['outcome'], 'unconfirmed'); self.assertNotIn(b'owned-private', response.data); self.assertEqual(f.snapshot(), before)

    def test_postcommit_failure_is_unconfirmed_with_actual_persisted_outcome(self):
        for action in ['create', 'edit', 'delete']:
            f = self.fixture(); ident = f.seed() if action != 'create' else 1; before = f.snapshot(); commit = f.db.session.commit; calls = []
            def committed_then_lost():
                calls.append('commit'); commit(); raise RuntimeError('owned-private-after-commit')
            with patch.object(f.db.session, 'commit', side_effect=committed_then_lost): response = f.post_record(action, ident, **({'notes': 'Committed replacement'} if action == 'edit' else {}))
            self.assertEqual(response.status_code, 503); self.assertEqual(response.get_json()['outcome'], 'unconfirmed'); self.assertNotIn('next', response.get_json()); self.assertNotIn(b'owned-private', response.data); self.assertEqual(calls, ['commit']); after = f.snapshot(); self.unrelated(before, after)
            self.assertEqual(len(after['maintenance_record']), 0 if action == 'delete' else 1)
            if action == 'edit': self.assertEqual(after['maintenance_record'][0]['notes'], 'Committed replacement')

    def test_precommit_flush_integrity_conflict_is_409_after_rollback(self):
        f = self.fixture()
        with patch.object(f.db.session, 'flush', side_effect=IntegrityError('owned-private', {}, Exception('hidden'))): response = self.refused(f, 409)
        self.assertNotIn(b'owned-private', response.data)

    def test_failed_conflict_rollback_does_not_report_confirmed_refusal(self):
        f = self.fixture()
        with patch.object(f.db.session, 'flush', side_effect=IntegrityError('owned-private', {}, Exception('hidden'))), patch.object(f.db.session, 'rollback', side_effect=RuntimeError('owned-rollback')):
            response = f.post_record()
        self.assertEqual(response.status_code, 503); self.assertEqual(response.get_json()['outcome'], 'unconfirmed'); self.assertNotIn(b'owned-', response.data)

    def test_related_lookup_failure_is_fixed_unconfirmed_without_mutation(self):
        f = self.fixture(); before = f.snapshot(); original = f.db.session.get
        def fail_type(model, *args, **kwargs):
            if model is f.models.MaintenanceType: raise RuntimeError('owned-private-reader')
            return original(model, *args, **kwargs)
        with patch.object(f.db.session, 'get', side_effect=fail_type): response = f.post_record()
        self.assertEqual(response.status_code, 503); self.assertNotIn(b'owned-private', response.data); self.assertEqual(f.snapshot(), before)

    def test_exact_utf8_notes_and_control_refusals(self):
        f = self.fixture(); self.assertEqual(f.post_record(notes='é' * 8192).status_code, 201)
        self.refused(f, 413, notes='é' * 8193); self.refused(f, 422, notes='owned\x01control'); self.refused(f, 400, notes='owned\x00control')

    def test_actual_admission_refuses_mime_bytes_duplicates_and_unregistered_fields(self):
        f = self.fixture()
        cases = [(415, dict(raw='owned', content_type='multipart/form-data; boundary=owned')), (413, dict(raw='x' * 65537)), (400, dict(raw='aircraft_id=1&aircraft_id=2')), (400, dict(raw='aircraft_id=%FF')), (400, dict(raw='unknown=1')), (400, dict(raw='aircraft_id=%G0'))]
        for code, values in cases:
            with self.subTest(status=code, values=list(values)): self.refused(f, code, **values)

    def test_early_html_admission_never_runs_database_or_app_context_processors(self):
        f = self.fixture(); calls = []
        @f.app.context_processor
        def forbidden(): raise AssertionError('Early refusal rendered application context')
        def observed(*args): calls.append('query')
        event.listen(f.db.engine, 'before_cursor_execute', observed)
        try:
            response = f.open('/api/v2/forms/admin/maintenance-records', method='POST', data='x' * 65537, content_type='application/x-www-form-urlencoded', headers={'Accept': 'text/html'})
            self.assertEqual(response.status_code, 413); self.assertIn(b'Form could not be submitted', response.data); self.assertEqual(calls, [])
        finally: event.remove(f.db.engine, 'before_cursor_execute', observed)

    def test_public_schema_health_and_options_are_data_free_and_head_bodyless(self):
        f = self.fixture(); f.login(0); calls = []
        def observed(*args): calls.append('query')
        event.listen(f.db.engine, 'before_cursor_execute', observed)
        try:
            self.assertEqual(f.get('/api/v2/forms/health').get_json()['version'], '2.3.0')
            schema = f.get('/api/v2/forms/openapi.json')
            try: self.assertEqual(schema.get_json()['info']['version'], '2.3.0')
            finally: schema.close()
            for path in ['/api/v2/forms/health', '/api/v2/forms/openapi.json']:
                response = f.open(path, method='HEAD')
                try: self.assertEqual(response.data, b'')
                finally: response.close()
            for path in ['/api/v2/forms/admin/maintenance-records', '/api/v2/forms/admin/maintenance-records/1/edit', '/api/v2/forms/admin/maintenance-records/1/delete']:
                response = f.open(path, method='OPTIONS'); self.assertEqual(response.status_code, 200); self.assertIn('POST', response.headers['Allow'])
            self.assertEqual(calls, [])
        finally: event.remove(f.db.engine, 'before_cursor_execute', observed)

    def test_legacy_v1_negative_hour_behavior_remains_separate(self):
        f = self.fixture(); token = f.get('/fixture-token').get_data(as_text=True)
        response = f.open('/admin/maintenance/add', method='POST', data=dict(aircraft_id='1', maintenance_type_id='1', performed_at='2024-02-29', hobbs_hours='-12.5'), headers={'X-CSRFToken': token})
        self.assertEqual(response.status_code, 302); self.assertEqual(f.records()[0]['hobbs_hours'], -12.5)

    def test_real_templates_escape_stored_text_and_render_padded_historical_date(self):
        f = self.fixture(); payload = '</textarea><script>ownedScript()</script>'; ident = f.seed(performed_at=datetime(1, 2, 3, 14, 30), notes=payload, status='legacy-status')
        response = f.get('/admin/maintenance/edit/' + str(ident)); self.assertEqual(response.status_code, 200); body = response.get_data(as_text=True)
        self.assertIn('value="0001-02-03"', body); self.assertIn('&lt;/textarea&gt;&lt;script&gt;', body); self.assertNotIn('<script>ownedScript()', body)
        self.assertIn('/api/v2/forms/admin/maintenance-records/' + str(ident) + '/edit', body); self.assertIn('Stored status: legacy-status', body); self.assertIn('JSON response', body)
        listing = f.get('/admin/maintenance/records').get_data(as_text=True); self.assertNotIn('filterModal', listing); self.assertNotIn('href="#"', listing); self.assertIn('This list is not paginated', listing); self.assertIn('name="confirm"', listing)

if __name__ == '__main__':
    unittest.main(verbosity=2)
