"""Maintained calculator HTTP and Python SDK over owned records and sources."""
from copy import deepcopy
import hashlib
import importlib
import json
from pathlib import Path
import sys
from typing import get_type_hints
import unittest
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parent))
import test_weight_balance_api as base
from aviation.aircraft_library import WeightBalanceCatalogClient,WBCalculationRequest,WBCalculationReport

wb=base.wb


class CalculatorHTTPTests(unittest.TestCase):
    setUp=base.CatalogHTTPTests.setUp
    tearDown=base.CatalogHTTPTests.tearDown
    request=base.CatalogHTTPTests.request
    create=base.CatalogHTTPTests.create

    def review(self,row):
        candidate=row['review_candidate']
        response=self.request('POST','/records/'+row['id']+'/review',json=dict(expected_revision=row['revision'],
            expected_subject_sha256=candidate['subject_sha256'],expected_references=candidate['references'],
            reviewer='Owned calculator fixture',method='operator-entry',note='Synthetic values only',attest_values_reviewed=True))
        self.assertEqual(response.status_code,200,response.text);return response.json()

    def airframe(self,**edits):
        aircraft=self.create('type',dict(icao='Z8CL'))
        geometry=dict(type_id=aircraft['id'],name='Owned calculator two-place',variant='Owned calculator',state='entered',
            seat_count=2,minimum_crew=1,datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',
            stations=[dict(station_id='front',name='Front',kind='occupant',arm_in=0,maximum_weight_lb=500),
                      dict(station_id='bags',name='Bags',kind='baggage',arm_in=30,maximum_weight_lb=100)],
            seats=[dict(seat_id='pilot',station_id='front',role='pilot'),dict(seat_id='pax',station_id='front')],
            required_crew_seat_ids=['pilot'],
            station_group_limits=[dict(group_id='bags-group',name='Bags group',station_ids=['bags'],maximum_weight_lb=100)],
            envelope=[dict(weight_lb=1000,forward_in=0,aft_in=30),dict(weight_lb=3000,forward_in=0,aft_in=30)],
            weight_limits=dict(ramp_lb=3000,takeoff_lb=3000,landing_lb=3000,
                not_applicable=dict(zero_fuel_lb='No separate zero-fuel limit in this synthetic fixture')),
            fuel_type='avgas',fuel_quantity_basis='usable',
            fuel_tanks=[dict(tank_id=key,name=key,usable_capacity_gal=20,density_lb_per_gal=6,arm_in=20) for key in ['left','right']],
            fuel_loading_rules=[dict(rule_id='equal',name='Equal tanks',tank_ids=['left','right'],kind='equal-quantity')])
        geometry.update(edits)
        return aircraft,self.create('configuration',geometry)

    def mission_data(self,**edits):
        data=dict(name='Owned calculator load',occupants=2,occupant_seat_ids=['pilot','pax'],
            baggage_weight_lb=20,baggage_station_weights_lb=dict(bags=20),fuel_gallons=20,
            taxi_fuel_gallons=2,planned_burn_gallons=10,takeoff_progress=.25,
            fuel_states=[dict(progress=0,tank_gallons=dict(left=10,right=10)),
                         dict(progress=.25,tank_gallons=dict(left=9,right=9)),
                         dict(progress=1,tank_gallons=dict(left=5,right=5))])
        data.update(edits);return data

    def actual(self,*,mission_edits=None,config_edits=None):
        aircraft,config=self.airframe(**(config_edits or {}))
        tail=self.create('tail',dict(registration='OWN-CALC',configuration_id=config['id'],
            configuration_revision=config['revision'],state='entered'))
        empty=self.create('empty_record',dict(tail_id=tail['id'],configuration_id=config['id'],
            configuration_revision=config['revision'],empty_weight_lb=1000,empty_position=dict(kind='arm',arm_in=10),
            datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',state='entered'))
        response=self.request('PUT','/records/'+tail['id'],json=dict(kind='tail',expected_revision=tail['revision'],
            data=dict(tail['data'],current_empty_record_id=empty['id'])))
        self.assertEqual(response.status_code,200,response.text);tail=response.json()
        mission=self.create('mission',self.mission_data(tail_id=tail['id'],**(mission_edits or {})))
        return mission,config,tail

    def empirical(self):
        aircraft,config=self.airframe();config=self.review(config)
        store=self.stores[0];source_store=importlib.import_module('owned_wb_http.services.aircraft_library.store')
        self.originals=[]
        for i in range(2):
            document='doc_'+('e' if i==0 else 'f')*32
            content=('%PDF-1.7\nOwned calculator source '+str(i)).encode()
            digest=hashlib.sha256(content).hexdigest();path=store.objects/(digest+'.pdf');path.write_bytes(content)
            self.originals.append(path)
            metadata=source_store.metadata(dict(icao='Z8CL',title='Owned source',variant='Owned calculator',revision='A'))
            with store.connection() as c:
                c.execute("INSERT INTO documents VALUES (?,?,?,?,?,'indexed',?,NULL)",
                    (document,digest,'Z8CL',json.dumps(metadata),source_store.now(),json.dumps(dict(page_count=1))))
                c.execute("INSERT INTO passages(document_id,page,label,offset,text,method) VALUES (?,1,'1',0,?,'text')",
                    (document,'Owned synthetic empty condition '+str(i)))
            source=self.review(self.create('source',dict(title='Owned calculator source',source_kind='aircraft-document',
                document_id=document,document_sha256=digest,document_index_identity=store.index_identity(document),
                document_revision='A',page=1,icao='Z8CL',extraction_method='native-text')))
            self.review(self.create('observation',dict(configuration_id=config['id'],configuration_revision=config['revision'],
                source_id=source['id'],sample_class='measured-aircraft',independent_sample_id='owned-calc-'+str(i),
                observed_on='2026-01-01',datum_id='owned',empty_weight_convention='basic-empty-includes-unusable',
                empty_weight_lb=1000+200*i,empty_position=dict(kind='moment',moment_lb_in=10000+8000*i))))
        mission=self.create('mission',self.mission_data(configuration_id=config['id']))
        return mission,config

    def calculate(self,mission,**options):
        return self.request('POST','/missions/'+mission['id']+'/calculate',
            json=dict(expected_revision=mission['revision'],**options))

    def test_actual_witness_contains_typed_margins_allocations_and_no_record_write(self):
        mission,config,tail=self.actual()
        before=self.request('GET','/records/'+mission['id']).json()
        response=self.calculate(mission);self.assertEqual(response.status_code,200,response.text)
        value=response.json()
        self.assertEqual(value['schema_version'],'aviation/wb-calculation@1')
        self.assertEqual(value['status'],'within-supplied-limits');self.assertEqual(value['result_role'],'witness')
        self.assertEqual(value['data_basis'],'tail-record');self.assertEqual(value['aircraft']['registration'],'OWN-CALC')
        self.assertEqual(value['total_occupants'],2);self.assertTrue(value['occupants_include_crew'])
        self.assertEqual(value['result']['zeroFuel']['weight'],1380)
        self.assertEqual(value['result']['phaseConditions'][0]['weight'],1500)
        self.assertEqual(value['allocation']['origin'],'saved')
        self.assertNotIn('planned_burn_gallons',value['allocation']['mission_patch'])
        self.assertEqual(value['source_admission'],'not-evaluated');self.assertEqual(value['flight_eligibility'],'not-evaluated')
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),before)
        self.assertIn('no-store',response.headers['cache-control']);self.assertEqual(response.headers['x-content-type-options'],'nosniff')

    def test_proposed_allocation_and_static_carried_mode_remain_unsaved(self):
        mission,config,tail=self.actual(mission_edits=dict(occupant_seat_ids=[],baggage_station_weights_lb={},
            fuel_states=[],takeoff_progress=None,taxi_fuel_gallons=0,planned_burn_gallons=None))
        insufficient=self.calculate(mission);self.assertEqual(insufficient.status_code,200,insufficient.text)
        self.assertEqual(insufficient.json()['status'],'insufficient-data')
        response=self.calculate(mission,mode='static-carried');self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'within-supplied-limits')
        self.assertFalse(value['coverage']['complete']);self.assertEqual(value['allocation']['origin'],'proposed-not-saved')
        proposed=value['allocation']['mission_patch'];self.assertEqual(proposed['planned_burn_gallons'],0)
        self.assertEqual(len(proposed['occupant_seat_ids']),2);self.assertEqual(sum(proposed['baggage_station_weights_lb'].values()),20)
        self.assertEqual(proposed['fuel_states'][0]['tank_gallons'],proposed['fuel_states'][-1]['tank_gallons'])
        self.assertIn('static-carried-load',[row['kind'] for row in value['assumptions']])
        current=self.request('GET','/records/'+mission['id']).json()
        self.assertEqual(current['data']['fuel_states'],[]);self.assertIsNone(current['data']['planned_burn_gallons'])

    def test_constraint_failure_is_not_a_witness_or_whole_aircraft_search_claim(self):
        mission,_,_=self.actual(config_edits=dict(envelope=[dict(weight_lb=1000,forward_in=0,aft_in=5),
            dict(weight_lb=3000,forward_in=0,aft_in=5)]))
        response=self.calculate(mission);self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'constraint-violation')
        self.assertEqual(value['result_role'],'example-failure');self.assertIsNone(value['allocation'])
        self.assertFalse(value['result']['withinLimits'])
        self.assertEqual(value['coverage']['scope'],'one-saved-mission-and-selected-aircraft-context')

    def test_empirical_mean_and_explicit_manual_reference_keep_distinct_basis(self):
        mission,config=self.empirical()
        basis=dict(kind='empirical-mean',configuration_expected_revision=config['revision'])
        response=self.calculate(mission,basis=basis);self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'within-supplied-limits')
        self.assertEqual(value['data_basis'],'compatible-cohort-mean')
        self.assertEqual(value['estimate_basis']['empirical_sample_count'],2)
        self.assertEqual(value['estimate_basis']['condition'],dict(weight=1100,moment=14000,cg=14000/1100))
        self.assertEqual(value['flight_eligibility'],'ineligible-estimated-condition')
        self.assertIsNone(value['aircraft']['tail_id'])
        reference=self.review(self.create('estimate',dict(name='Owned explicit reference',basis='manual-assumption',
            configuration_id=config['id'],configuration_revision=config['revision'],datum_id='owned',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=900,empty_position=dict(kind='arm',arm_in=8))))
        choice=dict(kind='reference',configuration_expected_revision=config['revision'],
            reference_id=reference['id'],reference_expected_revision=reference['revision'])
        response=self.calculate(mission,basis=choice);self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'within-supplied-limits');self.assertEqual(value['data_basis'],'manual-assumption')
        self.assertEqual(value['estimate_basis']['empirical_sample_count'],0)

    def test_refused_selected_source_does_not_fall_back_to_other_valid_mean(self):
        mission,config=self.empirical()
        source=self.request('GET','/records?kind=source').json()['items'][0]
        reference=self.review(self.create('estimate',dict(name='Owned published reference',basis='published-typical',
            configuration_id=config['id'],configuration_revision=config['revision'],datum_id='owned',
            empty_weight_convention='basic-empty-includes-unusable',empty_weight_lb=900,
            empty_position=dict(kind='arm',arm_in=8),source_ids=[source['id']])))
        for path in self.originals:path.write_bytes(b'changed')
        response=self.calculate(mission,basis=dict(kind='reference',configuration_expected_revision=config['revision'],
            reference_id=reference['id'],reference_expected_revision=reference['revision']))
        self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'insufficient-data')
        self.assertEqual(value['data_basis'],'unresolved-estimate');self.assertIsNone(value['result'])
        self.assertIsNone(value['allocation']);self.assertIn('selected-reference-not-admitted-or-independent',value['missing'])

    def test_closed_invalid_request_and_authentication_refuse_before_store(self):
        path='/missions/wb_'+'0'*32+'/calculate'
        unauthorized=self.client.post(wb.PREFIX+path,content=b'{broken')
        self.assertEqual(unauthorized.status_code,401)
        invalid=[{},dict(expected_revision=True),dict(expected_revision=1,cohort={}),dict(expected_revision=1,tail_source_qualification={}),
            dict(expected_revision=1,limits={}),dict(expected_revision=1,mode='unknown'),
            dict(expected_revision=1,basis={}),dict(expected_revision=1,basis=dict(kind='empirical-mean')),
            dict(expected_revision=1,basis=dict(kind='reference',configuration_expected_revision=1,reference_id='bad',reference_expected_revision=1)),
            dict(expected_revision=1,basis=dict(kind='actual-tail',source_admissions=[])),
            dict(expected_revision=1,rate_record_id='wb_'+'1'*32),
            dict(expected_revision=1,fuel_conditions=' '),dict(expected_revision=1,fuel_conditions='\n65 percent')]
        for body in invalid:
            with self.subTest(body=body):self.assertEqual(self.request('POST',path,json=body).status_code,422)
        self.assertEqual(self.request('POST',path+'?unexpected=1',json=dict(expected_revision=1)).status_code,422)
        self.assertEqual(self.request('POST',path,content=b' '*1000001).status_code,413)
        self.assertFalse(self.stores);self.assertFalse(self.directory.exists())

    def test_openapi_and_generated_request_response_schemas_are_discovered_without_store(self):
        schema=self.app.openapi();path=wb.PREFIX+'/missions/{mission_id}/calculate'
        operation=schema['paths'][path]['post']
        self.assertEqual(operation['operationId'],'weight_balance_calculate_mission')
        self.assertEqual(operation['security'],[dict(HTTPBearer=[])])
        self.assertTrue(operation['x-aviation-read-only'])
        self.assertEqual(operation['x-aviation-calculation-limits'],wb.CALCULATION_LIMITS)
        self.assertIn('CalculationRequest',schema['components']['schemas']);self.assertIn('CalculationReport',schema['components']['schemas'])
        wire=json.loads((base.SDK/'conformance/weight-balance-calculation.json').read_text())
        self.assertEqual(wire['request'],wb.CalculationRequest.model_json_schema())
        self.assertEqual(wire['response'],wb.CalculationReport.model_json_schema())
        self.assertIn('result',get_type_hints(WBCalculationReport))
        self.assertIn('expected_revision',get_type_hints(WBCalculationRequest))
        self.assertFalse(self.stores)

    def test_missing_and_stale_selections_keep_declared_errors(self):
        mission,config,_=self.actual()
        self.assertEqual(self.calculate(dict(mission,revision=mission['revision']+1)).status_code,409)
        self.assertEqual(self.calculate(mission,basis=dict(kind='actual-tail',configuration_expected_revision=config['revision']+1)).status_code,409)
        self.assertEqual(self.request('POST','/missions/wb_'+'f'*32+'/calculate',json=dict(expected_revision=1)).status_code,404)
        self.assertEqual(self.calculate(mission,basis=dict(kind='empirical-mean',configuration_expected_revision=config['revision'])).status_code,422)

    def test_actual_flight_needs_individual_loads_and_estimates_cannot_replace_it(self):
        mission,config,_=self.actual(mission_edits=dict(calculation_mode='flight'))
        response=self.calculate(mission);self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['status'],'insufficient-data');self.assertIsNone(response.json()['result'])
        response=self.calculate(mission,basis=dict(kind='empirical-mean',configuration_expected_revision=config['revision']))
        self.assertEqual(response.status_code,422)

    def qualified_aircraft(self):
        import test_weight_balance_tail_sources as actual_sources
        case=actual_sources.ActualTailSourceTests()
        case.setUp()
        self.addCleanup(case.doCleanups)
        self.state['store']=case.store
        self.stores.append(case.store)
        return case

    def test_flight_actual_sources_and_entered_loading_are_checked_without_approval_or_write(self):
        case=self.qualified_aircraft()
        before=case.catalog.loading_snapshot(case.mission['id'],case.mission['revision'])
        response=self.calculate(case.mission)
        self.assertEqual(response.status_code,200,response.text)
        value=response.json()
        self.assertEqual(value['status'],'within-supplied-limits')
        self.assertEqual(value['source_admission'],'admitted')
        self.assertEqual(value['flight_eligibility'],'eligible-tail-data')
        self.assertEqual(value['allocation']['origin'],'saved')
        qualification=value['tail_source_qualification']
        self.assertEqual(qualification['status'],'admitted')
        self.assertEqual(len(qualification['records']),3)
        self.assertEqual(len(qualification['sources']),2)
        self.assertFalse(qualification['flight_approval'])
        self.assertFalse(qualification['independent_value_verification'])
        self.assertEqual(value['total_occupants'],2)
        self.assertEqual(value['result']['zeroFuel']['weight'],1380)
        self.assertEqual(before,case.catalog.loading_snapshot(case.mission['id'],case.mission['revision']))
        self.assertIn('no-store',response.headers['cache-control'])
        self.assertEqual(response.headers['x-content-type-options'],'nosniff')

    def test_flight_refused_sources_never_enter_numeric_search_or_estimate_fallback(self):
        case=self.qualified_aircraft()
        case.path.write_bytes(b'changed owned original')
        calculator=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_calculator')
        with patch.object(calculator,'search_fuel',side_effect=AssertionError('Refused sources cannot enter arithmetic')):
            response=self.calculate(case.mission)
        self.assertEqual(response.status_code,200,response.text)
        value=response.json()
        self.assertEqual(value['status'],'insufficient-data')
        self.assertEqual(value['source_admission'],'refused')
        self.assertEqual(value['flight_eligibility'],'ineligible-source-data')
        self.assertIsNone(value['result']);self.assertIsNone(value['allocation'])
        self.assertIsNone(value['tail_source_qualification']['fingerprint'])
        self.assertEqual(value['tail_source_qualification']['records'],[])
        self.assertIsNone(value['estimate_basis'])

    def test_flight_admitted_sources_still_need_individual_weights_and_actual_placements(self):
        case=self.qualified_aircraft()
        for change,reason in [(dict(occupant_weight_mode='assumed-average',occupant_weights_lb=[],
                                   assumed_occupant_weight_lb=180),'individual-occupant-weights-for-flight'),
                              (dict(occupant_seat_ids=[]),'explicit-occupant-seats'),
                              (dict(baggage_station_weights_lb={}),'explicit-baggage-placement'),
                              (dict(fuel_states=[],takeoff_progress=None),'explicit-per-tank-fuel-path')]:
            with self.subTest(change=change):
                original=case.catalog.get(case.mission['id'])
                changed=case.update(case.mission,**change)
                response=self.calculate(changed)
                self.assertEqual(response.status_code,200,response.text)
                value=response.json()
                self.assertEqual(value['source_admission'],'admitted')
                self.assertEqual(value['flight_eligibility'],'ineligible-loading')
                self.assertNotEqual(value['status'],'within-supplied-limits')
                self.assertIsNone(value['allocation'])
                self.assertTrue(any(reason in item for item in value['missing']),value['missing'])
                case.mission=case.catalog.update(changed['id'],original['data'],expected_revision=changed['revision'])

    def test_static_carried_override_cannot_qualify_flight_and_closed_reports_reject_forgery(self):
        case=self.qualified_aircraft()
        value=self.calculate(case.mission).json()
        response=self.calculate(case.mission,mode='static-carried')
        self.assertEqual(response.status_code,200,response.text)
        self.assertEqual(response.json()['flight_eligibility'],'ineligible-loading')
        self.assertIn('mission-fuel-path-required-for-flight',response.json()['missing'])
        self.assertIsNone(response.json()['result'])
        mutations=[
            lambda v:v.update(tail_source_qualification=None),
            lambda v:v.update(source_admission='not-evaluated'),
            lambda v:v['tail_source_qualification'].update(flight_approval=True),
            lambda v:v['tail_source_qualification'].update(records=[]),
            lambda v:v['tail_source_qualification']['records'][0].update(revision=999),
            lambda v:v['tail_source_qualification'].update(sources=[]),
            lambda v:v.update(flight_eligibility='not-evaluated'),
            lambda v:v['allocation'].update(origin='proposed-not-saved'),
        ]
        for mutate in mutations:
            forged=deepcopy(value);mutate(forged)
            with self.subTest(forged=forged),self.assertRaises(ValueError):
                wb.CalculationReport.model_validate(forged)

    def test_flight_source_exhaustion_has_no_partial_mean_numeric_result_or_fingerprint(self):
        case=self.qualified_aircraft()
        source=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_tail_sources')
        budget=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_sources')
        with patch.object(source,'_qualify',side_effect=budget.VerificationExhausted('owned bound')):
            response=self.calculate(case.mission)
        self.assertEqual(response.status_code,200,response.text)
        value=response.json()
        self.assertEqual(value['status'],'indeterminate')
        self.assertEqual(value['source_admission'],'indeterminate')
        self.assertEqual(value['flight_eligibility'],'ineligible-source-data')
        self.assertIsNone(value['result']);self.assertIsNone(value['cohort_summary'])
        self.assertEqual(value['tail_source_qualification']['sources'],[])
        self.assertIsNone(value['tail_source_qualification']['fingerprint'])

    def test_post_calculation_uses_non_get_rate_window_before_storage(self):
        path='/missions/wb_'+'0'*32+'/calculate'
        for _ in range(60):self.assertEqual(self.request('POST',path,json={}).status_code,422)
        response=self.request('POST',path,json=dict(expected_revision=1))
        self.assertEqual(response.status_code,429);self.assertIn('retry-after',response.headers)
        self.assertFalse(self.stores)

    def test_complete_response_bound_and_internal_failure_do_not_mutate_or_leak(self):
        mission,_,_=self.actual();before=self.request('GET','/records/'+mission['id']).json()
        with patch.object(wb,'MAX_RESPONSE_BYTES',1):response=self.calculate(mission)
        self.assertEqual(response.status_code,413)
        for error in [ValueError('private-secret-marker'),TypeError('private-secret-marker'),KeyError('private-secret-marker')]:
            with patch.object(wb,'calculate_mission',side_effect=error):response=self.calculate(mission)
            self.assertEqual(response.status_code,503);self.assertNotIn('private-secret-marker',response.text)
        self.assertEqual(self.request('GET','/records/'+mission['id']).json(),before)

    def test_cohort_work_exhaustion_never_enters_search_or_returns_a_partial_mean(self):
        mission,config=self.empirical()
        calculator=importlib.import_module('owned_wb_http.services.aircraft_library.weight_balance_calculator')
        capture=calculator.capture_library_loading
        def bounded(*args,**options):
            return capture(*args,**options,limits=wb.ReadLimits(original_bytes=1))
        with patch.object(calculator,'capture_library_loading',side_effect=bounded), \
             patch.object(calculator,'search_fuel',side_effect=AssertionError('Forbidden unadmitted search')):
            response=self.calculate(mission,basis=dict(kind='empirical-mean',configuration_expected_revision=config['revision']))
        self.assertEqual(response.status_code,200,response.text)
        value=response.json();self.assertEqual(value['status'],'indeterminate')
        self.assertIsNone(value['result']);self.assertIsNone(value['allocation'])
        self.assertEqual(value['cohort_summary']['empirical_sample_count'],0)
        self.assertIsNone(value['cohort_summary']['fingerprint'])
        self.assertEqual(value['coverage']['evaluated_assignments'],0)

    def test_python_sdk_has_one_request_and_rejects_unknown_or_unpaired_fields(self):
        mission,_,_=self.actual();calls=[]
        def transport(path,**options):
            calls.append((path,options))
            response=self.client.request(options.pop('method','GET'),'/api/aircraft-library'+path,
                headers={'Authorization':'Bearer '+base.TOKEN},**options)
            if response.status_code>=400:raise RuntimeError(str(response.status_code))
            return response.json()
        sdk=WeightBalanceCatalogClient(transport)
        result=sdk.calculate_mission(mission['id'],dict(expected_revision=mission['revision']))
        self.assertEqual(result,self.calculate(mission).json());self.assertEqual(len(calls),1)
        before=len(calls)
        for body in [dict(expected_revision=True),dict(expected_revision=1,cohort={}),dict(expected_revision=1,tail_source_qualification={}),
                     dict(expected_revision=1,basis=dict(kind='empirical-mean')),
                     dict(expected_revision=1,rate_record_id=mission['id']),
                     dict(expected_revision=1,mode=[])]:
            with self.assertRaises(ValueError):sdk.calculate_mission(mission['id'],body)
        self.assertEqual(len(calls),before)
        with self.assertRaises(RuntimeError):sdk.calculate_mission(mission['id'],dict(expected_revision=mission['revision']+1))
        self.assertEqual(len(calls),before+1)


if __name__=='__main__':unittest.main(verbosity=2)
