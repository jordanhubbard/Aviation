"""Actual selected School scheduling models/handlers in owned SQLite; no app import."""
import importlib.util
import ast,hashlib,io,json,math,os,re,sys,unittest
from datetime import datetime,timedelta,time,timezone
from functools import wraps
from pathlib import Path
from types import SimpleNamespace
from flask import Flask,Blueprint,render_template,flash,redirect,url_for,request,jsonify,make_response,current_app
from flask_login import LoginManager,UserMixin,AnonymousUserMixin,current_user,login_required
from flask_sqlalchemy import SQLAlchemy
from flask_wtf.csrf import CSRFProtect,generate_csrf
from jinja2 import ChoiceLoader,DictLoader,FileSystemLoader
from sqlalchemy import delete,exists,select,update,event,text,func
from sqlalchemy.exc import SQLAlchemyError,OperationalError
from werkzeug.exceptions import BadRequest,RequestEntityTooLarge
APP=Path(os.environ.get('AVIATION_RECURRING_SOURCE',Path(__file__).resolve().parents[1]))
OWNER='/recurring-bookings/1';ADMIN='/admin/recurring-bookings/1'
class Fixture:
    def __init__(self):
        self.app=Flask('recurring_source_fixture',static_folder=None);self.app.config.update(TESTING=True,PROPAGATE_EXCEPTIONS=False,SECRET_KEY='owned-recurring-fixture-only',SQLALCHEMY_DATABASE_URI='sqlite:///:memory:');self.db=SQLAlchemy(self.app);self.csrf=CSRFProtect();manager=LoginManager(self.app);manager.login_view='auth.login';scope=dict(globals(),__name__='_isolated_recurring_source',db=self.db,login_manager=manager)
        outcome_path=APP/'app/form_admission.py'
        if outcome_path.exists():
            outcome_spec=importlib.util.spec_from_file_location('owned_actual_form_outcomes',outcome_path)
            outcome_module=importlib.util.module_from_spec(outcome_spec);outcome_spec.loader.exec_module(outcome_module)
            scope['bounded_form_outcome']=outcome_module.bounded_form_outcome
            if hasattr(outcome_module,'booking_input_datetime'):scope['booking_input_datetime']=outcome_module.booking_input_datetime
        contract=APP/'app/request_contracts.py'
        if contract.exists():
            nodes=ast.parse(contract.read_text()).body;selected=[n for n in nodes if isinstance(n,(ast.FunctionDef,ast.Assign))];exec(compile(ast.Module(body=selected,type_ignores=[]),'<actual-early-body-admission>','exec'),scope);self.app.before_request(scope['recurring_request_admission'])
        self.csrf.init_app(self.app)
        nodes=ast.parse((APP/'app/models.py').read_text()).body;models=[n for n in nodes if isinstance(n,ast.ClassDef)];exec(compile(ast.Module(body=models,type_ignores=[]),'<actual-models>','exec'),scope);self.models=SimpleNamespace(**{n.name:scope[n.name] for n in models})
        module=APP/'app/scheduling.py'
        if module.exists():
            nodes=ast.parse(module.read_text()).body;selected=[n for n in nodes if isinstance(n,(ast.FunctionDef,ast.ClassDef)) or isinstance(n,ast.Assign) and all(isinstance(t,ast.Name) and t.id.startswith('_') for t in n.targets)];exec(compile(ast.Module(body=selected,type_ignores=[]),'<actual-scheduling-policy>','exec'),scope)
        for filename,blueprint,names,prefix in [('booking.py','booking_bp',{'recurring_bookings','create_recurring_booking','recurring_booking_record','_available_aircraft','_bookable_aircraft'},''),('admin.py','admin_bp',{'admin_required','recurring_bookings','recurring_booking_record'},'/admin')]:
            nodes=ast.parse((APP/'app/routes'/filename).read_text()).body;selected=[n for n in nodes if isinstance(n,ast.FunctionDef) and n.name in names or isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id==blueprint for t in n.targets)];exec(compile(ast.Module(body=selected,type_ignores=[]),'<actual-'+filename+'>','exec'),scope);self.app.register_blueprint(scope[blueprint],url_prefix=prefix)
        nodes=ast.parse((APP/'app/__init__.py').read_text()).body;loader,=[n for n in nodes if isinstance(n,ast.FunctionDef) and n.name=='load_user'];exec(compile(ast.Module(body=[loader],type_ignores=[]),'<actual-user-loader>','exec'),scope);self.scope=scope
        self.app.add_url_rule('/',endpoint='main.index',view_func=lambda:'Owned fixture home');self.app.add_url_rule('/auth/login',endpoint='auth.login',view_func=lambda:'Owned fixture login');self.app.add_url_rule('/fixture-token',view_func=lambda:generate_csrf());self.app.add_url_rule('/_fixture_dashboard',endpoint='booking.dashboard',build_only=True);self.app.add_url_rule('/static/<path:filename>',endpoint='static',build_only=True)
        if (APP/'app/form_admission.py').exists():
            for endpoint,path in [('bounded_forms.create_booking','/api/v2/forms/booking'),('bounded_forms.create_recurring','/api/v2/forms/recurring'),('bounded_forms.create_recurring_schedule','/api/v2/forms/recurring-schedules'),('bounded_forms.join_waitlist','/api/v2/forms/waitlist')]:
                self.app.add_url_rule(path,endpoint=endpoint,build_only=True)
        shell='<!doctype html><html><body>{% block content %}{% endblock %}{% block extra_js %}{% endblock %}</body></html>';self.app.jinja_loader=ChoiceLoader([DictLoader({'base.html':shell,'admin/base.html':shell}),FileSystemLoader(str(APP/'app/templates'))]);self.context=self.app.app_context();self.context.push();self.db.create_all()
        for ident,role in [(1,'student'),(2,'instructor'),(3,'admin'),(4,'student'),(5,'instructor')]:self.db.session.add(self.models.User(id=ident,email=str(ident)+'@example.invalid',first_name='Synthetic',last_name=str(ident),role=role,status='inactive' if ident==5 else 'active',is_admin=role=='admin',is_instructor=role=='instructor'))
        for ident,status in [(1,'available'),(2,'maintenance')]:self.db.session.add(self.models.Aircraft(id=ident,registration='ZZFIXTURE'+str(ident),make='Synthetic',model='Owned',rate_per_hour=100,status=status,time_to_next_100hr=80))
        future=datetime.combine((datetime.now()+timedelta(days=30)).date(),time(0));self.db.session.add(self.models.RecurringBooking(id=1,student_id=1,instructor_id=2,aircraft_id=1,day_of_week=2,start_time=time(10,30),duration_hours=1,start_date=future,status='active'));self.db.session.commit();self.client=self.app.test_client();self.login();self.reads=[];self.write_fault=False;self.read_fault=False;self.commit_fault=False;self.race=False;self.races=0;self.availability_fault=False
        @event.listens_for(self.db.engine,'before_cursor_execute')
        def observe(connection,cursor,statement,parameters,context,executemany):
            upper=statement.lstrip().upper()
            if upper.startswith('SELECT') and re.search(r'\bFROM\s+recurring_booking\b',statement,re.I):
                self.reads.append(statement)
                if self.read_fault:raise OperationalError('Synthetic read',{},Exception('MUST_NOT_PUBLISH'))
            if self.availability_fault and re.search(r'\bFROM\s+"?squawk"?\b',statement,re.I):raise RuntimeError('MUST_NOT_PUBLISH')
            if upper.startswith(('UPDATE RECURRING_BOOKING','DELETE FROM RECURRING_BOOKING')):
                if self.write_fault:raise OperationalError('Synthetic write',{},Exception('MUST_NOT_PUBLISH'))
                if self.race:self.race=False;self.races+=1;connection.exec_driver_sql("UPDATE recurring_booking SET status='inactive' WHERE id=1")
        self.listener=observe
        @event.listens_for(self.db.session,'before_commit')
        def fail_commit(session):
            if self.commit_fault:raise OperationalError('Synthetic commit',{},Exception('MUST_NOT_PUBLISH'))
        self.commit_listener=fail_commit
    def login(self,ident=1):
        with self.client.session_transaction() as session:
            session.clear()
            if ident:session.update(_user_id=str(ident),_fresh=True)
    def call(self,path=OWNER,method='GET',data=None,csrf=True,headers=None,raw=None,environ=None):
        headers=dict(headers or {})
        if method in {'PUT','DELETE','POST'} and csrf:
            with self.app.app_context():token=self.client.get('/fixture-token').get_data(as_text=True)
            headers['X-CSRFToken']=token if csrf is True else csrf
        if data is not None:raw=json.dumps(data,allow_nan=True)
        if raw is not None:headers.setdefault('Content-Type','application/json')
        with self.app.app_context():return self.client.open(path,method=method,data=raw,headers=headers,environ_overrides=environ or {})
    def payload(self,admin=False):
        row=self.db.session.get(self.models.RecurringBooking,1);value=dict(aircraft_id=1,instructor_id=2,day_of_week=2,start_time='10:30',duration_hours=1,start_date=row.start_date.date().isoformat(),end_date=None)
        if admin:value['status']='active'
        return value
    def tag(self,path=OWNER):
        response=self.call(path);assert response.status_code==200,response.get_data(as_text=True);return response.headers['ETag']
    def snapshot(self):
        return {name:[dict(row) for row in self.db.session.execute(text('SELECT * FROM '+name+' ORDER BY id')).mappings()] for name in ['recurring_booking','booking','aircraft','users','squawk']}
    def close(self):event.remove(self.db.session,'before_commit',self.commit_listener);event.remove(self.db.engine,'before_cursor_execute',self.listener);self.db.session.remove();self.db.engine.dispose();self.context.pop()
class Recurring(unittest.TestCase):
    def setUp(self):self.f=Fixture();self.addCleanup(self.f.close)
    def test_owner_record_is_real_and_wall_clock_is_literal(self):
        response=self.f.call();self.assertEqual(response.status_code,200);self.assertEqual(response.json['booking']['start_time'],'10:30');self.assertEqual(response.json['booking']['student_id'],'1');self.assertEqual(response.headers['ETag'],'"'+response.json['revision']+'"')
    def test_admin_record_is_reachable(self):
        self.f.login(3);self.assertEqual(self.f.call(ADMIN).status_code,200)
    def test_owner_update_is_real_and_preserves_identity(self):
        before=self.f.snapshot();value=self.f.payload();value.update(day_of_week=4,start_time='13:45',duration_hours=1.5);tag=self.f.tag();response=self.f.call(method='PUT',data=value,headers={'If-Match':tag});self.assertEqual(response.status_code,200);self.f.db.session.expire_all();row=self.f.db.session.get(self.f.models.RecurringBooking,1);self.assertEqual((row.day_of_week,row.start_time,row.duration_hours),(4,time(13,45),1.5));after=self.f.snapshot();self.assertEqual(before['recurring_booking'][0]['student_id'],after['recurring_booking'][0]['student_id']);self.assertEqual(before['recurring_booking'][0]['created_at'],after['recurring_booking'][0]['created_at']);self.assertEqual(before['booking'],after['booking']);self.assertEqual(before['aircraft'],after['aircraft']);self.assertEqual(response.headers['ETag'],self.f.tag());self.assertNotEqual(response.headers['ETag'],tag)
    def test_role_owner_and_anonymous_refusals_preserve_rows(self):
        before=self.f.snapshot()
        for ident,path,status in [(None,OWNER,302),(4,OWNER,404),(3,OWNER,404),(1,ADMIN,302),(2,ADMIN,302)]:
            self.f.login(ident)
            for method in ['GET','PUT','DELETE']:
                with self.subTest(identity=ident,path=path,method=method):self.assertEqual(self.f.call(path,method,data=self.f.payload() if method=='PUT' else None,headers={'If-Match':'"'+'0'*64+'"'}).status_code,status)
        self.assertEqual(before,self.f.snapshot())
    def test_missing_invalid_and_stale_revisions_refuse(self):
        before=self.f.snapshot()
        for headers,status in [({},428),({'If-Match':'*'},400),({'If-Match':'"'+'0'*64+'"'},412)]:
            for method in ['PUT','DELETE']:
                with self.subTest(method=method,status=status):self.assertEqual(self.f.call(method=method,data=self.f.payload() if method=='PUT' else None,headers=headers).status_code,status)
        self.assertEqual(before,self.f.snapshot())
    def test_csrf_missing_invalid_refuse_even_with_a_current_revision(self):
        before=self.f.snapshot();tag=self.f.tag()
        for csrf in [False,'invalid']:
            for method in ['PUT','DELETE']:
                with self.subTest(csrf=csrf,method=method):self.assertEqual(self.f.call(method=method,data=self.f.payload() if method=='PUT' else None,csrf=csrf,headers={'If-Match':tag}).status_code,400)
        self.assertEqual(before,self.f.snapshot())
    def test_unknown_duplicate_nonobject_and_nonfinite_json_refuse(self):
        before=self.f.snapshot();tag=self.f.tag();base=json.dumps(self.f.payload())
        for raw,status in [('[]',422),('{"x":1,"x":2}',400),(base[:-1]+',"student_id":4}',422),(base.replace('"duration_hours": 1','"duration_hours": NaN'),400),(base.replace('"duration_hours": 1','"duration_hours": Infinity'),400),('{',400),('null',422)]:
            with self.subTest(raw=raw[:40],status=status):self.assertEqual(self.f.call(method='PUT',raw=raw,headers={'If-Match':tag}).status_code,status)
        self.assertEqual(before,self.f.snapshot())
    def test_malformed_schedule_fields_refuse_without_writes(self):
        before=self.f.snapshot();tag=self.f.tag()
        cases=[('aircraft_id',True),('aircraft_id',0),('aircraft_id',999),('instructor_id',5),('instructor_id',1),('day_of_week',True),('day_of_week',7),('duration_hours',True),('duration_hours',9),('duration_hours',0),('start_time','1:30'),('start_time','25:00'),('start_time','10:30Z'),('start_date','2000-01-01'),('start_date','2030-02-30'),('end_date','2000-01-01'),('status','active')]
        for name,value in cases:
            data=self.f.payload();data[name]=value
            with self.subTest(field=name,value=value):self.assertEqual(self.f.call(method='PUT',data=data,headers={'If-Match':tag}).status_code,422)
        self.assertEqual(before,self.f.snapshot())
    def test_body_bounds_include_unknown_length_streams(self):
        tag=self.f.tag();base=json.dumps(self.f.payload()).encode();before=self.f.snapshot()
        for size,status in [(8192,200),(8193,413)]:
            raw=base+b' '*(size-len(base))
            for unknown in [False,True]:
                extra={'wsgi.input':io.BytesIO(raw),'wsgi.input_terminated':True,'CONTENT_LENGTH':''} if unknown else None
                with self.subTest(size=size,unknownLength=unknown):self.assertEqual(self.f.call(method='PUT',raw=raw if not unknown else None,headers={'If-Match':tag,'Content-Type':'application/json'},environ=extra).status_code,status)
        self.assertEqual(before,self.f.snapshot())
    def test_delete_has_no_body_and_preserves_linked_bookings(self):
        tag=self.f.tag();self.assertEqual(self.f.call(method='DELETE',raw='{}',headers={'If-Match':tag}).status_code,400);row=self.f.db.session.get(self.f.models.RecurringBooking,1);self.f.db.session.add(self.f.models.Booking(id=1,student_id=1,aircraft_id=1,recurring_booking_id=1,start_time=row.start_date,end_time=row.start_date+timedelta(hours=1),status='completed'));self.f.db.session.commit();before=self.f.snapshot();self.assertEqual(self.f.call(method='DELETE',headers={'If-Match':tag}).status_code,409);self.assertEqual(before,self.f.snapshot())
    def test_unlinked_delete_is_real(self):
        before=self.f.snapshot();response=self.f.call(method='DELETE',headers={'If-Match':self.f.tag()});self.assertEqual(response.status_code,200);after=self.f.snapshot();self.assertEqual(after['recurring_booking'],[]);self.assertEqual(before['booking'],after['booking']);self.assertEqual(before['aircraft'],after['aircraft']);self.assertEqual(before['users'],after['users'])
    def test_admin_can_pause_grounded_schedule_and_activation_rechecks(self):
        self.f.login(3);self.f.db.session.get(self.f.models.Aircraft,1).status='maintenance';self.f.db.session.commit();data=self.f.payload(True);data['status']='inactive';response=self.f.call(ADMIN,'PUT',data=data,headers={'If-Match':self.f.tag(ADMIN)});self.assertEqual(response.status_code,200);data['status']='active';self.assertEqual(self.f.call(ADMIN,'PUT',data=data,headers={'If-Match':self.f.tag(ADMIN)}).status_code,422)
    def test_post_read_grounding_and_query_failure_refuse(self):
        tag=self.f.tag();self.f.db.session.add(self.f.models.Squawk(aircraft_id=1,reported_by_id=1,description='Synthetic',ground_airplane=True,status='in_progress'));self.f.db.session.commit();before=self.f.snapshot();self.assertEqual(self.f.call(method='PUT',data=self.f.payload(),headers={'If-Match':tag}).status_code,422);self.assertEqual(before,self.f.snapshot());self.f.read_fault=True;response=self.f.call();self.f.read_fault=False;self.assertEqual(response.status_code,503);self.assertNotIn('MUST_NOT_PUBLISH',response.get_data(as_text=True))
    def test_controlled_conditional_write_race_does_not_overwrite(self):
        before=self.f.snapshot();tag=self.f.tag();self.f.race=True;data=self.f.payload();data['duration_hours']=2;response=self.f.call(method='PUT',data=data,headers={'If-Match':tag});self.assertEqual(response.status_code,412);self.assertEqual(self.f.races,1);self.assertEqual(before,self.f.snapshot())
    def test_write_and_commit_failures_rollback_without_disclosure(self):
        before=self.f.snapshot();tag=self.f.tag()
        for flag in ['write_fault','commit_fault']:
            setattr(self.f,flag,True);response=self.f.call(method='PUT',data=self.f.payload(),headers={'If-Match':tag});setattr(self.f,flag,False);self.assertEqual(response.status_code,503);self.assertNotIn('MUST_NOT_PUBLISH',response.get_data(as_text=True));self.assertEqual(before,self.f.snapshot())
    def test_historical_unchanged_start_date_and_nullable_fields_survive(self):
        self.f.db.session.get(self.f.models.RecurringBooking,1).start_date=datetime(2020,1,1);self.f.db.session.commit();data=self.f.payload();data['instructor_id']=None;self.assertEqual(self.f.call(method='PUT',data=data,headers={'If-Match':self.f.tag()}).status_code,200)
    def test_fullwidth_resource_ids_roundtrip_as_strings(self):
        ident=9007199254740993;self.f.db.session.add(self.f.models.Aircraft(id=ident,registration='ZZLARGE',make='Synthetic',model='Owned',rate_per_hour=100,status='available'));self.f.db.session.get(self.f.models.RecurringBooking,1).aircraft_id=ident;self.f.db.session.commit();response=self.f.call();self.assertEqual(response.status_code,200);self.assertEqual(response.json['booking']['aircraft_id'],str(ident));data=self.f.payload();data['aircraft_id']=str(ident);self.assertEqual(self.f.call(method='PUT',data=data,headers={'If-Match':self.f.tag()}).status_code,200);data['aircraft_id']=ident;before=self.f.snapshot();self.assertEqual(self.f.call(method='PUT',data=data,headers={'If-Match':self.f.tag()}).status_code,422);self.assertEqual(before,self.f.snapshot())
    def test_owning_availability_reader_failure_is_closed(self):
        before=self.f.snapshot();tag=self.f.tag();self.f.availability_fault=True;response=self.f.call(method='PUT',data=self.f.payload(),headers={'If-Match':tag});self.f.availability_fault=False;self.assertEqual(response.status_code,503);self.assertNotIn('MUST_NOT_PUBLISH',response.get_data(as_text=True));self.assertEqual(before,self.f.snapshot())
    def test_actual_page_templates_keep_clock_and_form_ownership(self):
        self.f.db.session.get(self.f.models.User,1).first_name='<img src=x onerror=alert(1)>';self.f.db.session.commit()
        for ident,path,create in [(1,'/recurring',True),(3,'/admin/recurring-bookings',False)]:
            self.f.login(ident);response=self.f.call(path);body=response.get_data(as_text=True)
            with self.subTest(identity=ident,path=path):
                self.assertEqual(response.status_code,200);self.assertIn('Wednesday 10:30',body);self.assertIn('No time zone is recorded',body);self.assertEqual(body.count('id="recurringEditModal"'),1);self.assertEqual(body.count('id="recurring-edit-form"'),1);self.assertEqual(body.count('id="createRecurringModal"'),1 if create else 0);self.assertNotIn('<img src=x',body);self.assertIn('&lt;img',body);self.assertNotIn('onclick=',body);self.assertNotIn('utc-datetime',body)
                if create:self.assertIn('action="/api/v2/forms/recurring-schedules"',body)
    def test_revision_observes_every_current_model_column(self):
        self.assertEqual(set(self.f.scope['_COLUMNS']),{column.name for column in self.f.models.RecurringBooking.__table__.columns})
    def test_wrong_mimetype_is_refused_before_csrf_reads_a_form_body(self):
        raw=b'padding='+b'X'*(8193-8);stream=io.BytesIO(raw);before=self.f.snapshot();response=self.f.call(method='PUT',headers={'If-Match':self.f.tag(),'Content-Type':'application/x-www-form-urlencoded'},environ={'wsgi.input':stream,'CONTENT_LENGTH':str(len(raw))});self.assertEqual(response.status_code,415);self.assertEqual(stream.tell(),0);self.assertEqual(before,self.f.snapshot())
        raw=b'X'*8193;stream=io.BytesIO(raw);response=self.f.call(method='DELETE',headers={'If-Match':self.f.tag(),'Content-Type':'application/x-www-form-urlencoded'},environ={'wsgi.input':stream,'CONTENT_LENGTH':'','wsgi.input_terminated':True});self.assertEqual(response.status_code,400);self.assertEqual(stream.tell(),0)
    def test_factory_orders_data_free_admission_before_csrf_initialization(self):
        tree=ast.parse((APP/'app/__init__.py').read_text());factory,=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='create_app'];source=ast.get_source_segment((APP/'app/__init__.py').read_text(),factory);self.assertLess(source.index('app.before_request(recurring_request_admission)'),source.index('csrf.init_app(app)'));self.assertEqual(self.f.scope['RECURRING_MAX_JSON_BODY'],8192)
    def test_ids_headers_head_options_and_method_contract(self):
        for value in ['0','01','-1','9223372036854775808','%D9%A1']:
            with self.subTest(identity=value):self.assertEqual(self.f.call('/recurring-bookings/'+value).status_code,400)
        self.assertEqual(self.f.call('/recurring-bookings/999').status_code,404);response=self.f.call();self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff');self.assertEqual(self.f.call(method='HEAD').data,b'');self.f.login(None);self.assertEqual(self.f.call(method='OPTIONS').status_code,200)
class RecordingResult(unittest.TextTestResult):
    def __init__(self,*args,**kwargs):super().__init__(*args,**kwargs);self.subcases=[]
    def addSubTest(self,test,subtest,error):self.subcases.append(dict(method=test._testMethodName,parameters=dict(subtest.params),passed=error is None));super().addSubTest(test,subtest,error)
class Runner(unittest.TextTestRunner):resultclass=RecordingResult
if __name__=='__main__':
    program=unittest.main(exit=False,testRunner=Runner);result=program.result;record=dict(methods=result.testsRun,subcases=result.subcases,failures=len(result.failures),errors=len(result.errors),skipped=len(result.skipped),exitCode=0 if result.wasSuccessful() else 1);target=os.environ.get('AVIATION_RECURRING_RESULT')
    if target:
        p=Path(target)
        if not p.is_absolute() or not p.parent.is_dir():raise RuntimeError('Fresh absolute private result required')
        p.open('x').write(json.dumps(record,indent=2)+'\n')
    sys.exit(record['exitCode'])
