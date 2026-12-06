"""Actual owner/admin controllers and shared reads in owned SQLite only."""
import ast
from html.parser import HTMLParser
import unittest
from urllib.parse import urlsplit, parse_qs
from flask import Blueprint
from jinja2 import ChoiceLoader, DictLoader, FileSystemLoader
from sqlalchemy import text
import importlib.util
from pathlib import Path
_source=Path(__file__).resolve().with_name('admin_flight_logs_source.py')
_spec=importlib.util.spec_from_file_location('owned_admin_flight_log_fixture',_source)
_base=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_base)
AdminFixture,APP,LABEL,Runner=_base.Fixture,_base.APP,_base.LABEL,_base.Runner

class Links(HTMLParser):
    def __init__(self): super().__init__(); self.older = None
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'a' and values.get('rel') == 'next': self.older = values['href']

class Fixture(AdminFixture):
    def __init__(self):
        super().__init__()
        self.scope['auth_bp'] = Blueprint('auth', __name__)
        tree = ast.parse((APP/'app/routes/auth.py').read_text())
        nodes = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in {'flight_logs','view_flight_log','export_flight_logs'}]
        exec(compile(ast.Module(body=nodes,type_ignores=[]),'<actual-owner-flight-log-source>','exec'),self.scope)
        self.app.register_blueprint(self.scope['auth_bp'], url_prefix='/auth')
        self.app.jinja_loader = ChoiceLoader([DictLoader({
            'base.html':'<!doctype html><html><head><title>{% block title %}{% endblock %}</title>{% block extra_css %}{% endblock %}</head><body>{% block content %}{% endblock %}{% block extra_js %}{% endblock %}</body></html>',
            'admin/base.html':'<!doctype html><html><body>{% block content %}{% endblock %}</body></html>'}),FileSystemLoader(str(APP/'app/templates'))])
        self.login(1)
    def older(self, response):
        parser=Links();parser.feed(response.get_data(as_text=True));return parser.older
    def mutate(self, statement, **values):
        self.db.session.execute(text(statement),values);self.db.session.commit();self.reads.clear();self.writes.clear()

class OwnerFlightLogs(unittest.TestCase):
    def setUp(self):self.f=Fixture();self.addCleanup(self.f.close)
    def test_real_owner_list_and_detail_literal_pilot_hours(self):
        self.f.seed()
        for path in ['/auth/flight-logs','/auth/flight-logs/1']:
            response=self.f.get(path);body=response.get_data(as_text=True)
            self.assertEqual(response.status_code,200);self.assertIn('Synthetic route 1',body);self.assertIn('&lt;script&gt;',body);self.assertNotIn('<script>alert',body)
            self.assertNotIn('copyFlightLog',body);self.assertNotIn('Total Time:',body)
        body=self.f.get('/auth/flight-logs/1').get_data(as_text=True)
        self.assertIn('PIC hours',body);self.assertIn('1.25',body);self.assertIn('SIC hours',body);self.assertIn('0.5',body)
    def test_owner_scope_including_admin_cannot_be_selected_by_query(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET user_id=2 WHERE id=1')
        for owner in [1,3]:
            self.f.login(owner)
            self.assertNotIn('Synthetic route 1',self.f.get('/auth/flight-logs?owner_id=2&admin=true').get_data(as_text=True))
            self.assertEqual(self.f.get('/auth/flight-logs/1?owner_id=2').status_code,404)
        self.f.login(2);self.assertIn('Synthetic route 1',self.f.get('/auth/flight-logs').get_data(as_text=True))
        self.f.login(3);self.assertIn('Synthetic route 1',self.f.get('/admin/flight-logs').get_data(as_text=True))
    def test_auth_precedes_record_reads_and_options_has_no_read(self):
        self.f.seed();self.f.login(None)
        for path in ['/auth/flight-logs','/auth/flight-logs/1']:
            self.assertEqual(self.f.get(path).status_code,302);self.assertEqual(self.f.get(path,'OPTIONS').status_code,200)
        self.assertEqual(self.f.reads,[])
    def test_complete_three_page_traversal_and_summary_independent_of_cursor(self):
        self.f.seed(43);path='/auth/flight-logs';seen=[]
        while path:
            response=self.f.get(path);self.assertEqual(response.status_code,200);body=response.get_data(as_text=True)
            self.assertIn('43 stored entries',body);self.assertIn('53.8',body)
            import re
            seen.extend(int(v) for v in re.findall(r'aria-label="View flight log ([0-9]+)"',body));path=self.f.older(response)
        self.assertEqual(seen,list(range(43,0,-1)));self.assertTrue(all(' LIMIT ' in sql.upper() for sql,_ in self.f.reads if 'count(' not in sql.lower()))
    def test_canonical_full_range_decimal_ids_and_exclusive_cursor(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET id=9223372036854775807 WHERE id=1')
        self.assertEqual(self.f.get('/auth/flight-logs/9223372036854775807').status_code,200)
        body=self.f.get('/auth/flight-logs?before=9223372036854775807').get_data(as_text=True);self.assertIn('No flight logs',body);self.assertIn('1 stored entries',body)
    def test_invalid_and_duplicate_filters_refuse_before_record_reads(self):
        self.f.seed()
        for query in ['before=','before=01','before=0','before=1&before=2','id_from=0','id_to=9223372036854775808','id_from=3&id_to=2','date_from=2026-02-30','date_from=2026-2-01','date_from=2026-01-02&date_to=2026-01-01','date_from=2026-01-01&date_from=','id_from=%D9%A1']:
            with self.subTest(query=query):self.assertEqual(self.f.get('/auth/flight-logs?'+query).status_code,400)
        self.assertEqual(self.f.reads,[])
    def test_filters_apply_to_complete_history_and_survive_pagination_and_detail(self):
        self.f.seed(25)
        self.f.mutate("UPDATE flight_log SET flight_date='2025-12-31 23:59:59' WHERE id=1")
        response=self.f.get('/auth/flight-logs?date_from=2026-01-01&date_to=2026-01-01&id_from=1&id_to=24')
        self.assertEqual(response.status_code,200);self.assertIn('23 stored entries',response.get_data(as_text=True));link=self.f.older(response);self.assertIsNotNone(link)
        self.assertEqual(parse_qs(urlsplit(link).query)['date_to'],['2026-01-01']);self.assertIn('23 stored entries',self.f.get(link).get_data(as_text=True))
        body=self.f.get('/auth/flight-logs/24?date_from=2026-01-01&id_to=24').get_data(as_text=True);self.assertIn('date_from=2026-01-01',body);self.assertIn('id_to=24',body)
        self.assertEqual(self.f.get('/auth/flight-logs/1?date_from=2026-01-01').status_code,404)
    def test_empty_filter_controls_and_zero_history_are_honest(self):
        response=self.f.get('/auth/flight-logs?date_from=&date_to=&id_from=&id_to=');self.assertEqual(response.status_code,200);self.assertIn('0 stored entries',response.get_data(as_text=True));self.assertIn('No flight logs',response.get_data(as_text=True))
    def test_unknown_and_zero_categories_are_distinct(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET pic_time=NULL,sic_time=0 WHERE id=1')
        body=self.f.get('/auth/flight-logs/1').get_data(as_text=True);self.assertIn('Unknown',body);self.assertIn('>0.0<',body)
        totals=self.f.scope['flight_log_totals']([self.f.models.FlightLog.user_id==1]);values={v['name']:v['value'] for v in totals['categories']};self.assertIsNone(values['pic_time']);self.assertEqual(values['sic_time'],'0.0')
    def test_numeric_binary_nul_and_invalid_utf8_are_never_coerced(self):
        self.f.seed()
        for value in [b'4',b'0',b'4\x00bad',b'\xff4']:
            with self.subTest(value=value):
                self.f.mutate('UPDATE flight_log SET pic_time=:value WHERE id=1',value=value)
                response=self.f.get('/auth/flight-logs/1');self.assertEqual(response.status_code,200);self.assertIn('Unavailable',response.get_data(as_text=True))
                result=self.f.scope['flight_log_totals']([self.f.models.FlightLog.user_id==1],fields=(('pic_time','PIC hours'),));self.assertIsNone(result['categories'][0]['value']);self.assertEqual(result['log_count'],'1')
    def test_negative_nonfinite_and_incomplete_categories_do_not_create_partial_totals(self):
        self.f.seed(2)
        for value in [-1,float('inf'),'bad',None]:
            with self.subTest(value=value):
                self.f.mutate('UPDATE flight_log SET pic_time=:value WHERE id=1',value=value)
                result=self.f.scope['flight_log_totals']([self.f.models.FlightLog.user_id==1],fields=(('pic_time','PIC hours'),));self.assertIsNone(result['categories'][0]['value'])
    def test_integer_totals_are_exact_or_unavailable_and_individual_max_is_preserved(self):
        self.f.seed(2)
        self.f.mutate('UPDATE flight_log SET landings_day=4503599627370495')
        result=self.f.scope['flight_log_totals']([],fields=(('landings_day','Day landings'),));self.assertEqual(result['categories'][0]['value'],'9007199254740990')
        self.f.mutate('UPDATE flight_log SET landings_day=9223372036854775807 WHERE id=1')
        result=self.f.scope['flight_log_totals']([],fields=(('landings_day','Day landings'),));self.assertIsNone(result['categories'][0]['value']);self.assertIn('9223372036854775807',self.f.get('/auth/flight-logs/1').get_data(as_text=True))
    def test_projected_fields_are_bounded_and_labeled_without_credentials(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET remarks=:remarks,route=:route WHERE id=1',remarks='<'+'W'*100000,route='R'*10000)
        response=self.f.get('/auth/flight-logs/1');self.assertEqual(response.status_code,200);body=response.get_data(as_text=True);self.assertIn('Truncated',body);self.assertLessEqual(len(response.data),131072);self.assertNotIn('W'*4097,body)
        self.assertTrue(any('substr(' in sql.lower() for sql,_ in self.f.reads));self.assertFalse(any('password' in sql.lower() or 'token' in sql.lower() for sql,_ in self.f.reads))
    def test_fixed_storage_failure_does_not_publish_exception_or_empty_success(self):
        self.f.seed();self.f.fail_reads=True
        for path in ['/auth/flight-logs','/auth/flight-logs/1']:
            response=self.f.get(path);self.assertEqual(response.status_code,503);self.assertNotIn('MUST_NOT_PUBLISH',response.get_data(as_text=True));self.assertNotIn('No flight logs',response.get_data(as_text=True))
    def test_bad_stored_date_is_fixed_unavailable(self):
        self.f.seed();self.f.mutate("UPDATE flight_log SET flight_date='not a date'")
        for path in ['/auth/flight-logs','/auth/flight-logs/1']:self.assertEqual(self.f.get(path).status_code,503)
    def test_sqlite_nul_text_never_appears_as_a_complete_prefix(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET route=:value',value='VISIBLE\x00HIDDEN')
        for path in ['/auth/flight-logs','/auth/flight-logs/1','/admin/flight-logs','/admin/flight-logs/1']:
            if path.startswith('/admin/'):self.f.login(3)
            response=self.f.get(path);self.assertEqual(response.status_code,503);self.assertNotIn('VISIBLE',response.get_data(as_text=True))
    def test_unsupported_stored_primary_id_refuses_instead_of_building_invalid_links(self):
        self.f.seed();self.f.mutate('UPDATE flight_log SET id=0')
        self.assertEqual(self.f.get('/auth/flight-logs').status_code,503)
    def test_readonly_methods_headers_and_records(self):
        self.f.seed();before=self.f.snapshot();self.f.writes.clear()
        for path in ['/auth/flight-logs','/auth/flight-logs/1','/auth/flight-logs/999','/auth/flight-logs?before=0']:
            response=self.f.get(path);self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
        for path in ['/auth/flight-logs','/auth/flight-logs/1']:
            response=self.f.get(path,'HEAD');self.assertEqual(response.status_code,200);self.assertEqual(response.data,b'')
            for method in ['POST','PUT','PATCH','DELETE']:self.assertEqual(self.f.get(path,method).status_code,405)
        self.assertEqual(before,self.f.snapshot());self.assertEqual(self.f.writes,[])

if __name__=='__main__':unittest.main(testRunner=Runner)
