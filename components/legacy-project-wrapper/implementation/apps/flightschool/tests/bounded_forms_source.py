"""Actual v2/legacy handlers/models/session/CSRF in owned SQLite; no normal factory."""
import ast
import importlib.util
import json
import os
from pathlib import Path
from types import SimpleNamespace
import unittest
from urllib.parse import urlencode
from flask import send_file, Request
from sqlalchemy import event

APP=Path(__file__).resolve().parents[1]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
legacy=module('owned_v2_legacy_source',APP/'tests/booking_availability_source.py')
policy=module('owned_v2_actual_admission',APP/'app/form_admission.py')
V2={'booking':'/api/v2/forms/booking','recurring':'/api/v2/forms/recurring','waitlist':'/api/v2/forms/waitlist'}
class ParserWitnessRequest(Request):
    def _load_form_data(self):
        if self.endpoint in policy._FORM_ENDPOINTS:
            raise AssertionError('V2 must not invoke the native form parser')
        return super()._load_form_data()
class Fixture(legacy.Fixture):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs)
        self.app.request_class=ParserWitnessRequest
        self.app.before_request_funcs.setdefault(None,[]).insert(0,policy.bounded_form_request_admission)
        source=APP/'app/routes/bounded_forms.py'
        scope=dict(self.scope,__file__=str(source),send_file=send_file,legacy_booking=SimpleNamespace(**{name:self.scope[name] for name in ['create_booking','create_recurring_booking','join_waitlist']}))
        nodes=[n for n in ast.parse(source.read_text()).body if isinstance(n,(ast.Assign,ast.FunctionDef))]
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-v2-provider>','exec'),scope)
        self.app.register_blueprint(scope['bounded_forms_bp'])
    def body(self,kind,**changes):
        future=legacy.datetime.now(legacy.timezone.utc)+legacy.timedelta(days=30)
        values=dict(aircraft_id='1',instructor_id='0' if kind=='booking' else '')
        if kind=='booking':values.update(start_time=future.strftime('%Y-%m-%dT%H:%M'),duration='60',notes='Café & <owned>')
        elif kind=='recurring':values.update(day_of_week='2',start_time='10:30',duration_hours='1',start_date=future.strftime('%Y-%m-%d'),end_date='')
        else:values.update(requested_date=future.strftime('%Y-%m-%d'),duration_hours='1',time_preference='morning')
        values.update(changes);return values
    def post_v2(self,kind,*,raw=None,csrf=True,header_csrf=True,headers=None,content_type='application/x-www-form-urlencoded',path=None,**changes):
        values=self.body(kind,**changes);headers=dict(headers or {})
        if csrf:
            token=self.get('/fixture-token').get_data(as_text=True) if csrf is True else csrf
            if header_csrf:headers['X-CSRFToken']=token
            else:values['csrf_token']=token
        return self.client.post(path or V2[kind],data=raw if raw is not None else urlencode(values).encode(),headers=headers,content_type=content_type)
class BoundedForms(unittest.TestCase):
    def fixture(self,*args,**kwargs):
        f=Fixture(*args,**kwargs);self.addCleanup(f.close);return f
    def test_actual_business_handlers_create_owned_records_with_header_or_form_csrf(self):
        for kind in V2:
            for header in [True,False]:
                with self.subTest(kind=kind,header_csrf=header):
                    f=self.fixture();response=f.post_v2(kind,header_csrf=header)
                    self.assertEqual(response.status_code,201)
                    self.assertEqual(response.get_json()['outcome'],'saved')
                    self.assertEqual(len(f.rows()[kind]),1)
                    self.assertEqual(f.rows()[kind][0]['owner'],1)
                    self.assertEqual(response.headers['Cache-Control'],'no-store')
                    if kind=='booking':self.assertEqual(f.db.session.query(f.models.Booking).one().notes,'Café & <owned>')
                    for other in V2:
                        if other!=kind:self.assertEqual(f.rows()[other],[])
    def test_registered_calendar_ui_state_cannot_override_authoritative_schedule(self):
        f=self.fixture()
        response=f.post_v2('booking',start_time='2030-01-01T10:30',duration='60',calendar_datetime_start='2099-01-01T00:00',calendar_datetime_end='2099-02-01T00:00')
        self.assertEqual(response.status_code,201)
        self.assertEqual(response.get_json()['outcome'],'saved')
        row=f.db.session.query(f.models.Booking).one()
        self.assertEqual(row.start_time.strftime('%Y-%m-%dT%H:%M'),'2030-01-01T10:30')
        self.assertEqual((row.end_time-row.start_time).total_seconds(),3600)
        self.assertEqual(row.student_id,1)
    def test_actual_runtime_v2_utc_minutes_and_legacy_local_minutes_are_distinct(self):
        from datetime import datetime, timedelta, timezone
        from unittest.mock import patch
        runtime=module('owned_actual_clock_for_v2',APP/'app/utils/datetime_utils.py')
        cases=0
        for zone in ['UTC','America/Los_Angeles','Pacific/Auckland']:
            for stamp in ['2030-01-15T08:00','2030-07-15T08:00']:
                for version in ['v2','v1']:
                    with self.subTest(zone=zone,stamp=stamp,version=version),patch.dict(os.environ,FLIGHTSCHOOL_TIMEZONE=zone):
                        f=self.fixture()
                        for name in ['utcnow','to_utc','from_utc','format_datetime','as_stored_utc']:f.scope[name]=getattr(runtime,name)
                        values=dict(start_time=stamp,duration='30')
                        response=f.post_v2('booking',**values) if version=='v2' else f.post('booking',**values)
                        self.assertEqual(response.status_code,201 if version=='v2' else 302)
                        row=f.db.session.query(f.models.Booking).one()
                        entered=datetime.strptime(stamp,'%Y-%m-%dT%H:%M')
                        expected=entered.replace(tzinfo=timezone.utc) if version=='v2' else runtime.to_utc(entered)
                        self.assertEqual(runtime.as_stored_utc(row.start_time),expected)
                        self.assertEqual(runtime.as_stored_utc(row.end_time),expected+timedelta(minutes=30));cases+=1
        self.assertEqual(cases,12)
    def test_v2_utc_minute_shape_refusals_do_not_write(self):
        for stamp in ['2030-01-15T08:00Z','2030-01-15T08:00+13:00','2030-01-15T08:00:00','2030-1-15T08:00','2030-02-30T08:00','2030-01-15T24:00','']:
            with self.subTest(stamp=stamp):
                f=self.fixture();before=f.snapshot()
                self.assertEqual(f.post_v2('booking',start_time=stamp).status_code,422)
                self.assertEqual(f.snapshot(),before)
    def test_stored_naive_utc_boundary_preserves_none_and_aware_instants(self):
        from datetime import datetime, timedelta, timezone
        runtime=module('owned_stored_clock',APP/'app/utils/datetime_utils.py')
        self.assertIsNone(runtime.as_stored_utc(None))
        stamp=datetime(2030,1,15,8)
        self.assertEqual(runtime.as_stored_utc(stamp),stamp.replace(tzinfo=timezone.utc))
        aware=stamp.replace(tzinfo=timezone(timedelta(hours=13)))
        self.assertEqual(runtime.as_stored_utc(aware),aware.astimezone(timezone.utc))
    def test_created_recurring_record_can_be_read_by_shared_page_helper(self):
        f=self.fixture();self.assertEqual(f.post_v2('recurring').status_code,201)
        self.assertEqual(f.get('/recurring').status_code,200)
    def test_date_only_operation_creates_temporal_values_supported_by_the_editor(self):
        for fields in [dict(start_date='2099-01-01'),dict(start_date='2096-02-29',end_date='2096-12-31',start_time='23:59')]:
            with self.subTest(fields=fields):
                f=self.fixture()
                response=f.post_v2('recurring',path='/api/v2/forms/recurring-schedules',**fields)
                self.assertEqual(response.status_code,201)
                self.assertEqual(response.get_json()['outcome'],'saved')
                row=f.models.RecurringBooking.query.one()
                state,_=f.scope['_recurring_wire'](f.scope['_recurring_values'](row))
                self.assertEqual(state['start_date'],fields['start_date'])
                self.assertEqual(state['end_date'],fields.get('end_date'))
                self.assertEqual(state['start_time'],fields.get('start_time','10:30'))
                self.assertEqual(row.student_id,1)
    def test_date_only_operation_refuses_unsupported_dates_and_clocks_without_writes(self):
        cases=[('start_date','2099-01-01T12:34:56'),('end_date','2099-12-31T12:34:56'),
               ('start_date','2099-01-01T00:00:00'),('start_date','2099-01-01Z'),
               ('start_date','2099-1-01'),('start_date','2099-02-29'),('start_date',''),
               ('end_date','2099-02-30'),('start_time','1:30'),('start_time','24:00'),
               ('start_time','10:30:00'),('start_time','10:30Z')]
        for name,value in cases:
            with self.subTest(field=name,value=value):
                f=self.fixture();before=f.snapshot()
                response=f.post_v2('recurring',path='/api/v2/forms/recurring-schedules',**{name:value})
                self.assertEqual(response.status_code,422)
                self.assertEqual(response.headers['Cache-Control'],'no-store')
                self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
                self.assertEqual(f.snapshot(),before)
    def test_existing_recurring_creation_temporal_inputs_remain_compatible(self):
        for legacy in [False,True]:
            with self.subTest(legacy=legacy):
                f=self.fixture();stamp='2099-01-01T12:34:56'
                response=f.post('recurring',start_date=stamp) if legacy else f.post_v2('recurring',start_date=stamp)
                self.assertEqual(response.status_code,302 if legacy else 201)
                row=f.models.RecurringBooking.query.one()
                self.assertEqual(row.start_date.isoformat(),stamp)
                with self.assertRaises(f.scope['RecurringError']) as refused:
                    f.scope['_recurring_wire'](f.scope['_recurring_values'](row))
                self.assertEqual(refused.exception.status,409)
    def test_date_only_operation_keeps_session_csrf_body_and_resource_admission(self):
        for mode,status in [('guest',401),('csrf',400),('body',413),('mime',415),('aircraft',422)]:
            with self.subTest(mode=mode):
                f=self.fixture();before=f.snapshot();kwargs={}
                if mode=='guest':f.login(0)
                elif mode=='csrf':kwargs['csrf']=False
                elif mode=='body':kwargs['raw']=b'x'*65537
                elif mode=='mime':kwargs['content_type']='application/json'
                else:kwargs['aircraft_id']='999'
                response=f.post_v2('recurring',path='/api/v2/forms/recurring-schedules',**kwargs)
                self.assertEqual(response.status_code,status)
                self.assertEqual(f.snapshot(),before)
    def test_dashboard_keeps_near_future_stored_utc_on_auckland_server(self):
        from datetime import datetime, timedelta, timezone
        from unittest.mock import patch
        runtime=module('owned_near_future_clock',APP/'app/utils/datetime_utils.py')
        with patch.dict(os.environ,FLIGHTSCHOOL_TIMEZONE='Pacific/Auckland'):
            f=self.fixture()
            for name in ['utcnow','to_utc','from_utc','format_datetime','as_stored_utc']:f.scope[name]=getattr(runtime,name)
            now=datetime.now(timezone.utc).replace(tzinfo=None)
            row=f.models.Booking(student_id=1,aircraft_id=1,start_time=now-timedelta(minutes=30),end_time=now+timedelta(minutes=30),status='confirmed',notes='Owned near-future UTC')
            f.db.session.add(row);f.db.session.commit();row_id=row.id
            f.scope['render_template']=lambda name,**values:json.dumps({'ids':[booking.id for booking in values['upcoming_bookings']]})
            response=f.get('/dashboard');self.assertEqual(response.status_code,200)
            self.assertEqual(response.get_json(force=True)['ids'],[row_id])
    def test_guest_and_invalid_csrf_never_create_records(self):
        for kind in V2:
            for mode in ['guest','missing','invalid']:
                with self.subTest(kind=kind,mode=mode):
                    f=self.fixture()
                    if mode=='guest':f.login(0)
                    before=f.snapshot();response=f.post_v2(kind,csrf=True if mode=='guest' else False if mode=='missing' else 'owned-invalid')
                    self.assertEqual(response.status_code,401 if mode=='guest' else 400)
                    if mode=='guest':self.assertEqual(response.get_json()['outcome'],'refused')
                    self.assertEqual(f.snapshot(),before)
    def test_payload_cannot_choose_another_owner_and_admin_uses_own_identity(self):
        for kind in V2:
            with self.subTest(kind=kind):
                f=self.fixture();before=f.snapshot();self.assertEqual(f.post_v2(kind,student_id='3').status_code,400);self.assertEqual(f.snapshot(),before)
                f.login(3);self.assertEqual(f.post_v2(kind).status_code,201);self.assertEqual(f.rows()[kind][0]['owner'],3)
    def test_v1_supported_large_notes_remain_accepted_while_v2_refuses(self):
        f=self.fixture();notes='é'*8193;before=f.snapshot();self.assertEqual(f.post_v2('booking',notes=notes).status_code,413);self.assertEqual(f.snapshot(),before)
        self.assertEqual(f.post('booking',notes=notes).status_code,302)
        self.assertEqual(f.db.session.query(f.models.Booking).one().notes,notes)
    def test_actual_guard_refuses_oversized_mime_duplicate_unknown_and_encoded_failures(self):
        for kind in V2:
            for mode in ['body','multipart','duplicate','encoding','unknown']:
                with self.subTest(kind=kind,mode=mode):
                    f=self.fixture();before=f.snapshot();raw=urlencode(f.body(kind)).encode();kwargs={}
                    if mode=='body':raw+=b'&submit='+b'x'*65537;status=413
                    elif mode=='multipart':kwargs['content_type']='multipart/form-data; boundary=owned';raw=b'--owned\r\n';status=415
                    elif mode=='duplicate':raw+=b'&aircraft_id=2';status=400
                    elif mode=='encoding':raw+=b'&submit=%FF';status=400
                    else:raw+=b'&student_id=999';status=400
                    response=f.post_v2(kind,raw=raw,**kwargs);self.assertEqual(response.status_code,status);self.assertEqual(f.snapshot(),before)
                    self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
    def test_grounded_aircraft_and_invalid_instructors_preserve_legacy_business_refusals(self):
        for kind in V2:
            for condition in ['grounded','instructor']:
                with self.subTest(kind=kind,condition=condition):
                    f=self.fixture('grounded' if condition=='grounded' else 'available');before=f.snapshot();response=f.post_v2(kind,**({'instructor_id':'1'} if condition=='instructor' else {}))
                    self.assertEqual(response.status_code,422);self.assertEqual(response.get_json()['outcome'],'refused');self.assertEqual(f.snapshot(),before)
    def test_write_failures_keep_scheduling_rows_unchanged(self):
        for kind in V2:
            with self.subTest(kind=kind):
                f=self.fixture();f.write_fault=True;before=f.snapshot();response=f.post_v2(kind)
                self.assertEqual(response.status_code,503);self.assertEqual(response.get_json()['outcome'],'unknown');self.assertEqual(f.snapshot(),before);self.assertEqual(f.failed_writes,1)
    def test_post_commit_response_failure_is_unknown_and_never_reported_as_refused(self):
        for kind in V2:
            with self.subTest(kind=kind):
                f=self.fixture();report=f.scope['bounded_form_outcome']
                def fail_after_commit(status,*args,**kwargs):
                    if status==201:raise RuntimeError('Owned response failure after commit')
                    return report(status,*args,**kwargs)
                f.scope['bounded_form_outcome']=fail_after_commit
                response=f.post_v2(kind)
                self.assertEqual(response.status_code,503)
                self.assertEqual(response.get_json()['outcome'],'unknown')
                self.assertEqual(len(f.rows()[kind]),1)
    def test_html_admission_refusal_never_runs_app_context_processors_or_database_reads(self):
        f=self.fixture();queries=[]
        @f.app.context_processor
        def forbidden_context():
            raise AssertionError('Early refusal cannot load application template context')
        def observed(connection,cursor,statement,parameters,context,executemany):queries.append(statement)
        event.listen(f.db.engine,'before_cursor_execute',observed)
        try:
            response=f.post_v2('booking',raw=b'x'*65537,headers={'Accept':'text/html'})
            self.assertEqual(response.status_code,413)
            self.assertIn('Form could not be submitted',response.get_data(as_text=True))
            self.assertNotIn('<script',response.get_data(as_text=True))
            self.assertEqual(queries,[])
        finally:event.remove(f.db.engine,'before_cursor_execute',observed)
    def test_public_schema_health_head_options_are_data_free(self):
        f=self.fixture();queries=[]
        def observed(connection,cursor,statement,parameters,context,executemany):queries.append(statement)
        event.listen(f.db.engine,'before_cursor_execute',observed)
        try:
            f.login(0)
            for path in ['/api/v2/forms/health','/api/v2/forms/openapi.json']:
                for method in ['GET','HEAD','OPTIONS']:
                    response=f.client.open(path,method=method);self.assertEqual(response.status_code,200)
                    if method=='HEAD':self.assertEqual(response.data,b'')
            schema=f.client.get('/api/v2/forms/openapi.json').get_json();self.assertEqual(schema['info']['version'],'2.3.0');self.assertEqual(set(schema['paths']),{'/booking','/recurring','/recurring-schedules','/waitlist','/health','/openapi.json','/admin/users','/admin/users/{account_id}/edit','/admin/users/{account_id}/delete','/admin/aircraft','/admin/aircraft/{aircraft_id}/edit','/admin/aircraft/{aircraft_id}/delete','/aircraft-images/{name}','/admin/maintenance-records','/admin/maintenance-records/{record_id}/edit','/admin/maintenance-records/{record_id}/delete','/admin/bookings','/admin/bookings/{booking_id}/edit','/admin/bookings/{booking_id}/delete'})
            for path in ['/booking','/recurring','/waitlist']:self.assertEqual(schema['paths'][path]['post']['x-application-maximum-request-body-bytes'],65536)
            self.assertEqual(queries,[])
        finally:event.remove(f.db.engine,'before_cursor_execute',observed)
    def test_normal_factory_places_guard_before_csrf_and_registers_actual_blueprint(self):
        tree=ast.parse((APP/'app/__init__.py').read_text());factory=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='create_app');body=factory.body
        hook=next(index for index,node in enumerate(body) if isinstance(node,ast.Expr) and isinstance(node.value,ast.Call) and ast.unparse(node.value)=='app.before_request(bounded_form_request_admission)')
        csrf=next(index for index,node in enumerate(body) if isinstance(node,ast.Expr) and isinstance(node.value,ast.Call) and ast.unparse(node.value)=='csrf.init_app(app)')
        self.assertLess(hook,csrf)
        self.assertTrue(any(isinstance(node,ast.Expr) and isinstance(node.value,ast.Call) and ast.unparse(node.value)=='app.register_blueprint(bounded_forms_bp)' for node in body))
    def test_post_only_routes_reject_other_methods_without_writes(self):
        f=self.fixture();before=f.snapshot()
        for path in V2.values():
            for method in ['GET','PUT','DELETE']:
                response=f.client.open(path,method=method);self.assertEqual(response.status_code,405)
            self.assertEqual(f.client.open(path,method='OPTIONS').status_code,200)
        self.assertEqual(f.snapshot(),before)
if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(BoundedForms);result=unittest.TextTestRunner(verbosity=2).run(suite)
    if path:=os.environ.get('AVIATION_BOUNDED_FORMS_RESULT'):
        Path(path).open('x').write(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),scope='Actual selected legacy/v2 models, handlers, private guard and CSRF/session in owned SQLite with controlled time/render adapters. No normal factory, full templates, gateway, browser, provider, other database or delivery qualification.'),indent=2)+'\n')
    raise SystemExit(not result.wasSuccessful())
