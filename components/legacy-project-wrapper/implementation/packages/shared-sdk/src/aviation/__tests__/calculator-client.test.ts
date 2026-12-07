import {describe,expect,it} from 'vitest';
import {WeightBalanceCatalogClient,type WBCalculationRequest} from '../aircraft-library.js';
const id='wb_'+'a'.repeat(32);
describe('registered calculator client',()=>{
 it('sends one typed POST with canonical options and no hidden credentials',async()=>{
  const calls:{path:string;options:RequestInit}[]=[];
  const response={schema_version:'aviation/wb-calculation@1'};
  const client=new WeightBalanceCatalogClient(async(path,options={})=>{calls.push({path,options});return response});
  const result=await client.calculateMission(id,{expected_revision:1,basis:{kind:'empirical-mean',configuration_expected_revision:2},fuel_conditions:' 65 percent '});
  expect(result).toBe(response);expect(calls).toHaveLength(1);
  expect(calls[0].path).toBe('/weight-balance/missions/'+id+'/calculate');
  expect(calls[0].options.method).toBe('POST');expect(calls[0].options.cache).toBe('no-store');
  expect(calls[0].options.headers).toEqual({Accept:'application/json','Content-Type':'application/json'});
  expect(JSON.parse(String(calls[0].options.body))).toEqual({expected_revision:1,basis:{kind:'empirical-mean',configuration_expected_revision:2},fuel_conditions:'65 percent'});
 });
 it('refuses unbounded, external evidence and unpaired requests before transport',()=>{
  let calls=0;const client=new WeightBalanceCatalogClient(async()=>{calls++;return {}});
  const invalid:unknown[]=[null,[],{}, {expected_revision:true},{expected_revision:0},
   {expected_revision:1,cohort:{}},{expected_revision:1,limits:{}},
   {expected_revision:1,basis:{}},{expected_revision:1,basis:{kind:'empirical-mean'}},
   {expected_revision:1,basis:{kind:'actual-tail',source_admissions:[]}},
   {expected_revision:1,basis:{kind:'reference',configuration_expected_revision:1,reference_id:id,reference_expected_revision:false}},
   {expected_revision:1,rate_record_id:id},{expected_revision:1,mode:'unknown'},
   {expected_revision:1,fuel_conditions:'\n65 percent'},{expected_revision:1,fuel_conditions:' '},
   {expected_revision:1,fuel_conditions:'x'.repeat(257)}];
  for(const value of invalid)expect(()=>client.calculateMission(id,value as WBCalculationRequest)).toThrow();
  for(const bad of ['bad',id+'\n',id+'\u2028'])expect(()=>client.calculateMission(bad,{expected_revision:1})).toThrow();
  expect(calls).toBe(0);
 });
 it('keeps proposed target identity explicit and refuses basis/revision conflicts',async()=>{
  let attempts=0;const sdk=new WeightBalanceCatalogClient(async()=>{attempts++;return {}});
  await sdk.calculateMission(id,{expected_revision:1,target:{kind:'tail',id,expected_revision:2}});
  expect(attempts).toBe(1);
  expect(()=>sdk.calculateMission(id,{expected_revision:1,target:{kind:'configuration',id,expected_revision:2}})).toThrow();
  expect(()=>sdk.calculateMission(id,{expected_revision:1,basis:{kind:'empirical-mean',configuration_expected_revision:3},target:{kind:'configuration',id,expected_revision:2}})).toThrow();
  expect(attempts).toBe(1);
 });
 it('propagates one transport failure without retry',async()=>{
  let calls=0;const failure=new Error('Owned refusal');
  const client=new WeightBalanceCatalogClient(async()=>{calls++;throw failure});
  await expect(client.calculateMission(id,{expected_revision:1})).rejects.toBe(failure);
  expect(calls).toBe(1);
 });
});
