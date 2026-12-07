from pathlib import Path
import sys,unittest,csv,io,json,subprocess,hashlib,os
import importlib.util,tempfile
_spec=importlib.util.spec_from_file_location('owned_owner_export_fixture',Path(__file__).resolve().with_name('owner_flight_logs_source.py'))
_base=importlib.util.module_from_spec(_spec);_spec.loader.exec_module(_base);Fixture=_base.Fixture
_private=tempfile.TemporaryDirectory(prefix='school-owner-export-');q=Path(_private.name)
from sqlalchemy import text
class Exports(unittest.TestCase):
 def setUp(self):self.f=Fixture();self.addCleanup(self.f.close);self.f.seed()
 def csv(self,query=''):
  response=self.f.get('/auth/flight-logs/export?format=csv'+query);self.assertEqual(response.status_code,200);self.assertTrue(response.content_type.startswith('text/csv'));return response,list(csv.DictReader(io.StringIO(response.get_data(as_text=True),newline='')))
 def test_actual_csv_preserves_full_selected_data_and_unknown_metadata(self):
  response,rows=self.csv();self.assertEqual(len(rows),1);self.assertEqual(rows[0]['route'],'Synthetic route 1');self.assertEqual(rows[0]['pic_time'],'1.25');self.assertIn('ground_instruction',json.loads(rows[0]['unknown_fields']));self.assertEqual(response.headers['X-Flight-Log-Count'],'1');self.assertIn('attachment;',response.headers['Content-Disposition'])
 def test_pdf_real_attachment_glyphs_and_literal_text(self):
  self.f.mutate('UPDATE flight_log SET remarks=:value WHERE id=1',value='Café Δοκιμή Журнал 飛行 東京 <script>literal</script>')
  response=self.f.get('/auth/flight-logs/export?format=pdf');self.assertEqual(response.status_code,200);self.assertEqual(response.content_type,'application/pdf');self.assertTrue(response.data.startswith(b'%PDF-'))
  with (q/'unicode-sample-r2.pdf').open('xb') as sample:sample.write(response.data)
  p=subprocess.run(['pdftotext','-layout',str(q/'unicode-sample-r2.pdf'),'-'],capture_output=True,text=True,check=True)
  self.assertIn('Café',p.stdout);self.assertIn('飛行',p.stdout);self.assertIn('<script>literal</script>',p.stdout);(q/'unicode-sample-r2.txt').write_text(p.stdout)
 def test_spreadsheet_sensitive_fields_are_reversibly_guarded(self):
  values=[('=1+1',True),('+SUM(A1)',True),('-2',True),('@formula',True),("'existing",True),(' leading',True),('\t=1',True),('\u00a0Synthetic',True),('\u2003Synthetic',True),('\u00a0=1',True),('multi,\n"quoted"',False),('trailing ',False),('',False)]
  for value,expected_guard in values:
   with self.subTest(value=value):
    self.f.mutate('UPDATE flight_log SET remarks=:value WHERE id=1',value=value);_,rows=self.csv();record=rows[0];guarded=json.loads(record['guarded_fields']);self.assertEqual('remarks' in guarded,expected_guard);self.assertEqual(record['remarks'],("'" if expected_guard else '')+value);decoded=record['remarks'][1:] if 'remarks' in guarded else record['remarks'];self.assertEqual(decoded,value)
 def test_complete_export_ignores_visible_cursor_and_respects_filters(self):
  self.f.seed(0)
  self.f.db.session.add_all([self.f.models.FlightLog(id=i,booking_id=1,aircraft_id=1,user_id=1,flight_date=__import__('datetime').datetime(2026,1,1),route='Added '+str(i)) for i in range(2,26)]);self.f.db.session.commit()
  _,rows=self.csv('&before=10&id_from=3&id_to=24');self.assertEqual([r['id'] for r in rows],[str(i) for i in range(24,2,-1)])
 def test_empty_text_and_missing_text_remain_distinct(self):
  for value in ['',None]:
   with self.subTest(value=value):
    self.f.mutate('UPDATE flight_log SET remarks=:value WHERE id=1',value=value);_,rows=self.csv();record=rows[0];self.assertEqual(record['remarks'],'Unknown' if value is None else '');self.assertEqual('remarks' in json.loads(record['unknown_fields']),value is None);self.assertNotIn('remarks',json.loads(record['guarded_fields']))
 def test_other_owner_and_admin_owner_export_scope(self):
  self.f.mutate('UPDATE flight_log SET user_id=2');_,rows=self.csv('&owner_id=2');self.assertEqual(rows,[]);self.f.login(3);_,rows=self.csv();self.assertEqual(rows,[]);self.f.login(2);_,rows=self.csv();self.assertEqual(len(rows),1)
 def test_login_methods_and_cache_apply_to_actual_export(self):
  self.f.login(None);self.assertEqual(self.f.get('/auth/flight-logs/export').status_code,302);self.assertEqual(self.f.get('/auth/flight-logs/export','OPTIONS').status_code,200);self.assertEqual(self.f.reads,[])
  self.f.login(1);response=self.f.get('/auth/flight-logs/export','HEAD');self.assertEqual(response.status_code,200);self.assertEqual(response.data,b'');self.assertEqual(response.headers['Cache-Control'],'no-store');self.assertEqual(response.headers['X-Content-Type-Options'],'nosniff')
  for method in ['POST','PATCH','PUT','DELETE']:self.assertEqual(self.f.get('/auth/flight-logs/export',method).status_code,405)
 def test_bad_selection_is_400_before_reads(self):
  for query in ['format=x','format=pdf&format=csv','before=01','id_from=0','date_to=invalid']:
   with self.subTest(query=query):self.assertEqual(self.f.get('/auth/flight-logs/export?'+query).status_code,400)
  self.assertEqual(self.f.reads,[])
 def test_full_field_larger_than_viewer_limit_is_preserved_not_truncated(self):
  value='é'*3000;self.f.mutate('UPDATE flight_log SET remarks=:value',value=value);_,rows=self.csv();self.assertEqual(rows[0]['remarks'],value)
 def test_field_byte_witness_and_total_output_refuse_whole_download(self):
  for value in ['é'*4097,'X'*8193]:
   with self.subTest(size=len(value.encode())):
    self.f.mutate('UPDATE flight_log SET remarks=:value',value=value)
    for kind in ['csv','pdf']:
     response=self.f.get('/auth/flight-logs/export?format='+kind);self.assertEqual(response.status_code,413);self.assertNotIn('Content-Disposition',response.headers);self.assertFalse(response.data.startswith(b'%PDF-'))
 def test_binary_numbers_do_not_coerce_and_int_max_is_exact_in_csv(self):
  self.f.mutate('UPDATE flight_log SET pic_time=:value,landings_day=9223372036854775807',value=b'4\x00bad');_,rows=self.csv();self.assertEqual(rows[0]['pic_time'],'Unavailable');self.assertIn('pic_time',json.loads(rows[0]['unavailable_fields']));self.assertEqual(rows[0]['landings_day'],'9223372036854775807')
 def test_unsupported_controls_and_pdf_glyphs_refuse_without_replacement(self):
  for value in ['bad\x00text','bad\x1btext']:
   self.f.mutate('UPDATE flight_log SET remarks=:value',value=value)
   for kind in ['csv','pdf']:self.assertEqual(self.f.get('/auth/flight-logs/export?format='+kind).status_code,422)
  for value in ['مرحبا','e\u0301','\U0001f600']:
   self.f.mutate('UPDATE flight_log SET remarks=:value',value=value);self.assertEqual(self.f.get('/auth/flight-logs/export?format=pdf').status_code,422);_,rows=self.csv();self.assertEqual(rows[0]['remarks'],value)
 def test_actual_storage_failure_is_fixed_503(self):
  self.f.fail_reads=True
  for kind in ['csv','pdf']:
   response=self.f.get('/auth/flight-logs/export?format='+kind);self.assertEqual(response.status_code,503);self.assertNotIn('MUST_NOT_PUBLISH',response.get_data(as_text=True))
 def test_row_witness_refuses_1001_and_filters_reach_remainder(self):
  self.f.db.session.add_all([self.f.models.FlightLog(id=i,booking_id=1,aircraft_id=1,user_id=1,flight_date=__import__('datetime').datetime(2026,1,1)) for i in range(2,1002)]);self.f.db.session.commit();self.assertEqual(self.f.get('/auth/flight-logs/export').status_code,413);_,rows=self.csv('&id_from=1000');self.assertEqual([r['id'] for r in rows],['1001','1000'])
 def test_exports_do_not_mutate_stored_records(self):
  before=self.f.snapshot();self.f.writes.clear();self.csv();self.assertEqual(self.f.get('/auth/flight-logs/export?format=pdf').status_code,200);self.assertEqual(before,self.f.snapshot());self.assertEqual(self.f.writes,[])
if __name__=='__main__':
 try:unittest.main()
 finally:_private.cleanup()
