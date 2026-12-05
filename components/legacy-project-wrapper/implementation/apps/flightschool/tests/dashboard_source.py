"""Selected actual School dashboard/models/templates in owned SQLite; no factory."""
import importlib.util
import json
import os
from pathlib import Path
import re
from datetime import datetime,timedelta,timezone
from html.parser import HTMLParser
from sqlalchemy import event,text
from flask import render_template
from jinja2 import ChoiceLoader,DictLoader,FileSystemLoader
import unittest
APP=Path(__file__).resolve().parents[1]
def module(name,path):
    spec=importlib.util.spec_from_file_location(name,path);value=importlib.util.module_from_spec(spec);spec.loader.exec_module(value);return value
base=module('owned_dashboard_legacy',APP/'tests/booking_availability_source.py')
class Links(HTMLParser):
    def __init__(self):super().__init__();self.next=None
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if tag=='a' and attrs.get('rel')=='next':self.next=attrs['href']
class Fixture(base.Fixture):
    def __init__(self):
        super().__init__();self.now=datetime.now(timezone.utc).replace(microsecond=0);self.scope['utcnow']=lambda:self.now
        self.app.jinja_loader=ChoiceLoader([DictLoader({'base.html':'<!doctype html><html><head><title>{% block title %}{% endblock %}</title>{% block extra_css %}{% endblock %}</head><body>{% block content %}{% endblock %}{% block extra_js %}{% endblock %}</body></html>'}),FileSystemLoader(str(APP/'app/templates'))])
        self.scope['render_template']=render_template
        self.scope['ensure_aircraft_image']=lambda *args:'images/aircraft/default.jpg'
        self.app.jinja_env.filters['utc_iso']=lambda value:value.replace(tzinfo=timezone.utc).isoformat() if value.tzinfo is None else value.astimezone(timezone.utc).isoformat()
        known={rule.endpoint for rule in self.app.url_map.iter_rules()}
        for endpoint,path in [('main.index','/'),('static','/static/<path:filename>'),('booking.list_bookings','/list'),('booking.view_booking','/view/<int:booking_id>'),('booking.cancel_booking','/cancel/<int:booking_id>')]:
            if endpoint not in known:self.app.add_url_rule(path,endpoint=endpoint,build_only=True)
        self.statements=[]
        def capture(connection,cursor,statement,parameters,context,executemany):self.statements.append((statement,parameters))
        self.capture=capture;event.listen(self.db.engine,'before_cursor_execute',capture)
    def booking(self,ident,*,owner=1,start_days=2,end_minutes=None,status='confirmed'):
        start=self.now+timedelta(days=start_days);end=start+timedelta(minutes=30) if end_minutes is None else self.now+timedelta(minutes=end_minutes)
        row=self.models.Booking(id=ident,student_id=owner,aircraft_id=1,start_time=start.replace(tzinfo=None),end_time=end.replace(tzinfo=None),status=status,notes='Unused private body')
        self.db.session.add(row);self.db.session.commit();return row
    def log(self,ident,*,owner=1,pic=1.5,days=-1):
        if self.db.session.get(self.models.Booking,9000) is None:self.booking(9000,owner=2,status='cancelled',start_days=-10)
        row=self.models.FlightLog(id=ident,booking_id=9000,aircraft_id=1,user_id=owner,flight_date=(self.now+timedelta(days=days)).replace(tzinfo=None),pic_time=pic,dual_received=500,sic_time=700)
        self.db.session.add(row);self.db.session.commit();return row
    def value(self,response,ident):
        found=re.search(r'id="'+re.escape(ident)+r'"[^>]*>([^<]*)<',response.get_data(as_text=True))
        return found.group(1).strip() if found else None
    def next(self,response):
        links=Links();links.feed(response.get_data(as_text=True));return links.next
    def close(self):event.remove(self.db.engine,'before_cursor_execute',self.capture);super().close()
class Dashboard(unittest.TestCase):
    def fixture(self):f=Fixture();self.addCleanup(f.close);return f
    def test_empty_history_is_measured_zero_not_literal_totals(self):
        f=self.fixture();response=f.get('/dashboard');self.assertEqual(response.status_code,200)
        self.assertEqual(f.value(response,'dashboard-pic-hours'),'0.0');self.assertEqual(f.value(response,'dashboard-log-count'),'0')
        self.assertIn('Logged PIC hours',response.get_data(as_text=True));self.assertIn('Flight log entries',response.get_data(as_text=True))
    def test_complete_owner_history_has_no_booking_status_or_date_filter(self):
        f=self.fixture();f.log(1,pic=2.5,days=-4000);f.log(2,pic=1.0,days=4000);f.log(3,pic=4.0);f.log(4,owner=2,pic=90)
        response=f.get('/dashboard');self.assertEqual(response.status_code,200)
        self.assertEqual(f.value(response,'dashboard-pic-hours'),'7.5');self.assertEqual(f.value(response,'dashboard-log-count'),'3')
    def test_all_future_scope_includes_beyond_fourteen_days_without_false_caption(self):
        f=self.fixture();f.booking(1,start_days=40);response=f.get('/dashboard');self.assertEqual(response.status_code,200)
        html=response.get_data(as_text=True);self.assertIn('All upcoming bookings',html);self.assertNotIn('Hours Flown',html)
        self.assertIn('ZZFIXTURE',html)
    def test_bounded_first_page_preserves_a_continuation(self):
        f=self.fixture()
        for ident in range(1,42):f.booking(ident,start_days=40)
        response=f.get('/dashboard');self.assertEqual(response.status_code,200)
        self.assertEqual(response.get_data(as_text=True).count('class="timeline-item"'),20);self.assertIsNotNone(f.next(response))
    def test_storage_failure_is_fixed_unavailable_not_empty_or_zero(self):
        f=self.fixture();f.read_fault=True;response=f.get('/dashboard');f.read_fault=False
        self.assertEqual(response.status_code,503);html=response.get_data(as_text=True)
        self.assertIn('Dashboard unavailable',html);self.assertNotIn('Synthetic availability reader refusal',html);self.assertIsNone(f.value(response,'dashboard-log-count'))
    def test_missing_malformed_negative_and_nonfinite_pic_never_become_partial_zero(self):
        for value in [None,-1.0,float('inf'),float('-inf'),float('nan'),'malformed','4'*1000+'x']:
            with self.subTest(value_type=type(value).__name__,value=str(value)[:30]):
                f=self.fixture();f.log(1,pic=2.5);f.log(2,pic=1.0)
                f.db.session.execute(text('UPDATE flight_log SET pic_time=:value WHERE id=2'),{'value':value});f.db.session.commit()
                response=f.get('/dashboard');self.assertEqual(response.status_code,200)
                self.assertEqual(f.value(response,'dashboard-pic-hours'),'Unavailable');self.assertEqual(f.value(response,'dashboard-log-count'),'2')
                self.assertIn('missing or invalid',response.get_data(as_text=True));self.assertNotIn('malformed',response.get_data(as_text=True))
    def test_numeric_looking_binary_pic_never_becomes_a_coerced_total(self):
        for raw in [b'4',b'0',b' 4.5',b'4e1']:
            with self.subTest(binary_hex=raw.hex()):
                f=self.fixture();f.log(1,pic=2.5);f.log(2,pic=1.)
                f.db.session.execute(text('UPDATE flight_log SET pic_time=:raw WHERE id=2'),dict(raw=raw));f.db.session.commit()
                response=f.get('/dashboard');self.assertEqual(response.status_code,200)
                self.assertEqual(f.value(response,'dashboard-pic-hours'),'Unavailable');self.assertEqual(f.value(response,'dashboard-log-count'),'2')
    def test_corrupt_binary_projections_are_suppressed_before_python_hydration(self):
        from unittest.mock import patch
        from sqlalchemy.orm import Query
        for raw in [b'4',b'4\x00'+b'x'*10000,b'\xff'*10000]:
            with self.subTest(binary_bytes=len(raw),prefix_hex=raw[:2].hex()):
                f=self.fixture();f.log(1,pic=2.5);f.log(2,pic=1.)
                f.db.session.execute(text('UPDATE flight_log SET pic_time=:raw WHERE id=2'),dict(raw=raw));f.db.session.commit()
                observed=[];original=Query.one
                def capture(query):
                    row=original(query)
                    if hasattr(row,'_mapping') and len(row)==6:observed.append(tuple(row))
                    return row
                with patch.object(Query,'one',capture):response=f.get('/dashboard')
                self.assertEqual(response.status_code,200);self.assertEqual(f.value(response,'dashboard-pic-hours'),'Unavailable');self.assertEqual(f.value(response,'dashboard-log-count'),'2')
                self.assertEqual(len(observed),1);self.assertEqual(observed[0][:3],(2,2,1));self.assertTrue(all(value is None for value in observed[0][3:]))
    def test_overflowing_sum_is_unavailable_without_losing_exact_count(self):
        f=self.fixture();f.log(1,pic=1e308);f.log(2,pic=1e308);response=f.get('/dashboard')
        self.assertEqual(response.status_code,200);self.assertEqual(f.value(response,'dashboard-pic-hours'),'Unavailable');self.assertEqual(f.value(response,'dashboard-log-count'),'2')
    def test_complete_history_uses_one_constant_result_aggregate_beyond_page_caps(self):
        f=self.fixture();f.booking(9000,owner=2,status='cancelled',start_days=-10)
        f.db.session.add_all([f.models.FlightLog(id=ident,booking_id=9000,aircraft_id=1,user_id=1,flight_date=f.now.replace(tzinfo=None),pic_time=.5)for ident in range(1,1006)]);f.db.session.commit();f.statements.clear()
        response=f.get('/dashboard');self.assertEqual(response.status_code,200)
        self.assertEqual(f.value(response,'dashboard-pic-hours'),'502.5');self.assertEqual(f.value(response,'dashboard-log-count'),'1005')
        statements=[sql for sql,params in f.statements if re.search(r'FROM\s+flight_log',sql,re.I)]
        self.assertEqual(len(statements),1)
        for operation in ['count(', 'min(', 'max(', 'sum(']:self.assertIn(operation,statements[0].lower())
        self.assertNotIn('flight_log.remarks',statements[0]);self.assertNotIn('LIMIT',statements[0].upper())
    def test_pages_preserve_large_equal_start_ids_and_initial_cutoff_without_omission(self):
        f=self.fixture();large=9007199254740993
        f.booking(1,start_days=-1,end_minutes=30)
        for ident in range(large,large+42):f.booking(ident,start_days=40)
        f.booking(2,owner=2,start_days=3);f.booking(3,start_days=2,status='cancelled');f.booking(4,start_days=-2)
        path='/dashboard';seen=[];cutoffs=[];pages=0
        while path:
            response=f.get(path);self.assertEqual(response.status_code,200);html=response.get_data(as_text=True)
            ids=[int(value)for value in re.findall(r'data-booking-id="([0-9]+)"',html)];self.assertLessEqual(len(ids),20);seen.extend(ids)
            cutoff=re.search(r'All upcoming bookings ending after\s*<span class="utc-datetime" data-utc="([^"]+)"',html);self.assertIsNotNone(cutoff);cutoffs.append(cutoff.group(1))
            path=f.next(response);pages+=1;self.assertLessEqual(pages,3);f.now+=timedelta(minutes=5)
        self.assertEqual(pages,3);self.assertEqual(seen,[1]+list(range(large,large+42)));self.assertEqual(len(set(cutoffs)),1)
    def test_administrator_and_query_owner_inputs_keep_current_owner_scope(self):
        f=self.fixture();f.log(1,owner=1,pic=2);f.log(2,owner=3,pic=9);f.booking(1,owner=1);f.booking(2,owner=3)
        f.login(3);response=f.get('/dashboard?owner=1&student_id=1');self.assertEqual(response.status_code,200)
        self.assertEqual(f.value(response,'dashboard-log-count'),'1');self.assertEqual(f.value(response,'dashboard-pic-hours'),'9.0')
        self.assertEqual(re.findall(r'data-booking-id="([0-9]+)"',response.get_data(as_text=True)),['2'])
    def test_invalid_cursors_refuse_before_dashboard_queries_without_echo(self):
        from urllib.parse import urlencode
        from itsdangerous import URLSafeTimedSerializer,TimestampSigner
        import time as time_module
        f=self.fixture();serializer=f.scope['_dashboard_serializer']();stamp=f.now.isoformat(timespec='microseconds');payload=dict(v=1,owner='1',cutoff=stamp,start=stamp,id='1')
        tokens=['owned-tampered', 'x'*2049, '']
        for change in [dict(owner='2'),dict(v=True),dict(id='0'),dict(id='01'),dict(id='9223372036854775808'),dict(id='１'),dict(start='bad-time'),dict(cutoff='bad-time'),dict(cutoff=(f.now-timedelta(hours=2)).isoformat(timespec='microseconds')),dict(extra='unexpected')]:tokens.append(serializer.dumps({**payload,**change}))
        class OldSigner(TimestampSigner):
            def get_timestamp(self):return int(time_module.time())-3700
        old=URLSafeTimedSerializer(f.app.secret_key,salt='school-owner-dashboard-v1',signer=OldSigner);tokens.append(old.dumps(payload))
        paths=['/dashboard?'+urlencode({'cursor':token})for token in tokens]+['/dashboard?cursor=one&cursor=two']
        for path in paths:
            with self.subTest(cursor_length=len(path)):
                f.statements.clear();response=f.get(path);self.assertEqual(response.status_code,400)
                self.assertIn('Open a fresh dashboard',response.get_data(as_text=True));self.assertNotIn('owned-tampered',response.get_data(as_text=True))
                self.assertFalse(any(re.search(r'FROM\s+(booking|flight_log|aircraft|squawk)\b',sql,re.I)for sql,params in f.statements))
                self.assertEqual(response.headers['Cache-Control'],'no-store')
    def test_projected_labels_are_literal_and_notes_are_not_loaded_for_the_list(self):
        f=self.fixture();row=f.booking(1);row.instructor_id=2;row.notes='Unused confidential body '*10000
        plane=f.db.session.get(f.models.Aircraft,1);plane.status='maintenance';plane.make='<img src=x onerror=bad>'+('é'*10000)
        person=f.db.session.get(f.models.User,2);person.first_name='<script>bad()</script>'+('x'*10000);f.db.session.commit();f.statements.clear()
        response=f.get('/dashboard');self.assertEqual(response.status_code,200);html=response.get_data(as_text=True)
        self.assertIn('&lt;img src=x onerror=bad&gt;',html);self.assertIn('&lt;script&gt;bad()&lt;/script&gt;',html);self.assertNotIn('<img src=x',html);self.assertNotIn('<script>bad()',html);self.assertNotIn('Unused confidential body',html)
        query=[sql for sql,params in f.statements if re.search(r'FROM\s+booking\b',sql,re.I)];self.assertEqual(len(query),1);self.assertNotIn('booking.notes',query[0]);self.assertIn('substr(',query[0].lower());self.assertLess(len(html),30000)
    def test_invalid_projected_schedule_is_unavailable_and_methods_do_not_mutate(self):
        for mode in ['backwards','malformed']:
            with self.subTest(mode=mode):
                f=self.fixture();f.booking(1,start_days=40,end_minutes=30)
                if mode=='malformed':f.db.session.execute(text("UPDATE booking SET start_time='not-a-date' WHERE id=1"));f.db.session.commit()
                f.statements.clear();response=f.get('/dashboard');self.assertEqual(response.status_code,503);self.assertIn('Dashboard unavailable',response.get_data(as_text=True))
                self.assertFalse(any(re.match(r'\s*(UPDATE|INSERT|DELETE)\b',sql,re.I)for sql,params in f.statements))
    def test_head_options_and_guest_preserve_existing_auth_and_private_headers(self):
        f=self.fixture();response=f.client.open('/dashboard',method='HEAD');self.assertEqual(response.status_code,200);self.assertEqual(response.data,b'');self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
        f.login(0);f.read_fault=True;f.statements.clear();response=f.client.open('/dashboard',method='OPTIONS');f.read_fault=False
        self.assertEqual(response.status_code,200);self.assertIn('HEAD',response.headers['Allow']);self.assertEqual(f.statements,[])
        response=f.get('/dashboard');self.assertEqual(response.status_code,302);self.assertIn('/auth/login',response.headers['Location'])
if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(Dashboard);result=unittest.TextTestRunner(verbosity=2).run(suite)
    output=os.environ.get('AVIATION_DASHBOARD_RESULT')
    if output:Path(output).write_text(json.dumps(dict(methods=result.testsRun,failures=len(result.failures),errors=len(result.errors),qualified=result.wasSuccessful(),scope='Actual selected source/models/route/dashboard template with minimal fixture base and read-only image adapter. No normal factory/deployed/provider evidence.'),indent=2)+'\n')
    raise SystemExit(0 if result.wasSuccessful() else 1)
