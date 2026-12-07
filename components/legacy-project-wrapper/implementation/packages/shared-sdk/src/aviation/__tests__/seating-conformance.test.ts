import { assertConformanceVectorCopy } from './conformance-contract.js';
import { readFileSync } from 'node:fs';
import { describe,expect,it } from 'vitest';
import { enumerateSeating,type SeatingSearchInput } from '../weight-balance.js';
const path=new URL('../../../conformance/seating.json',import.meta.url);
const vectors=JSON.parse(readFileSync(path,'utf8'));
describe('bounded seating Component conformance',()=>{
  it('distributes exact Component-owned vectors',()=>{
    expect(() => assertConformanceVectorCopy(path, new URL('../../../../../../../../components/aviation-weight-balance/acceptance/seating-vectors.json',import.meta.url))).not.toThrow();
  });
  it.each(vectors.cases)('$name',(c:{input:SeatingSearchInput;assignments:string[][];complete:boolean})=>{
    const original=structuredClone(c.input),result=enumerateSeating(c.input);
    expect(result.assignments).toEqual(c.assignments);expect(result.complete).toBe(c.complete);
    expect(result.examinedNodes).toBeGreaterThanOrEqual(1);expect(result.examinedNodes).toBeLessThanOrEqual(c.input.maxNodes);
    expect(c.input).toEqual(original);
  });
  it('refuses invalid, nonfinite and sparse inputs',()=>{
    for(const input of [...vectors.invalid,null,[],true]){
      expect(()=>enumerateSeating(input)).toThrow();
    }
    for(const weight of [NaN,Infinity,-Infinity,undefined]){
      expect(()=>enumerateSeating({...vectors.cases[0].input,occupantWeights:[weight]})).toThrow();
    }
    expect(()=>enumerateSeating({...vectors.cases[0].input,occupantWeights:Array(1)})).toThrow();
    expect(()=>enumerateSeating({...vectors.cases[0].input,seatIds:Array(1)})).toThrow();
  });
});
