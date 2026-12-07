"""Real W&B router/queue/native worker over owned synthetic source ports."""
from copy import deepcopy
from io import BytesIO
import importlib
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

from pypdf import PdfWriter
sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_api as base
wb=base.wb
jobs=wb.discovery_jobs
models=importlib.import_module(jobs.__package__+'.weight_balance_discovery_models')
core=importlib.import_module(jobs.__package__+'.weight_balance_discovery')
worker_module=importlib.import_module(jobs.__package__+'.worker')
from aviation.aircraft_library import WeightBalanceCatalogClient,WBSourceDiscoveryInput,WBSourceDiscoveryJob

class DiscoveryAPITests(unittest.TestCase):
    setUp_base=base.CatalogHTTPTests.setUp
    tearDown=base.CatalogHTTPTests.tearDown
    request=base.CatalogHTTPTests.request
    create=base.CatalogHTTPTests.create

    def setUp(self):
        self.setUp_base()
        self.configured=True;self.endpoint='https://owned-search.example';self.queries=[];self.fail_search=False;self.duplicate=False
        owner=self
        class Provider:
            key=''
            def __init__(self,**options):
                owner.assertEqual(options,dict(maximum_response_bytes=1048576,maximum_results=20))
                self.endpoint=owner.endpoint
            def capabilities(self):return dict(configured=owner.configured,provider='SearXNG' if owner.configured else None)
            def query(self,query):
                owner.queries.append(query)
                if owner.fail_search:raise core.AcquisitionError('Untrusted provider details must be redacted')
                return [dict(url='https://owned-discovery.example/'+name+'.pdf',title='Owned '+name,provider='SearXNG')
                    for name in (['one','two'] if owner.duplicate else ['one'])]
        provider=patch.object(jobs,'Search',Provider);provider.start();self.addCleanup(provider.stop)
        writer=PdfWriter();writer.add_blank_page(width=100,height=100)
        content=BytesIO();writer.write(content);self.pdf=content.getvalue()
        class Web(core.PublicWeb):
            def _request(self,url,*,max_bytes):
                if not url.startswith('https://owned-discovery.example/'):
                    owner.effects.append('forbidden-source');raise AssertionError('Forbidden source')
                self.budget.before_request(url)
                if url.endswith('/robots.txt'):return 404,{},b''
                headers={'content-type':'application/pdf'};maximum=self.budget.response_limit(max_bytes,headers)
                if len(owner.pdf)>maximum:raise core.AcquisitionError('Owned source too large')
                self.budget.consume_bytes(len(owner.pdf));return 200,headers,owner.pdf
        actual=jobs.discover_weight_balance
        def discover(*args,**kwargs):
            elapsed=[0.0]
            return actual(*args,**kwargs,clock=lambda:elapsed[0],sleeper=lambda seconds:elapsed.__setitem__(0,elapsed[0]+seconds),
                web_factory=lambda budget:Web(budget=budget))
        discovery=patch.object(jobs,'discover_weight_balance',discover);discovery.start();self.addCleanup(discovery.stop)

    def target(self):
        return self.create('type',dict(icao='Z8DJ',name='Owned discovery aircraft',manufacturer='Owned'))
    def preview(self,target,**fields):
        response=self.request('POST','/discovery/plan',json=dict(type_id=target['id'],expected_revision=target['revision'],**fields))
        self.assertEqual(response.status_code,200,response.text);return response.json()
    def enqueue(self,plan,**changes):
        return self.request('POST','/discovery/jobs',json=dict(plan['input'],expected_plan_sha256=plan['plan_sha256'],**changes))
    def step(self):
        owner=self
        class ForbiddenModels:
            def __getattr__(self,_name):
                owner.effects.append('forbidden-discovery-model');raise AssertionError('No models in discovery')
        return worker_module.Worker(self.stores[0],ForbiddenModels()).run_one()

    def test_preview_is_read_only_typed_and_unconfigured_provider_is_explicit(self):
        target=self.target();self.configured=False
        plan=self.preview(target,variant='Owned variant',maximum=2)
        self.assertEqual(plan['provider']['status'],'unconfigured');self.assertEqual(len(plan['source_plan']['queries']),4)
        self.assertFalse(plan['source_plan']['aircraft_scope_verified']);self.assertEqual(plan['input']['maximum'],2)
        self.assertEqual(self.queries,[])
        self.assertEqual(self.enqueue(plan).status_code,503)
        with self.stores[0].connection() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],0)

    def test_unconfigured_queue_and_input_auth_refuse_before_store(self):
        self.configured=False
        path=wb.PREFIX+'/discovery/jobs'
        self.assertEqual(self.client.post(path,content=b'{bad').status_code,401)
        for body in [dict(type_id='wb_'+'0'*32,expected_revision=True),dict(type_id='bad',expected_revision=1),
                     dict(type_id='wb_'+'0'*32,expected_revision=1,maximum=6),dict(type_id='wb_'+'0'*32,expected_revision=1,urls=['https://secret.example/'])]:
            response=self.request('POST','/discovery/plan',json=body);self.assertEqual(response.status_code,422,response.text)
        response=self.request('POST','/discovery/jobs',json=dict(type_id='wb_'+'0'*32,expected_revision=1,expected_plan_sha256='0'*64))
        self.assertEqual(response.status_code,503);self.assertEqual(response.json()['detail']['code'],'discovery-unavailable')
        self.assertEqual(self.stores,[])

    def test_exact_plan_binding_refuses_changed_provider_or_type(self):
        target=self.target();plan=self.preview(target)
        self.endpoint='https://different-owned.example'
        self.assertEqual(self.enqueue(plan).status_code,409)
        self.endpoint='https://owned-search.example'
        changed=self.request('PUT','/records/'+target['id'],json=dict(kind='type',expected_revision=target['revision'],data=dict(target['data'],name='Changed owned type')))
        self.assertEqual(changed.status_code,200)
        self.assertEqual(self.enqueue(plan).status_code,409)
        self.assertEqual(self.queries,[])
        with self.stores[0].connection() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],0)

    def test_create_status_and_filtered_pagination_use_existing_queue_without_secret_configuration(self):
        target=self.target();plan=self.preview(target)
        created=[]
        for _ in range(3):
            response=self.enqueue(plan);self.assertEqual(response.status_code,202,response.text);created.append(response.json())
        generic=self.stores[0].create_job('owned-other',{})
        self.assertEqual(self.request('GET','/discovery/jobs/'+generic['id']).status_code,404)
        page=self.request('GET','/discovery/jobs',params=dict(type_id=target['id'],plan_sha256=plan['plan_sha256'],limit=2)).json()
        self.assertEqual(len(page['items']),2);self.assertEqual(page['next_offset'],2)
        second=self.request('GET','/discovery/jobs',params=dict(type_id=target['id'],offset=2,limit=2)).json()
        self.assertEqual(len(second['items']),1);self.assertIsNone(second['next_offset'])
        self.assertEqual({v['id'] for v in [*page['items'],*second['items']]},{v['id'] for v in created})
        for row in created:
            self.assertEqual(row['kind'],'wb_discover');self.assertEqual(row['state'],'queued');self.assertFalse(row['has_result'])
            self.assertNotIn('owned-search.example',json.dumps(row))
        self.assertEqual(self.queries,[])

    def test_committed_job_readback_failure_is_write_unconfirmed_and_list_recovers_without_retry(self):
        target=self.target();plan=self.preview(target)
        with patch.object(jobs,'get',side_effect=wb.storage.CatalogUnavailable('Owned postcommit read fault')):
            response=self.enqueue(plan)
        self.assertEqual(response.status_code,503,response.text);self.assertEqual(response.json()['detail']['code'],'write-unconfirmed')
        page=self.request('GET','/discovery/jobs',params=dict(plan_sha256=plan['plan_sha256'])).json()
        self.assertEqual(len(page['items']),1);self.assertEqual(page['items'][0]['request']['type_id'],target['id'])
        self.assertEqual(self.queries,[])

    def test_worker_native_indexes_once_without_model_or_numeric_promotion(self):
        target=self.target();plan=self.preview(target);row=self.enqueue(plan).json()
        actual=self.stores[0].index
        with patch.object(self.stores[0],'index',wraps=actual) as indexed:self.assertTrue(self.step())
        self.assertEqual(indexed.call_count,1);self.assertFalse(indexed.call_args.kwargs['ocr'])
        report=self.request('GET','/discovery/jobs/'+row['id'])
        self.assertEqual(report.status_code,200,report.text);report=report.json()
        self.assertEqual(report['state'],'completed');self.assertTrue(report['has_result'])
        self.assertEqual(report['result']['numeric_records_created'],0);self.assertFalse(report['result']['automatic_model_processing'])
        self.assertEqual(len(self.queries),4);self.assertFalse(self.step());self.assertEqual(len(self.queries),4)
        with self.stores[0].connection() as c:
            self.assertEqual(c.execute('SELECT COUNT(*) FROM wb_catalog_records').fetchone()[0],1)
            self.assertEqual(c.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],1)

    def test_interrupted_started_source_work_is_never_automatically_repeated(self):
        target=self.target();row=self.enqueue(self.preview(target)).json()
        with patch.object(jobs,'discover_weight_balance',side_effect=KeyboardInterrupt('Owned interruption')):
            with self.assertRaises(KeyboardInterrupt):self.step()
        self.assertTrue(self.stores[0].checkpoint(row['id'])['source_started'])
        with self.stores[0].connection() as c:c.execute("UPDATE jobs SET updated_at='2000-01-01T00:00:00+00:00'")
        self.assertTrue(self.step())
        result=self.request('GET','/discovery/jobs/'+row['id']).json()
        self.assertEqual(result['state'],'failed');self.assertIn('interrupted',result['error'])
        self.assertEqual(self.queries,[])

    def test_saved_acquisition_resumes_native_work_without_search_configuration_or_repeated_queries(self):
        target=self.target();row=self.enqueue(self.preview(target)).json()
        with patch.object(self.stores[0],'index',side_effect=KeyboardInterrupt('Owned native interruption')):
            with self.assertRaises(KeyboardInterrupt):self.step()
        self.assertEqual(len(self.queries),4)
        self.assertIn('source_acquisition',self.stores[0].checkpoint(row['id']))
        with self.stores[0].connection() as c:c.execute("UPDATE jobs SET updated_at='2000-01-01T00:00:00+00:00'")
        with patch.object(jobs,'Search',side_effect=AssertionError('No search configuration on native resume')):self.assertTrue(self.step())
        result=self.request('GET','/discovery/jobs/'+row['id']).json()
        self.assertEqual(result['state'],'completed');self.assertEqual(len(self.queries),4)

    def test_duplicate_associations_parse_one_original_and_preserve_existing_indexes(self):
        self.duplicate=True;target=self.target();plan=self.preview(target);row=self.enqueue(plan).json()
        actual=self.stores[0].index
        with patch.object(self.stores[0],'index',wraps=actual) as indexed:self.assertTrue(self.step())
        self.assertEqual(indexed.call_count,1)
        report=self.request('GET','/discovery/jobs/'+row['id']).json()['result']
        self.assertEqual(report['unique_originals'],1);self.assertEqual(len(report['indexing']),2)
        duplicate=next(v for v in report['indexing'] if v['action']=='duplicate-original')
        self.assertIsNone(duplicate['index_identity']);self.assertIsNotNone(duplicate['representative_document_id'])
        row=self.enqueue(plan).json()
        with patch.object(self.stores[0],'index',wraps=actual) as indexed:self.assertTrue(self.step())
        self.assertEqual(indexed.call_count,0)
        self.assertEqual(self.request('GET','/discovery/jobs/'+row['id']).json()['state'],'completed')

    def test_queued_type_or_provider_changes_fail_before_any_search(self):
        for kind in ['provider','type']:
            target=self.target() if kind=='provider' else self.create('type',dict(icao='Z8DK',name='Other owned type'))
            plan=self.preview(target);row=self.enqueue(plan).json()
            if kind=='provider':self.endpoint='https://changed-owned-search.example'
            else:
                changed=self.request('PUT','/records/'+target['id'],json=dict(kind='type',expected_revision=target['revision'],data=dict(target['data'],name='New owned type revision')))
                self.assertEqual(changed.status_code,200)
            self.assertTrue(self.step())
            value=self.request('GET','/discovery/jobs/'+row['id']).json()
            self.assertEqual(value['state'],'failed');self.assertEqual(self.queries,[])

    def test_provider_failure_and_oversized_result_stay_bounded_without_replay(self):
        target=self.target();plan=self.preview(target);row=self.enqueue(plan).json();self.fail_search=True
        self.assertTrue(self.step());self.assertEqual(len(self.queries),4)
        result=self.request('GET','/discovery/jobs/'+row['id']).json()
        self.assertEqual(result['state'],'failed');self.assertNotIn('Untrusted provider',result['error'])
        self.assertFalse(self.step());self.assertEqual(len(self.queries),4)
        self.stores[0].finish_job(row['id'],result={'unsafe':'x'*2097152})
        response=self.request('GET','/discovery/jobs/'+row['id'])
        self.assertEqual(response.status_code,503);self.assertNotIn('unsafe',response.text)

    def test_openapi_limits_types_and_python_sdk_are_complete_without_implicit_polling(self):
        registry=json.loads((base.IMPLEMENTATION/'apps/meta-app/gateway-contract.json').read_text())
        expected=next(v for v in registry['services'] if v['namespace']=='planning')['weightBalanceDiscoveryLimits']
        schema=self.app.openapi()
        for suffix,method in [('/discovery/plan','post'),('/discovery/jobs','post'),('/discovery/jobs','get'),('/discovery/jobs/{job_id}','get')]:
            operation=schema['paths'][wb.PREFIX+suffix][method]
            self.assertEqual(operation['x-aviation-discovery-limits'],expected);self.assertEqual(operation['security'],[{'HTTPBearer':[]}])
        calls=[]
        def transport(path,**options):calls.append((path,options));return {'owned':True}
        client=WeightBalanceCatalogClient(transport)
        value=dict(type_id='wb_'+'a'*32,expected_revision=1,maximum=2)
        self.assertEqual(client.discovery_plan(value),{'owned':True})
        client.create_discovery_job(dict(value,expected_plan_sha256='b'*64));client.discovery_jobs(type_id=value['type_id']);client.discovery_job('job_'+'c'*32)
        self.assertEqual(len(calls),4);self.assertEqual(calls[0][0],'/weight-balance/discovery/plan');self.assertEqual(calls[0][1]['method'],'POST')
        self.assertEqual(calls[1][1]['json']['expected_plan_sha256'],'b'*64)
        for bad in [dict(value,maximum=True),dict(value,urls=[]),dict(value,variant='\nunsafe')]:
            with self.assertRaises(ValueError):client.discovery_plan(bad)
        self.assertEqual(len(calls),4)

if __name__=='__main__':unittest.main(verbosity=2)
