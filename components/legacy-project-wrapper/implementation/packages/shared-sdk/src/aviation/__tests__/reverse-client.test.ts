import {describe,expect,it} from 'vitest';
import {WeightBalanceCatalogClient,type WBMissionSearchRequest} from '../aircraft-library.js';
const id='wb_'+'a'.repeat(32);
describe('bounded reverse mission client',()=>{
 it('requests one page and preserves explicit scope/cursor without hidden credentials',async()=>{
  const calls:{path:string;options:RequestInit}[]=[];
  const page={schema_version:'aviation/wb-mission-search@1',has_more:true};
  const sdk=new WeightBalanceCatalogClient(async(path,options={})=>{calls.push({path,options});return page});
  const input:WBMissionSearchRequest={expected_revision:1,reference_policy:'published-reference',page_size:1,
   cursor:{after_kind:'tail',after_id:id,catalog_revision:4,query_sha256:'a'.repeat(64)}};
  expect(await sdk.searchMission(id,input)).toBe(page);expect(calls).toHaveLength(1);
  expect(calls[0].path).toBe('/weight-balance/missions/'+id+'/search');
  expect(calls[0].options.method).toBe('POST');expect(calls[0].options.cache).toBe('no-store');
  expect(calls[0].options.headers).toEqual({Accept:'application/json','Content-Type':'application/json'});
  expect(JSON.parse(String(calls[0].options.body))).toEqual(input);
 });
 it('refuses malformed or unbounded scope, sparse arrays and injected evidence before transport',()=>{
  let attempts=0;const sdk=new WeightBalanceCatalogClient(async()=>{attempts++;return {}});
  const valid={expected_revision:1,reference_policy:'published-reference'};
  const invalid:unknown[]=[null,[],{}, {...valid,expected_revision:true},{expected_revision:1},
   {...valid,cohort:{}},{...valid,limits:{}},{...valid,candidate_kinds:[]},{...valid,candidate_kinds:null},
   {...valid,candidate_kinds:['tail','tail']},{...valid,candidate_kinds:Array(1)},{...valid,page_size:5},
   {...valid,rate_policy:'unknown'},{...valid,cursor:{}},
   {...valid,cursor:{after_kind:'tail',after_id:id,catalog_revision:true,query_sha256:'a'.repeat(64)}},
   {...valid,cursor:{after_kind:'tail',after_id:id,catalog_revision:1,query_sha256:'a'.repeat(64)+'\n'}},
   {...valid,candidate_kinds:['configuration'],cursor:{after_kind:'tail',after_id:id,catalog_revision:1,query_sha256:'a'.repeat(64)}}];
  for(const input of invalid)expect(()=>sdk.searchMission(id,input as WBMissionSearchRequest)).toThrow();
  expect(attempts).toBe(0);
 });
 it('does not retry an explicit failed search',async()=>{
  let attempts=0;const error=new Error('Owned503');
  const sdk=new WeightBalanceCatalogClient(async()=>{attempts++;throw error});
  await expect(sdk.searchMission(id,{expected_revision:1,reference_policy:'empirical-only'})).rejects.toBe(error);
  expect(attempts).toBe(1);
 });
});
