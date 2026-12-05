"""Actual retained cancellation route/decorator/session/CSRF with owned SQLite."""
from pathlib import Path
import importlib.util
import json
import os
import unittest
from html.parser import HTMLParser
from sqlalchemy import event
APP=Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('owned_cancel_dashboard',APP/'tests/dashboard_source.py');dashboard=importlib.util.module_from_spec(spec);spec.loader.exec_module(dashboard)
class Forms(HTMLParser):
    def __init__(self):super().__init__();self.forms=[];self.anchors=[];self.scripts=[];self.current=None
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='form':self.current=dict(attrs=a,inputs=[],buttons=[]);self.forms.append(self.current)
        if tag=='input' and self.current is not None:self.current['inputs'].append(a)
        if tag=='button' and self.current is not None:self.current['buttons'].append(a)
        if tag=='a':self.anchors.append(a)
        if tag=='script':self.scripts.append(a)
    def handle_endtag(self,tag):
        if tag=='form':self.current=None
class Cancellation(unittest.TestCase):
    def fixture(self):f=dashboard.Fixture();self.addCleanup(f.close);f.booking(1,status='pending');f.booking(2,status='confirmed');return f
    def token(self,f):return f.get('/fixture-token').get_data(as_text=True)
    def post(self,f,ident=1,**kw):return f.client.post('/'+str(ident)+'/cancel',data={'csrf_token':self.token(f)},**kw)
    def snapshot(self,f):
        f.db.session.expire_all();return [{c.name:getattr(row,c.name)for c in row.__table__.columns}for row in f.models.Booking.query.order_by(f.models.Booking.id)]
    def test_dashboard_uses_named_post_csrf_form_not_get_anchor(self):
        f=self.fixture();response=f.get('/dashboard');self.assertEqual(response.status_code,200);p=Forms();p.feed(response.get_data(as_text=True));forms=[v for v in p.forms if 'data-booking-cancel' in v['attrs']];self.assertEqual(len(forms),1);form=forms[0];self.assertEqual(form['attrs']['action'],'/1/cancel');self.assertEqual(form['attrs']['method'].lower(),'post');self.assertTrue(next(v for v in form['inputs']if v.get('name')=='csrf_token')['value']);self.assertEqual(form['buttons'][0]['aria-label'],'Cancel booking');self.assertFalse(any(a.get('href')=='/1/cancel'for a in p.anchors));self.assertTrue(any(s.get('src','').endswith('/js/booking-cancel.js')for s in p.scripts))
    def test_confirmed_record_has_no_advertised_dashboard_cancel_form(self):
        f=self.fixture();f.db.session.get(f.models.Booking,1).status='confirmed';f.db.session.commit();p=Forms();p.feed(f.get('/dashboard').get_data(as_text=True));self.assertFalse(any('data-booking-cancel'in v['attrs']for v in p.forms))
    def test_owned_post_changes_target_status_and_update_metadata(self):
        f=self.fixture();before=self.snapshot(f);response=self.post(f);self.assertEqual(response.status_code,302);self.assertEqual(response.headers['Location'],'/dashboard');after=self.snapshot(f);self.assertGreaterEqual(after[0]['updated_at'],before[0]['updated_at']);before[0]['updated_at']=after[0]['updated_at'];before[0]['status']='cancelled';self.assertEqual(after,before)
    def test_https_strict_referrer_missing_or_foreign_refuses(self):
        f=self.fixture();before=self.snapshot(f);token=self.token(f);self.assertTrue(f.app.config['WTF_CSRF_SSL_STRICT'])
        for headers in [{},{'Referer':'https://foreign.invalid/dashboard'}]:
            response=f.client.post('/1/cancel',base_url='https://localhost',data={'csrf_token':token},headers=headers);self.assertEqual(response.status_code,400);self.assertEqual(self.snapshot(f),before)
    def test_https_strict_referrer_matching_origin_accepts(self):
        f=self.fixture();before=self.snapshot(f);response=f.client.post('/1/cancel',base_url='https://localhost',data={'csrf_token':self.token(f)},headers={'Referer':'https://localhost/dashboard'});self.assertEqual(response.status_code,302);after=self.snapshot(f);self.assertGreaterEqual(after[0]['updated_at'],before[0]['updated_at']);before[0]['status']='cancelled';before[0]['updated_at']=after[0]['updated_at'];self.assertEqual(after,before)
    def test_fullwidth_id_stays_literal_in_form_and_native_post(self):
        f=self.fixture();ident=9223372036854775807;f.booking(ident,status='pending');parsed=Forms();parsed.feed(f.get('/dashboard').get_data(as_text=True));expected='/'+str(ident)+'/cancel';self.assertEqual(len([form for form in parsed.forms if form['attrs'].get('action')==expected]),1)
        before=self.snapshot(f);response=self.post(f,ident);self.assertEqual(response.status_code,302);self.assertEqual(response.headers['Location'],'/dashboard');after=self.snapshot(f);self.assertEqual(after[-1]['id'],ident);self.assertGreaterEqual(after[-1]['updated_at'],before[-1]['updated_at']);before[-1]['status']='cancelled';before[-1]['updated_at']=after[-1]['updated_at'];self.assertEqual(after,before)
    def test_assigned_instructor_is_authorized(self):
        f=self.fixture();f.db.session.get(f.models.Booking,1).instructor_id=2;f.db.session.commit();f.login(2);self.assertEqual(self.post(f).status_code,302);self.assertEqual(f.db.session.get(f.models.Booking,1).status,'cancelled')
    def test_administrator_preserves_native_status_assignment_policy(self):
        for status in ['pending','confirmed','completed','cancelled']:
            with self.subTest(status=status):
                f=self.fixture();f.db.session.get(f.models.Booking,1).status=status;f.db.session.commit();f.login(3);response=self.post(f);self.assertEqual(response.status_code,302);self.assertEqual(response.headers['Location'],'/dashboard');self.assertEqual(f.db.session.get(f.models.Booking,1).status,'cancelled')
    def test_foreign_signed_user_refuses_without_change(self):
        f=self.fixture();before=self.snapshot(f);f.login(2);response=self.post(f);self.assertEqual(response.status_code,302);self.assertEqual(response.headers['Location'],'/list');self.assertEqual(self.snapshot(f),before)
    def test_guest_with_csrf_still_requires_login(self):
        f=self.fixture();before=self.snapshot(f);f.login(0);response=self.post(f);self.assertEqual(response.status_code,302);self.assertIn('/auth/login',response.headers['Location']);self.assertEqual(self.snapshot(f),before)
    def test_missing_bad_and_other_session_csrf_refuse(self):
        f=self.fixture();before=self.snapshot(f);old=self.token(f);f.login(2)
        for data in [{},{'csrf_token':'synthetic-invalid'},{'csrf_token':old}]:
            response=f.client.post('/1/cancel',data=data);self.assertEqual(response.status_code,400);self.assertEqual(self.snapshot(f),before)
    def test_missing_record_is_404_without_change(self):
        f=self.fixture();before=self.snapshot(f);self.assertEqual(self.post(f,999).status_code,404);self.assertEqual(self.snapshot(f),before)
    def test_get_and_head_are_405_without_controller_reads(self):
        f=self.fixture();before=self.snapshot(f)
        for method in ['GET','HEAD']:
            f.statements.clear();response=f.client.open('/1/cancel',method=method);self.assertEqual(response.status_code,405);self.assertFalse(f.statements);self.assertEqual(self.snapshot(f),before)
    def test_public_options_describes_post_without_controller_reads(self):
        f=self.fixture();before=self.snapshot(f);f.login(0);f.statements.clear();response=f.client.open('/1/cancel',method='OPTIONS');self.assertEqual(response.status_code,200);self.assertIn('POST',response.headers['Allow']);self.assertFalse(f.statements);self.assertEqual(self.snapshot(f),before)
    def test_repeated_post_creates_no_extra_records(self):
        f=self.fixture();first=self.post(f);before=self.snapshot(f);self.assertEqual(first.status_code,302);second=self.post(f);self.assertEqual(second.status_code,302);self.assertEqual(self.snapshot(f),before);self.assertEqual(f.models.Booking.query.count(),2);self.assertEqual(f.models.FlightLog.query.count(),0)
    def test_precommit_storage_fault_uses_actual_rollback_handler(self):
        f=self.fixture();before=self.snapshot(f)
        def refuse(session,context,instances):
            if any(isinstance(v,f.models.Booking)for v in session.dirty):raise RuntimeError('Owned synthetic cancellation failure')
        event.listen(f.db.session,'before_flush',refuse)
        try:response=self.post(f)
        finally:event.remove(f.db.session,'before_flush',refuse)
        self.assertEqual(response.status_code,500);self.assertNotIn(b'Owned synthetic cancellation failure',response.data);self.assertEqual(self.snapshot(f),before)
    def test_legacy_extra_fields_and_header_csrf_are_not_v2_cutover(self):
        f=self.fixture();before=self.snapshot(f);response=f.client.post('/1/cancel',json={'student_id':2,'status':'completed','unused':'legacy'},headers={'X-CSRFToken':self.token(f)});self.assertEqual(response.status_code,302);after=self.snapshot(f);self.assertGreaterEqual(after[0]['updated_at'],before[0]['updated_at']);before[0]['updated_at']=after[0]['updated_at'];before[0]['status']='cancelled';self.assertEqual(after,before)
if __name__=='__main__':
    result=unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Cancellation));path=os.environ.get('AVIATION_CANCEL_RESULT')
    if path:Path(path).write_text(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),qualified=result.wasSuccessful(),scope='Actual selected cancellation/dashboard/decorator/models/session/CSRF/SQLite; minimal base and read-only image adapter. No browser, normal-factory, wire or deployed claim.'),indent=2)+'\n')
    raise SystemExit(0 if result.wasSuccessful()else 1)
