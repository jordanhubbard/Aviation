import {afterEach,describe,expect,it,vi} from 'vitest'
import fixture from '../components/__fixtures__/weightBalanceCandidates.js'
import {isCandidatePreview} from './weightBalanceReports'
import {catalogSession} from './weightBalanceCatalog'
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}})
afterEach(()=>vi.unstubAllGlobals())
describe('complete maintained numeric candidate transport',()=>{
 it('admits complete real router candidate, empty and indeterminate fixtures',()=>{
  for(const value of Object.values(fixture))expect(isCandidatePreview(value)).toBe(true)
 })
 it('refuses missing nested evidence, altered exact ratios, wrong page binding and promoted facts',()=>{
  const missing=structuredClone(fixture.complete);Reflect.deleteProperty(missing.facts[0],'context')
  expect(isCandidatePreview(missing)).toBe(false)
  const wrong=structuredClone(fixture.complete);wrong.facts[0].canonical.numerator='9999'
  expect(isCandidatePreview(wrong)).toBe(false)
  const promoted=structuredClone(fixture.complete);promoted.numeric_records_created=1
  expect(isCandidatePreview(promoted)).toBe(false)
  const page=structuredClone(fixture.complete);page.facts[0].page=99
  expect(isCandidatePreview(page)).toBe(false)
 })
 it('keeps malformed, refused and failed previews read-only without retry',async()=>{
  const fetcher=vi.fn(async()=>json({}));vi.stubGlobal('fetch',fetcher)
  const session=catalogSession('owned-numeric-preview-memory-key')
  await expect(session.client.sourceCandidates(fixture.complete.request)).rejects.toMatchObject({unconfirmed:false})
  fetcher.mockResolvedValueOnce(json({detail:{code:'catalog-unavailable',message:'Owned numeric unavailable'}},503))
  await expect(session.client.sourceCandidates(fixture.complete.request)).rejects.toMatchObject({unconfirmed:false,status:503})
  expect(fetcher).toHaveBeenCalledTimes(2);session.close()
 })
 it('accepts complete request echoes and refuses another valid-shaped source/page selection',async()=>{
  const fetcher=vi.fn(async()=>json(fixture.complete));vi.stubGlobal('fetch',fetcher)
  const session=catalogSession('owned-numeric-preview-memory-key')
  await expect(session.client.sourceCandidates(fixture.complete.request)).resolves.toEqual(fixture.complete)
  await expect(session.client.sourceCandidates({...fixture.complete.request,pages:[1]})).rejects.toMatchObject({unconfirmed:false})
  await expect(session.client.sourceCandidates({...fixture.complete.request,expected_index_identity:'f'.repeat(64)})).rejects.toMatchObject({unconfirmed:false})
  expect(fetcher).toHaveBeenCalledTimes(3);session.close()
 })
})
