"""Actual mounted administrator booking routes/models/admission with owned SQLite.
Minimal base only. No normal factory, provider, real account/store or listener.
Full-base browser, gateway/MCP/native host and factory evidence remain separate.
"""
import ast
import copy
from datetime import datetime, timedelta, timezone
import importlib.util
import json
from pathlib import Path
import sys
from types import ModuleType
import unittest
from unittest.mock import patch
from urllib.parse import urlencode
from flask import render_template, send_file
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import Column, ForeignKey, Integer, Table
from sqlalchemy.exc import IntegrityError

APP = Path(__file__).resolve().parents[1]


def module(name, path):
    spec = importlib.util.spec_from_file_location(name, path)
    value = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(value)
    return value


source = module('owned_admin_booking_source', APP / 'tests/bounded_forms_source.py')
if source.legacy.APP.resolve() != APP.resolve():
    raise RuntimeError('Administrator booking fixture refuses a different application root')


class Fixture(source.Fixture):
    def __init__(self, condition='available'):
        self._closed = False
        self.unexpected_effects = []
        super().__init__(condition)
        try:
            self._prepare()
        except BaseException:
            self.close()
            raise

    def _prepare(self):
        def refuse_effect(*args, **kwargs):
            self.unexpected_effects.append('normal-factory-or-provider')
            raise AssertionError('Administrator fixture attempted a normal factory/provider')
        app = ModuleType('app'); app.__path__ = [str(APP / 'app')]; app.db = self.db
        app.create_app = refuse_effect
        models = ModuleType('app.models'); models.__dict__.update(vars(self.models))
        scheduling = ModuleType('app.scheduling'); scheduling._bookable_aircraft = self.scope['_bookable_aircraft']
        self.bindings = {'app': app, 'app.models': models, 'app.scheduling': scheduling,
                         'app.form_admission': source.policy}
        with patch.dict(sys.modules, self.bindings):
            self.management = module('owned_admin_booking_management_' + str(id(self)), APP / 'app/booking_management.py')
        self.bindings['app.booking_management'] = self.management
        self.scope.update(booking_page=self.management.booking_page, render_template=render_template,
                          send_file=send_file, __file__=str(APP / 'app/routes/admin.py'))
        self.models.Aircraft.image_url.fget.__globals__['ensure_aircraft_image'] = refuse_effect
        names = {'admin_required', 'bookings', 'schedule', 'create_booking', 'edit_booking', '_audit_response', 'audit_openapi'}
        nodes = [n for n in ast.parse((APP / 'app/routes/admin.py').read_text()).body
                 if isinstance(n, ast.FunctionDef) and n.name in names or isinstance(n, ast.Assign)
                 and any(isinstance(t, ast.Name) and t.id == 'admin_bp' for t in n.targets)]
        exec(compile(ast.Module(body=nodes, type_ignores=[]), '<actual-admin-booking-routes>', 'exec'), self.scope)
        self.app.root_path = str(APP / 'app')
        self.app.jinja_loader = ChoiceLoader([DictLoader({'base.html': '<!doctype html><html><head><title>{% block title %}{% endblock %}</title></head><body>{% block content %}{% endblock %}</body></html>'}), FileSystemLoader(str(APP / 'app/templates'))])
        self.app.register_blueprint(self.scope['admin_bp'], url_prefix='/admin')
        for endpoint, path in [('main.index', '/'), ('static', '/static/<path:filename>')]:
            self.app.add_url_rule(path, endpoint=endpoint, build_only=True)
        self.login(3)

    def open(self, path, **kwargs):
        with patch.dict(sys.modules, self.bindings), self.app.app_context():
            return self.client.open(path, **kwargs)

    def get(self, path):
        return self.open(path, method='GET') if hasattr(self, 'bindings') else super().get(path)

    def post_booking(self, operation='create', identifier=1, *, csrf=True, raw=None,
                     content_type='application/x-www-form-urlencoded', **changes):
        values = dict(student_id='1', instructor_id='2', aircraft_id='1', schedule_action='replace',
                      start_time='2030-06-15T10:30', duration='60', notes='Owned note') if operation == 'create' else {} if operation == 'edit' else dict(confirm='delete')
        values.update(changes); headers = {}
        if csrf:
            headers['X-CSRFToken'] = self.get('/fixture-token').get_data(as_text=True) if csrf is True else csrf
        path = '/api/v2/forms/admin/bookings' + ('' if operation == 'create' else '/' + str(identifier) + '/' + operation)
        return self.open(path, method='POST', data=urlencode(values) if raw is None else raw,
                         content_type=content_type, headers=headers)

    def seed(self, **changes):
        values = dict(student_id=1, instructor_id=2, aircraft_id=1,
                      start_time=datetime(2020, 6, 15, 10, 30, 30, 123456),
                      end_time=datetime(2020, 6, 15, 11, 31, 15, 654321),
                      status='confirmed', notes='Stored\r\nnotes', booking_type='owned-type',
                      lesson_type='owned-lesson', google_calendar_event_id='synthetic-no-call',
                      cancellation_reason='weather', cancellation_notes='Keep metadata',
                      weather_briefing={'owned': 'keep'}, weather_conditions={'scope': 'synthetic'},
                      notification_sent=True, created_at=datetime(2019, 1, 1))
        values.update(changes); row = self.models.Booking(**values)
        self.db.session.add(row); self.db.session.commit()
        if 'status' in changes and changes['status'] is None:
            self.db.session.execute(self.models.Booking.__table__.update().where(self.models.Booking.id == row.id).values(status=None))
            self.db.session.commit()
        self.db.session.refresh(row)
        return row.id

    def snapshot(self):
        self.db.session.expire_all()
        return {t.name: copy.deepcopy([dict(r) for r in self.db.session.execute(t.select().order_by(*t.primary_key.columns)).mappings()]) for t in self.db.metadata.sorted_tables}

    def close(self):
        if self._closed: return
        super().close(); self._closed = True
        if self.unexpected_effects: raise AssertionError(self.unexpected_effects)


class AdministratorBookings(unittest.TestCase):
    def fixture(self, condition='available'):
        f = Fixture(condition); self.addCleanup(f.close); return f

    def unchanged(self, f, expected_status, **changes):
        before = f.snapshot(); response = f.post_booking(**changes)
        self.assertEqual(response.status_code, expected_status, response.get_data(as_text=True))
        self.assertEqual(f.snapshot(), before); return response

    def test_create_actual_registered_route_utc_and_only_owned_row(self):
        f = self.fixture(); before = f.snapshot(); r = f.post_booking()
        self.assertEqual(r.status_code, 201); self.assertEqual(r.get_json()['outcome'], 'saved')
        self.assertEqual(r.get_json()['next'], '/admin/bookings')
        row = f.models.Booking.query.one(); self.assertEqual(row.start_time, datetime(2030, 6, 15, 10, 30))
        self.assertEqual(row.end_time - row.start_time, timedelta(hours=1))
        self.assertEqual(row.status, 'confirmed'); self.assertEqual(row.student_id, 1)
        after = f.snapshot(); self.assertEqual({k:v for k,v in before.items() if k != 'booking'}, {k:v for k,v in after.items() if k != 'booking'})
        self.assertEqual(r.headers['Cache-Control'], 'no-store'); self.assertEqual(r.headers['X-Content-Type-Options'], 'nosniff')

    def test_administrator_cannot_override_grounding_inspections_or_maintenance(self):
        for condition in ['grounded', '100hr', 'annual', 'maintenance']:
            with self.subTest(condition=condition): self.unchanged(self.fixture(condition), 422)

    def test_new_roles_and_resources_and_canonical_body_identifiers(self):
        f = self.fixture()
        for key, value in [('student_id','3'),('student_id','2'),('instructor_id','1'),('aircraft_id','999'),('student_id','01'),('aircraft_id','9223372036854775808'),('student_id','١')]:
            with self.subTest(key=key,value=value): self.unchanged(f, 422, **{key:value})
        f.db.session.get(f.models.User, 1).status='inactive'; f.db.session.commit(); self.unchanged(f,422)

    def test_malformed_and_out_of_policy_replacements_refuse_before_writes(self):
        f = self.fixture()
        for value in ['', 'not-integer', '0', '17', '481', '30.0', '+30', '٣٠', '0030']:
            with self.subTest(duration=value): self.unchanged(f,422,duration=value)
        for value in ['2030-02-30T10:30','2030-06-15T10:30:00','9999-12-31T23:59','0000-01-01T00:00']:
            with self.subTest(start=value): self.unchanged(f,422,start_time=value)
        self.unchanged(f,422,status='pending'); self.unchanged(f,422,status='in_progress')

    def test_optional_instructor_and_boundary_valid_duration_and_year(self):
        f=self.fixture();r=f.post_booking(instructor_id='',start_time='0001-01-01T00:00',duration='030')
        self.assertEqual(r.status_code,201);row=f.models.Booking.query.one();self.assertIsNone(row.instructor_id);self.assertEqual(row.start_time,datetime(1,1,1));self.assertEqual(row.end_time,datetime(1,1,1,0,30))

    def test_exact_keep_preserves_historical_interval_ineligible_roles_and_unowned_columns(self):
        f=self.fixture();ident=f.seed();f.db.session.get(f.models.User,1).status='inactive';f.db.session.commit();old=f.snapshot()
        r=f.post_booking('edit',ident,notes='Corrected note');self.assertEqual(r.status_code,201)
        new=f.snapshot();old['booking'][0]['notes']='Corrected note';old['booking'][0]['updated_at']=new['booking'][0]['updated_at'];self.assertEqual(new,old)

    def test_omitted_and_explicit_keep_preserve_NULL_and_imported_status_notes(self):
        f=self.fixture();ident=f.seed(status=None,notes='x'*17000+'\x01\r\n')
        for kwargs in [{},{'notes_action':'keep','notes':''}]:
            old=f.snapshot();self.assertEqual(f.post_booking('edit',ident,**kwargs).status_code,201);new=f.snapshot();old['booking'][0]['updated_at']=new['booking'][0]['updated_at'];self.assertEqual(new,old)
        self.unchanged(f,422,operation='edit',identifier=ident,notes_action='keep',notes='Forgot replace')
        self.assertEqual(f.post_booking('edit',ident,notes_action='replace',notes='').status_code,201);self.assertEqual(f.db.session.get(f.models.Booking,ident).notes,'')

    def test_keep_interval_refuses_typed_replacement_then_explicit_replace(self):
        f=self.fixture();ident=f.seed()
        self.unchanged(f,422,operation='edit',identifier=ident,start_time='2030-06-15T10:30')
        self.unchanged(f,422,operation='edit',identifier=ident,duration='60')
        r=f.post_booking('edit',ident,schedule_action='replace',start_time='2030-06-15T10:30',duration='60');self.assertEqual(r.status_code,201)

    def test_kept_bad_history_cannot_be_reactivated_as_new_reservation(self):
        f=self.fixture();ident=f.seed(status='cancelled');self.unchanged(f,422,operation='edit',identifier=ident,status='confirmed')
        r=f.post_booking('edit',ident,status='confirmed',schedule_action='replace',start_time='2030-06-15T10:30',duration='60');self.assertEqual(r.status_code,201)

    def test_inverted_history_notes_and_cancellation_preserve_exact_interval(self):
        f=self.fixture();ident=f.seed(end_time=datetime(2019,1,1));r=f.post_booking('edit',ident,status='cancelled',notes='Stored correction');self.assertEqual(r.status_code,201);self.assertEqual(f.db.session.get(f.models.Booking,ident).end_time,datetime(2019,1,1))

    def test_half_open_aircraft_and_cross_role_people_conflicts(self):
        for fields in [dict(aircraft_id=1,student_id=3,instructor_id=None),dict(aircraft_id=2,student_id=1,instructor_id=None),dict(aircraft_id=2,student_id=3,instructor_id=1),dict(aircraft_id=2,student_id=2,instructor_id=None)]:
            with self.subTest(fields=fields):
                f=self.fixture();f.seed(start_time=datetime(2030,6,15,10),end_time=datetime(2030,6,15,12),**fields);self.unchanged(f,409)
                self.assertEqual(f.post_booking(start_time='2030-06-15T12:00').status_code,201)

    def test_pending_does_not_reserve_but_confirmation_rechecks_conflicts(self):
        f=self.fixture();ident=f.seed(status='pending',start_time=datetime(2030,6,15,10),end_time=datetime(2030,6,15,12));self.assertEqual(f.post_booking().status_code,201)
        self.unchanged(f,409,operation='edit',identifier=ident,status='confirmed')

    def test_protected_flight_statuses_notes_only_without_links(self):
        for status in ['in_progress','completed']:
            with self.subTest(status=status):
                f=self.fixture();ident=f.seed(status=status);self.unchanged(f,409,operation='delete',identifier=ident);self.unchanged(f,409,operation='edit',identifier=ident,status='cancelled');self.assertEqual(f.post_booking('edit',ident,notes='Correction').status_code,201)

    def test_incoming_mapped_nullable_reference_protects_changes_and_delete(self):
        f=self.fixture();ident=f.seed();table=Table('owned_booking_reference',f.db.metadata,Column('id',Integer,primary_key=True),Column('booking_id',Integer,ForeignKey('booking.id'),nullable=True));table.create(f.db.engine);f.db.session.execute(table.insert().values(id=1,booking_id=ident));f.db.session.commit()
        self.unchanged(f,409,operation='edit',identifier=ident,aircraft_id='2');self.unchanged(f,409,operation='delete',identifier=ident);self.assertEqual(f.post_booking('edit',ident,notes='History note').status_code,201)

    def test_real_checkin_reference_is_preserved(self):
        f=self.fixture();ident=f.seed();f.db.session.add(f.models.CheckIn(booking_id=ident,aircraft_id=1,instructor_id=2,hobbs_start=100,tach_start=90));f.db.session.commit();self.unchanged(f,409,operation='delete',identifier=ident);self.unchanged(f,409,operation='edit',identifier=ident,status='cancelled')

    def test_other_actual_flight_checkout_log_invoice_references_protect_exact_history(self):
        for model, fields in [('CheckOut', dict(aircraft_id=1, instructor_id=2, hobbs_end=101, tach_end=91)), ('FlightLog', dict(aircraft_id=1, user_id=1, flight_date=datetime(2020,6,15))), ('Invoice', dict(aircraft_id=1, student_id=1, invoice_number='OWNED-ONLY', aircraft_rate=100, aircraft_time=1, aircraft_total=100, total_amount=100))]:
            with self.subTest(model=model):
                f=self.fixture();ident=f.seed();f.db.session.add(getattr(f.models, model)(booking_id=ident, **fields));f.db.session.commit()
                self.unchanged(f,409,operation='delete',identifier=ident);self.unchanged(f,409,operation='edit',identifier=ident,aircraft_id='2')
                before=f.snapshot();self.assertEqual(f.post_booking('edit',ident,notes='History correction').status_code,201);after=f.snapshot();before['booking'][0]['notes']='History correction';before['booking'][0]['updated_at']=after['booking'][0]['updated_at'];self.assertEqual(after,before)

    def test_delete_requires_exact_confirmation_and_removes_only_unreferenced_target(self):
        f=self.fixture();ident=f.seed();self.unchanged(f,422,operation='delete',identifier=ident,confirm='no');before=f.snapshot();r=f.post_booking('delete',ident);self.assertEqual(r.status_code,201);before['booking']=[];self.assertEqual(f.snapshot(),before);self.unchanged(f,404,operation='delete',identifier=ident)

    def test_target_string_canonicality_and_exact_big_identity(self):
        f=self.fixture();ident=f.seed(id=9007199254740993)
        for target in ['0','-1','01','x','1.0','999','9223372036854775808']:
            with self.subTest(target=target): self.unchanged(f,404,operation='edit',identifier=target)
        self.assertEqual(f.post_booking('edit',str(ident),notes='Exact big ID').status_code,201)
        body=f.get('/admin/bookings').get_data(as_text=True);self.assertIn('/api/v2/forms/admin/bookings/9007199254740993/delete',body)

    def test_real_session_role_and_csrf_refusals(self):
        f=self.fixture();self.unchanged(f,400,csrf=False)
        f.login(1);self.unchanged(f,403);f.db.session.get(f.models.User,3).status='inactive';f.db.session.commit();f.login(3);self.unchanged(f,401)
        f.login(None);self.unchanged(f,401)

    def test_wire_parser_rejects_duplicates_unknown_encoding_and_limits(self):
        f=self.fixture()
        for raw,status in [('student_id=1&student_id=2',400),('unknown=1',400),('notes=%FF',400),('notes=%00',400),('notes=%ZZ',400),('notes='+('a'*16385),413),('&'.join('x'+str(i)+'=v'for i in range(17)),413)]:
            with self.subTest(status=status,raw=raw[:30]):self.unchanged(f,status,operation='edit',raw=raw)
        self.unchanged(f,415,content_type='application/json',raw='{}');self.unchanged(f,413,raw='x'*65537)

    def test_replacement_notes_control_and_utf8_policy(self):
        f=self.fixture();self.unchanged(f,422,notes='new\x01control');self.unchanged(f,422,notes='new\x7fcontrol');self.unchanged(f,413,notes='é'*8193)
        self.assertEqual(f.post_booking(notes='é'*8192).status_code,201)

    def test_precommit_failure_and_postcommit_response_uncertainty(self):
        f=self.fixture();f.write_fault=True;r=self.unchanged(f,503);self.assertEqual(r.get_json()['outcome'],'unconfirmed');f.write_fault=False
        original=f.management._response
        def fail_success(code,message):
            if code==201:raise RuntimeError('Owned postcommit response failure')
            return original(code,message)
        f.management._response=fail_success;r=f.post_booking();self.assertEqual(r.status_code,503);self.assertEqual(r.get_json()['outcome'],'unconfirmed');self.assertEqual(f.models.Booking.query.count(),1);self.assertNotIn('Owned postcommit',r.get_data(as_text=True))

    def test_forbidden_factory_attempt_cannot_hide_behind_unconfirmed_outcome(self):
        f=self.fixture();original=f.management._admit_reservation
        def attempted_effect(values,target):
            sys.modules['app'].create_app('forbidden')
            return original(values,target)
        f.management._admit_reservation=attempted_effect
        response=f.post_booking();self.assertEqual(response.status_code,503)
        self.assertEqual(f.unexpected_effects,['normal-factory-or-provider'])
        with self.assertRaises(AssertionError): f.close()

    def test_flush_integrity_refuses_fixed409_and_rolls_back(self):
        f=self.fixture();before=f.snapshot()
        with patch.object(f.db.session,'flush',side_effect=IntegrityError('private-sql','private-params',Exception('private-driver'))):r=f.post_booking()
        self.assertEqual(r.status_code,409);self.assertNotIn('private-',r.get_data(as_text=True));self.assertEqual(f.snapshot(),before)

    def test_selected_read_pages_render_exact_keep_choices_and_escape_notes(self):
        f=self.fixture();ident=f.seed(notes='<script>owned</script>\r\nHistory',status='legacy-status')
        before=f.snapshot();r=f.get('/admin/booking/'+str(ident)+'/edit');self.assertEqual(r.status_code,200);s=r.get_data(as_text=True)
        self.assertIn('2020-06-15T10:30:30.123456Z',s);self.assertIn('Keep stored status: legacy-status',s);self.assertIn('&lt;script&gt;owned&lt;/script&gt;',s);self.assertNotIn('<script>owned</script>',s);self.assertIn('Keep exact stored notes',s);self.assertEqual(f.snapshot(),before)
        r=f.get('/admin/booking/create');self.assertEqual(r.status_code,200);self.assertIn('/api/v2/forms/admin/bookings',r.get_data(as_text=True))

    def test_native_page_auth_HEAD_and_OPTIONS_are_read_only(self):
        f=self.fixture();f.seed();before=f.snapshot()
        for path in ['/admin/bookings','/admin/schedule','/admin/booking/create','/admin/booking/1/edit']:
            for method in ['GET','HEAD','OPTIONS']:
                r=f.open(path,method=method);self.assertEqual(r.status_code,200)
                if method=='HEAD':self.assertEqual(r.data,b'')
        self.assertEqual(f.snapshot(),before);f.login(None);self.assertEqual(f.get('/admin/bookings').status_code,302)
        f.login(1);self.assertEqual(f.get('/admin/bookings').status_code,302)

    def test_schedule_overlap_includes_in_progress_and_all_statuses_stable_UTC(self):
        f=self.fixture();now=datetime(2030,6,15,12)
        class ClockMeta(type):
            def __instancecheck__(cls, value): return isinstance(value, datetime)
        class Clock(datetime, metaclass=ClockMeta):
            @classmethod
            def now(cls,tz=None):return datetime(2030,6,15,12,tzinfo=timezone.utc)if tz else now
        f.seed(id=101,start_time=now-timedelta(hours=1),end_time=now+timedelta(hours=1),status='in_progress')
        f.seed(id=102,start_time=now-timedelta(hours=2),end_time=now,status='confirmed')
        f.seed(id=103,start_time=now+timedelta(days=30),end_time=now+timedelta(days=30,hours=1),status='confirmed')
        f.seed(id=104,start_time=now+timedelta(days=1),end_time=now+timedelta(days=1,hours=1),status='cancelled')
        before=f.snapshot()
        with patch.object(f.management,'datetime',Clock):r=f.get('/admin/schedule')
        self.assertEqual(r.status_code,200);s=r.get_data(as_text=True);self.assertIn('2030-06-15T12:00:00.000000Z',s);self.assertIn('2030-07-15T12:00:00.000000Z',s);self.assertIn('2030-06-15T11:00:00.000000Z',s);self.assertIn('/booking/101/edit',s);self.assertIn('/booking/104/edit',s);self.assertNotIn('/booking/102/edit',s);self.assertNotIn('/booking/103/edit',s);self.assertLess(s.index('/booking/101/edit'),s.index('/booking/104/edit'));self.assertNotIn('Loading calendar',s);self.assertIn('/admin/booking/create',s);self.assertEqual(f.snapshot(),before)

    def test_read_failure_fixed503_and_missing_target404(self):
        f=self.fixture();self.assertEqual(f.get('/admin/booking/999/edit').status_code,404)
        with patch.object(f.management,'render_template',side_effect=RuntimeError('private-render-exception')):r=f.get('/admin/bookings')
        self.assertEqual(r.status_code,503);self.assertNotIn('private-',r.get_data(as_text=True));self.assertEqual(r.headers['Cache-Control'],'no-store')

    def test_mutation_OPTIONS_has_no_HEAD_or_unintended_GET(self):
        f=self.fixture()
        for suffix in ['', '/1/edit','/1/delete']:
            path='/api/v2/forms/admin/bookings'+suffix;before=f.snapshot();self.assertEqual(f.open(path,method='OPTIONS').status_code,200)
            for method in ['HEAD','GET']:self.assertEqual(f.open(path,method=method).status_code,405)
            self.assertEqual(f.snapshot(),before)


if __name__ == '__main__':
    unittest.main()
