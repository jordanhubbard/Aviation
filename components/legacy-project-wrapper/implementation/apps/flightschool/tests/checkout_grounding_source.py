"""Selected actual model declarations/checkout route; owned in-memory DB, no app import."""
import ast
from datetime import datetime, timezone
from functools import wraps
from pathlib import Path
from types import SimpleNamespace
import os
import unittest
from flask import Flask, Blueprint, flash, redirect, url_for, request, jsonify
from flask_login import LoginManager, UserMixin, AnonymousUserMixin, current_user, login_required
from flask_sqlalchemy import SQLAlchemy
from flask_wtf.csrf import CSRFProtect, generate_csrf
from sqlalchemy import event

APP = Path(os.environ.get('AVIATION_CHECKOUT_SOURCE', Path(__file__).resolve().parents[1]))

class Fixture:
    def __init__(self):
        self.app = Flask('checkout_source_fixture', static_folder=None)
        self.app.config.update(TESTING=True, SECRET_KEY='synthetic-checkout-only',
                               SQLALCHEMY_DATABASE_URI='sqlite:///:memory:')
        self.db = SQLAlchemy(self.app)
        CSRFProtect(self.app)
        tree = ast.parse((APP/'app/models.py').read_text())
        declarations = [n for n in tree.body if isinstance(n, ast.ClassDef)]
        scope = dict(globals(), __name__='_isolated_checkout_source', db=self.db,
                     flight_bp=Blueprint('flight', __name__), utcnow=lambda: datetime.now(timezone.utc),
                     render_template=lambda name, **context: 'Synthetic fixture view')
        exec(compile(ast.Module(body=declarations, type_ignores=[]), '<actual-model-declarations>', 'exec'), scope)
        tree = ast.parse((APP/'app/routes/flight.py').read_text())
        selected = [n for n in tree.body if (isinstance(n, ast.FunctionDef) and n.name in {'student_or_instructor_required','check_out'}) or (isinstance(n, ast.Assign) and any(isinstance(t, ast.Name) and t.id == 'flight_bp' for t in n.targets))]
        assert len(selected)==3
        exec(compile(ast.Module(body=selected, type_ignores=[]), '<actual-checkout-route>', 'exec'), scope)
        self.models = SimpleNamespace(**{n.name:scope[n.name] for n in declarations})
        self.app.register_blueprint(scope['flight_bp'])
        for endpoint, path in [('main.index','/'),('booking.dashboard','/booking'),
                               ('flight.flight_summary','/flight/summary/<int:booking_id>'),
                               ('flight.check_in','/flight/check-in/<int:booking_id>')]:
            self.app.add_url_rule(path, endpoint=endpoint, view_func=lambda **args:'Synthetic redirect target')
        self.app.add_url_rule('/fixture-token', view_func=lambda:generate_csrf())
        manager=LoginManager(self.app)
        manager.login_view = 'auth.login'
        self.app.add_url_rule('/auth/login', endpoint='auth.login', view_func=lambda:'Synthetic login')
        @manager.request_loader
        def identity(req):
            selected={'student':1,'instructor':2,'admin':3,'unrelated':4}.get(req.headers.get('X-Checkout-Fixture'))
            return self.db.session.get(self.models.User, selected) if selected else None
        self.context=self.app.app_context();self.context.push();self.db.create_all()
        for n,role in [(1,'student'),(2,'instructor'),(3,'admin'),(4,'student')]:
            self.db.session.add(self.models.User(id=n,email=f'{n}@example.invalid',first_name='Synthetic',last_name=str(n),
                                               role=role,is_instructor=role=='instructor',is_admin=role=='admin',status='active'))
        self.db.session.add(self.models.Aircraft(id=1,registration='SYNTHETIC',make='Fixture',model='Owned',rate_per_hour=100,
                                                status='available',hobbs_time=100,tach_time=90,time_to_next_100hr=80))
        now=datetime.now(timezone.utc)
        self.db.session.add(self.models.Booking(id=1,student_id=1,instructor_id=2,aircraft_id=1,start_time=now,end_time=now,status='in_progress'))
        self.db.session.add(self.models.CheckIn(id=1,booking_id=1,aircraft_id=1,hobbs_start=100,tach_start=90))
        self.db.session.commit();self.client=self.app.test_client();self.fail_flush=False
        @event.listens_for(self.db.session,'before_flush')
        def fail(session, context, instances):
            if self.fail_flush and any(isinstance(x,(self.models.CheckOut,self.models.Squawk)) for x in session.new):
                raise RuntimeError('synthetic fixture transaction refusal')
        self.flush_listener=fail
    def token(self):
        with self.app.app_context():return self.client.get('/fixture-token').get_data(as_text=True)
    def post(self,role='student',csrf=True,**fields):
        data=dict(hobbs_end='101.5',tach_end='91.2',notes='Synthetic checkout',**fields)
        if csrf is True:data['csrf_token']=self.token()
        elif csrf:data['csrf_token']=csrf
        with self.app.app_context():
            return self.client.post('/flight/check-out/1',data=data,
                                    headers={'X-Checkout-Fixture':role} if role else {})
    def state(self):
        self.db.session.expire_all();a=self.db.session.get(self.models.Aircraft,1);b=self.db.session.get(self.models.Booking,1)
        return dict(status=b.status,hobbs=a.hobbs_time,tach=a.tach_time,available=a.is_available,
                    availability=a.availability_status,checkouts=self.models.CheckOut.query.count(),
                    squawks=[dict(ground=x.ground_airplane,status=x.status,description=x.description,aircraft=x.aircraft_id,reporter=x.reported_by_id)
                             for x in self.models.Squawk.query.order_by(self.models.Squawk.id)])
    def close(self):
        event.remove(self.db.session,'before_flush',self.flush_listener)
        self.db.session.remove();self.db.engine.dispose();self.context.pop()

class CheckoutGrounding(unittest.TestCase):
    def setUp(self):self.fixture=Fixture();self.addCleanup(self.fixture.close)
    def test_checked_grounding_is_persisted_and_changes_actual_availability(self):
        f=self.fixture;self.assertTrue(f.state()['available']);r=f.post(has_squawk='on',squawk_description='Synthetic grounding',ground_airplane='on')
        self.assertEqual(r.status_code,302);self.assertEqual(r.location,'/flight/summary/1');s=f.state()
        self.assertEqual((s['status'],s['hobbs'],s['tach'],s['checkouts']),('completed',101.5,91.2,1))
        self.assertEqual(s['squawks'],[dict(ground=True,status='open',description='Synthetic grounding',aircraft=1,reporter=1)])
        self.assertFalse(s['available']);self.assertEqual(s['availability'],'Grounded: Open squawk requires grounding')
    def test_unchecked_report_stays_non_grounding(self):
        f=self.fixture;self.assertEqual(f.post(has_squawk='on',squawk_description='Synthetic non-grounding').status_code,302)
        s=f.state();self.assertEqual(len(s['squawks']),1);self.assertFalse(s['squawks'][0]['ground']);self.assertTrue(s['available'])
    def test_non_checkbox_value_does_not_coerce_to_grounding(self):
        f=self.fixture;self.assertEqual(f.post(has_squawk='on',squawk_description='Synthetic',ground_airplane='true').status_code,302)
        self.assertFalse(f.state()['squawks'][0]['ground']);self.assertTrue(f.state()['available'])
    def test_grounding_alone_does_not_invent_report(self):
        f=self.fixture;self.assertEqual(f.post(ground_airplane='on',squawk_description='Not requested').status_code,302);self.assertEqual(f.state()['squawks'],[])
    def test_undescribed_report_is_not_created(self):
        f=self.fixture;self.assertEqual(f.post(has_squawk='on',ground_airplane='on',squawk_description='').status_code,302);self.assertEqual(f.state()['squawks'],[])
    def test_instructor_can_preserve_grounding(self):
        f=self.fixture;self.assertEqual(f.post(role='instructor',has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302)
        self.assertTrue(f.state()['squawks'][0]['ground']);self.assertEqual(f.state()['squawks'][0]['reporter'],2)
    def test_admin_can_preserve_grounding(self):
        f=self.fixture;self.assertEqual(f.post(role='admin',has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302)
        self.assertTrue(f.state()['squawks'][0]['ground']);self.assertEqual(f.state()['squawks'][0]['reporter'],3)
    def test_unrelated_user_cannot_change_booking(self):
        f=self.fixture;before=f.state();self.assertEqual(f.post(role='unrelated',has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302);self.assertEqual(f.state(),before)
    def test_unauthenticated_user_cannot_change_booking(self):
        f=self.fixture;before=f.state();self.assertEqual(f.post(role=None,has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302);self.assertEqual(f.state(),before)
    def test_missing_csrf_refuses_without_changes(self):
        f=self.fixture;before=f.state();self.assertEqual(f.post(csrf=False,has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,400);self.assertEqual(f.state(),before)
    def test_invalid_csrf_refuses_without_changes(self):
        f=self.fixture;before=f.state();self.assertEqual(f.post(csrf='invalid',has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,400);self.assertEqual(f.state(),before)
    def test_duplicate_checkout_does_not_create_a_second_report(self):
        f=self.fixture;self.assertEqual(f.post(has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302);before=f.state()
        self.assertEqual(f.post(has_squawk='on',squawk_description='Second',ground_airplane='on').status_code,302);self.assertEqual(f.state(),before)
    def test_failed_transaction_rolls_back_checkout_meters_and_report(self):
        f=self.fixture;before=f.state();f.fail_flush=True
        self.assertEqual(f.post(has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,200);f.fail_flush=False;self.assertEqual(f.state(),before)
    def test_not_checked_in_cannot_complete(self):
        f=self.fixture;f.db.session.query(f.models.CheckIn).delete();f.db.session.commit();before=f.state()
        self.assertEqual(f.post(has_squawk='on',squawk_description='Synthetic',ground_airplane='on').status_code,302);self.assertEqual(f.state(),before)

if __name__=='__main__':unittest.main()
