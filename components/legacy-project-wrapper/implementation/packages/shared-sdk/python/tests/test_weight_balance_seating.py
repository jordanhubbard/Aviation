"""SDK seating authority and independent permutation oracle; no services."""
import copy
import itertools
import json
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _conformance_contract import assert_conformance_vector_copy

SDK=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(SDK/'python'))
from aviation.weight_balance import enumerate_seating
VECTORS=SDK/'conformance/seating.json'


class SeatingTests(unittest.TestCase):
    def test_authority_vectors_are_exact_and_inputs_remain_unchanged(self):
        assert_conformance_vector_copy(VECTORS, SDK.parents[3]/'aviation-weight-balance/acceptance/seating-vectors.json')
        for case in json.loads(VECTORS.read_text())['cases']:
            with self.subTest(case=case['name']):
                original=copy.deepcopy(case['input']);result=enumerate_seating(case['input'])
                self.assertEqual(result['assignments'],case['assignments'])
                self.assertEqual(result['complete'],case['complete'])
                self.assertGreaterEqual(result['examinedNodes'],1)
                self.assertLessEqual(result['examinedNodes'],case['input']['maxNodes'])
                self.assertEqual(original,case['input'])

    def test_invalid_inputs_and_work_bounds_are_refused(self):
        for value in json.loads(VECTORS.read_text())['invalid']+[None,[],True]:
            with self.subTest(value=value),self.assertRaises(ValueError):enumerate_seating(value)
        base=json.loads(VECTORS.read_text())['cases'][0]['input']
        for value in [float('nan'),float('inf'),-float('inf'),10**1000]:
            data=copy.deepcopy(base);data['occupantWeights']=[value]
            with self.assertRaises(ValueError):enumerate_seating(data)

    def test_complete_spaces_match_an_independent_permutation_oracle(self):
        for count in range(1,6):
            seats=['s'+str(i) for i in range(count)]
            for people in range(1,count+1):
                for weights in [[180]*people,[100+40*i for i in range(people)],[100+100*(i%2) for i in range(people)]]:
                    for minimum in [0,1]:
                        crew=seats[::2];required=crew[:1] if minimum else []
                        expected=[]
                        for assignment in itertools.permutations(seats,people):
                            if not set(required).issubset(assignment) or sum(key in crew for key in assignment)<minimum:continue
                            if any(weights[a]==weights[b] and assignment[a]>=assignment[b] for a in range(people) for b in range(a+1,people)):continue
                            expected.append(list(assignment))
                        result=enumerate_seating(dict(seatIds=list(reversed(seats)),occupantWeights=weights,
                            crewSeatIds=crew,minimumCrew=minimum,requiredSeatIds=required,maxAssignments=4096,maxNodes=200000))
                        self.assertTrue(result['complete'])
                        self.assertEqual(result['assignments'],expected,(count,people,weights,minimum))

    def test_integral_numbers_match_json_numeric_semantics(self):
        value=json.loads(VECTORS.read_text())['cases'][0]['input']
        value.update(minimumCrew=0.0,maxNodes=200000.0,maxAssignments=4096.0)
        self.assertTrue(enumerate_seating(value)['complete'])


if __name__=='__main__':unittest.main(verbosity=2)
