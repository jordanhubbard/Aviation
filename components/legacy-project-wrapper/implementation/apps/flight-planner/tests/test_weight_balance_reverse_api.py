"""Registered mission-search HTTP, proposed targets and one-call Python client."""
from copy import deepcopy
import importlib
import json
from pathlib import Path
import sys
from typing import get_type_hints
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_calculator_api as fixture
base=fixture.base
wb=fixture.wb
from aviation.aircraft_library import WeightBalanceCatalogClient,WBMissionSearchRequest,WBMissionSearchPage


class ReverseHTTPTests(unittest.TestCase):
    setUp=fixture.CalculatorHTTPTests.setUp
    tearDown=fixture.CalculatorHTTPTests.tearDown
    request=fixture.CalculatorHTTPTests.request
    create=fixture.CalculatorHTTPTests.create
    review=fixture.CalculatorHTTPTests.review
    airframe=fixture.CalculatorHTTPTests.airframe
    mission_data=fixture.CalculatorHTTPTests.mission_data
    actual=fixture.CalculatorHTTPTests.actual
    empirical=fixture.CalculatorHTTPTests.empirical
    calculate=fixture.CalculatorHTTPTests.calculate

    def search(self,mission,**options):
        return self.request('POST','/missions/'+mission['id']+'/search',
            json=dict(expected_revision=mission['revision'],reference_policy='published-reference',**options))

    def add_tail(self,config,label='OWN-REV'):
        tail=self.create('tail',dict(registration=label,configuration_id=config['id'],
            configuration_revision=config['revision'],state='entered'))
        empty=self.create('empty_record',dict(tail_id=tail['id'],configuration_id=config['id'],
            configuration_revision=config['revision'],empty_weight_lb=1000,empty_position=dict(kind='arm',arm_in=10),
            datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',state='entered'))
        response=self.request('PUT','/records/'+tail['id'],json=dict(kind='tail',expected_revision=tail['revision'],
            data=dict(tail['data'],current_empty_record_id=empty['id'])))
        self.assertEqual(response.status_code,200,response.text);return response.json()

    def test_reverse_page_has_real_tail_and_estimated_witnesses_without_saving(self):
        mission,config=self.empirical();tail=self.add_tail(config)
        before=self.request('GET','/records/'+mission['id']).json()
        response=self.search(mission);self.assertEqual(response.status_code,200,response.text)
        page=response.json();self.assertEqual(page['schema_version'],'aviation/wb-mission-search@1')
        self.assertTrue(page['planning_only']);self.assertEqual(page['load']['total_occupants'],2)
        self.assertEqual([row['target']['id'] for row in page['items']],[tail['id'],config['id']])
        self.assertTrue(all(row['status']=='within-supplied-limits' for row in page['items']))
        for row in page['items']:
            self.assertEqual(row['report']['context_origin'],'proposed-target')
            self.assertEqual(row['report']['allocation']['origin'],'proposed-not-saved')
            self.assertEqual(len(row['report']['allocation']['mission_patch']['occupant_seat_ids']),2)
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),before)
        self.assertIn('no-store',response.headers['cache-control']);self.assertEqual(response.headers['x-content-type-options'],'nosniff')

    def test_proposed_calculator_target_uses_real_empty_values_and_explicit_patch(self):
        mission,config=self.empirical();tail=self.add_tail(config)
        before=self.request('GET','/records/'+mission['id']).json()
        response=self.calculate(mission,target=dict(kind='tail',id=tail['id'],expected_revision=tail['revision']))
        self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'within-supplied-limits')
        self.assertEqual(value['data_basis'],'tail-record');self.assertEqual(value['result']['zeroFuel']['weight'],1380)
        self.assertEqual(value['context_origin'],'proposed-target')
        self.assertIsNone(value['source_target']['tail_id'])
        self.assertEqual(value['allocation']['mission_patch']['tail_id'],tail['id'])
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),before)
        response=self.calculate(mission,target=dict(kind='tail',id=tail['id'],expected_revision=tail['revision']+1))
        self.assertEqual(response.status_code,409)
        response=self.calculate(mission,target=dict(kind='configuration',id=config['id'],expected_revision=config['revision']))
        self.assertEqual(response.status_code,422)

    def singleton_rule(self,kind):
        rule=dict(rule_id='single',name='Single tank tautology',tank_ids=['left'],kind=kind)
        if kind=='maximum-imbalance':rule['maximum_imbalance_gal']=0
        mission,config,tail=self.actual(config_edits=dict(fuel_loading_rules=[rule]),
            mission_edits=dict(fuel_states=[],takeoff_progress=None))
        before=self.request('GET','/records/'+mission['id']).json()
        configuration_before=self.request('GET','/records/'+config['id']).json()
        result=self.calculate(mission);self.assertEqual(result.status_code,200,result.text)
        report=result.json();self.assertEqual(report['status'],'within-supplied-limits')
        self.assertEqual(report['allocation']['fuel_origin'],'proposed-not-saved')
        result=self.search(mission,candidate_kinds=['tail']);self.assertEqual(result.status_code,200,result.text)
        rows=result.json()['items'];self.assertEqual(len(rows),1);self.assertEqual(rows[0]['target']['id'],tail['id'])
        self.assertEqual(rows[0]['status'],'within-supplied-limits')
        self.assertEqual(rows[0]['report']['allocation']['fuel_origin'],'proposed-not-saved')
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),before)
        self.assertEqual(self.request('GET','/records/'+config['id']).json(),configuration_before)
        self.assertEqual(configuration_before['data']['fuel_loading_rules'][0]['tank_ids'],['left'])

    def test_singleton_equal_quantity_survives_calculation_and_reverse_search(self):
        self.singleton_rule('equal-quantity')

    def test_singleton_maximum_imbalance_survives_calculation_and_reverse_search(self):
        self.singleton_rule('maximum-imbalance')

    def test_cursor_continuation_does_not_skip_and_refuses_changed_generation(self):
        mission,config=self.empirical();tail=self.add_tail(config)
        first=self.search(mission,page_size=1);self.assertEqual(first.status_code,200,first.text)
        value=first.json();self.assertTrue(value['has_more']);self.assertEqual(value['items'][0]['target']['id'],tail['id'])
        second=self.search(mission,page_size=2,cursor=value['next_cursor'])
        self.assertEqual(second.status_code,200,second.text);self.assertFalse(second.json()['has_more'])
        self.assertEqual([row['target']['id'] for row in second.json()['items']],[config['id']])
        bad=dict(value['next_cursor']);bad['query_sha256']='0'*64
        self.assertEqual(self.search(mission,cursor=bad).status_code,409)
        self.create('type',dict(icao='ZX79'))
        self.assertEqual(self.search(mission,cursor=value['next_cursor']).status_code,409)

    def test_missing_mean_and_unknown_geometry_remain_visible_without_an_eight_seat_guess(self):
        mission,config,tail=self.actual()
        unknown=self.create('configuration',dict(type_id=config['data']['type_id'],name='Owned unknown geometry'))
        response=self.search(mission);self.assertEqual(response.status_code,200,response.text)
        row=next(row for row in response.json()['items'] if row['target']['id']==unknown['id'])
        self.assertEqual(row['status'],'insufficient-data');self.assertIsNone(row['report']['result'])
        self.assertIsNone(row['report']['aircraft']['seat_count'])
        self.assertFalse(response.json()['coverage']['outcomes_complete'])

    def test_closed_request_authentication_and_query_refuse_before_storage(self):
        path='/missions/wb_'+'0'*32+'/search'
        self.assertEqual(self.client.post(wb.PREFIX+path,content=b'{broken').status_code,401)
        invalid=[{},dict(expected_revision=True,reference_policy='empirical-only'),
            dict(expected_revision=1),dict(expected_revision=1,reference_policy='unknown'),
            dict(expected_revision=1,reference_policy='empirical-only',cohort={}),
            dict(expected_revision=1,reference_policy='empirical-only',limits={}),
            dict(expected_revision=1,reference_policy='empirical-only',candidate_kinds=[]),
            dict(expected_revision=1,reference_policy='empirical-only',candidate_kinds=['tail','tail']),
            dict(expected_revision=1,reference_policy='empirical-only',candidate_kinds=None),
            dict(expected_revision=1,reference_policy='empirical-only',page_size=5),
            dict(expected_revision=1,reference_policy='empirical-only',cursor={})]
        for body in invalid:
            with self.subTest(body=body):self.assertEqual(self.request('POST',path,json=body).status_code,422)
        self.assertEqual(self.request('POST',path+'?unknown=1',json=dict(expected_revision=1,reference_policy='empirical-only')).status_code,422)
        self.assertEqual(self.request('POST',path,content=b' '*1000001).status_code,413)
        self.assertFalse(self.stores)

    def test_flight_search_and_proposed_flight_context_are_refused(self):
        mission,config,tail=self.actual(mission_edits=dict(calculation_mode='flight'))
        self.assertEqual(self.search(mission).status_code,422)
        response=self.calculate(mission,target=dict(kind='tail',id=tail['id'],expected_revision=tail['revision']))
        self.assertEqual(response.status_code,422)

    def test_openapi_search_limits_and_complete_generated_types_are_discoverable_without_store(self):
        schema=self.app.openapi();operation=schema['paths'][wb.PREFIX+'/missions/{mission_id}/search']['post']
        self.assertEqual(operation['operationId'],'weight_balance_search_mission')
        self.assertTrue(operation['x-aviation-read-only']);self.assertTrue(operation['x-aviation-planning-only'])
        self.assertEqual(operation['x-aviation-search-limits'],wb.SEARCH_LIMITS)
        self.assertEqual(operation['security'],[dict(HTTPBearer=[])])
        wire=json.loads((base.SDK/'conformance/weight-balance-mission-search.json').read_text())
        self.assertEqual(wire['request'],wb.MissionSearchRequest.model_json_schema())
        self.assertEqual(wire['response'],wb.MissionSearchPage.model_json_schema())
        self.assertIn('reference_policy',get_type_hints(WBMissionSearchRequest));self.assertIn('next_cursor',get_type_hints(WBMissionSearchPage))
        self.assertFalse(self.stores)

    def test_source_work_exhaustion_and_complete_row_response_bound_are_truthful(self):
        mission,config=self.empirical()
        module=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_reverse')
        calculator=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_calculator')
        capture=module.capture_mission_page
        def bounded(*args,**options):
            options['limits']=wb.ReadLimits(original_bytes=1);return capture(*args,**options)
        with patch.object(module,'capture_mission_page',side_effect=bounded), \
             patch.object(calculator,'search_fuel',side_effect=AssertionError('Forbidden unadmitted search')):
            response=self.search(mission,candidate_kinds=['configuration'])
        self.assertEqual(response.status_code,200,response.text)
        row=response.json()['items'][0];self.assertEqual(row['status'],'indeterminate')
        self.assertIsNone(row['report']['result']);self.assertEqual(row['report']['cohort_summary']['empirical_sample_count'],0)
        with patch.object(wb,'MAX_RESPONSE_BYTES',1):response=self.search(mission)
        self.assertEqual(response.status_code,413)

    def test_search_shares_non_get_rate_window_and_never_acquires_store_on_refusal(self):
        path='/missions/wb_'+'0'*32+'/search'
        for _ in range(60):self.assertEqual(self.request('POST',path,json={}).status_code,422)
        response=self.request('POST',path,json=dict(expected_revision=1,reference_policy='empirical-only'))
        self.assertEqual(response.status_code,429);self.assertIn('retry-after',response.headers)
        self.assertFalse(self.stores)

    def test_python_client_requests_one_page_and_preserves_cursor_and_no_retry(self):
        mission,config=self.empirical();self.add_tail(config);calls=[]
        def transport(path,**options):
            calls.append(path)
            response=self.client.request(options.pop('method','GET'),'/api/aircraft-library'+path,
                headers={'Authorization':'Bearer '+base.TOKEN},**options)
            if response.status_code>=400:raise RuntimeError(str(response.status_code))
            return response.json()
        sdk=WeightBalanceCatalogClient(transport)
        query=dict(expected_revision=mission['revision'],reference_policy='published-reference',page_size=1)
        first=sdk.search_mission(mission['id'],query)
        self.assertTrue(first['has_more']);self.assertEqual(len(calls),1)
        second=sdk.search_mission(mission['id'],dict(query,cursor=first['next_cursor']))
        self.assertFalse(second['has_more']);self.assertEqual(len(calls),2)
        before=len(calls)
        for body in [dict(expected_revision=1),dict(query,cohort={}),dict(query,page_size=5),dict(query,candidate_kinds=None)]:
            with self.assertRaises(ValueError):sdk.search_mission(mission['id'],body)
        self.assertEqual(len(calls),before)
        with self.assertRaises(RuntimeError):sdk.search_mission(mission['id'],dict(query,expected_revision=mission['revision']+1))
        self.assertEqual(len(calls),before+1)


if __name__=='__main__':unittest.main(verbosity=2)
