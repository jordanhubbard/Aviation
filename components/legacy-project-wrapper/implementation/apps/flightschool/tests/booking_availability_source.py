from functools import wraps
"""Actual selected School models/form/routes in owned SQLite; no app import or listener."""
import ast
import importlib.util
from datetime import datetime, timedelta, timezone, time
from pathlib import Path
from types import SimpleNamespace
import os
import re
import json
import math
import hashlib
import sys
import unittest
from flask import Flask, Blueprint, flash, redirect, url_for, request, jsonify, current_app, make_response
from flask_login import LoginManager, UserMixin, AnonymousUserMixin, current_user, login_required
from flask_sqlalchemy import SQLAlchemy
from flask_wtf import FlaskForm
from flask_wtf.csrf import CSRFProtect, generate_csrf
from wtforms import SelectField, DateTimeField, IntegerField, TextAreaField, SubmitField
from wtforms.validators import DataRequired, Optional, NumberRange
from sqlalchemy import event, text, func
from sqlalchemy.exc import SQLAlchemyError

APP = Path(os.environ.get('AVIATION_AVAILABILITY_SOURCE', Path(__file__).resolve().parents[1]))
KINDS = {'booking':'/create', 'recurring':'/recurring/create', 'waitlist':'/waitlist/join'}

class Fixture:
    def __init__(self, condition='available', squawk_status='open'):
        self.app=Flask('availability_source_fixture',static_folder=None)
        self.app.config.update(TESTING=True, PROPAGATE_EXCEPTIONS=False, SECRET_KEY='synthetic-availability-only', SQLALCHEMY_DATABASE_URI='sqlite:///:memory:')
        self.db=SQLAlchemy(self.app);CSRFProtect(self.app)
        self.write_fault=False;self.failed_writes=0
        self.read_fault=False;self.failed_reads=0;self.change_after_validation=False;self.changed_after_validation=False
        manager=LoginManager(self.app);manager.login_view='auth.login'
        self.rendered=[]
        def render(name,**values):
            form=values.get('form');planes=values.get('available_aircraft',values.get('aircraft_list',[]))
            body=dict(template=name,choices=[n for n,label in form.aircraft_id.choices] if form else [a.id for a in planes],errors=form.errors if form else {},notes=form.notes.data if form else None)
            if not form and 'aircraft_choices' in values:body['choices']=[int(item['id']) for item in values['aircraft_choices']]
            self.rendered.append(body);return json.dumps(body)
        # Time/presentation adapters are controlled UTC inputs, not timezone or whole-template proof.
        scope=dict(globals(),__name__='_isolated_availability_source',db=self.db,app=self.app,login_manager=manager,
                   render_template=render,utcnow=lambda:datetime.now(timezone.utc),
                   to_utc=lambda value:value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc),
                   format_datetime=lambda value,format_str='%Y-%m-%d %H:%M:%S':value.strftime(format_str))
        clock_tree=ast.parse((APP/'app/utils/datetime_utils.py').read_text())
        stored_helpers=[n for n in clock_tree.body if isinstance(n,ast.FunctionDef) and n.name=='as_stored_utc']
        if stored_helpers:exec(compile(ast.Module(body=stored_helpers,type_ignores=[]),'<actual-stored-utc-helper>','exec'),scope)
        self.scope=scope
        outcome_path=APP/'app/form_admission.py'
        if outcome_path.exists():
            outcome_spec=importlib.util.spec_from_file_location('owned_actual_form_outcomes',outcome_path)
            outcome_module=importlib.util.module_from_spec(outcome_spec);outcome_spec.loader.exec_module(outcome_module)
            scope['bounded_form_outcome']=outcome_module.bounded_form_outcome
            if hasattr(outcome_module,'booking_input_datetime'):scope['booking_input_datetime']=outcome_module.booking_input_datetime
        tree=ast.parse((APP/'app/models.py').read_text());models=[n for n in tree.body if isinstance(n,ast.ClassDef)]
        exec(compile(ast.Module(body=models,type_ignores=[]),'<actual-school-models>','exec'),scope)
        self.models=SimpleNamespace(**{n.name:scope[n.name] for n in models})
        tree=ast.parse((APP/'app/forms.py').read_text());form,=[n for n in tree.body if isinstance(n,ast.ClassDef) and n.name=='BookingForm']
        exec(compile(ast.Module(body=[form],type_ignores=[]),'<actual-booking-form>','exec'),scope)
        original=scope['BookingForm'].validate_on_submit
        def validate_then_change(form):
            valid=original(form)
            if valid and self.change_after_validation:
                self.db.session.add(self.models.Squawk(aircraft_id=1,reported_by_id=1,description='Synthetic late grounding',ground_airplane=True,status='open'))
                self.db.session.commit();self.changed_after_validation=True
            return valid
        scope['BookingForm'].validate_on_submit=validate_then_change
        helper_tree=ast.parse((APP/'app/scheduling.py').read_text())
        helper_names={'_available_aircraft','_bookable_aircraft','recurring_page','_recurring_wire','_recurring_values','_recurring_rollback','_recurring_id'}
        helpers=[n for n in helper_tree.body if isinstance(n,ast.FunctionDef) and n.name in helper_names or isinstance(n,ast.ClassDef) and n.name=='RecurringError' or isinstance(n,ast.Assign) and all(isinstance(t,ast.Name) and t.id in {'_COLUMNS','_FIELDS','_STATUSES'} for t in n.targets)]
        exec(compile(ast.Module(body=helpers,type_ignores=[]),'<actual-shared-school-scheduling-helpers>','exec'),scope)
        numbers_path=APP/'app/flight_log_numbers.py'
        if numbers_path.exists():
            nodes=[node for node in ast.parse(numbers_path.read_text()).body if not (isinstance(node,ast.ImportFrom) and (node.module=='app' or node.module.startswith('app.')))]
            exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-flight-log-numbers>','exec'),scope)
        dashboard_path=APP/'app/dashboard.py'
        if dashboard_path.exists():
            nodes=[node for node in ast.parse(dashboard_path.read_text()).body if not (isinstance(node,ast.ImportFrom) and (node.module=='app' or node.module.startswith('app.')))]
            exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-dashboard-helpers>','exec'),scope)
        tree=ast.parse((APP/'app/routes/booking.py').read_text())
        names={'booking_access_required','cancel_booking','_dashboard_response','_dashboard_failure','dashboard','recurring_bookings','create_recurring_booking','waitlist','join_waitlist','create_booking','_available_aircraft','_bookable_aircraft'}
        selected=[n for n in tree.body if (isinstance(n,ast.FunctionDef) and n.name in names) or (isinstance(n,ast.Assign) and any(isinstance(t,ast.Name) and t.id=='booking_bp' for t in n.targets))]
        exec(compile(ast.Module(body=selected,type_ignores=[]),'<actual-booking-routes>','exec'),scope)
        self.app.register_blueprint(scope['booking_bp'])
        self.app.add_url_rule('/auth/login',endpoint='auth.login',view_func=lambda:'Synthetic fixture login')
        self.app.add_url_rule('/fixture-token',view_func=lambda:generate_csrf())
        tree=ast.parse((APP/'app/__init__.py').read_text());loader,=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='load_user']
        factory,=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='create_app'];handler,=[n for n in factory.body if isinstance(n,ast.FunctionDef) and n.name=='internal_error']
        exec(compile(ast.Module(body=[loader,handler],type_ignores=[]),'<actual-user-loader-and-error-handler>','exec'),scope)
        self.context=self.app.app_context();self.context.push();self.db.create_all()
        for ident,role in [(1,'student'),(2,'instructor'),(3,'admin')]:
            self.db.session.add(self.models.User(id=ident,email=f'{ident}@example.invalid',first_name='Synthetic',last_name=str(ident),role=role,status='active',is_instructor=role=='instructor',is_admin=role=='admin'))
        for ident,registration in [(1,'ZZFIXTURE'),(2,'AAFIXTURE')]:
            self.db.session.add(self.models.Aircraft(id=ident,registration=registration,make='Fixture',model='Owned',rate_per_hour=100,status='available',hobbs_time=100,tach_time=90,time_to_next_100hr=80))
        self.db.session.commit();plane=self.db.session.get(self.models.Aircraft,1)
        if condition=='grounded':
            self.db.session.add(self.models.Squawk(id=1,aircraft_id=1,reported_by_id=1,description='Synthetic grounding',ground_airplane=True,status='open'));self.db.session.commit()
            self.db.session.execute(text('UPDATE squawk SET status=:status WHERE id=1'),{'status':squawk_status})
        elif condition=='100hr':plane.time_to_next_100hr=.9
        elif condition=='100hr-boundary':plane.time_to_next_100hr=1
        elif condition=='annual':plane.date_of_next_annual=datetime.now(timezone.utc).date()
        elif condition=='future-annual':plane.date_of_next_annual=(datetime.now(timezone.utc)+timedelta(days=3)).date()
        elif condition=='maintenance':plane.status='maintenance'
        self.db.session.commit();self.client=self.app.test_client();self.login()
        @event.listens_for(self.db.engine,'before_cursor_execute')
        def fail(connection,cursor,statement,parameters,context,executemany):
            if self.read_fault and re.search(r'\bFROM\s+"?squawk"?\b',statement,re.I):
                self.failed_reads+=1;raise RuntimeError('Synthetic availability reader refusal')
        self.read_listener=fail
        @event.listens_for(self.db.session,'before_flush')
        def fail_write(session,context,instances):
            if self.write_fault and any(isinstance(row,(self.models.Booking,self.models.RecurringBooking,self.models.WaitlistEntry)) for row in session.new):
                self.failed_writes+=1;raise RuntimeError('Synthetic insertion refusal')
        self.write_listener=fail_write
    def render_actual_booking_template(self):
        from flask import render_template
        from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
        self.app.jinja_loader=ChoiceLoader([DictLoader({'base.html':'<!doctype html><html><head><title>{% block title %}{% endblock %}</title></head><body>{% block content %}{% endblock %}</body></html>'}),FileSystemLoader(str(APP/'app/templates'))])
        self.app.add_url_rule('/static/<path:filename>',endpoint='static',build_only=True)
        known={rule.endpoint for rule in self.app.url_map.iter_rules()}
        for endpoint,path in [('bounded_forms.create_booking','/api/v2/forms/booking'),('bounded_forms.create_recurring','/api/v2/forms/recurring'),('bounded_forms.create_recurring_schedule','/api/v2/forms/recurring-schedules'),('bounded_forms.join_waitlist','/api/v2/forms/waitlist')]:
            if endpoint not in known:self.app.add_url_rule(path,endpoint=endpoint,build_only=True)
        self.scope['render_template']=render_template
    def login(self,ident=1):
        with self.client.session_transaction() as session:
            session.clear()
            if ident:session.update(_user_id=str(ident),_fresh=True)
    def get(self,path):
        with self.app.app_context():return self.client.get(path)
    def post(self,kind,csrf=True,header_csrf=False,**changes):
        future=datetime.now(timezone.utc)+timedelta(days=30)
        data=dict(aircraft_id='1',instructor_id='0' if kind=='booking' else '',notes='Synthetic preserved notes',student_id='999')
        if kind=='booking':data.update(start_time=future.strftime('%Y-%m-%dT%H:%M'),duration='60')
        elif kind=='recurring':data.update(day_of_week='2',start_time='10:30',duration_hours='1',start_date=future.strftime('%Y-%m-%d'),end_date='')
        else:data.update(requested_date=future.strftime('%Y-%m-%d'),duration_hours='1',time_preference='morning')
        data.update(changes)
        headers={}
        if csrf is True:
            token=self.get('/fixture-token').get_data(as_text=True)
            if header_csrf:headers['X-CSRFToken']=token
            else:data['csrf_token']=token
        elif csrf:data['csrf_token']=csrf
        with self.app.app_context():return self.client.post(KINDS[kind],data=data,headers=headers)
    def rows(self):
        self.db.session.expire_all()
        return {kind:[dict(aircraft=row.aircraft_id,owner=row.student_id,status=row.status) for row in model.query.order_by(model.id)] for kind,model in [('booking',self.models.Booking),('recurring',self.models.RecurringBooking),('waitlist',self.models.WaitlistEntry)]}
    def snapshot(self):
        self.db.session.expire_all()
        return {kind:[{column.name:(value.isoformat() if isinstance(value,(datetime,)) or hasattr(value,'isoformat') else value)
                       for column in model.__table__.columns for value in [getattr(row,column.name)]}
                      for row in model.query.order_by(model.id)]
                for kind,model in [('booking',self.models.Booking),('recurring',self.models.RecurringBooking),('waitlist',self.models.WaitlistEntry)]}
    def close(self):
        event.remove(self.db.session,'before_flush',self.write_listener)
        event.remove(self.db.engine,'before_cursor_execute',self.read_listener);self.db.session.remove();self.db.engine.dispose();self.context.pop()

class Availability(unittest.TestCase):
    def fixture(self,*args,**kwargs):
        f=Fixture(*args,**kwargs);self.addCleanup(f.close);return f
    def test_grounded_aircraft_rejected_by_all_three_posts(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture('grounded');r=f.post(kind);self.assertEqual(r.status_code,200 if kind=='booking' else 302);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_current_inspection_and_status_refusals_are_not_bypassed(self):
        for condition in ['100hr','annual','maintenance']:
            for kind in KINDS:
                with self.subTest(condition=condition,kind=kind):
                    f=self.fixture(condition);f.post(kind);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_selectors_and_dashboard_use_the_same_current_policy(self):
        for path,expected in [('/dashboard',[2]),('/create',[2]),('/recurring',[2]),('/waitlist',[2])]:
            with self.subTest(path=path):
                f=self.fixture('grounded');r=f.get(path);self.assertEqual(r.status_code,200);self.assertEqual(r.get_json(force=True)['choices'],expected)
    def test_unresolved_status_never_releases_grounding(self):
        for status in ['in_progress','unknown',None]:
            with self.subTest(status=status):
                f=self.fixture('grounded',squawk_status=status);plane=f.db.session.get(f.models.Aircraft,1);self.assertFalse(plane.is_available);self.assertEqual(plane.availability_status,'Grounded: Open squawk requires grounding')
    def test_resolved_grounding_and_valid_boundaries_preserve_creation(self):
        for condition,status in [('available','open'),('grounded','resolved'),('100hr-boundary','open'),('future-annual','open')]:
            for kind in KINDS:
                with self.subTest(condition=condition,kind=kind):
                    f=self.fixture(condition,squawk_status=status);self.assertEqual(f.post(kind).status_code,302)
                    expected=dict(booking=[],recurring=[],waitlist=[]);expected[kind]=[dict(aircraft=1,owner=1,status='pending' if kind=='booking' else 'active')];self.assertEqual(f.rows(),expected)
    def test_valid_choices_keep_existing_order(self):
        f=self.fixture();self.assertEqual(f.get('/create').get_json(force=True)['choices'],[1,2]);self.assertEqual(f.get('/recurring').get_json(force=True)['choices'],[2,1]);self.assertEqual(f.get('/waitlist').get_json(force=True)['choices'],[2,1])
    def test_tampered_identity_does_not_create_any_request(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture();f.post(kind,aircraft_id='999');self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_post_validation_change_is_rechecked_and_preserves_notes(self):
        f=self.fixture();f.change_after_validation=True;r=f.post('booking');self.assertTrue(f.changed_after_validation)
        self.assertEqual(r.status_code,200);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]));self.assertEqual(r.get_json(force=True)['notes'],'Synthetic preserved notes');self.assertIn('aircraft_id',r.get_json(force=True)['errors']);self.assertEqual(r.get_json(force=True)['choices'],[2])
    def test_query_runtime_failure_refuses_without_creation(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture();f.read_fault=True;r=f.post(kind);f.read_fault=False;self.assertGreater(f.failed_reads,0);self.assertEqual(r.status_code,500);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_csrf_and_login_are_not_weakened(self):
        for kind in KINDS:
            for mode in ['missing','invalid','anonymous']:
                with self.subTest(kind=kind,mode=mode):
                    f=self.fixture()
                    if mode=='anonymous':f.login(None)
                    r=f.post(kind,csrf=False if mode=='missing' else 'invalid' if mode=='invalid' else True)
                    self.assertEqual(r.status_code,302 if mode=='anonymous' else 400);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_current_session_owns_new_records_for_other_allowed_roles(self):
        for ident in [2,3]:
            for kind in KINDS:
                with self.subTest(identity=ident,kind=kind):
                    f=self.fixture();f.login(ident);self.assertEqual(f.post(kind).status_code,302);self.assertEqual(f.rows()[kind][0]['owner'],ident)
    def test_existing_field_validation_is_preserved(self):
        cases=[('booking',{'duration':'0'}),('booking',{'start_time':'invalid'}),('booking',{'instructor_id':'99'}),('booking',{'aircraft_id':'bogus'}),
               ('recurring',{'day_of_week':'7'}),('recurring',{'start_time':'invalid'}),('recurring',{'duration_hours':'0'}),('recurring',{'instructor_id':'99'}),('recurring',{'aircraft_id':'bogus'}),
               ('waitlist',{'time_preference':'invalid'}),('waitlist',{'duration_hours':'9'}),('waitlist',{'instructor_id':'99'}),('waitlist',{'aircraft_id':'bogus'})]
        for kind,values in cases:
            with self.subTest(kind=kind,fields=values):
                f=self.fixture();self.assertEqual(f.post(kind,**values).status_code,200 if kind=='booking' else 302);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
    def test_refusals_preserve_all_existing_scheduling_columns(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture('grounded');future=datetime.now(timezone.utc)+timedelta(days=5)
                f.db.session.add(f.models.Booking(student_id=2,aircraft_id=2,start_time=future,end_time=future+timedelta(hours=1),status='confirmed',notes='Unrelated retained note'))
                f.db.session.add(f.models.RecurringBooking(student_id=2,aircraft_id=2,day_of_week=1,start_time=future.time(),duration_hours=1,start_date=future,status='active'))
                f.db.session.add(f.models.WaitlistEntry(student_id=2,aircraft_id=2,requested_date=future,duration_hours=1,time_preference='morning',status='active'))
                f.db.session.commit();before=f.snapshot();f.post(kind);self.assertEqual(f.snapshot(),before)
    def test_failed_insertion_rolls_back_the_request(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture();before=f.snapshot();f.write_fault=True;r=f.post(kind);f.write_fault=False
                self.assertGreater(f.failed_writes,0);self.assertEqual(r.status_code,200 if kind=='booking' else 500);self.assertEqual(f.snapshot(),before)
    def test_header_csrf_alternative_uses_the_same_admission(self):
        for kind in KINDS:
            with self.subTest(kind=kind):
                f=self.fixture();self.assertEqual(f.post(kind,header_csrf=True).status_code,302);self.assertEqual(len(f.rows()[kind]),1)
    def test_framework_head_and_options_preserve_state(self):
        for path in ['/dashboard','/create','/recurring','/waitlist']:
            with self.subTest(method='HEAD',path=path):
                f=self.fixture();before=f.snapshot()
                with f.app.app_context():r=f.client.open(path,method='HEAD')
                self.assertEqual(r.status_code,200);self.assertEqual(r.data,b'');self.assertEqual(f.snapshot(),before)
        for path in ['/dashboard','/create','/recurring','/recurring/create','/waitlist','/waitlist/join']:
            with self.subTest(method='OPTIONS',path=path):
                f=self.fixture();before=f.snapshot();f.login(None);f.read_fault=True
                with f.app.app_context():r=f.client.open(path,method='OPTIONS')
                f.read_fault=False;self.assertEqual(r.status_code,200);self.assertIn('OPTIONS',r.headers['Allow']);self.assertEqual(f.failed_reads,0);self.assertEqual(f.snapshot(),before)
    def test_actual_template_retains_values_and_escapes_notes_on_refusal(self):
        from html.parser import HTMLParser
        class Fields(HTMLParser):
            def __init__(self):
                super().__init__();self.inputs={};self.notes='';self.in_notes=False;self.tags=[];self.visible=[]
            def handle_starttag(self,tag,attrs):
                attrs=dict(attrs);self.tags.append(tag)
                if tag=='input':self.inputs[attrs.get('name')]=attrs
                if tag=='textarea' and attrs.get('name')=='notes':self.in_notes=True
            def handle_endtag(self,tag):
                if tag=='textarea':self.in_notes=False
            def handle_data(self,data):
                if self.in_notes:self.notes+=data
                self.visible.append(data)
        notes='Synthetic </textarea><img src=x onerror=alert(1)> & "quoted" notes'
        for mode in ['unavailable-selection','changed-after-validation']:
            f=self.fixture('grounded' if mode=='unavailable-selection' else 'available')
            f.render_actual_booking_template();f.change_after_validation=mode=='changed-after-validation'
            response=f.post('booking',notes=notes,duration='90');fields=Fields();fields.feed(response.get_data(as_text=True))
            with self.subTest(mode=mode,field='status-and-state'):
                self.assertEqual(response.status_code,200);self.assertEqual(f.rows(),dict(booking=[],recurring=[],waitlist=[]))
                self.assertIn('invalid-feedback',response.get_data(as_text=True))
                if mode=='changed-after-validation':self.assertTrue(f.changed_after_validation)
            with self.subTest(mode=mode,field='duration'):
                self.assertEqual(fields.inputs['duration'].get('value'),'90')
                for attribute in ['readonly','required']:self.assertIn(attribute,fields.inputs['duration'])
                self.assertEqual(fields.inputs['duration']['min'],'30');self.assertEqual(fields.inputs['duration']['step'],'30')
            with self.subTest(mode=mode,field='notes'):
                # Inspect the exact WTForms textarea serialization, including its CRLF.
                # Browser DOM value retention is a separate qualification.
                self.assertEqual(fields.notes,'\r\n'+notes);self.assertNotIn('img',fields.tags)
    def test_later_explicit_submission_after_resolution_is_allowed(self):
        f=self.fixture('grounded');f.post('booking');self.assertEqual(f.rows()['booking'],[])
        report=f.db.session.get(f.models.Squawk,1);report.status='resolved';f.db.session.commit();self.assertEqual(f.post('booking').status_code,302);self.assertEqual(len(f.rows()['booking']),1)

class RecordingResult(unittest.TextTestResult):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,**kwargs);self.subcases=[]
    def addSubTest(self,test,subtest,error):
        self.subcases.append(dict(method=test._testMethodName,parameters=dict(subtest.params),passed=error is None))
        super().addSubTest(test,subtest,error)

class RecordingRunner(unittest.TextTestRunner):
    resultclass=RecordingResult

if __name__=='__main__':
    program=unittest.main(exit=False,testRunner=RecordingRunner)
    result=program.result
    record=dict(methods=result.testsRun,subcases=result.subcases,failures=len(result.failures),errors=len(result.errors),skipped=len(result.skipped),exitCode=0 if result.wasSuccessful() else 1)
    target=os.environ.get('AVIATION_AVAILABILITY_RESULT')
    if target:
        output=Path(target)
        if not output.is_absolute() or not output.parent.is_dir():raise RuntimeError('A fresh absolute private result path is required')
        with output.open('x') as stream:json.dump(record,stream,indent=2);stream.write('\n')
    sys.exit(record['exitCode'])
