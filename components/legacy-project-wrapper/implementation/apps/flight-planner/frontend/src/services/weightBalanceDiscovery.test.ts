import {afterEach,describe,expect,it,vi} from 'vitest'
import fixtures from '../components/__fixtures__/weightBalanceDiscovery.js'
import {isDiscoveryPlan,isDiscoveryJob,isDiscoveryJobPage} from './weightBalanceReports'
import {catalogSession} from './weightBalanceCatalog'
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}})
afterEach(()=>vi.unstubAllGlobals())
describe('maintained discovery transport and complete owned API fixtures',()=>{
 it('admits real preview, queued/completed jobs and pages from the owned router/worker',()=>{
  expect(isDiscoveryPlan(fixtures.plan)).toBe(true)
  expect(isDiscoveryJob(fixtures.queued)).toBe(true);expect(isDiscoveryJob(fixtures.completed)).toBe(true)
  expect(isDiscoveryJobPage(fixtures.page)).toBe(true)
 })
 it('refuses missing nested schema fields, invalid UTC dates, numeric promotion or mismatched identity',()=>{
  const bad=structuredClone(fixtures.completed);Reflect.deleteProperty(bad.result!,'coverage')
  expect(isDiscoveryJob(bad)).toBe(false)
  expect(isDiscoveryJob({...fixtures.completed,created_at:'2026-02-30T00:00:00+00:00'})).toBe(false)
  const promoted=structuredClone(fixtures.completed);promoted.result!.numeric_records_created=1
  expect(isDiscoveryJob(promoted)).toBe(false)
  const plan=structuredClone(fixtures.plan);plan.type.id='wb_'+'f'.repeat(32);expect(isDiscoveryPlan(plan)).toBe(false)
  expect(isDiscoveryJob({...fixtures.queued,has_result:true})).toBe(false)
 })
 it('uses read semantics for preview and known prequeue unavailability while preserving uncertain queue writes',async()=>{
  const fetcher=vi.fn(async()=>json({}));vi.stubGlobal('fetch',fetcher)
  const session=catalogSession('owned-discovery-memory-key')
  await expect(session.client.discoveryPlan(fixtures.plan.input)).rejects.toMatchObject({unconfirmed:false})
  await expect(session.client.createDiscoveryJob({...fixtures.plan.input,expected_plan_sha256:fixtures.plan.plan_sha256})).rejects.toMatchObject({unconfirmed:true})
  fetcher.mockResolvedValue(json({detail:{code:'discovery-unavailable',message:'Owned unavailable'}},503))
  await expect(session.client.createDiscoveryJob({...fixtures.plan.input,expected_plan_sha256:fixtures.plan.plan_sha256})).rejects.toMatchObject({unconfirmed:false})
  expect(fetcher).toHaveBeenCalledTimes(3);session.close()
 })
 it('refuses jobs from another submitted plan or type during uncertainty readback',async()=>{
  const fetcher=vi.fn(async()=>json(fixtures.page));vi.stubGlobal('fetch',fetcher)
  const session=catalogSession('owned-discovery-memory-key')
  await expect(session.client.discoveryJobs({type_id:fixtures.plan.type.id,plan_sha256:fixtures.plan.plan_sha256})).resolves.toEqual(fixtures.page)
  await expect(session.client.discoveryJobs({type_id:'wb_'+'f'.repeat(32)})).rejects.toMatchObject({unconfirmed:false})
  await expect(session.client.discoveryJobs({plan_sha256:'f'.repeat(64)})).rejects.toMatchObject({unconfirmed:false})
  const overflow={...fixtures.page,next_offset:0}
  fetcher.mockResolvedValueOnce(json(overflow))
  await expect(session.client.discoveryJobs({offset:0})).rejects.toMatchObject({unconfirmed:false})
  expect(fetcher).toHaveBeenCalledTimes(4);session.close()
 })
 it('admits bounded authenticated complete replies and refuses a valid-shaped wrong request echo',async()=>{
  const fetcher=vi.fn(async(input:string)=>json(input.endsWith('/plan')?fixtures.plan:fixtures.queued))
  vi.stubGlobal('fetch',fetcher);const session=catalogSession('owned-discovery-memory-key')
  await expect(session.client.discoveryPlan(fixtures.plan.input)).resolves.toEqual(fixtures.plan)
  await expect(session.client.createDiscoveryJob({...fixtures.plan.input,expected_plan_sha256:fixtures.plan.plan_sha256})).resolves.toEqual(fixtures.queued)
  await expect(session.client.discoveryPlan({...fixtures.plan.input,maximum:1})).rejects.toMatchObject({unconfirmed:false})
  expect(fetcher).toHaveBeenCalledTimes(3);session.close()
 })
})
