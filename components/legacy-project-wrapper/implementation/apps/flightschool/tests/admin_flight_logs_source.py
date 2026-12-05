"""Selected actual School flight-log routes/models/templates in owned SQLite only."""
import ast
from datetime import datetime, timedelta, timezone
from functools import wraps
import hashlib,json,math,os,re,sys,unittest
from pathlib import Path
from types import SimpleNamespace
from flask import Flask,Blueprint,render_template,flash,redirect,url_for,request,jsonify,make_response,current_app
from flask_login import LoginManager,UserMixin,AnonymousUserMixin,current_user,login_required
from flask_sqlalchemy import SQLAlchemy
from jinja2 import ChoiceLoader,DictLoader,FileSystemLoader
from sqlalchemy import Text,cast,event,func,text
from sqlalchemy.exc import SQLAlchemyError,OperationalError
APP=Path(os.environ.get('AVIATION_FLIGHT_LOG_SOURCE',Path(__file__).resolve().parents[1]))
LABEL='Synthetic <script>alert(1)</script> & "quoted" pilot'
class Fixture:
    def __init__(self):
        self.app=Flask('flight_log_source_fixture',static_folder=None)
        self.app.config.update(TESTING=True,PROPAGATE_EXCEPTIONS=False,SECRET_KEY='owned-flight-log-fixture-only',SQLALCHEMY_DATABASE_URI='sqlite:///:memory:')
        self.db=SQLAlchemy(self.app);manager=LoginManager(self.app);manager.login_view='auth.login'
        scope=dict(globals(),__name__='_isolated_flight_log_source',db=self.db,admin_bp=Blueprint('admin',__name__),login_manager=manager)
        tree=ast.parse((APP/'app/models.py').read_text());classes=[n for n in tree.body if isinstance(n,ast.ClassDef)];exec(compile(ast.Module(body=classes,type_ignores=[]),'<actual-school-models>','exec'),scope);self.models=SimpleNamespace(**{n.name:scope[n.name] for n in classes})
        self.scope=scope
        for helper in ['flight_log_numbers.py','flight_log_data.py','flight_log_views.py','flight_log_exports.py']:
            nodes=[node for node in ast.parse((APP/'app'/helper).read_text()).body if not (isinstance(node,ast.ImportFrom) and (node.module=='app' or node.module.startswith('app.')))]
            previous_file=scope.get('__file__');scope['__file__']=str(APP/'app'/helper)
            exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-'+helper+'>','exec'),scope)
            if helper!='flight_log_exports.py':scope['__file__']=previous_file
        tree=ast.parse((APP/'app/routes/admin.py').read_text());selected=[n for n in tree.body if isinstance(n,ast.FunctionDef) and (n.name.startswith('_flight_log_') or n.name in {'admin_required','_audit_response','flight_logs','manage_flight_log'})];exec(compile(ast.Module(body=selected,type_ignores=[]),'<actual-admin-flight-log-source>','exec'),scope)
        tree=ast.parse((APP/'app/__init__.py').read_text());loader,=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='load_user'];exec(compile(ast.Module(body=[loader],type_ignores=[]),'<actual-user-loader>','exec'),scope)
        self.app.register_blueprint(scope['admin_bp'],url_prefix='/admin');self.app.add_url_rule('/',endpoint='main.index',view_func=lambda:'Owned fixture home');self.app.add_url_rule('/auth/login',endpoint='auth.login',view_func=lambda:'Owned fixture login')
        self.app.jinja_loader=ChoiceLoader([DictLoader({'admin/base.html':'<!doctype html><html><body>{% block content %}{% endblock %}</body></html>'}),FileSystemLoader(str(APP/'app/templates'))])
        self.context=self.app.app_context();self.context.push();self.db.create_all();self.fail_reads=False;self.reads=[];self.writes=[]
        for ident,role in [(1,'student'),(2,'instructor'),(3,'admin')]:self.db.session.add(self.models.User(id=ident,email=str(ident)+'@example.invalid',first_name=LABEL if ident==1 else 'Synthetic',last_name='Fixture',role=role,status='active',is_admin=role=='admin',is_instructor=role=='instructor',password_hash='UNSELECTED_PASSWORD',google_calendar_token='UNSELECTED_TOKEN'))
        self.db.session.add(self.models.Aircraft(id=1,registration='ZZFIXTURE',make='Synthetic',model='Owned',rate_per_hour=100,status='available'));self.db.session.add(self.models.Booking(id=1,student_id=1,aircraft_id=1,start_time=datetime(2026,1,1,12),end_time=datetime(2026,1,1,13),status='completed'));self.db.session.commit()
        @event.listens_for(self.db.engine,'before_cursor_execute')
        def observe(connection,cursor,statement,parameters,context,executemany):
            if statement.lstrip().upper().startswith('SELECT') and re.search(r'\bFROM\s+flight_log\b',statement,re.I):
                self.reads.append((statement,parameters))
                if self.fail_reads:raise OperationalError('Synthetic flight read',{},Exception('MUST_NOT_PUBLISH'))
            if statement.lstrip().upper().startswith(('UPDATE','DELETE','INSERT')):self.writes.append(statement)
        self.listener=observe;self.client=self.app.test_client();self.login()
    def login(self,ident=3):
        with self.client.session_transaction() as session:
            session.clear()
            if ident:session.update(_user_id=str(ident),_fresh=True)
    def seed(self,count=1):
        for ident in range(1,count+1):self.db.session.add(self.models.FlightLog(id=ident,booking_id=1,aircraft_id=1,user_id=1,flight_date=datetime(2026,1,1,12),route='Synthetic route '+str(ident),departure_airport='ZZZZ',arrival_airport='YYYY',remarks=LABEL,pic_time=1.25,sic_time=.5,landings_day=2,landings_night=0,approach_types=['Synthetic ILS']))
        self.db.session.commit();self.reads.clear();self.writes.clear()
    def get(self,path='/admin/flight-logs',method='GET'):
        with self.app.app_context():return self.client.open(path,method=method)
    def snapshot(self):
        self.db.session.expire_all();return self.db.session.execute(text('SELECT * FROM flight_log ORDER BY id')).mappings().all()
    def close(self):event.remove(self.db.engine,'before_cursor_execute',self.listener);self.db.session.remove();self.db.engine.dispose();self.context.pop()
class FlightLogs(unittest.TestCase):
    def setUp(self):self.f=Fixture();self.addCleanup(self.f.close)
    def test_populated_page_uses_actual_pilot_and_view_link(self):
        self.f.seed();response=self.f.get();body=response.get_data(as_text=True);self.assertEqual(response.status_code,200);self.assertIn('Synthetic route 1',body);self.assertIn('/admin/flight-logs/1',body);self.assertIn('Pilot',body);self.assertNotIn('<script>alert(1)</script>',body);self.assertIn('&lt;script&gt;',body);self.assertNotIn('editLogModal',body);self.assertNotIn('saveLog(',body)
    def test_detail_is_reachable_with_actual_fields(self):
        self.f.seed();response=self.f.get('/admin/flight-logs/1');body=response.get_data(as_text=True);self.assertEqual(response.status_code,200);self.assertIn('Synthetic route 1',body);self.assertIn('PIC hours',body);self.assertIn('1.25',body);self.assertIn('SIC hours',body);self.assertIn('0.5',body);self.assertIn('Corrections and deletion',body);self.assertNotIn('<script>alert(1)</script>',body)
    def test_empty_page_has_an_explicit_state(self):
        response=self.f.get();self.assertEqual(response.status_code,200);self.assertIn('No flight logs',response.get_data(as_text=True))
    def test_signed_session_and_admin_precede_flight_data_reads(self):
        self.f.seed()
        for ident in [None,1,2]:
            self.f.login(ident)
            for path in ['/admin/flight-logs','/admin/flight-logs/1']:
                with self.subTest(identity=ident,path=path):self.assertEqual(self.f.get(path).status_code,302)
        self.assertEqual(self.f.reads,[])
    def test_cursor_page_is_bounded_ordered_and_exclusive(self):
        self.f.seed(25);first=self.f.get();body=first.get_data(as_text=True);self.assertEqual(first.status_code,200);self.assertIn('before=6',body);self.assertIn('Synthetic route 25',body);self.assertNotIn('Synthetic route 5<',body);self.assertEqual(len(self.f.reads),1);self.assertIn(21,self.f.reads[0][1]);self.assertNotIn('count(',self.f.reads[0][0].lower())
        second=self.f.get('/admin/flight-logs?before=6');self.assertEqual(second.status_code,200);self.assertIn('Synthetic route 5',second.get_data(as_text=True));self.assertNotIn('Synthetic route 6<',second.get_data(as_text=True))
    def test_invalid_cursors_refuse_before_data_queries(self):
        self.f.seed()
        for value in ['','0','01','-1','1.0','%20','9223372036854775808','99999999999999999999','1&before=2','%D9%A1']:
            with self.subTest(value=value):self.assertEqual(self.f.get('/admin/flight-logs?before='+value).status_code,400)
        self.assertEqual(self.f.reads,[])
    def test_canonical_detail_identity_and_missing_state(self):
        self.f.seed()
        for value in ['0','01','-1','1.0','9223372036854775808','99999999999999999999','%D9%A1']:
            with self.subTest(value=value):self.assertEqual(self.f.get('/admin/flight-logs/'+value).status_code,400)
        self.assertEqual(self.f.reads,[]);self.assertEqual(self.f.get('/admin/flight-logs/999').status_code,404)
    def test_summary_projection_omits_large_fields_and_credentials(self):
        self.f.seed();self.assertEqual(self.f.get().status_code,200);self.assertEqual(len(self.f.reads),1);statement=self.f.reads[0][0].lower();self.assertNotIn('flight_log.remarks',statement);self.assertNotIn('approach_types',statement);self.assertNotIn('password',statement);self.assertNotIn('token',statement)
    def test_bounded_details_are_labeled_and_stored_bytes_unchanged(self):
        self.f.seed();self.f.db.session.execute(text('UPDATE flight_log SET remarks=:value, approach_types=:types WHERE id=1'),dict(value='<'+('W'*100000),types='['+('X'*100000)));self.f.db.session.commit();before=self.f.snapshot();self.f.reads.clear();self.f.writes.clear();response=self.f.get('/admin/flight-logs/1');body=response.get_data(as_text=True);self.assertEqual(response.status_code,200);self.assertIn('Truncated',body);self.assertLess(len(response.data),131073);self.assertNotIn('W'*4097,body);self.assertNotIn('X'*1025,body);self.assertEqual(before,self.f.snapshot());self.assertEqual(self.f.writes,[]);self.assertIn('substr(',self.f.reads[0][0].lower())
    def test_unknown_relations_and_nonfinite_hours_are_explicit(self):
        self.f.seed();self.f.db.session.execute(text('UPDATE flight_log SET user_id=999, aircraft_id=999, pic_time=:value WHERE id=1'),dict(value=float('inf')));self.f.db.session.commit();response=self.f.get('/admin/flight-logs/1');body=response.get_data(as_text=True);self.assertEqual(response.status_code,200);self.assertIn('Unknown pilot',body);self.assertIn('Unknown aircraft',body);self.assertIn('Unavailable',body);self.assertNotIn('Infinity',body)
    def test_read_failures_are_fixed_unavailable_without_disclosure(self):
        self.f.seed();before=self.f.snapshot();self.f.fail_reads=True
        for path in ['/admin/flight-logs','/admin/flight-logs/1']:
            with self.subTest(path=path):
                response=self.f.get(path);self.assertEqual(response.status_code,503);body=response.get_data(as_text=True);self.assertIn('unavailable',body);self.assertNotIn('MUST_NOT_PUBLISH',body);self.assertNotIn('No flight logs',body)
        self.f.fail_reads=False;self.assertEqual(before,self.f.snapshot())
    def test_corrupt_date_is_unavailable_without_source_exception(self):
        self.f.seed();self.f.db.session.execute(text("UPDATE flight_log SET flight_date='malformed' WHERE id=1"));self.f.db.session.commit();response=self.f.get('/admin/flight-logs/1');self.assertEqual(response.status_code,503);self.assertNotIn('malformed',response.get_data(as_text=True))
    def test_data_and_error_responses_are_noncacheable(self):
        self.f.seed()
        for path in ['/admin/flight-logs','/admin/flight-logs/1','/admin/flight-logs/999','/admin/flight-logs?before=0']:
            with self.subTest(path=path):
                response=self.f.get(path);self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
    def test_implicit_methods_and_mutation_refusals_preserve_state(self):
        self.f.seed();before=self.f.snapshot();self.f.writes.clear()
        for path in ['/admin/flight-logs','/admin/flight-logs/1']:
            with self.subTest(method='HEAD',path=path):response=self.f.get(path,'HEAD');self.assertEqual(response.status_code,200);self.assertEqual(response.data,b'')
            for method in ['POST','PUT','PATCH','DELETE']:
                with self.subTest(method=method,path=path):self.assertEqual(self.f.get(path,method).status_code,405)
        self.f.reads.clear();self.f.login(None)
        for path in ['/admin/flight-logs','/admin/flight-logs/1']:
            with self.subTest(method='OPTIONS',path=path):self.assertEqual(self.f.get(path,'OPTIONS').status_code,200)
        self.assertEqual(self.f.reads,[]);self.assertEqual(before,self.f.snapshot());self.assertEqual(self.f.writes,[])
class RecordingResult(unittest.TextTestResult):
    def __init__(self,*args,**kwargs):super().__init__(*args,**kwargs);self.subcases=[]
    def addSubTest(self,test,subtest,error):self.subcases.append(dict(method=test._testMethodName,parameters=dict(subtest.params),passed=error is None));super().addSubTest(test,subtest,error)
class Runner(unittest.TextTestRunner):resultclass=RecordingResult
if __name__=='__main__':
    program=unittest.main(exit=False,testRunner=Runner);result=program.result;record=dict(methods=result.testsRun,subcases=result.subcases,failures=len(result.failures),errors=len(result.errors),skipped=len(result.skipped),exitCode=0 if result.wasSuccessful() else 1)
    target=os.environ.get('AVIATION_FLIGHT_LOG_RESULT')
    if target:
        p=Path(target)
        if not p.is_absolute() or not p.parent.is_dir():raise RuntimeError('A fresh absolute private result is required')
        p.open('x').write(json.dumps(record,indent=2)+'\n')
    sys.exit(record['exitCode'])
