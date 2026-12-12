"""Maintained W&B HTTP routes over an owned real aircraft-library Store.

Namespace parents avoid unrelated telemetry/router startup; actual library/W&B
router, PDF imports and Store code run unchanged. No normal app factory is used.
"""
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
import hashlib
import importlib
import json
import os
from pathlib import Path
import sys
import subprocess
import tempfile
import types
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

APP=Path(__file__).resolve().parents[1]
IMPLEMENTATION=APP.parents[1]
SDK=IMPLEMENTATION/'packages/shared-sdk'
sys.path.insert(0,str(SDK/'python'))
ROOT=APP/'backend/app'
for name,path in [('owned_wb_http',ROOT),('owned_wb_http.routers',ROOT/'routers'),('owned_wb_http.services',ROOT/'services')]:
    module=types.ModuleType(name);module.__path__=[str(path)];sys.modules[name]=module
library=importlib.import_module('owned_wb_http.routers.aircraft_library')
wb=importlib.import_module('owned_wb_http.routers.weight_balance')
Store=library.Store
TOKEN='owned-wb-http-fixture-token-780-not-a-real-key'
PREFIX=wb.PREFIX


class CatalogHTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.addCleanup(self.temp.cleanup)
        self.directory=Path(self.temp.name)/'library';self.effects=[];self.stores=[]
        self.env=patch.dict(os.environ,{'AIRCRAFT_LIBRARY_DIR':str(self.directory)})
        self.env.start();self.addCleanup(self.env.stop)
        auth=patch.object(library.credentials,'operator_token',return_value=TOKEN)
        auth.start();self.addCleanup(auth.stop)
        def acquire(path):
            self.assertEqual(Path(path),self.directory)
            value=Store(path);self.stores.append(value);return value
        def forbidden(*args,**kwargs):
            self.effects.append('forbidden-model-or-worker');raise AssertionError('Forbidden model or worker acquisition')
        for name,value in [('Store',acquire),('Models',forbidden),('Worker',forbidden)]:
            context=patch.object(library,name,value);context.start();self.addCleanup(context.stop)
        self.app=FastAPI(openapi_url='/api/openapi.json')
        self.state=library.install(self.app,worker_enabled=False)
        self.client=TestClient(self.app);self.addCleanup(self.client.close)

    def tearDown(self):
        self.assertFalse(self.effects)
        self.assertIsNone(self.state['models']);self.assertIsNone(self.state['worker'])

    def request(self,method,path,**kwargs):
        headers={'Authorization':'Bearer '+TOKEN,**kwargs.pop('headers',{})}
        return self.client.request(method,PREFIX+path,headers=headers,**kwargs)

    def create(self,kind,data):
        response=self.request('POST','/records',json=dict(kind=kind,data=data))
        self.assertEqual(response.status_code,201,response.text)
        return response.json()

    def test_generated_sdk_types_and_schema_are_reproducible(self):
        result=subprocess.run([sys.executable,'-I','-B',str(APP/'scripts/wb_catalog_types.py'),'--check'],
                              capture_output=True,text=True,timeout=30)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertFalse(self.stores)

    def test_authorization_precedes_malformed_body_and_storage(self):
        for value,status in [('',401),('Bearer wrong',401)]:
            response=self.client.post(PREFIX+'/records',content=b'{broken',headers={'authorization':value,'content-type':'application/json'})
            self.assertEqual(response.status_code,status);self.assertIn('no-store',response.headers['cache-control'])
        with patch.object(library.credentials,'operator_token',return_value=None):
            response=self.client.post(PREFIX+'/records',content=b'{broken')
            self.assertEqual(response.status_code,503)
        self.assertFalse(self.directory.exists());self.assertFalse(self.stores)

    def test_schema_and_openapi_are_complete_without_storage_or_models(self):
        response=self.request('GET','/schemas');self.assertEqual(response.status_code,200,response.text)
        body=response.json();self.assertEqual(set(body['schemas']),set(wb.RECORD_MODELS))
        self.assertTrue(body['occupants_include_crew']);self.assertEqual(body['maximum_seats'],8)
        self.assertIn('no-store',response.headers['cache-control'])
        self.assertEqual(response.headers['x-content-type-options'],'nosniff')
        expected=json.loads((SDK/'conformance/weight-balance-records.json').read_text())
        self.assertEqual(body['schemas'],expected['schemas'])
        digest=hashlib.sha256(json.dumps(body['schemas'],sort_keys=True,separators=(',',':')).encode()).hexdigest()
        self.assertEqual(digest,expected['sha256'])
        schema=self.app.openapi()
        registry=json.loads((IMPLEMENTATION/'apps/meta-app/gateway-contract.json').read_text())
        operations=next(s for s in registry['services'] if s['namespace']=='planning')['operations']
        operations=[operation for operation in operations if operation['path'].startswith(PREFIX+'/')]
        self.assertTrue(operations)
        for operation in operations:
            current=schema['paths'][operation['path']][operation['method'].lower()]
            self.assertEqual(current['operationId'],operation['operationId'])
            self.assertEqual(current['security'],[{'HTTPBearer':[]}])
            self.assertEqual(current['x-aviation-limits']['responseBytes'],2*1024*1024)
            self.assertEqual(current['x-aviation-limits']['recordJSONBytes'],131072)
            self.assertEqual(current['x-aviation-rate-limits']['reads'],240)
            self.assertFalse(current['x-aviation-write-policy']['automaticRetry'])
            for status in ['401','404','409','413','422','429','503']:self.assertIn(status,current['responses'])
        fuel=schema['paths'][PREFIX+'/missions/{mission_id}/fuel']['get']
        self.assertEqual(fuel['x-aviation-units'],{'fuel':'US-gal','fuelRate':'total-aircraft-US-gal/h'})
        self.assertTrue(fuel['x-aviation-planning-only']);self.assertTrue(fuel['x-aviation-read-only'])
        cohort=schema['paths'][PREFIX+'/configurations/{configuration_id}/cohort']['get']
        self.assertEqual(cohort['x-aviation-verification-limits'],next(v for v in registry['services'] if v['namespace']=='planning')['weightBalanceCohortVerificationLimits'])
        self.assertTrue(cohort['x-aviation-planning-only']);self.assertTrue(cohort['x-aviation-read-only'])
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_input_refusal_precedes_storage_and_errors_do_not_echo_values(self):
        cases=[('POST','/records',dict(json=dict(kind='unknown',data={}))),
               ('POST','/records',dict(json=dict(kind='configuration',data=dict(type_id='bad',name='Owned',seat_count=9)))),
               ('POST','/records',dict(json=dict(kind='type',data=dict(icao='ZZ78',fuel_burn_gph=True)))),
               ('PUT','/records/wb_'+'1'*32,dict(json=dict(kind='type',data=dict(icao='ZZ78'),expected_revision=True))),
               ('GET','/records/not-a-record',{}),('GET','/records?kind=unknown',{}),
               ('GET','/records?kind=type&limit=101',{}),('GET','/records?kind=type&type_id=bad',{}),
               ('DELETE','/records/wb_'+'1'*32+'?expected_revision=-1',{})]
        for method,path,kwargs in cases:
            with self.subTest(path=path):self.assertEqual(self.request(method,path,**kwargs).status_code,422)
        response=self.request('POST','/records',content=b'{"kind":"type","data":{"icao":"ZZ78","fuel_burn_gph":NaN}}',headers={'content-type':'application/json'})
        self.assertEqual(response.status_code,422,response.text)
        for issue in response.json()['detail']:
            self.assertNotIn('input',issue);self.assertNotIn('ctx',issue)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_oversize_authenticated_body_refuses_before_storage(self):
        response=self.request('POST','/records',content=b' '*1000001,headers={'content-type':'application/json'})
        self.assertEqual(response.status_code,413);self.assertFalse(self.stores)

    def test_all_eight_record_kinds_round_trip_and_reference_deletions_refuse(self):
        records=[]
        aircraft=self.create('type',dict(icao='ZZ78',fuel_burn_gph=9));records.append(aircraft)
        source=self.create('source',dict(title='Owned synthetic source',source_kind='manual-entry'));records.append(source)
        config=self.create('configuration',dict(type_id=aircraft['id'],name='Owned four seats',seat_count=4,source_ids=[source['id']]));records.append(config)
        tail=self.create('tail',dict(registration='OWN-780',configuration_id=config['id'],configuration_revision=1,fuel_burn_gph=8));records.append(tail)
        empty=self.create('empty_record',dict(tail_id=tail['id'],configuration_id=config['id'],configuration_revision=1,empty_weight_lb=1000,empty_position=dict(kind='arm',arm_in=-2)));records.append(empty)
        observation=self.create('observation',dict(configuration_id=config['id'],configuration_revision=1,source_id=source['id'],tail_id=tail['id'],empty_record_id=empty['id']));records.append(observation)
        estimate=self.create('estimate',dict(configuration_id=config['id'],configuration_revision=1,name='Owned planning assumption',basis='manual-assumption'));records.append(estimate)
        mission=self.create('mission',dict(name='Owned mission',occupants=3,fuel_gallons=20,configuration_id=config['id']));records.append(mission)
        self.assertEqual(mission['data']['occupants'],3)
        self.assertEqual(self.request('DELETE',f"/records/{config['id']}?expected_revision=1").status_code,409)
        for row in records:
            result=self.request('GET','/records/'+row['id']);self.assertEqual(result.status_code,200)
            current=result.json();self.assertGreaterEqual(current['catalog_revision'],row['catalog_revision'])
            self.assertEqual({k:v for k,v in current.items() if k!='catalog_revision'},{k:v for k,v in row.items() if k!='catalog_revision'})
            page=self.request('GET','/records?kind='+row['kind']);self.assertEqual(page.status_code,200)
            self.assertEqual(page.json()['items'][0]['id'],row['id'])
        # Later writes legitimately change catalog generation; compare each
        # record's immutable identity/data rather than its earlier read epoch.
        for row in reversed(records):
            deleted=self.request('DELETE',f"/records/{row['id']}?expected_revision=1")
            self.assertEqual(deleted.status_code,200,deleted.text)
        self.assertEqual(len(self.stores),1)

    def test_missing_stale_kind_and_referenced_outcomes_have_private_headers(self):
        record=self.create('type',dict(icao='ZZ78'))
        changed=self.request('PUT','/records/'+record['id'],json=dict(kind='type',data=dict(icao='ZZ78',name='Changed'),expected_revision=1))
        self.assertEqual(changed.status_code,200);self.assertEqual(changed.json()['revision'],2)
        responses=[self.request('PUT','/records/'+record['id'],json=dict(kind='type',data=dict(icao='ZZ78'),expected_revision=1)),
                   self.request('DELETE',f"/records/{record['id']}?expected_revision=1"),
                   self.request('PUT','/records/'+record['id'],json=dict(kind='mission',data=dict(name='Wrong kind',occupants=1),expected_revision=2))]
        for response in responses:
            self.assertEqual(response.status_code,409,response.text);self.assertIn('no-store',response.headers['cache-control'])
        missing=self.request('GET','/records/wb_'+'0'*32)
        self.assertEqual(missing.status_code,404);self.assertEqual(missing.json()['detail']['code'],'record-not-found')

    def test_two_http_writers_have_one_revision_winner(self):
        record=self.create('type',dict(icao='ZZ78'))
        def edit(name):return self.request('PUT','/records/'+record['id'],json=dict(kind='type',data=dict(icao='ZZ78',name=name),expected_revision=1))
        with ThreadPoolExecutor(max_workers=2) as pool:responses=list(pool.map(edit,['Owned A','Owned B']))
        self.assertEqual(sorted(r.status_code for r in responses),[200,409])
        self.assertEqual(self.request('GET','/records/'+record['id']).json()['revision'],2)
        self.assertEqual(len(self.stores),1)

    def test_search_filters_and_pagination_preserve_literal_queries(self):
        a=self.create('type',dict(icao='ZZ71',name='Owned Ångström 100%'))
        b=self.create('type',dict(icao='ZZ72',name='Owned second'))
        config=self.create('configuration',dict(type_id=a['id'],name='Owned configuration'))
        tail=self.create('tail',dict(registration='OWN-780',configuration_id=config['id'],configuration_revision=1))
        self.assertEqual(self.request('GET','/records',params=dict(kind='type',q='%')).json()['items'][0]['id'],a['id'])
        self.assertEqual(self.request('GET','/records',params=dict(kind='type',q='ångström')).json()['items'][0]['id'],a['id'])
        self.assertEqual(self.request('GET','/records',params=dict(kind='tail',q='own-')).json()['items'][0]['id'],tail['id'])
        self.assertEqual(self.request('GET','/records',params=dict(kind='configuration',type_id=a['id'])).json()['items'][0]['id'],config['id'])
        self.assertEqual(self.request('GET','/records',params=dict(kind='tail',configuration_id=config['id'])).json()['items'][0]['id'],tail['id'])
        first=self.request('GET','/records',params=dict(kind='type',limit=1)).json()
        second=self.request('GET','/records',params=dict(kind='type',limit=1,offset=first['next_offset'])).json()
        self.assertNotEqual(first['items'][0]['id'],second['items'][0]['id']);self.assertIsNone(second['next_offset'])

    def test_large_valid_records_are_paginated_within_response_bytes(self):
        aircraft=self.create('type',dict(icao='ZZ78'))
        current=wb.storage.Catalog(self.stores[0].connection,wb.validate_record)
        rows=[]
        curve=[dict(usable_gallons=index,moment_lb_in=index*1000) for index in range(128)]
        tanks=[dict(tank_id='tank'+str(index),name='Owned tank '+str(index),moment_curve=curve,
                    usable_capacity_gal=127,density_lb_per_gal=6) for index in range(8)]
        for index in range(50):
            rows.append(current.create('configuration',dict(type_id=aircraft['id'],name='Owned large '+str(index),
                notes='x'*8192,fuel_tanks=tanks)))
        ids=[];offset=0
        while offset is not None:
            response=self.request('GET','/records',params=dict(kind='configuration',limit=100,offset=offset))
            self.assertEqual(response.status_code,200,response.text[:500]);self.assertLessEqual(len(response.content),2*1024*1024)
            body=response.json();ids.extend(row['id'] for row in body['items'])
            if offset==0:self.assertIsNotNone(body['next_offset'])
            offset=body['next_offset']
        self.assertEqual(ids,sorted(row['id'] for row in rows))

    def test_rate_limits_are_private_separate_and_precede_store_effects(self):
        clock=[100.0];limiter=wb.RateLimits(clock=lambda:clock[0],reads=1,writes=1)
        app=FastAPI();state=wb.install(app,store_factory=lambda:self.fail('Forbidden storage'),limiter=limiter)
        with TestClient(app) as client:
            self.assertEqual(client.get(PREFIX+'/schemas').status_code,401)
            self.assertEqual(client.get(PREFIX+'/schemas',headers={'authorization':'Bearer '+TOKEN}).status_code,200)
            refused=client.get(PREFIX+'/schemas',headers={'authorization':'Bearer '+TOKEN})
            self.assertEqual(refused.status_code,429);self.assertEqual(refused.headers['retry-after'],'60')
            self.assertIn('no-store',refused.headers['cache-control'])
            self.assertEqual(client.post(PREFIX+'/records',json={},headers={'authorization':'Bearer '+TOKEN}).status_code,422)
            self.assertEqual(client.post(PREFIX+'/records',json={},headers={'authorization':'Bearer '+TOKEN}).status_code,429)
            clock[0]+=61
            self.assertEqual(client.get(PREFIX+'/schemas',headers={'authorization':'Bearer '+TOKEN}).status_code,200)
        self.assertIsNone(state['catalog']);self.assertFalse(self.stores)

    def test_unknown_or_repeated_queries_refuse_before_storage(self):
        for path in ['/schemas?unexpected=1','/records?kind=type&kind=tail','/records?kind=type&unexpected=1']:
            response=self.request('GET',path)
            self.assertEqual(response.status_code,422,response.text)
        self.assertFalse(self.stores)

    def test_python_sdk_round_trip_and_no_automatic_retry(self):
        from aviation.aircraft_library import WeightBalanceCatalogClient
        calls=[]
        def transport(path,*,method='GET',json=None,binary=False):
            calls.append((method,path))
            response=self.request(method,path.removeprefix('/weight-balance'),**({'json':json} if json is not None else {}))
            response.raise_for_status();return response.json()
        sdk=WeightBalanceCatalogClient(transport)
        self.assertEqual(sdk.schemas()['maximum_seats'],8)
        record=sdk.create('type',dict(icao='ZZ78'))
        self.assertEqual(sdk.get(record['id'])['data']['icao'],'ZZ78')
        self.assertEqual(sdk.list('type',q='zz78')['items'][0]['id'],record['id'])
        changed=sdk.update(record['id'],'type',dict(icao='ZZ78',name='SDK edit'),1)
        self.assertEqual(changed['revision'],2)
        before=len(calls)
        with self.assertRaises(Exception):sdk.update(record['id'],'type',dict(icao='ZZ78'),1)
        self.assertEqual(len(calls),before+1)
        self.assertTrue(sdk.delete(record['id'],2)['deleted'])
        before=len(calls)
        for action in [lambda:sdk.create('type',dict(icao='ZZ78',fuel_burn_gph=float('nan'))),
                       lambda:sdk.get('../escape'),lambda:sdk.delete(record['id'],True),lambda:sdk.list('type',q='bad\x00')]:
            with self.assertRaises(ValueError):action()
        self.assertEqual(len(calls),before)

    def test_affected_reference_work_limit_rolls_back_the_whole_update(self):
        source=self.create('source',dict(title='Owned unchanged source',source_kind='manual-entry'))
        for index in range(3):self.create('type',dict(icao='Z7'+str(index),source_ids=[source['id']]))
        before=self.request('GET','/records/'+source['id']).json()
        with patch.object(wb.storage,'MAX_DEPENDENTS',2):
            response=self.request('PUT','/records/'+source['id'],json=dict(kind='source',data=dict(source['data'],title='Must roll back'),expected_revision=1))
        self.assertEqual(response.status_code,413,response.text)
        self.assertEqual(response.json()['detail']['code'],'catalog-work-limit')
        self.assertEqual(self.request('GET','/records/'+source['id']).json(),before)

    def test_read_and_delete_bodies_cannot_hide_unvalidated_parameters(self):
        response=self.request('GET','/schemas',content=b'{}')
        self.assertEqual(response.status_code,422);self.assertFalse(self.stores)
        response=self.request('DELETE','/records/wb_'+'0'*32+'?expected_revision=1',json={'expected_revision':2})
        self.assertEqual(response.status_code,422);self.assertFalse(self.stores)
        record=self.create('type',dict(icao='ZZ78'))
        response=self.request('DELETE','/records/'+record['id']+'?expected_revision=1',json={'expected_revision':2})
        self.assertEqual(response.status_code,422)
        self.assertEqual(self.request('GET','/records/'+record['id']).status_code,200)

    def test_write_uncertainty_is_not_a_known_retryable_conflict(self):
        self.create('type',dict(icao='ZZ78'))
        with patch.object(wb.storage.Catalog,'create',side_effect=wb.storage.UnconfirmedWrite('forbidden raw db detail')):
            response=self.request('POST','/records',json=dict(kind='type',data=dict(icao='ZZ79')))
        self.assertEqual(response.status_code,503);self.assertEqual(response.json()['detail']['code'],'write-unconfirmed')
        self.assertNotIn('forbidden raw db detail',response.text)


    def test_mission_fuel_explicit_unknown_burn_and_duration_phases_are_read_only(self):
        mission=self.create('mission',dict(name='Owned explicit fuel',occupants=2,fuel_gallons=20,taxi_fuel_gallons=1))
        path='/missions/'+mission['id']+'/fuel?expected_revision=1'
        response=self.request('GET',path);self.assertEqual(response.status_code,200,response.text)
        body=response.json();self.assertTrue(body['planning_only']);self.assertEqual(body['status'],'partial')
        self.assertEqual(body['fuel']['rampGallons'],20);self.assertEqual(body['fuel']['takeoffGallons'],19)
        self.assertIsNone(body['fuel']['landingGallons']);self.assertIsNone(body['selected_rate'])
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),mission)
        duration=self.create('mission',dict(name='Owned phase fuel',occupants=2,fuel_input_mode='duration',duration_hours=2,
                             fuel_burn_gph=10,fuel_burn_phase='cruise',taxi_fuel_gallons=1,climb_fuel_gallons=2,
                             reserve_minutes=45,reserve_rate_mode='explicit',reserve_fuel_burn_gph=8))
        response=self.request('GET','/missions/'+duration['id']+'/fuel?expected_revision=1');self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'calculated');self.assertEqual(value['fuel'],dict(rampGallons=29,takeoffGallons=28,landingGallons=6,totalBurnGallons=23,taxiGallons=1,climbGallons=2,cruiseGallons=20,reserveGallons=6))
        self.assertEqual(value['selected_rate']['origin'],'mission-override');self.assertEqual(value['reserve_rate']['gph'],8)
        self.assertEqual(self.request('GET','/records/'+duration['id']).json(),duration)
        from aviation.aircraft_library import WeightBalanceCatalogClient
        calls=[]
        def transport(path,**kwargs):
            calls.append(path);result=self.request(kwargs.pop('method','GET'),path.removeprefix('/weight-balance'),**kwargs)
            self.assertEqual(result.status_code,200,result.text);return result.json()
        client=WeightBalanceCatalogClient(transport)
        self.assertEqual(client.mission_fuel(duration['id'],1),value);self.assertEqual(len(calls),1)

    def test_mission_fuel_fallback_is_explicit_linked_and_revision_bound(self):
        aircraft=self.create('type',dict(icao='Z8F',fuel_burn_gph=8,fuel_burn_phase='cruise'))
        mission=self.create('mission',dict(name='Owned selected rate',occupants=2,type_id=aircraft['id'],fuel_input_mode='duration',duration_hours=1,reserve_minutes=30,reserve_rate_mode='same-as-cruise'))
        path='/missions/'+mission['id']+'/fuel?expected_revision=1'
        missing=self.request('GET',path).json();self.assertEqual(missing['status'],'insufficient-data');self.assertIsNone(missing['fuel'])
        selected=path+'&rate_record_id='+aircraft['id']+'&rate_expected_revision=1'
        value=self.request('GET',selected).json();self.assertEqual(value['status'],'calculated');self.assertEqual(value['fuel']['rampGallons'],12)
        self.assertEqual(value['selected_rate']['id'],aircraft['id']);self.assertEqual(value['reserve_rate']['origin'],'same-as-cruise')
        other=self.create('type',dict(icao='Z8G',fuel_burn_gph=1,fuel_burn_phase='cruise'))
        self.assertEqual(self.request('GET',path+'&rate_record_id='+other['id']+'&rate_expected_revision=1').status_code,422)
        self.assertEqual(self.request('GET',selected.replace('expected_revision=1','expected_revision=2',1)).status_code,409)
        updated=self.request('PUT','/records/'+aircraft['id'],json=dict(kind='type',data=dict(aircraft['data'],fuel_burn_gph=9),expected_revision=1));self.assertEqual(updated.status_code,200,updated.text)
        self.assertEqual(self.request('GET',selected).status_code,409)
        value=self.request('GET',selected.replace('rate_expected_revision=1','rate_expected_revision=2')).json();self.assertEqual(value['fuel']['rampGallons'],13.5)

    def test_mission_fuel_snapshot_survives_an_actual_interleaved_writer(self):
        aircraft=self.create('type',dict(icao='Z8H',fuel_burn_gph=8,fuel_burn_phase='cruise'))
        mission=self.create('mission',dict(name='Owned snapshot',occupants=1,type_id=aircraft['id'],fuel_input_mode='duration',duration_hours=1))
        original=wb.storage.Catalog._row;done=False
        catalog=wb.storage.Catalog(self.stores[0].connection,wb.validate_record)
        with ThreadPoolExecutor(max_workers=1) as pool:
            def interleave(connection,key):
                nonlocal done
                row=original(connection,key)
                if key==mission['id'] and not done:
                    done=True
                    pool.submit(catalog.update,aircraft['id'],dict(aircraft['data'],fuel_burn_gph=9),expected_revision=1).result(timeout=10)
                return row
            with patch.object(wb.storage.Catalog,'_row',staticmethod(interleave)):
                response=self.request('GET','/missions/'+mission['id']+'/fuel?expected_revision=1&rate_record_id='+aircraft['id']+'&rate_expected_revision=1')
        self.assertTrue(done);self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['catalog_revision'],mission['catalog_revision']);self.assertEqual(value['selected_rate']['revision'],1);self.assertEqual(value['fuel']['rampGallons'],8)
        self.assertEqual(catalog.get(aircraft['id'])['revision'],2)

    def test_fuel_query_refusals_precede_storage_and_authentication_is_preserved(self):
        path='/missions/wb_'+'1'*32+'/fuel'
        self.assertEqual(self.client.get(PREFIX+path+'?expected_revision=1').status_code,401)
        for suffix in ['', '?expected_revision=0','?expected_revision=1&extra=1','?expected_revision=1&expected_revision=1',
                       '?expected_revision=1&rate_record_id=bad','?expected_revision=1&rate_expected_revision=1',
                       '?expected_revision=1&rate_record_id=wb_'+'2'*32]:
            with self.subTest(suffix=suffix):self.assertEqual(self.request('GET',path+suffix).status_code,422)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_fuel_missing_phase_reserve_and_inactive_inputs_remain_visible(self):
        cases=[(dict(fuel_input_mode='duration',duration_hours=1),'insufficient-data'),
               (dict(fuel_input_mode='duration',duration_hours=1,fuel_burn_gph=8),'insufficient-data'),
               (dict(fuel_input_mode='duration',duration_hours=1,fuel_burn_gph=8,fuel_burn_phase='cruise',reserve_minutes=30),'insufficient-data'),
               (dict(fuel_input_mode='duration',duration_hours=1,fuel_burn_gph=8,fuel_burn_phase='cruise',planned_burn_gallons=1),'insufficient-data'),
               (dict(fuel_gallons=20,planned_burn_gallons=10,duration_hours=2,reserve_minutes=30),'calculated'),
               (dict(fuel_gallons=1,taxi_fuel_gallons=2),'insufficient-data')]
        for index,(data,status) in enumerate(cases):
            row=self.create('mission',dict(name='Owned missing '+str(index),occupants=1,**data))
            response=self.request('GET','/missions/'+row['id']+'/fuel?expected_revision=1');self.assertEqual(response.status_code,200,response.text)
            value=response.json();self.assertEqual(value['status'],status)
            if index==4:self.assertIn('duration_hours',value['unused_fields']);self.assertTrue(value['warnings'])
            else:self.assertTrue(value['missing']);self.assertIsNone(value['fuel'])



    def test_cohort_refusals_precede_storage_and_preserve_authentication(self):
        path='/configurations/wb_'+'0'*32+'/cohort'
        cases=[path,path+'?expected_revision=0',path+'?expected_revision=1&fuel_phase=reserve',
            path+'?expected_revision=1&fuel_conditions=%20%20',path+'?expected_revision=1&fuel_conditions=bad%00',
            path+'?expected_revision=1&expected_revision=2',path+'?expected_revision=1&unknown=1']
        for value in cases:
            with self.subTest(value=value):
                response=self.request('GET',value);self.assertEqual(response.status_code,422,response.text)
        response=self.request('GET',path+'?expected_revision=1',content=b'{}')
        self.assertEqual(response.status_code,422)
        response=self.client.get(PREFIX+path+'?expected_revision=1',headers={'authorization':'Bearer wrong'})
        self.assertEqual(response.status_code,401)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_real_cohort_http_and_python_sdk_keep_statistics_bindings_and_invalidations(self):
        def reviewed(row):
            response=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row))
            self.assertEqual(response.status_code,200,response.text);return response.json()
        aircraft=self.create('type',dict(icao='Z8CA'))
        configuration=reviewed(self.create('configuration',dict(type_id=aircraft['id'],name='Owned cohort',
            variant='Owned',seat_count=4,datum_id='owned',empty_weight_convention='basic-empty-includes-unusable')))
        store=self.stores[0]
        observations=[];originals=[]
        for i,(mass,moment,gph) in enumerate([(1000,10000,9),(1200,24000,11)]):
            document='doc_'+str(i+1)*32
            data=('%PDF-1.7\nOwned synthetic source '+str(i)).encode()
            sha=hashlib.sha256(data).hexdigest()
            path=store.objects/(sha+'.pdf');path.write_bytes(data);originals.append(path)
            metadata=dict(icao='Z8CA',variant='Owned',revision='A',scope='type',tails=[])
            with store.connection() as connection:
                connection.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                    (document,sha,'Z8CA',json.dumps(metadata),'2026-01-01T00:00:00Z',json.dumps(dict(page_count=1))))
                connection.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                    (document,'Owned synthetic loading values '+str(mass)))
            source=reviewed(self.create('source',dict(title='Owned source '+str(i),source_kind='aircraft-document',icao='Z8CA',
                document_id=document,document_sha256=sha,document_index_identity=store.index_identity(document),
                document_revision='A',page=1,extraction_method='native-text')))
            observation=reviewed(self.create('observation',dict(configuration_id=configuration['id'],configuration_revision=configuration['revision'],
                source_id=source['id'],sample_class='measured-aircraft',independent_sample_id='owned-'+str(i),
                datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=mass,
                empty_position=dict(kind='moment',moment_lb_in=moment),observed_on='2026-01-01',
                fuel_burn_gph=gph,fuel_burn_phase='cruise',fuel_burn_conditions='65 percent')))
            observations.append(observation)
        path='/configurations/'+configuration['id']+'/cohort?expected_revision='+str(configuration['revision'])
        generation=self.request('GET','/records/'+configuration['id']).json()['catalog_revision']
        response=self.request('GET',path+'&fuel_conditions=%2065%20percent%20')
        self.assertEqual(response.status_code,200,response.text);value=response.json()
        self.assertEqual(value['schema_version'],'aviation/wb-cohort@1')
        self.assertEqual(value['configuration_revision'],configuration['revision'])
        self.assertEqual(value['catalog_revision'],generation)
        self.assertEqual(value['empirical_sample_count'],2);self.assertEqual(value['status'],'empirical-mean')
        self.assertEqual(value['empty_weight_lb']['mean'],1100)
        self.assertEqual(value['representative']['moment'],17000)
        self.assertAlmostEqual(value['representative']['cg'],17000/1100)
        self.assertEqual(value['fuel_conditions'],'65 percent');self.assertEqual(value['fuel_burn_gph']['mean'],10)
        self.assertTrue(value['planning_only']);self.assertEqual(len(value['source_admissions']),2)
        self.assertIn('no-store',response.headers['cache-control'])
        self.assertEqual(response.headers['x-content-type-options'],'nosniff')
        self.assertEqual(self.request('GET','/records/'+configuration['id']).json()['catalog_revision'],generation)
        self.assertIsNone(self.request('GET',path).json()['fuel_burn_gph']['mean'])
        self.assertEqual(self.request('GET',path.replace('expected_revision=2','expected_revision=1')).status_code,409)
        self.assertEqual(self.request('GET','/configurations/'+aircraft['id']+'/cohort?expected_revision=1').status_code,422)
        self.assertEqual(self.request('GET','/configurations/wb_'+'f'*32+'/cohort?expected_revision=1').status_code,404)
        from aviation.weight_balance_client import WeightBalanceCatalogClient
        calls=[]
        def transport(relative,**kwargs):
            calls.append(relative)
            result=self.request('GET',relative.removeprefix('/weight-balance'),**kwargs)
            result.raise_for_status();return result.json()
        sdk=WeightBalanceCatalogClient(transport)
        self.assertEqual(sdk.cohort(configuration['id'],configuration['revision'],fuel_conditions='65 percent'),value)
        self.assertEqual(len(calls),1)
        for kwargs in [dict(fuel_phase='reserve'),dict(fuel_conditions=' '),dict(fuel_conditions='bad\0')]:
            with self.assertRaises(ValueError):sdk.cohort(configuration['id'],configuration['revision'],**kwargs)
        self.assertEqual(len(calls),1)
        actual=wb.derive_library_cohort
        with patch.object(wb,'derive_library_cohort',side_effect=lambda *a,**kw:actual(*a,**kw,limits=wb.ReadLimits(rows=2))):
            limited=self.request('GET',path);self.assertEqual(limited.status_code,200,limited.text)
            self.assertEqual(limited.json()['status'],'indeterminate');self.assertIsNone(limited.json()['fingerprint'])
            self.assertIsNone(limited.json()['representative'])
        originals[0].write_bytes(b'owned tampering')
        changed=self.request('GET',path+'&fuel_conditions=65%20percent')
        self.assertEqual(changed.status_code,200,changed.text);changed=changed.json()
        self.assertEqual(changed['empirical_sample_count'],1)
        self.assertEqual(changed['catalog_revision'],generation)
        self.assertNotEqual(changed['fingerprint'],value['fingerprint'])


    def test_cohort_empty_and_manual_reference_states_and_response_bound(self):
        def reviewed(row):
            response=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row))
            self.assertEqual(response.status_code,200,response.text);return response.json()
        aircraft=self.create('type',dict(icao='Z8CR'))
        config=reviewed(self.create('configuration',dict(type_id=aircraft['id'],name='Owned references',
            seat_count=4,datum_id='owned',empty_weight_convention='basic-empty-includes-unusable')))
        path='/configurations/'+config['id']+'/cohort?expected_revision='+str(config['revision'])
        empty=self.request('GET',path);self.assertEqual(empty.status_code,200,empty.text)
        self.assertEqual(empty.json()['status'],'insufficient-data')
        estimate=self.create('estimate',dict(configuration_id=config['id'],configuration_revision=config['revision'],
            name='Owned manual planning assumption',basis='manual-assumption',datum_id='owned',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=1234,
            empty_position=dict(kind='arm',arm_in=-2)))
        unreviewed=self.request('GET',path)
        self.assertEqual(unreviewed.status_code,200,unreviewed.text)
        self.assertEqual(unreviewed.json()['references'],[])
        reviewed(estimate)
        response=self.request('GET',path);self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'references-available')
        self.assertEqual(value['empirical_sample_count'],0);self.assertIsNone(value['representative'])
        self.assertIsNone(value['empty_weight_lb']['mean'])
        self.assertEqual(value['references'][0]['condition'],dict(weight=1234,moment=-2468,cg=-2))
        self.assertEqual(value['references'][0]['aliases'],[])
        self.assertEqual(value['references'][0]['basis'],'manual-assumption')
        with patch.object(wb,'MAX_RESPONSE_BYTES',512):
            response=self.request('GET',path)
        self.assertEqual(response.status_code,413,response.text)
        self.assertIn('no-store',response.headers['cache-control'])
        self.assertNotIn('references',response.json())
        stored=self.request('GET','/records/'+estimate['id']).json()
        changed=self.request('PUT','/records/'+estimate['id'],json=dict(kind='estimate',expected_revision=stored['revision'],
            data=dict(stored['data'],empty_weight_lb=0.001,empty_position=dict(kind='moment',moment_lb_in=1e12))))
        self.assertEqual(changed.status_code,200,changed.text)
        reviewed(changed.json())
        finite=self.request('GET',path);self.assertEqual(finite.status_code,200,finite.text)
        self.assertEqual(finite.json()['references'][0]['condition']['cg'],1e15)
        stored=self.request('GET','/records/'+estimate['id']).json()
        changed=self.request('PUT','/records/'+estimate['id'],json=dict(kind='estimate',expected_revision=stored['revision'],
            data=dict(stored['data'],empty_weight_lb=1e-300)))
        self.assertEqual(changed.status_code,200,changed.text)
        reviewed(changed.json())
        refused=self.request('GET',path);self.assertEqual(refused.status_code,503,refused.text)
        self.assertEqual(refused.json()['detail']['code'],'catalog-unavailable')
        self.assertIn('no-store',refused.headers['cache-control'])



    def test_mission_fuel_path_crud_and_invalid_path_refusal_before_storage(self):
        states=[dict(progress=0,tank_gallons=dict(main=20)),dict(progress=1,tank_gallons=dict(main=10))]
        invalid=deepcopy(states);invalid[-1]['tank_gallons']['main']=21
        response=self.request('POST','/records',json=dict(kind='mission',data=dict(name='Owned invalid path',
            occupants=1,fuel_states=invalid,takeoff_progress=0)))
        self.assertEqual(response.status_code,422,response.text)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())
        row=self.create('mission',dict(name='Owned persisted path',occupants=1,fuel_gallons=20,
            planned_burn_gallons=10,fuel_states=states,takeoff_progress=0))
        self.assertEqual(row['data']['fuel_states'],states)
        read=self.request('GET','/records/'+row['id']);self.assertEqual(read.status_code,200)
        self.assertEqual(read.json()['data']['fuel_states'],states)
        changed=deepcopy(states);changed[-1]['tank_gallons']['main']=8
        response=self.request('PUT','/records/'+row['id'],json=dict(kind='mission',expected_revision=1,
            data=dict(row['data'],fuel_states=changed,planned_burn_gallons=12)))
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['data']['fuel_states'],changed)
        self.assertEqual(response.json()['revision'],2)
        schema=self.request('GET','/schemas').json()['schemas']['mission']
        self.assertEqual(schema['properties']['fuel_states']['maxItems'],128)
        self.assertEqual(schema['$defs']['MissionFuelState']['properties']['tank_gallons']['maxProperties'],8)
        self.assertFalse(schema['$defs']['MissionFuelState']['properties']['tank_gallons']['additionalProperties'])
        self.assertFalse(schema['properties']['baggage_station_weights_lb']['additionalProperties'])


    @staticmethod
    def review_body(row):
        candidate=row['review_candidate']
        return dict(expected_revision=row['revision'],expected_subject_sha256=candidate['subject_sha256'],expected_references=candidate['references'],
                    reviewer='Owned synthetic reviewer',method='operator-entry',note='Synthetic values only; no real aircraft admission',attest_values_reviewed=True)

    def test_bound_review_stales_after_edits_and_receipts_survive_deletion(self):
        row=self.create('type',dict(icao='Z9A',name='Owned reviewed values'))
        self.assertEqual(row['review_status'],'none')
        response=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row));self.assertEqual(response.status_code,200,response.text)
        reviewed=response.json();self.assertEqual(reviewed['revision'],2);self.assertEqual(reviewed['review_status'],'current')
        receipt=reviewed['data']['review']['receipt_id'];self.assertRegex(receipt,r'^wbr_[0-9a-f]{32}$')
        history=self.request('GET','/records/'+row['id']+'/reviews').json();self.assertEqual(len(history['items']),1);self.assertEqual(history['items'][0]['id'],receipt)
        self.assertEqual(self.request('GET','/records/'+row['id']).json(),reviewed)
        changed=self.request('PUT','/records/'+row['id'],json=dict(kind='type',data=dict(reviewed['data'],name='Changed values'),expected_revision=2)).json()
        self.assertEqual(changed['review_status'],'stale');self.assertEqual(changed['data']['review']['receipt_id'],receipt)
        again=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(changed));self.assertEqual(again.status_code,200,again.text)
        reviewed=again.json();self.assertEqual(reviewed['revision'],4);self.assertEqual(reviewed['review_status'],'current')
        first=self.request('GET','/records/'+row['id']+'/reviews?limit=1').json();self.assertEqual(first['next_offset'],1)
        second=self.request('GET','/records/'+row['id']+'/reviews?limit=1&offset=1').json();self.assertEqual(second['items'],history['items'])
        deleted=self.request('DELETE','/records/'+row['id']+'?expected_revision=4');self.assertEqual(deleted.status_code,200,deleted.text)
        retained=self.request('GET','/records/'+row['id']+'/reviews').json();self.assertFalse(retained['record_present']);self.assertEqual(len(retained['items']),2)
        self.assertEqual(self.request('GET','/records/'+row['id']).status_code,404)

    def test_reference_changes_cannot_be_reviewed_unseen_or_inherit_a_review(self):
        source=self.create('source',dict(title='Owned reference',source_kind='manual-entry'))
        row=self.create('type',dict(icao='Z9B',source_ids=[source['id']]))
        reviewed=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row)).json();self.assertEqual(reviewed['review_status'],'current')
        source_reviewed=self.request('POST','/records/'+source['id']+'/review',json=self.review_body(source)).json();self.assertEqual(source_reviewed['revision'],2)
        same_values=self.request('GET','/records/'+row['id']).json();self.assertEqual(same_values['review_status'],'current')
        # Metadata-only reference review changes do not create a re-review cycle.
        repeated=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(reviewed));self.assertEqual(repeated.status_code,200,repeated.text)
        reviewed=repeated.json()
        changed_source=self.request('PUT','/records/'+source['id'],json=dict(kind='source',data=dict(source_reviewed['data'],notes='Different source values'),expected_revision=2)).json()
        after=self.request('GET','/records/'+row['id']).json();self.assertEqual(after['revision'],reviewed['revision']);self.assertEqual(after['review_status'],'stale')
        stale=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(reviewed));self.assertEqual(stale.status_code,409,stale.text)
        self.assertEqual(self.request('GET','/records/'+row['id']).json(),after)
        current=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(after)).json();self.assertEqual(current['review_status'],'current')
        source_again=self.request('POST','/records/'+source['id']+'/review',json=self.review_body(changed_source));self.assertEqual(source_again.status_code,200,source_again.text)
        self.assertEqual(self.request('GET','/records/'+row['id']).json()['review_status'],'current')

    def test_claimed_or_copied_review_metadata_is_not_an_issued_review(self):
        row=self.create('type',dict(icao='Z9C'))
        reviewed=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row)).json()
        copied=self.create('type',dict(icao='Z9D',state='reviewed',review=reviewed['data']['review']))
        self.assertEqual(copied['review_status'],'stale')
        legacy=self.create('type',dict(icao='Z9E',state='reviewed',review=dict(reviewer='Owned legacy',reviewed_at='2026-01-01T00:00:00Z',method='operator-entry',note='Unbound legacy metadata')))
        self.assertEqual(legacy['review_status'],'unbound')
        forged=self.create('type',dict(icao='Z9F',state='reviewed',review=dict(reviewed['data']['review'],receipt_id='wbr_'+'0'*32)))
        self.assertEqual(forged['review_status'],'unbound')

    def test_review_requires_literal_attestation_and_bounded_input_before_store(self):
        path='/records/wb_'+'1'*32+'/review'
        body=dict(expected_revision=1,expected_subject_sha256='0'*64,expected_references=[],reviewer='Owned synthetic',method='operator-entry',note='Synthetic',attest_values_reviewed=True)
        self.assertEqual(self.client.post(PREFIX+path,content=b'{broken').status_code,401)
        for changes in [dict(attest_values_reviewed=False),dict(attest_values_reviewed=1),dict(attest_values_reviewed='true'),dict(reviewer=' '),dict(note=''),dict(expected_revision=True),dict(expected_subject_sha256='bad'),dict(extra=1)]:
            with self.subTest(changes=changes):self.assertEqual(self.request('POST',path,json=dict(body,**changes)).status_code,422)
        duplicate=dict(id='wb_'+'2'*32,kind='type',revision=1,subject_sha256='0'*64)
        self.assertEqual(self.request('POST',path,json=dict(body,expected_references=[duplicate,duplicate])).status_code,422)
        for query in ['?limit=101','?offset=-1','?limit=1&limit=1','?extra=1']:
            self.assertEqual(self.request('GET','/records/wb_'+'1'*32+'/reviews'+query).status_code,422)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_two_actual_review_writers_cannot_both_issue_a_receipt(self):
        row=self.create('type',dict(icao='Z9G'));body=self.review_body(row)
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses=list(pool.map(lambda _:self.request('POST','/records/'+row['id']+'/review',json=body),range(2)))
        self.assertEqual(sorted(r.status_code for r in responses),[200,409])
        self.assertEqual(len(self.request('GET','/records/'+row['id']+'/reviews').json()['items']),1)
        self.assertEqual(self.request('GET','/records/'+row['id']).json()['revision'],2)

    def test_review_receipt_and_record_rollback_together_and_history_is_bounded(self):
        row=self.create('type',dict(icao='Z9H'))
        with self.stores[0].connection() as connection:
            connection.execute("CREATE TRIGGER owned_review_fault BEFORE UPDATE ON wb_catalog_schema BEGIN SELECT RAISE(ABORT,'synthetic review refusal'); END")
        refused=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row));self.assertEqual(refused.status_code,409,refused.text)
        self.assertEqual(self.request('GET','/records/'+row['id']).json(),row)
        self.assertEqual(self.request('GET','/records/'+row['id']+'/reviews').json()['items'],[])
        with self.stores[0].connection() as connection:connection.execute('DROP TRIGGER owned_review_fault')
        with patch.object(wb.storage.reviews,'MAX_RECEIPT_BYTES',1):
            refused=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row));self.assertEqual(refused.status_code,413,refused.text)
        self.assertEqual(self.request('GET','/records/'+row['id']).json(),row)
        reviewed=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(row)).json()
        with patch.object(wb.storage.reviews,'MAX_RECORD_REVIEWS',1):
            refused=self.request('POST','/records/'+row['id']+'/review',json=self.review_body(reviewed));self.assertEqual(refused.status_code,413,refused.text)
        self.assertEqual(self.request('GET','/records/'+row['id']).json(),reviewed)
        with self.stores[0].connection() as connection:connection.execute("UPDATE wb_catalog_reviews SET integrity_sha256=?",('0'*64,))
        self.assertEqual(self.request('GET','/records/'+row['id']).status_code,503)
        self.assertEqual(self.request('GET','/records/'+row['id']+'/reviews').status_code,503)


    def test_python_review_sdk_uses_one_explicit_request_and_preserves_typed_history(self):
        from aviation.aircraft_library import WeightBalanceCatalogClient
        row=self.create('type',dict(icao='Z9J'));calls=[]
        def transport(path,**kwargs):
            calls.append(path);response=self.request(kwargs.pop('method','GET'),path.removeprefix('/weight-balance'),**kwargs)
            self.assertEqual(response.status_code,200,response.text);return response.json()
        client=WeightBalanceCatalogClient(transport);candidate=row['review_candidate']
        value=client.review(row['id'],1,expected_subject_sha256=candidate['subject_sha256'],expected_references=candidate['references'],
                            reviewer='Owned Python SDK reviewer',method='operator-entry',note='Synthetic fixture',attest_values_reviewed=True)
        self.assertEqual(value['review_status'],'current');self.assertEqual(len(calls),1)
        history=client.reviews(row['id'],limit=1);self.assertEqual(history['items'][0]['id'],value['data']['review']['receipt_id'])
        before=len(calls)
        with self.assertRaises(ValueError):client.review(row['id'],2,expected_subject_sha256=candidate['subject_sha256'],expected_references=[],reviewer='Owned',method='operator-entry',note='Synthetic',attest_values_reviewed=False)
        self.assertEqual(len(calls),before)


    def test_tail_empty_record_review_cycle_reaches_a_stable_bound_state(self):
        aircraft=self.create('type',dict(icao='Z9K'))
        config=self.create('configuration',dict(type_id=aircraft['id'],name='Owned review cycle'))
        tail=self.create('tail',dict(registration='OWN-REVIEW',configuration_id=config['id'],configuration_revision=1))
        tail=self.request('POST','/records/'+tail['id']+'/review',json=self.review_body(tail)).json()
        empty=self.create('empty_record',dict(tail_id=tail['id'],configuration_id=config['id'],configuration_revision=1,empty_weight_lb=1000,empty_position=dict(kind='arm',arm_in=0)))
        empty=self.request('POST','/records/'+empty['id']+'/review',json=self.review_body(empty)).json()
        tail=self.request('PUT','/records/'+tail['id'],json=dict(kind='tail',expected_revision=2,data=dict(tail['data'],current_empty_record_id=empty['id']))).json()
        self.assertEqual(tail['review_status'],'stale')
        tail=self.request('POST','/records/'+tail['id']+'/review',json=self.review_body(tail)).json();self.assertEqual(tail['review_status'],'current')
        empty=self.request('GET','/records/'+empty['id']).json();self.assertEqual(empty['review_status'],'stale')
        empty=self.request('POST','/records/'+empty['id']+'/review',json=self.review_body(empty)).json();self.assertEqual(empty['review_status'],'current')
        self.assertEqual(self.request('GET','/records/'+tail['id']).json()['review_status'],'current')
        changed=self.request('PUT','/records/'+empty['id'],json=dict(kind='empty_record',expected_revision=3,data=dict(empty['data'],empty_weight_lb=1001))).json()
        self.assertEqual(changed['review_status'],'stale')
        tail_after=self.request('GET','/records/'+tail['id']).json();self.assertEqual(tail_after['revision'],tail['revision']);self.assertEqual(tail_after['review_status'],'stale')


if __name__=='__main__':unittest.main(verbosity=2)
