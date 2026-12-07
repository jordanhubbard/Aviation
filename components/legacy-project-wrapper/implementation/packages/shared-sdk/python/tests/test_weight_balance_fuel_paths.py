"""Exact volume constraints and authority vectors for planning fuel proposals."""
from copy import deepcopy
from fractions import Fraction
import itertools
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _conformance_contract import assert_conformance_vector_copy

SDK=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(SDK/'python'))
from aviation import propose_fuel_paths
VECTORS=SDK/'conformance/fuel-paths.json'


def verify(test,value,result):
    test.assertIs(result['complete'],False)
    test.assertLessEqual(result['examinedNodes'],value['maxNodes']);test.assertLessEqual(result['work'],value['maxWork'])
    test.assertLessEqual(len(result['plans']),value['maxPlans'])
    seen=set()
    for plan in result['plans']:
        signature=json.dumps(plan,sort_keys=True)
        test.assertNotIn(signature,seen);seen.add(signature)
        states=plan['states']
        test.assertEqual(states[0]['progress'],0);test.assertEqual(states[-1]['progress'],1)
        test.assertTrue(all(a['progress']<b['progress'] for a,b in zip(states,states[1:])))
        phases=[(states[0],value['rampGallons']),(next(s for s in states if s['progress']==plan['takeoffProgress']),value['takeoffGallons']),(states[-1],value['landingGallons'])]
        capacities={row['id']:Fraction(row['capacity']) for row in value['tanks']}
        for state,total in phases:
            fuel=state['fuel'];test.assertEqual(set(fuel),set(capacities))
            test.assertEqual(sum((Fraction(q) for q in fuel.values()),Fraction()),Fraction(total))
            for key,quantity in fuel.items():
                test.assertGreaterEqual(quantity,0);test.assertLessEqual(Fraction(quantity),capacities[key])
            for rule in value['rules']:
                quantities=[Fraction(fuel[key]) for key in rule['tankIds']]
                test.assertLessEqual(max(quantities)-min(quantities),Fraction(rule['maximumImbalance']))
        for a,b in zip(states,states[1:]):
            for key in capacities:test.assertGreaterEqual(a['fuel'][key],b['fuel'][key])


class FuelPathTests(unittest.TestCase):
    def test_authority_vectors_exact_inputs_unchanged_and_all_plans_legal(self):
        assert_conformance_vector_copy(VECTORS, SDK.parents[3]/'aviation-weight-balance/acceptance/fuel-path-vectors.json')
        for case in json.loads(VECTORS.read_text())['cases']:
            with self.subTest(case=case['name']):
                original=deepcopy(case['input']);result=propose_fuel_paths(case['input'])
                self.assertEqual(original,case['input']);verify(self,case['input'],result)
                self.assertGreaterEqual(len(result['plans']),case['minimumPlans'])
                if case['minimumPlans']==0:self.assertEqual(result['plans'],[])
                if case['reason']:self.assertEqual(result['reason'],case['reason'])

    def test_invalid_nonfinite_and_unbounded_inputs_are_refused(self):
        vectors=json.loads(VECTORS.read_text())
        for value in vectors['invalid']+[None,[],True]:
            with self.subTest(value=value),self.assertRaises(ValueError):propose_fuel_paths(value)
        for field in ['rampGallons','takeoffGallons','landingGallons','maxPlans','maxNodes','maxWork']:
            for bad in [float('nan'),float('inf'),-float('inf'),10**1000]:
                value=deepcopy(vectors['cases'][2]['input']);value[field]=bad
                with self.assertRaises(ValueError):propose_fuel_paths(value)

    def test_small_capacities_totals_and_rules_admit_only_exact_legal_paths(self):
        count=0
        for capacities in itertools.product(range(4),repeat=2):
            for total in range(7):
                for imbalance in [0,1,3]:
                    value=dict(rampGallons=total,takeoffGallons=total//2,landingGallons=0,
                        tanks=[dict(id=key,capacity=cap) for key,cap in zip(['a','b'],capacities)],
                        rules=[dict(id='balance',tankIds=['a','b'],maximumImbalance=imbalance)],
                        maxPlans=8,maxNodes=128,maxWork=20000)
                    result=propose_fuel_paths(value);verify(self,value,result)
                    # Independent half-gallon oracle identifies impossible volume inputs.
                    exists=any(Fraction(a,2)+Fraction(b,2)==total and Fraction(a,2)<=capacities[0]
                        and Fraction(b,2)<=capacities[1] and abs(Fraction(a-b,2))<=imbalance
                        for a in range(2*capacities[0]+1) for b in range(2*capacities[1]+1))
                    if not exists:self.assertEqual(result['plans'],[])
                    count+=1
        self.assertEqual(count,336)

    def test_integral_numeric_bounds_and_sorted_input_are_deterministic(self):
        value=json.loads(VECTORS.read_text())['cases'][5]['input']
        original=propose_fuel_paths(value)
        value['tanks'].reverse();value.update(maxPlans=32.0,maxNodes=8192.0,maxWork=2000000.0)
        self.assertEqual(propose_fuel_paths(value),original)


if __name__=='__main__':unittest.main(verbosity=2)
