import { assertConformanceVectorCopy } from './conformance-contract.js';
import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {proposeFuelPaths,type FuelPathProposalInput} from '../weight-balance.js';
const path=new URL('../../../conformance/fuel-paths.json',import.meta.url);
const vectors=JSON.parse(readFileSync(path,'utf8'));
describe('bounded planning fuel-path proposals',()=>{
 it('distributes exact Component-owned vectors',()=>{
  expect(() => assertConformanceVectorCopy(path, new URL('../../../../../../../../components/aviation-weight-balance/acceptance/fuel-path-vectors.json',import.meta.url))).not.toThrow();
 });
 it.each(vectors.cases)('$name',(c:{input:FuelPathProposalInput;minimumPlans:number;reason:string|null})=>{
  const original=structuredClone(c.input),result=proposeFuelPaths(c.input);
  expect(c.input).toEqual(original);expect(result.complete).toBe(false);
  expect(result.plans.length).toBeGreaterThanOrEqual(c.minimumPlans);
  if(c.minimumPlans===0)expect(result.plans).toEqual([]);
  if(c.reason)expect(result.reason).toBe(c.reason);
  expect(result.work).toBeLessThanOrEqual(c.input.maxWork);expect(result.examinedNodes).toBeLessThanOrEqual(c.input.maxNodes);
 });
 it('refuses invalid, nonfinite and sparse inputs',()=>{
  for(const value of [...vectors.invalid,null,[],true])expect(()=>proposeFuelPaths(value)).toThrow();
  for(const value of [NaN,Infinity,-Infinity,undefined])expect(()=>proposeFuelPaths({...vectors.cases[2].input,rampGallons:value})).toThrow();
  expect(()=>proposeFuelPaths({...vectors.cases[2].input,tanks:Array(1)})).toThrow();
  expect(()=>proposeFuelPaths({...vectors.cases[2].input,rules:Array(1)})).toThrow();
  expect(()=>proposeFuelPaths({...vectors.cases[3].input,rules:[{id:'a',tankIds:Array(2),maximumImbalance:0}]})).toThrow();
 });
 it('sorts tank input independently of entry order',()=>{
  const input=structuredClone(vectors.cases[5].input),expected=proposeFuelPaths(input);
  input.tanks.reverse();expect(proposeFuelPaths(input)).toEqual(expected);
 });
});
