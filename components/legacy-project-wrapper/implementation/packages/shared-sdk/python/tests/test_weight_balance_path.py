"""Synthetic analytical acceptance for the portable continuous path operation."""
from pathlib import Path
import copy
import importlib.util
import json
import math
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _conformance_contract import assert_conformance_vector_copy

SDK = Path(__file__).resolve().parents[2]
SPEC = SDK.parents[3] / 'aviation-weight-balance/acceptance/loading-path-vectors.json'
VECTORS = SDK / 'conformance/loading-path.json'
module_spec = importlib.util.spec_from_file_location('owned_loading_path', SDK/'python/aviation/weight_balance_path.py')
module = importlib.util.module_from_spec(module_spec)
module_spec.loader.exec_module(module)
evaluate = module.evaluate_loading_path
CASES = json.loads(VECTORS.read_text())['cases']


class ContinuousPathTests(unittest.TestCase):
    def test_authoritative_vectors_match_distributed_copy(self):
        assert_conformance_vector_copy(VECTORS, SPEC)

    def test_empty_condition_authority_and_vectors(self):
        path=SDK/'conformance/empty-condition.json'
        assert_conformance_vector_copy(path, SDK.parents[3]/'aviation-weight-balance/acceptance/empty-condition-vectors.json')
        vectors=json.loads(path.read_text())
        for case in vectors['cases']:
            with self.subTest(case=case['name']):
                self.assertEqual(module.resolve_empty_condition(case['weight'],case['position']),case['expected'])
        for case in vectors['invalid']:
            with self.subTest(case=case),self.assertRaises(ValueError):
                module.resolve_empty_condition(case['weight'],case['position'])

    def test_analytical_vectors(self):
        for case in CASES:
            with self.subTest(case=case['name']):
                original = copy.deepcopy(case)
                result = evaluate(case['knots'],case['envelope'])
                self.assertEqual(result['withinEnvelope'], case['withinEnvelope'])
                self.assertEqual(case, original)
                if case.get('endpointPass'):
                    self.assertTrue(result['checks'][0]['withinEnvelope'])
                    self.assertTrue(result['checks'][-1]['withinEnvelope'])
                if 'witness' in case:
                    self.assertTrue(any(c['progress']==case['witness'] and not c['withinEnvelope'] for c in result['checks']))

    def test_forward_vertex_has_exact_independent_moment_deficit(self):
        c=CASES[0];r=evaluate(c['knots'],c['envelope'])
        mid=next(p for p in r['checks'] if p['progress']==.5)
        self.assertEqual(mid['weight'],150)
        self.assertEqual(mid['moment'],210)
        self.assertEqual(mid['limits']['forward'],1.5)
        self.assertEqual(mid['cg'],1.4) # 15 lb-in below forward moment limit 225.

    def test_reflecting_datum_exchanges_forward_and_aft(self):
        for case in CASES:
            knots=[dict(k,moment=-k['moment']) for k in case['knots']]
            envelope=[dict(weight=r['weight'],forward=-r['aft'],aft=-r['forward']) for r in case['envelope']]
            self.assertEqual(evaluate(knots,envelope)['withinEnvelope'],case['withinEnvelope'])

    def test_mass_and_moment_scaling_preserves_containment(self):
        for case in CASES:
            knots=[dict(k,weight=k['weight']*8,moment=k['moment']*8) for k in case['knots']]
            envelope=[dict(r,weight=r['weight']*8) for r in case['envelope']]
            self.assertEqual(evaluate(knots,envelope)['withinEnvelope'],case['withinEnvelope'])

    def test_invalid_numbers_are_not_success(self):
        for invalid in (True,False,'100',None,math.inf,-math.inf,math.nan,10**400):
            for key in ('progress','weight','moment'):
                c=copy.deepcopy(CASES[0]);c['knots'][0][key]=invalid
                with self.subTest(key=key,value=repr(invalid)), self.assertRaises(ValueError):
                    evaluate(c['knots'],c['envelope'])
            for key in ('weight','forward','aft'):
                c=copy.deepcopy(CASES[0]);c['envelope'][0][key]=invalid
                with self.subTest(key=key,value=repr(invalid)), self.assertRaises(ValueError):
                    evaluate(c['knots'],c['envelope'])

    def test_invalid_shapes_or_order_refuse(self):
        for mutate in (
            lambda c:c['knots'].pop(),
            lambda c:c['knots'][0].update(progress=.1),
            lambda c:c['knots'][-1].update(progress=.9),
            lambda c:c['knots'][0].update(weight=0),
            lambda c:c['knots'][0].update(extra=1),
            lambda c:c['envelope'][0].update(aft=-1),
            lambda c:c['envelope'][0].update(weight=200),
            lambda c:c.update(knots=[c['knots'][0]]*257),
            lambda c:c.update(envelope=[c['envelope'][0]]*257),
            lambda c:c['knots'].insert(1,dict(c['knots'][0])),
        ):
            c=copy.deepcopy(CASES[0]);mutate(c)
            with self.subTest(case=c),self.assertRaises(ValueError):evaluate(c['knots'],c['envelope'])

    def test_overflow_refuses_partial_result(self):
        with self.assertRaises(ValueError):
            evaluate([dict(progress=0,weight=1e308,moment=0),dict(progress=1,weight=1e308,moment=0)],
                     [dict(weight=1e307,forward=-10,aft=10),dict(weight=1e308,forward=-10,aft=10)])

    def test_rounded_crossing_cannot_silently_skip_an_envelope_breakpoint(self):
        # This crossing reconstructs as 6844.800000000001 in binary64.
        with self.assertRaisesRegex(ValueError, 'numerical resolution'):
            evaluate([dict(progress=0,weight=2643.6,moment=0),dict(progress=1,weight=9257.6,moment=0)],
                     [dict(weight=w,forward=-1,aft=1) for w in [2643.6,6844.8,9257.6]])

    def test_witness_budget_refuses_partial_result(self):
        envelope=[dict(weight=100+i,forward=-1,aft=1) for i in range(101)]
        # More than 4096 distinct crossing witnesses.
        knots=[dict(progress=i/63,weight=100 if i%2==0 else 200,moment=0) for i in range(64)]
        with self.assertRaisesRegex(ValueError,'4096'):
            evaluate(knots,envelope)




class LoadingAssemblyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path=SDK/'conformance/loading-assembly.json'
        cls.cases=json.loads(cls.path.read_text())['cases']

    def assemble(self,c):
        return module.build_loading_path(c['empty'],c['stations'],c['tanks'],c['states'])

    def test_authority_and_analytical_vectors(self):
        assert_conformance_vector_copy(self.path, SDK.parents[3]/'aviation-weight-balance/acceptance/loading-assembly-vectors.json')
        for c in self.cases:
            with self.subTest(case=c['name']):
                original=copy.deepcopy(c)
                result=self.assemble(c)
                self.assertEqual(result,c['expected'])
                self.assertEqual(c,original)
                if 'envelope' in c:
                    checked=evaluate(result['knots'],c['envelope'])
                    self.assertEqual(checked['withinEnvelope'],c['withinEnvelope'])
                    self.assertTrue(checked['checks'][0]['withinEnvelope'])
                    self.assertTrue(checked['checks'][-1]['withinEnvelope'])
                    self.assertTrue(any(p['progress']==.5 and not p['withinEnvelope'] for p in checked['checks']))

    def test_nonzero_loading_contributions_cannot_disappear(self):
        for case in json.loads(self.path.read_text())['invalid']:
            with self.subTest(case=case['name']),self.assertRaises(ValueError):
                self.assemble(case)

    def test_rejects_missing_ambiguous_or_unsupported_loads(self):
        mutations=[
            lambda c:c['empty'].update(extra=1),lambda c:c['empty'].update(weight=0),
            lambda c:c['stations'].append(dict(c['stations'][0])),
            lambda c:c['stations'][0].update(weight=-1),lambda c:c['stations'][0].update(id='__proto__'),
            lambda c:c['tanks'].append(dict(c['tanks'][0])),lambda c:c['tanks'][0].update(density=0),
            lambda c:c['tanks'][0].update(capacity=-1),lambda c:c['tanks'][0].update(curve=[]),
            lambda c:c['states'][0]['fuel'].pop('main'),lambda c:c['states'][0]['fuel'].update(unknown=0),
            lambda c:c['states'][0]['fuel'].update(main=21),lambda c:c['states'][-1]['fuel'].update(main=-1),
            lambda c:c['states'][-1]['fuel'].update(main=11),lambda c:c['states'][1].update(progress=0),
            lambda c:c['states'][0].update(progress=.1),lambda c:c['states'][-1].update(progress=.9),
            lambda c:c['states'][0].update(extra=1),lambda c:c.update(states=c['states'][:1]),
            lambda c:c.update(stations=[dict(c['stations'][0],id=str(i)) for i in range(33)]),
            lambda c:c.update(tanks=[dict(c['tanks'][0],id=str(i)) for i in range(9)]),
            lambda c:c.update(states=[c['states'][0]]*129),
        ]
        for i,mutate in enumerate(mutations):
            c=copy.deepcopy(self.cases[0]);mutate(c)
            with self.subTest(mutation=i),self.assertRaises(ValueError):self.assemble(c)
        for curve in [[],[{'gallons':0,'moment':0}],
                      [{'gallons':1,'moment':0},{'gallons':20,'moment':0}],
                      [{'gallons':0,'moment':1},{'gallons':20,'moment':0}],
                      [{'gallons':0,'moment':0},{'gallons':19,'moment':0}],
                      [{'gallons':0,'moment':0},{'gallons':0,'moment':0},{'gallons':20,'moment':0}],
                      [{'gallons':i/128,'moment':0} for i in range(129)]]:
            c=copy.deepcopy(self.cases[1]);c['tanks'][0]['curve']=curve
            with self.subTest(curve=curve),self.assertRaises(ValueError):self.assemble(c)

    def test_nonfinite_and_nonnumeric_inputs_refuse(self):
        for bad in [True,False,None,'1',math.nan,math.inf,-math.inf,10**400]:
            for section,index,field in [('empty',None,'weight'),('empty',None,'moment'),('stations',0,'weight'),('stations',0,'arm'),('tanks',0,'capacity'),('tanks',0,'density'),('tanks',0,'arm'),('states',0,'progress')]:
                c=copy.deepcopy(self.cases[0]);target=c[section] if index is None else c[section][index];target[field]=bad
                with self.subTest(section=section,field=field,bad=repr(bad)),self.assertRaises(ValueError):self.assemble(c)
            c=copy.deepcopy(self.cases[0]);c['states'][0]['fuel']['main']=bad
            with self.assertRaises(ValueError):self.assemble(c)
            for field in ['gallons','moment']:
                c=copy.deepcopy(self.cases[1]);c['tanks'][0]['curve'][1][field]=bad
                with self.assertRaises(ValueError):self.assemble(c)

    def test_overflow_and_lost_split_refuse_partial_path(self):
        c=copy.deepcopy(self.cases[0]);c['stations'][0].update(weight=1e308,arm=10)
        with self.assertRaises(ValueError):self.assemble(c)
        c=copy.deepcopy(self.cases[0]);c['tanks'][0].update(density=1e308)
        with self.assertRaises(ValueError):self.assemble(c)
        c=copy.deepcopy(self.cases[1]);c['states']=[dict(progress=0,fuel={'main':20}),dict(progress=.5,fuel={'main':20}),dict(progress=math.nextafter(.5,1),fuel={'main':0}),dict(progress=1,fuel={'main':0})]
        with self.assertRaisesRegex(ValueError,'numerical resolution'):self.assemble(c)

    def test_knot_budget_refuses_partial_path(self):
        tanks=[dict(id=str(j),capacity=1,density=1,curve=[dict(gallons=0,moment=0)]+[dict(gallons=(3*i+j)/512,moment=0) for i in range(1,127)]+[dict(gallons=1,moment=0)]) for j in range(3)]
        with self.assertRaisesRegex(ValueError,'256 knots'):
            module.build_loading_path(dict(weight=100,moment=0),[],tanks,[dict(progress=0,fuel={str(j):1 for j in range(3)}),dict(progress=1,fuel={str(j):0 for j in range(3)})])


class LoadingConstraintTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path=SDK/'conformance/loading-constraints.json'
        cls.cases=json.loads(cls.path.read_text())['cases']

    def test_authority_and_independent_constraint_vectors(self):
        assert_conformance_vector_copy(self.path, SDK.parents[3]/'aviation-weight-balance/acceptance/loading-constraints-vectors.json')
        for c in self.cases:
            with self.subTest(case=c['name']):
                original=copy.deepcopy(c);r=module.evaluate_loading(c['input']);e=c['expected']
                self.assertEqual(c,original)
                self.assertEqual(r['withinLimits'],e['withinLimits'])
                self.assertEqual(r['envelope']['withinEnvelope'],e['withinEnvelope'])
                if 'interiorWitness' in e:
                    self.assertTrue(r['envelope']['checks'][0]['withinEnvelope'])
                    self.assertTrue(r['envelope']['checks'][-1]['withinEnvelope'])
                    self.assertTrue(any(k['progress']==e['interiorWitness'] and not k['withinEnvelope'] for k in r['envelope']['checks']))
                for output,expected,key in [('phaseConditions','phaseWeights','phase'),('phaseConditions','phaseMoments','phase'),('phaseConditions','phaseMargins','phase'),('stationMargins','stationMargins','id'),('groupMargins','groupMargins','id')]:
                    field='weight' if expected=='phaseWeights' else 'moment' if expected=='phaseMoments' else 'margin'
                    self.assertEqual({row[key]:row[field] for row in r[output]},e[expected])
                self.assertEqual([row['margin'] for row in r['fuelRuleMargins']],e['fuelRuleMargins'])
                for row in r['phaseConditions']:
                    self.assertEqual(row['withinLimit'],row['margin'] is None or row['margin']>=0)
                    self.assertEqual(row['cg'],row['moment']/row['weight'])
                for row,source in zip(r['stationMargins'],c['input']['stations']):
                    self.assertEqual(row['notApplicable'],source['limit'].get('notApplicable'))
                for row in r['phaseConditions']:
                    self.assertEqual(row['notApplicable'],c['input']['phaseLimits'][row['phase']].get('notApplicable'))

    def test_missing_ambiguous_or_unknown_constraint_cannot_pass(self):
        for mutate in [
            lambda c:c.update(extra=1),lambda c:c.pop('phaseLimits'),lambda c:c['phaseLimits'].pop('landing'),
            lambda c:c['phaseLimits'].update(ramp=None),lambda c:c['phaseLimits'].update(ramp={}),
            lambda c:c['phaseLimits'].update(ramp={'maximum':2000,'notApplicable':'ambiguous'}),
            lambda c:c['stations'][0].pop('limit'),lambda c:c['stations'][0].update(limit=None),
            lambda c:c.update(takeoffProgress=.5),
            lambda c:c['stationGroups'][0].update(stationIds=['missing']),
            lambda c:c['stationGroups'][0].update(stationIds=['front','front']),
            lambda c:c['stationGroups'][0].update(stationIds=[]),
            lambda c:c['stationGroups'].append(dict(c['stationGroups'][0])),
            lambda c:c['fuelRules'][0].update(tankIds=['missing']),
            lambda c:c['fuelRules'][0].update(tankIds=['left','left']),
            lambda c:c['fuelRules'][0].update(tankIds=[]),
            lambda c:c['fuelRules'].append(dict(c['fuelRules'][0])),
            lambda c:c.update(stationGroups=[dict(c['stationGroups'][0],id=str(i)) for i in range(33)]),
            lambda c:c.update(fuelRules=[dict(c['fuelRules'][0],id=str(i)) for i in range(17)]),
        ]:
            c=copy.deepcopy(self.cases[0]['input']);mutate(c)
            with self.subTest(case=c),self.assertRaises(ValueError):module.evaluate_loading(c)

    def test_unknown_nonfinite_maxima_and_blank_reasons_refuse(self):
        for bad in [True,False,None,'100',-1,math.nan,math.inf,-math.inf]:
            for target in ['phase','station','group','rule','takeoff']:
                c=copy.deepcopy(self.cases[0]['input'])
                if target=='phase':c['phaseLimits']['ramp']['maximum']=bad
                elif target=='station':c['stations'][0]['limit']['maximum']=bad
                elif target=='group':c['stationGroups'][0]['maximum']=bad
                elif target=='rule':c['fuelRules'][0]['maximumImbalance']=bad
                else:c['takeoffProgress']=bad
                with self.subTest(target=target,bad=repr(bad)),self.assertRaises(ValueError):module.evaluate_loading(c)
        for reason in [None,True,1,'','  ',' \ufeff\u0085\u001c','x'*257]:
            c=copy.deepcopy(self.cases[0]['input']);c['phaseLimits']['ramp']={'notApplicable':reason}
            with self.subTest(reason=reason),self.assertRaises(ValueError):module.evaluate_loading(c)
        c=copy.deepcopy(self.cases[0]['input']);c['phaseLimits']['ramp']={'notApplicable':'✈'*256}
        self.assertTrue(module.evaluate_loading(c)['withinLimits'])


class MissionFuelTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.path=SDK/'conformance/mission-fuel.json';cls.cases=json.loads(cls.path.read_text())['cases']

    def test_authority_and_phase_vectors(self):
        assert_conformance_vector_copy(self.path, SDK.parents[3]/'aviation-weight-balance/acceptance/mission-fuel-vectors.json')
        for c in self.cases:
            original=copy.deepcopy(c)
            with self.subTest(case=c['name']):self.assertEqual(module.plan_mission_fuel(c['input']),c['expected'])
            self.assertEqual(c,original)

    def test_invalid_modes_shapes_quantities_and_rates_refuse(self):
        for base in [self.cases[0]['input'],self.cases[2]['input']]:
            for field,value in base.items():
                c=copy.deepcopy(base);c.pop(field)
                with self.subTest(missing=field),self.assertRaises(ValueError):module.plan_mission_fuel(c)
                if field=='mode':continue
                for bad in [True,False,'1',math.nan,math.inf,-math.inf,-1]:
                    c=copy.deepcopy(base);c[field]=bad
                    with self.subTest(field=field,bad=repr(bad)),self.assertRaises(ValueError):module.plan_mission_fuel(c)
            c=copy.deepcopy(base);c['extra']=1
            with self.assertRaises(ValueError):module.plan_mission_fuel(c)
        for field in ['cruiseHours','cruiseGPH','reserveGPH']:
            c=copy.deepcopy(self.cases[0]['input']);c[field]=None
            with self.assertRaises(ValueError):module.plan_mission_fuel(c)
            c[field]=0
            with self.assertRaises(ValueError):module.plan_mission_fuel(c)
        for changes in [dict(taxiGallons=21),dict(totalBurnGallons=21),dict(totalBurnGallons=1)]:
            c=copy.deepcopy(self.cases[2]['input']);c.update(changes)
            with self.assertRaises(ValueError):module.plan_mission_fuel(c)
        for value in [None,[],{},dict(mode=[]),dict(mode='unknown')]:
            with self.assertRaises(ValueError):module.plan_mission_fuel(value)

    def test_nonfinite_underflow_and_lost_positive_phase_refuse(self):
        for changes in [dict(cruiseHours=1e308),dict(cruiseHours=1e-300,cruiseGPH=1e-300),dict(reserveMinutes=5e-324),dict(taxiGallons=1e20),dict(cruiseHours=1e20)]:
            c=copy.deepcopy(self.cases[0]['input']);c.update(changes)
            with self.subTest(changes=changes),self.assertRaises(ValueError):module.plan_mission_fuel(c)


if __name__=='__main__':unittest.main(verbosity=2)
