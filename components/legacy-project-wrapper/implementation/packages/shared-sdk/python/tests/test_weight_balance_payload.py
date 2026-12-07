"""Payload allocation: exact rational witnesses and independent finite oracle."""
import copy
from fractions import Fraction
import itertools
import json
import random
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parent))
from _conformance_contract import assert_conformance_vector_copy

SDK=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(SDK/'python'))
from aviation.weight_balance import allocate_payload, payload_moment_window
VECTORS=SDK/'conformance/payload.json'


def verify(test,value,result):
    test.assertLessEqual(result['examinedNodes'],value['maxNodes'])
    test.assertLessEqual(result['work'],value['maxWork'])
    if result['status']!='witness-found':
        test.assertIsNone(result['allocation']);return
    weights={row['id']:Fraction(row['weight']) for row in result['allocation']}
    test.assertEqual(sum(weights.values()),Fraction(value['totalWeight']))
    moment=Fraction()
    for station in value['stations']:
        weight=weights[station['id']]
        test.assertGreaterEqual(weight,0);test.assertLessEqual(weight,Fraction(station['maximum']))
        moment+=weight*Fraction(station['arm'])
    test.assertEqual(float(moment),result['moment'])
    for group in value['groups']:
        total=sum((Fraction(w) for w in group['fixedWeights']),Fraction())+sum((weights[k] for k in group['stationIds']),Fraction())
        test.assertLessEqual(total,Fraction(group['maximum']))
    if value['momentWindow'] is not None:
        test.assertGreaterEqual(moment,Fraction(value['momentWindow']['minimum']))
        test.assertLessEqual(moment,Fraction(value['momentWindow']['maximum']))


class PayloadTests(unittest.TestCase):
    def test_authority_vectors_exact_and_inputs_unchanged(self):
        assert_conformance_vector_copy(VECTORS, SDK.parents[3]/'aviation-weight-balance/acceptance/payload-vectors.json')
        for case in json.loads(VECTORS.read_text())['cases']:
            with self.subTest(case=case['name']):
                original=copy.deepcopy(case['input']);result=allocate_payload(case['input'])
                self.assertEqual(result['status'],case['status'])
                self.assertEqual(original,case['input']);verify(self,case['input'],result)

    def test_invalid_fields_and_nonfinite_values_are_refused(self):
        vectors=json.loads(VECTORS.read_text())
        for value in vectors['invalid']+[None,[],True]:
            with self.subTest(value=value),self.assertRaises(ValueError):allocate_payload(value)
        for field in ['totalWeight','maxNodes','maxWork']:
            for bad in [float('nan'),float('inf'),-float('inf'),10**1000]:
                value=copy.deepcopy(vectors['cases'][2]['input']);value[field]=bad
                with self.assertRaises(ValueError):allocate_payload(value)
        value=copy.deepcopy(vectors['cases'][2]['input']);value['maxNodes']=1.0
        self.assertEqual(allocate_payload(value)['status'],'witness-found')

    def test_finite_oracle_never_loses_an_integer_witness(self):
        count=0
        for arms in [[-2,0,2],[0,1,3]]:
            for total in range(10):
                for low,high in [(-100,100),(0,0),(2,4),(30,40)]:
                    for grouped in [False,True]:
                        groups=[dict(id='ab',stationIds=['a','b'],maximum=3,fixedWeights=[1]),
                                dict(id='bc',stationIds=['b','c'],maximum=4,fixedWeights=[1])] if grouped else []
                        value=dict(totalWeight=total,stations=[dict(id=k,arm=a,maximum=3) for k,a in zip(['a','b','c'],arms)],
                                   groups=groups,momentWindow=dict(minimum=low,maximum=high),maxNodes=64,maxWork=20000)
                        witness=False
                        for weights in itertools.product(range(4),repeat=3):
                            if sum(weights)!=total or not low<=sum(a*w for a,w in zip(arms,weights))<=high:continue
                            if grouped and (weights[0]+weights[1]+1>3 or weights[1]+weights[2]+1>4):continue
                            witness=True;break
                        result=allocate_payload(value);verify(self,value,result)
                        if witness:self.assertNotEqual(result['status'],'infeasible',value)
                        count+=1
        self.assertEqual(count,160)

    def test_continuous_rational_vertex_oracle(self):
        # Every bounded nonempty 3D polytope intersected with total mass has
        # a vertex at that equality and two active inequality planes.
        def determinant(m):
            a,b,c=m[0];d,e,f=m[1];g,h,i=m[2]
            return a*(e*i-f*h)-b*(d*i-f*g)+c*(d*h-e*g)
        def solve(matrix,rhs):
            denominator=determinant(matrix)
            if not denominator:return None
            return [Fraction(determinant([[rhs[r] if col==j else matrix[r][col] for col in range(3)]
                for r in range(3)]),denominator) for j in range(3)]
        rng=random.Random(780);feasible=impossible=0
        for case in range(64):
            arms=[rng.randint(-10,20) for _ in range(3)];caps=[rng.randint(0,10) for _ in range(3)]
            total=rng.randint(0,20);low=rng.randint(-50,150);high=low+rng.randint(0,10)
            members=rng.sample(range(3),2);group_max=rng.randint(0,12);fixed=rng.randint(0,3)
            inequalities=[]
            for j in range(3):
                unit=[int(i==j) for i in range(3)]
                inequalities.extend([(unit,caps[j]),([-v for v in unit],0)])
            inequalities.extend([(arms,high),([-a for a in arms],-low),
                                 ([int(j in members) for j in range(3)],group_max-fixed)])
            exists=False
            for a,b in itertools.combinations(inequalities,2):
                weights=solve([[1,1,1],a[0],b[0]],[total,a[1],b[1]])
                if weights is not None and all(sum(c*w for c,w in zip(coefficients,weights))<=bound for coefficients,bound in inequalities):
                    exists=True;break
            value=dict(totalWeight=total,stations=[dict(id=key,arm=arm,maximum=cap) for key,arm,cap in zip(['a','b','c'],arms,caps)],
                groups=[dict(id='g',stationIds=[['a','b','c'][j] for j in members],maximum=group_max,fixedWeights=[fixed])],
                momentWindow=dict(minimum=low,maximum=high),maxNodes=64,maxWork=20000)
            result=allocate_payload(value);verify(self,value,result)
            if exists:
                feasible+=1;self.assertNotEqual(result['status'],'infeasible',(case,value))
            else:
                impossible+=1;self.assertNotEqual(result['status'],'witness-found',(case,value))
        self.assertGreater(feasible,0);self.assertGreater(impossible,0)

    def test_exact_sum_rejects_rounded_away_group_overload(self):
        value=dict(totalWeight=1,stations=[dict(id='a',arm=1,maximum=1)],
                   groups=[dict(id='g',stationIds=['a'],maximum=1,fixedWeights=[5e-324])],
                   momentWindow=None,maxNodes=4,maxWork=1000)
        result=allocate_payload(value);verify(self,value,result)
        self.assertNotEqual(result['status'],'witness-found')

    def test_moment_window_uses_interior_quadratic_extrema(self):
        # Endpoints both lie on the aft boundary, but the linear moment path
        # exceeds the convex aft moment limit by 2500 lb-in at weight 150.
        result=payload_moment_window(dict(
            knots=[dict(progress=0,weight=100,moment=0),dict(progress=1,weight=200,moment=20000)],
            envelope=[dict(weight=100,forward=0,aft=0),dict(weight=200,forward=0,aft=100)],assignedMoment=0))
        self.assertEqual(result['status'],'infeasible');self.assertGreaterEqual(result['checks'],3)
        self.assertGreater(result['minimum'],result['maximum'])
        self.assertAlmostEqual(result['maximum'],-2500,places=8)

    def test_moment_window_contains_analytic_constant_mass_answer(self):
        value=dict(knots=[dict(progress=0,weight=100,moment=5000),dict(progress=1,weight=100,moment=5000)],
                   envelope=[dict(weight=50,forward=40,aft=60),dict(weight=150,forward=40,aft=60)],assignedMoment=1000)
        original=copy.deepcopy(value);result=payload_moment_window(value)
        self.assertEqual(result['status'],'available');self.assertLessEqual(result['minimum'],0)
        self.assertGreaterEqual(result['maximum'],2000);self.assertEqual(value,original)
        value['knots'][1]['weight']=200
        result=payload_moment_window(value)
        self.assertEqual(result['status'],'infeasible');self.assertIsNone(result['minimum'])
        with self.assertRaises(ValueError):payload_moment_window(dict(value,extra=True))


if __name__=='__main__':unittest.main(verbosity=2)
