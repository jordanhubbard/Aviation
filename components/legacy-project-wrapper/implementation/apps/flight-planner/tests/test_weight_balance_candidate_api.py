"""Registered numeric source preview over owned retained originals, no normal factories."""
from copy import deepcopy
import hashlib
import importlib
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_api as base
wb=base.wb
candidate_models=importlib.import_module(wb.candidates.__package__+'.weight_balance_candidate_models')
retained=importlib.import_module(wb.candidates.__package__+'.store')
from aviation.aircraft_library import WeightBalanceCatalogClient,WBCandidatePreviewRequest,WBCandidatePreview

class CandidateAPITests(unittest.TestCase):
    setUp=base.CatalogHTTPTests.setUp
    tearDown=base.CatalogHTTPTests.tearDown
    request=base.CatalogHTTPTests.request
    create=base.CatalogHTTPTests.create

    def seed(self):
        self.target=self.create('type',dict(icao='Z8NC',name='Owned numeric source aircraft'))
        self.document='doc_'+'9'*32;self.original=b'%PDF-1.7\nOwned numeric source fixture; no actual manual claim\n'
        self.sha=hashlib.sha256(self.original).hexdigest();self.store=self.stores[0]
        (self.store.objects/(self.sha+'.pdf')).write_bytes(self.original)
        metadata=retained.metadata(dict(icao='Z8NC',title='Owned numeric source',variant='Owned variant',revision='A'))
        with self.store.connection() as c:
            c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                (self.document,self.sha,'Z8NC',json.dumps(metadata),retained.now(),json.dumps(dict(page_count=2))))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                (self.document,'Basic empty weight: 453.59237 kg\nEmpty arm: -25.4 mm\nInstalled seats: 4\nFuel consumption: 9 US gal/h'))
            c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,2,'2',0,?,'text')",
                (self.document,'Fuel units remain unresolved: 30 gal'))
        self.body=dict(type_id=self.target['id'],expected_revision=1,document_id=self.document,
            expected_sha256=self.sha,expected_index_identity=self.store.index_identity(self.document))
        return self.body

    def preview(self,**values):
        return self.request('POST','/sources/candidates',json={**self.body,**values})

    def snapshot(self):
        with self.store.connection() as c:return '\n'.join(c.iterdump())

    def test_auth_closed_refinements_and_unknown_controls_refuse_before_store(self):
        self.assertEqual(self.client.post(wb.PREFIX+'/sources/candidates',content=b'{broken').status_code,401)
        body=dict(type_id='wb_'+'0'*32,expected_revision=1,document_id='doc_'+'0'*32,
            expected_sha256='0'*64,expected_index_identity='0'*64)
        for values in [dict(expected_revision=True),dict(pages=[]),dict(pages=[1,1]),dict(pages=[True]),
                       dict(pages=[1501]),dict(pages=[1],after_page=1),dict(after_page=True),dict(after_page=None),
                       dict(limits={'facts':999}),dict(provider='owned'),dict(document_id='bad')]:
            with self.subTest(values=values):
                response=self.request('POST','/sources/candidates',json={**body,**values})
                self.assertEqual(response.status_code,422,response.text)
        self.assertEqual(self.stores,[])

    def test_complete_preview_and_fingerprint_are_read_only_with_exact_quantities(self):
        self.seed();before=self.snapshot();response=self.preview()
        self.assertEqual(response.status_code,200,response.text);value=response.json()
        self.assertEqual(self.snapshot(),before);self.assertIn('no-store',response.headers['cache-control'])
        self.assertEqual(response.headers['x-content-type-options'],'nosniff')
        self.assertEqual(value['request'],{**self.body,'pages':None,'after_page':0})
        self.assertEqual(value['document']['sha256'],self.sha);self.assertEqual(value['type']['id'],self.target['id'])
        self.assertEqual(value['numeric_records_created'],0);self.assertEqual(value['source_admission'],'not-evaluated')
        self.assertEqual(value['facts'][0]['canonical']['value'],1000)
        self.assertEqual(value['facts'][1]['canonical']['value'],-1)
        self.assertEqual(value['facts'][2]['canonical']['unit'],'count')
        self.assertEqual(value['fingerprint'],wb.storage.reviews.digest({k:v for k,v in value.items() if k!='fingerprint'}))
        candidate_models.CandidatePreview.model_validate(value)
        self.assertEqual(self.preview().json(),value)

    def test_explicit_and_automatic_page_selectors_are_echoed_without_autopaging(self):
        self.seed()
        value=self.preview(pages=[2,1]).json()
        self.assertEqual(value['request']['pages'],[2,1]);self.assertEqual([p['page'] for p in value['pages']],[1,2])
        value=self.preview(after_page=1).json()
        self.assertEqual(value['facts'],[]);self.assertEqual(value['status'],'no-candidates')
        self.assertEqual([p['page'] for p in value['pages']],[2]);self.assertFalse(value['coverage_complete'])

    def test_stale_type_original_index_and_missing_type_refuse_as_reads(self):
        self.seed()
        for values,status in [(dict(expected_revision=2),409),(dict(expected_sha256='f'*64),409),
                              (dict(expected_index_identity='f'*64),409),(dict(type_id='wb_'+'0'*32),404)]:
            with self.subTest(values=values):self.assertEqual(self.preview(**values).status_code,status)
        (self.store.objects/(self.sha+'.pdf')).write_bytes(b'changed')
        self.assertEqual(self.preview().status_code,422)

    def test_exhausted_private_reader_returns_closed_indeterminate_without_facts(self):
        self.seed();actual=wb.candidates.preview
        def exhausted(*args,**kwargs):return actual(*args,**kwargs,read_limits=wb.ReadLimits(rows=1))
        with patch.object(wb.candidates,'preview',side_effect=exhausted):
            response=self.preview()
        self.assertEqual(response.status_code,200,response.text);value=response.json()
        self.assertEqual(value['status'],'indeterminate');self.assertEqual(value['facts'],[])
        self.assertIsNone(value['fingerprint']);candidate_models.CandidatePreview.model_validate(value)

    def test_corrupt_complete_response_is_unavailable_and_never_echoes_fact_values(self):
        self.seed();actual=wb.candidates.preview
        def corrupt(*args,**kwargs):
            result=actual(*args,**kwargs);result['facts'][0]['canonical']['value']=9999;return result
        before=self.snapshot()
        with patch.object(wb.candidates,'preview',side_effect=corrupt):response=self.preview()
        self.assertEqual(response.status_code,503);self.assertEqual(response.json()['detail']['code'],'catalog-unavailable')
        self.assertNotIn('9999',response.text);self.assertEqual(self.snapshot(),before)

    def test_complete_response_bound_and_query_refusals_are_known_read_outcomes(self):
        self.seed();before=self.snapshot()
        with patch.object(wb,'MAX_RESPONSE_BYTES',1):self.assertEqual(self.preview().status_code,413)
        for query in ['?pages=1','?x=1&x=2']:
            response=self.request('POST','/sources/candidates'+query,json=self.body)
            self.assertEqual(response.status_code,422,response.text)
        self.assertEqual(before,self.snapshot())

    def test_rate_limits_apply_to_non_get_preview_without_creating_jobs(self):
        self.seed();app=FastAPI()
        wb.install(app,store_factory=lambda:self.store,limiter=wb.RateLimits(reads=1,writes=1))
        with TestClient(app) as client:
            response=client.post(wb.PREFIX+'/sources/candidates',json=self.body,headers={'authorization':'Bearer '+base.TOKEN})
            self.assertEqual(response.status_code,200,response.text)
            response=client.post(wb.PREFIX+'/sources/candidates',json=self.body,headers={'authorization':'Bearer '+base.TOKEN})
            self.assertEqual(response.status_code,429);self.assertIn('retry-after',response.headers)
        with self.store.connection() as c:self.assertEqual(c.execute('SELECT COUNT(*) FROM jobs').fetchone()[0],0)

    def test_openapi_registry_and_generated_schema_publish_complete_operation(self):
        schema=self.client.get('/api/openapi.json').json();path=wb.PREFIX+'/sources/candidates'
        op=schema['paths'][path]['post'];self.assertEqual(op['operationId'],'weight_balance_preview_source_candidates')
        self.assertEqual(op['security'],[{'HTTPBearer':[]}]);self.assertTrue(op['x-aviation-read-only'])
        self.assertEqual(op['x-aviation-candidate-limits']['facts'],128)
        self.assertEqual(op['x-aviation-verification-limits']['documents'],1)
        self.assertIn('CandidateQuantity',schema['components']['schemas'])
        contract=json.loads((base.IMPLEMENTATION/'apps/meta-app/gateway-contract.json').read_text())
        planning=next(s for s in contract['services'] if s['namespace']=='planning')
        self.assertTrue(any(o['path']==path and o['operationId']==op['operationId'] for o in planning['operations']))
        self.assertEqual(planning['weightBalanceCandidateLimits'],op['x-aviation-candidate-limits'])
        self.assertEqual(self.stores,[])

    def test_python_sdk_is_closed_one_call_no_retry_or_automatic_pagination(self):
        self.seed();calls=[]
        def transport(path,**options):calls.append((path,options));return {'owned':'unvalidated-transport-sentinel'}
        client=WeightBalanceCatalogClient(transport)
        self.assertEqual(client.source_candidates(self.body),{'owned':'unvalidated-transport-sentinel'})
        self.assertEqual(len(calls),1);self.assertEqual(calls[0][0],'/weight-balance/sources/candidates')
        self.assertEqual(calls[0][1]['method'],'POST');self.assertEqual(calls[0][1]['json'],self.body)
        for values in [dict(pages=[True]),dict(pages=[1,1]),dict(after_page=True),dict(after_page=None),dict(limits={})]:
            with self.subTest(values=values),self.assertRaises(ValueError):client.source_candidates({**self.body,**values})
        self.assertEqual(len(calls),1)
        def failed(*args,**kwargs):calls.append((args,kwargs));raise RuntimeError('Owned unavailable')
        with self.assertRaises(RuntimeError):WeightBalanceCatalogClient(failed).source_candidates(self.body)
        self.assertEqual(len(calls),2)

if __name__=='__main__':unittest.main(verbosity=2)
