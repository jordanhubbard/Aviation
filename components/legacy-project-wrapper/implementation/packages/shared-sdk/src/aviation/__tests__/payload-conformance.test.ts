import { assertConformanceVectorCopy } from './conformance-contract.js';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {allocatePayload,payloadMomentWindow,type PayloadAllocationInput} from '../weight-balance.js';
const path=new URL('../../../conformance/payload.json',import.meta.url);
const vectors=JSON.parse(readFileSync(path,'utf8'));
describe('bounded continuous payload Component conformance',()=>{
 it('distributes exact Component vectors',()=>{
  expect(() => assertConformanceVectorCopy(path, new URL('../../../../../../../../components/aviation-weight-balance/acceptance/payload-vectors.json',import.meta.url))).not.toThrow();
 });
 it.each(vectors.cases)('$name',(c:{input:PayloadAllocationInput;status:string})=>{
  const original=structuredClone(c.input),result=allocatePayload(c.input);
  expect(result.status).toBe(c.status);expect(c.input).toEqual(original);
  expect(result.examinedNodes).toBeLessThanOrEqual(c.input.maxNodes);expect(result.work).toBeLessThanOrEqual(c.input.maxWork);
 });
 it('refuses invalid, nonfinite and sparse inputs',()=>{
  for(const input of [...vectors.invalid,null,[],true])expect(()=>allocatePayload(input)).toThrow();
  for(const bad of [NaN,Infinity,-Infinity,undefined]){
   expect(()=>allocatePayload({...vectors.cases[2].input,totalWeight:bad})).toThrow();
  }
  expect(()=>allocatePayload({...vectors.cases[2].input,stations:Array(1)})).toThrow();
  expect(()=>allocatePayload({...vectors.cases[2].input,groups:Array(1)})).toThrow();
  expect(()=>allocatePayload({...vectors.cases[2].input,groups:[{id:'g',stationIds:[],fixedWeights:Array(1),maximum:1}]})).toThrow();
 });
 it('does not accept a group overload rounded away in floating arithmetic',()=>{
  const result=allocatePayload({totalWeight:1,stations:[{id:'a',arm:1,maximum:1}],
   groups:[{id:'g',stationIds:['a'],maximum:1,fixedWeights:[Number.MIN_VALUE]}],momentWindow:null,maxNodes:4,maxWork:1000});
  expect(result.status).not.toBe('witness-found');
 });
 it('retains interior quadratic extrema in the moment guide',()=>{
  const result=payloadMomentWindow({knots:[{progress:0,weight:100,moment:0},{progress:1,weight:200,moment:20000}],
   envelope:[{weight:100,forward:0,aft:0},{weight:200,forward:0,aft:100}],assignedMoment:0});
  expect(result.status).toBe('infeasible');expect(result.checks).toBeGreaterThanOrEqual(3);
  expect(result.minimum).toBeGreaterThan(result.maximum!);expect(result.maximum).toBeCloseTo(-2500,8);
 });
 it('encloses the analytic constant-mass moment interval',()=>{
  const input={knots:[{progress:0,weight:100,moment:5000},{progress:1,weight:100,moment:5000}],
   envelope:[{weight:50,forward:40,aft:60},{weight:150,forward:40,aft:60}],assignedMoment:1000};
  const original=structuredClone(input),result=payloadMomentWindow(input);
  expect(result.status).toBe('available');expect(result.minimum).toBeLessThanOrEqual(0);expect(result.maximum).toBeGreaterThanOrEqual(2000);
  expect(input).toEqual(original);
  input.knots[1].weight=200;
  expect(payloadMomentWindow(input).status).toBe('infeasible');
 });
});
