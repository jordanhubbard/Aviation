import {describe,expect,it} from 'vitest'
import {WeightBalanceCatalogClient} from '../aircraft-library.js'
const id='wb_'+'a'.repeat(32),job='job_'+'b'.repeat(32),sha='c'.repeat(64)
describe('registered targeted-discovery SDK',()=>{
 it('sends explicit single calls with closed inputs and canonical options',async()=>{
  const calls:{path:string;options:RequestInit}[]=[]
  const client=new WeightBalanceCatalogClient(async(path,options={})=>{calls.push({path,options});return {owned:true}})
  const input={type_id:id,expected_revision:1,variant:' Owned ',maximum:2}
  await client.discoveryPlan(input);await client.createDiscoveryJob({...input,expected_plan_sha256:sha})
  await client.discoveryJobs({type_id:id,plan_sha256:sha,limit:2});await client.discoveryJob(job)
  expect(calls).toHaveLength(4)
  expect(calls[0].path).toBe('/weight-balance/discovery/plan')
  expect(JSON.parse(String(calls[0].options.body))).toMatchObject({variant:'Owned',maximum:2})
  expect(calls[0].options).toMatchObject({method:'POST',cache:'no-store',redirect:'error',headers:{Accept:'application/json','Content-Type':'application/json'}})
  expect(calls[2].path).toBe('/weight-balance/discovery/jobs?limit=2&offset=0&type_id='+id+'&plan_sha256='+sha)
  expect(calls[3].path).toBe('/weight-balance/discovery/jobs/'+job)
  expect(JSON.stringify(calls)).not.toContain('Authorization')
 })
 it('rejects unknown evidence/URLs/budgets, unsafe IDs and unbounded values before transport',()=>{
  let calls=0;const client=new WeightBalanceCatalogClient(async()=>{calls++;return {}})
  const valid={type_id:id,expected_revision:1}
  for(const input of [null,[],{}, {...valid,maximum:true},{...valid,maximum:0},{...valid,maximum:6},{...valid,maximum:null},
   {...valid,expected_revision:true},{...valid,variant:null},{...valid,variant:'\nunsafe'},{...valid,variant:'x'.repeat(81)},
   {...valid,urls:[]},{...valid,limits:{}},{...valid,metadata:{}}]){
    expect(()=>client.discoveryPlan(input as any)).toThrow()
  }
  expect(()=>client.createDiscoveryJob(valid as any)).toThrow()
  expect(()=>client.createDiscoveryJob({...valid,expected_plan_sha256:'BAD'})).toThrow()
  for(const value of [{limit:true},{limit:21},{offset:-1},{offset:null},{provider:'owned'},{plan_sha256:'bad'}])
    expect(()=>client.discoveryJobs(value as any)).toThrow()
  expect(()=>client.discoveryJob(id)).toThrow();expect(calls).toBe(0)
 })
 it('never retries preview, queue or explicit job reads after transport failure',async()=>{
  let calls=0;const failure=new Error('Owned503')
  const client=new WeightBalanceCatalogClient(async()=>{calls++;throw failure})
  await expect(client.discoveryPlan({type_id:id,expected_revision:1})).rejects.toBe(failure)
  await expect(client.createDiscoveryJob({type_id:id,expected_revision:1,expected_plan_sha256:sha})).rejects.toBe(failure)
  await expect(client.discoveryJob(job)).rejects.toBe(failure)
  expect(calls).toBe(3)
 })
})
