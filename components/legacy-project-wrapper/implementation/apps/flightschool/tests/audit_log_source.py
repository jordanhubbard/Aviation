"""Actual selected routes/model + new in-memory SQLAlchemy DB; never import app."""
import ast
from datetime import datetime, timezone
from functools import wraps
from html.parser import HTMLParser
import json
import hashlib
import os
from pathlib import Path
import re
import sys
from types import SimpleNamespace
import unittest

def trace(phase):
    if os.environ.get('AVIATION_AUDIT_LOG_TRACE') == '1':
        print(json.dumps({'fixturePhase': phase}), file=sys.stderr, flush=True)

trace('imports-start')

from flask import Flask, Blueprint, render_template, flash, redirect, url_for, request, jsonify, make_response, current_app, send_file
from flask_login import LoginManager, current_user, login_required
from flask_sqlalchemy import SQLAlchemy
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import Text, cast, event, func, text
from sqlalchemy.exc import OperationalError, SQLAlchemyError
from sqlalchemy.orm import joinedload, load_only
trace('imports-complete')

APP = Path(os.environ.get('AVIATION_AUDIT_LOG_SOURCE', Path(__file__).resolve().parents[1]))
LABEL = '</script><img src=x onerror="globalThis.injected=true">\'& café \u2028\u2029'


class Fixture:
    def __init__(self):
        self.app = Flask('isolated_audit_fixture', static_folder=None, root_path=str(APP / 'app'))
        self.app.config.update(TESTING=True, SECRET_KEY='isolated-fixture-only',
                               SQLALCHEMY_DATABASE_URI='sqlite:///:memory:')
        self.db = db = SQLAlchemy(self.app)
        class User(db.Model):
            __tablename__ = 'users'
            id = db.Column(db.Integer, primary_key=True)
            first_name = db.Column(db.String(64))
            last_name = db.Column(db.String(64))
            email = db.Column(db.String(120))
            password_hash = db.Column(db.String(128))
            google_calendar_token = db.Column(db.String(500))
            audit_logs = db.relationship('AuditLog', backref='user')
        models = ast.parse((APP / 'app/models.py').read_text())
        model, = [n for n in models.body if isinstance(n, ast.ClassDef) and n.name == 'AuditLog']
        scope = dict(globals(), __name__='_isolated_audit_source', db=db, User=User,
                     admin_bp=Blueprint('admin', __name__))
        exec(compile(ast.Module(body=[model], type_ignores=[]), '<actual-audit-model>', 'exec'), scope)
        self.Model, self.User = scope['AuditLog'], User
        routes = ast.parse((APP / 'app/routes/admin.py').read_text())
        selected = [n for n in routes.body if isinstance(n, ast.FunctionDef) and
                    n.name in {'admin_required', 'audit_logs', '_audit_response', 'audit_log_changes', 'audit_openapi'}]
        exec(compile(ast.Module(body=selected, type_ignores=[]), '<actual-audit-routes>', 'exec'), scope)
        self.app.register_blueprint(scope['admin_bp'], url_prefix='/admin')
        self.app.add_url_rule('/', endpoint='main.index', view_func=lambda: 'Fixture home')
        manager = LoginManager(self.app)
        @manager.request_loader
        def fixture_identity(req):
            role = req.headers.get('X-Audit-Fixture')
            if role not in {'admin', 'member'}:
                return None
            return SimpleNamespace(is_authenticated=True, is_active=True, is_anonymous=False,
                                   is_admin=role == 'admin')
        self.app.jinja_loader = ChoiceLoader([
            DictLoader({'admin/base.html': '<!doctype html><html><body>{% block content %}{% endblock %}</body></html>'}),
            FileSystemLoader(str(APP / 'app/templates'))])
        self.context = self.app.app_context(); self.context.push()
        db.create_all()
        self.statements = []
        self.fail_reads = False
        @event.listens_for(db.engine, 'before_cursor_execute')
        def observe(connection, cursor, statement, parameters, context, executemany):
            if statement.lstrip().upper().startswith('SELECT'):
                self.statements.append((statement, parameters))
                if self.fail_reads:
                    raise OperationalError('synthetic read', {}, Exception('MUST_NOT_PUBLISH'))
        self.client = self.app.test_client()

    def seed(self, count=1, changes=None):
        self.db.session.add(self.User(id=1, first_name=LABEL, last_name='Fixture',
                                     email='private-fixture@example.invalid',
                                     password_hash='UNSELECTED_PASSWORD', google_calendar_token='UNSELECTED_TOKEN'))
        for i in range(1, count + 1):
            self.db.session.add(self.Model(id=i, user_id=1, action='updated', table_name='fixture',
                                          record_id=i, changes={'label': LABEL} if changes is None else changes,
                                          created_at=datetime(2026, 11, 23, 12, 0)))
        self.db.session.commit(); self.statements.clear()

    def get(self, path='/admin/audit-logs', role='admin'):
        # Each client request gets a fresh application context. Keeping the DB
        # setup context as request g would incorrectly retain Flask-Login identity.
        with self.app.app_context():
            return self.client.get(path, headers={'X-Audit-Fixture': role} if role else {})

    def raw_changes(self, value):
        self.db.session.execute(text('UPDATE audit_log SET changes=:value WHERE id=1'), {'value': value})
        self.db.session.commit(); self.statements.clear()

    def close(self):
        self.db.session.remove(); self.db.engine.dispose(); self.context.pop()


class Markup(HTMLParser):
    def __init__(self, text):
        super().__init__(); self.buttons = []; self.links = []; self.handlers = []
        self.feed(text)
    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == 'button' and 'data-audit-changes' in attrs: self.buttons.append(attrs)
        if tag == 'a': self.links.append(attrs.get('href'))
        self.handlers.extend(k for k in attrs if k.lower().startswith('on'))


class AuditTests(unittest.TestCase):
    def setUp(self): self.f = Fixture(); self.addCleanup(self.f.close)
    def test_both_reads_require_login_and_admin_before_query(self):
        self.f.seed()
        for path in ['/admin/audit-logs', '/admin/audit-logs/1/changes']:
            for role, expected in [(None, 401), ('member', 302)]:
                self.assertEqual(self.f.get(path, role).status_code, expected)
        self.assertEqual(self.f.statements, [])

    def test_page_uses_created_at_and_literal_metadata_with_no_executable_attributes(self):
        self.f.seed(); response = self.f.get(); self.assertEqual(response.status_code, 200)
        page = response.get_data(as_text=True); markup = Markup(page)
        self.assertIn('2026-11-23 12:00:00', page)
        self.assertNotIn(LABEL, page); self.assertEqual(markup.handlers, [])
        self.assertEqual(len(markup.buttons), 1)
        self.assertEqual(markup.buttons[0]['data-changes-url'], '/admin/audit-logs/1/changes')
        self.assertNotIn('UNSELECTED_', page)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')

    def test_older_pages_cover_each_record_once_and_never_count_or_load_changes(self):
        self.f.seed(101); path = '/admin/audit-logs'; ids = []; sizes = []
        for _ in range(3):
            response = self.f.get(path); self.assertEqual(response.status_code, 200)
            markup = Markup(response.get_data(as_text=True)); sizes.append(len(markup.buttons))
            ids.extend(int(b['data-record-id']) for b in markup.buttons)
            older = [link for link in markup.links if '?before=' in link]
            path = older[0] if older else None
        self.assertEqual(sizes, [50, 50, 1]); self.assertEqual(ids, list(range(101, 0, -1))); self.assertIsNone(path)
        self.assertEqual(len(self.f.statements), 3)
        for statement, parameters in self.f.statements:
            for forbidden in ['audit_log.changes', 'password_hash', 'google_calendar_token', 'users_1.email', 'count(']:
                self.assertNotIn(forbidden, statement.lower())
            self.assertEqual(parameters[-2:], (51, 0))

    def test_cursors_refuse_before_database_access(self):
        for query in ['before=0', 'before=-1', 'before=01', 'before=', 'before=%2B1', 'before=1.0',
                      'before=%D9%A1', 'before=9223372036854775808', 'before=1&before=2', 'before=' + '9' * 1000]:
            self.assertEqual(self.f.get('/admin/audit-logs?' + query).status_code, 400, query)
        self.assertEqual(self.f.statements, [])

    def test_insertions_and_deletions_do_not_shift_older_cursor(self):
        self.f.seed(51); first = Markup(self.f.get().get_data(as_text=True))
        older, = [p for p in first.links if '?before=' in p]
        self.f.db.session.add(self.f.Model(id=100, user_id=1, action='new', table_name='fixture', record_id=100))
        self.f.db.session.delete(self.f.db.session.get(self.f.Model, 25)); self.f.db.session.commit()
        self.assertEqual([b['data-record-id'] for b in Markup(self.f.get(older).get_data(as_text=True)).buttons], ['1'])

    def test_empty_page_is_distinct_from_unavailable(self):
        response = self.f.get(); self.assertEqual(response.status_code, 200)
        self.assertIn('No audit records on this page.', response.get_data(as_text=True))
        self.f.fail_reads = True; response = self.f.get(); self.assertEqual(response.status_code, 503)
        page = response.get_data(as_text=True); self.assertIn('Audit records are unavailable.', page)
        self.assertNotIn('No audit records on this page.', page); self.assertNotIn('MUST_NOT_PUBLISH', page)
        self.assertEqual(response.headers['Cache-Control'], 'no-store')

    def test_missing_user_and_time_have_explicit_fallbacks_without_lazy_queries(self):
        self.f.seed(); self.f.db.session.execute(text('UPDATE audit_log SET user_id=999, created_at=NULL'))
        self.f.db.session.commit(); self.f.statements.clear()
        response = self.f.get(); page = response.get_data(as_text=True)
        self.assertEqual(response.status_code, 200); self.assertIn('Unknown user', page); self.assertIn('Unknown time', page)
        self.assertEqual(len(self.f.statements), 1)

    def test_changes_read_roundtrips_labels_as_json_with_bounded_sql_projection(self):
        self.f.seed(); response = self.f.get('/admin/audit-logs/1/changes')
        self.assertEqual(response.status_code, 200); self.assertEqual(response.json, {'changes': {'label': LABEL}})
        self.assertEqual(response.mimetype, 'application/json'); self.assertEqual(response.headers['Cache-Control'], 'no-store')
        self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')
        self.assertEqual(len(self.f.statements), 1)
        statement, parameters = self.f.statements[0]
        self.assertIn('substr(CAST(audit_log.changes AS TEXT)', statement)
        self.assertEqual(parameters, (1, 16385, 1))

    def test_missing_and_out_of_range_ids_are_not_empty_changes(self):
        for target in [1, 0, 9223372036854775808]:
            response = self.f.get(f'/admin/audit-logs/{target}/changes')
            self.assertEqual(response.status_code, 404); self.assertEqual(response.json, {'error': 'Audit record not found.'})

    def test_change_query_failure_is_fixed_and_separate_from_missing(self):
        self.f.seed(); self.f.fail_reads = True; response = self.f.get('/admin/audit-logs/1/changes')
        self.assertEqual(response.status_code, 503); self.assertEqual(response.json, {'error': 'Audit changes are unavailable.'})
        self.assertNotIn('MUST_NOT_PUBLISH', response.get_data(as_text=True))

    def test_oversized_changes_are_refused_without_modification(self):
        self.f.seed(changes={'large': 'x' * 20000}); response = self.f.get('/admin/audit-logs/1/changes')
        self.assertEqual(response.status_code, 413)
        self.assertEqual(self.f.db.session.get(self.f.Model, 1).changes, {'large': 'x' * 20000})

    def test_invalid_and_nonfinite_payloads_remain_unavailable(self):
        self.f.seed()
        for raw in ['{"broken":', '{"number":NaN}', '{"number":1e9999}']:
            self.f.raw_changes(raw); response = self.f.get('/admin/audit-logs/1/changes')
            self.assertEqual(response.status_code, 422); self.assertEqual(response.json, {'error': 'Audit changes cannot be displayed.'})

    def test_deep_values_are_limited_and_null_is_a_known_value(self):
        self.f.seed(); self.f.raw_changes('[' * 65 + '0' + ']' * 65)
        self.assertEqual(self.f.get('/admin/audit-logs/1/changes').status_code, 413)
        self.f.raw_changes('null'); self.assertEqual(self.f.get('/admin/audit-logs/1/changes').json, {'changes': None})


    def test_schema_is_public_data_free_and_needs_no_audit_database_read(self):
        self.f.fail_reads = True
        response = self.f.get('/admin/audit-openapi.json', role=None)
        try:
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json, json.loads((APP / 'audit-openapi.json').read_text()))
            self.assertEqual(response.headers['Cache-Control'], 'no-store')
            self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')
            self.assertNotIn(LABEL, response.get_data(as_text=True))
            self.assertEqual(self.f.statements, [])
        finally:
            response.close()

    def test_public_schema_declares_data_authentication_and_exact_decimal_bounds(self):
        schema = json.loads((APP / 'audit-openapi.json').read_text())
        self.assertEqual(schema['openapi'], '3.1.0')
        self.assertEqual(set(schema['paths']), {'/{booking_id}/cancel', '/admin/audit-logs', '/admin/audit-logs/{log_id}/changes', '/admin/audit-openapi.json', '/flight/check-out/{booking_id}', '/dashboard', '/create', '/recurring', '/waitlist', '/recurring/create', '/waitlist/join', '/recurring-bookings/{recurring_id}', '/admin/recurring-bookings/{recurring_id}', '/admin/recurring-bookings', '/auth/flight-logs', '/auth/flight-logs/{log_id}', '/auth/flight-logs/export', '/admin/flight-logs', '/admin/flight-logs/{log_id}', '/admin/users', '/admin/instructors', '/admin/user/create', '/admin/user/{id}/edit', '/admin/aircraft', '/admin/aircraft/create', '/admin/aircraft/{id}/edit', '/admin/maintenance/records', '/admin/maintenance/add', '/admin/maintenance/edit/{id}', '/admin/bookings', '/admin/booking/create', '/admin/booking/{id}/edit', '/admin/schedule'})
        self.assertEqual(schema['components']['securitySchemes']['schoolSession']['in'], 'cookie')
        self.assertEqual(schema['components']['securitySchemes']['schoolSession']['name'], 'session')
        pattern = schema['components']['schemas']['AuditRecordId']['pattern']
        for value in ['1', '51', '999999999999999999', '9223372036854775807']:
            self.assertIsNotNone(re.fullmatch(pattern, value), value)
        for value in ['0', '01', '-1', '+1', '1.0', '١', '9223372036854775808', '9' * 1000]:
            self.assertIsNone(re.fullmatch(pattern, value), value)
        for path in ['/admin/audit-logs', '/admin/audit-logs/{log_id}/changes']:
            self.assertEqual(schema['paths'][path]['get']['security'], [{'schoolSession': []}])
            self.assertEqual(schema['paths'][path]['head']['security'], [{'schoolSession': []}])
        self.assertEqual(schema['paths']['/admin/audit-openapi.json']['get']['security'], [])

    def test_ids_and_framework_methods_preserve_admission_without_audit_reads(self):
        self.f.seed()
        for value in ['0', '01', '-1', '+1', '1.0', '١', '9223372036854775808', '9' * 1000]:
            response = self.f.get('/admin/audit-logs/' + value + '/changes')
            self.assertEqual(response.status_code, 404, value)
            self.assertEqual(response.json, {'error': 'Audit record not found.'})
        self.assertEqual(self.f.statements, [])
        for path in ['/admin/audit-logs', '/admin/audit-logs/1/changes']:
            for role, status in [(None, 401), ('member', 302)]:
                with self.f.app.app_context():
                    response = self.f.client.head(path, headers={'X-Audit-Fixture': role} if role else {})
                self.assertEqual(response.status_code, status)
                self.assertEqual(response.get_data(), b'')
            with self.f.app.app_context():
                response = self.f.client.options(path)
            self.assertEqual(response.status_code, 200)
            self.assertIn('GET', response.headers['Allow'])
            self.assertEqual(response.get_data(), b'')
        self.assertEqual(self.f.statements, [])
        response = self.f.get('/admin/audit-logs/9223372036854775807/changes')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(len(self.f.statements), 1, 'maximum ID is valid input and performs one lookup')


def client_fixture():
    sources = ['app/models.py', 'app/routes/admin.py', 'app/templates/admin/audit_logs.html', 'audit-openapi.json']
    pins = {name: hashlib.sha256((APP / name).read_bytes()).hexdigest() for name in sources}
    fixture = Fixture()
    try:
        trace('fixture-ready')
        fixture.seed(2); response = fixture.get(); assert response.status_code == 200
        trace('page-complete')
        changes = fixture.get('/admin/audit-logs/1/changes'); assert changes.status_code == 200
        trace('changes-complete')
        assert pins == {name: hashlib.sha256((APP / name).read_bytes()).hexdigest() for name in sources}
        result = {'schema': 'aviation/flightschool-audit-fixture@2', 'sources': pins,
                  'producerSHA256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                  'html': response.get_data(as_text=True), 'reply': changes.json}
        raw = json.dumps(result).encode('utf-8'); assert len(raw) <= 131072
        return raw
    finally:
        fixture.close(); trace('fixture-closed')


if __name__ == '__main__':
    if sys.argv[1:] == ['--emit-fixture']:
        sys.stdout.buffer.write(client_fixture()); sys.stdout.buffer.flush(); trace('output-written')
    elif len(sys.argv) == 3 and sys.argv[1] == '--with-client-fixture':
        result = unittest.main(argv=[sys.argv[0]], exit=False).result
        if not result.wasSuccessful(): sys.exit(1)
        raw = client_fixture()
        with Path(sys.argv[2]).open('xb') as out: out.write(raw)
    else: unittest.main()
