import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import WeightBalanceDiscovery from './WeightBalanceDiscovery'
import fixtures from './__fixtures__/weightBalanceDiscovery.js'
import { CatalogRequestError } from '../services/weightBalanceCatalog'
afterEach(cleanup)
const clone=<T,>(v:T):T=>structuredClone(v)
const type={id:fixtures.plan.type.id,kind:'type',revision:1,created_at:fixtures.queued.created_at,updated_at:fixtures.queued.updated_at,
 data:{icao:fixtures.plan.type.icao,name:fixtures.plan.type.name},catalog_revision:1}
function mount(){
 const transport=vi.fn(async(path:string,options:RequestInit)=>{
  if(path.startsWith('/weight-balance/records?'))return {items:[clone(type)],next_offset:null,catalog_revision:1}
  if(path==='/weight-balance/records/'+type.id)return {...clone(type),revision:2}
  if(path.endsWith('/discovery/plan'))return clone(fixtures.plan)
  if(path.endsWith('/discovery/jobs')&&options.method==='POST')return clone(fixtures.queued)
  if(path.includes('/discovery/jobs?'))return clone(fixtures.page)
  if(path.endsWith('/'+fixtures.queued.id))return clone(fixtures.completed)
  throw new Error('Unexpected request '+path)
 })
 const client=new WeightBalanceCatalogClient(transport),onManage=vi.fn()
 const view=render(<MemoryRouter><WeightBalanceDiscovery client={client} onManage={onManage}/></MemoryRouter>)
 return {transport,client,onManage,...view}
}
function click(name:string){fireEvent.click(screen.getByRole('button',{name,exact:true}))}
function fill(name:string,value:string){fireEvent.change(screen.getByLabelText(name,{exact:true}),{target:{value}})}
async function select(){
 click('Find source aircraft')
 await screen.findByRole('button',{name:/Owned discovery aircraft.*Aircraft type/})
 fireEvent.click(screen.getByRole('button',{name:/Owned discovery aircraft.*Aircraft type/}))
}
async function preview(){await select();click('Preview source search');await screen.findByRole('region',{name:'Source search preview'})}
describe('maintained explicit source-discovery workspace',()=>{
 it('does not fetch on mount or typing; uses bounded explicit lookup and preview',async()=>{
  const {transport,onManage}=mount();expect(transport).not.toHaveBeenCalled()
  fill('Find source aircraft by ICAO or name','Z8DJ');expect(transport).not.toHaveBeenCalled()
  await preview()
  expect(transport).toHaveBeenCalledTimes(2)
  expect(transport.mock.calls[0][0]).toContain('limit=20&offset=0&q=Z8DJ')
  expect(JSON.parse(transport.mock.calls[1][1].body as string)).toEqual(fixtures.plan.input)
  for(const query of fixtures.plan.source_plan.queries)expect(screen.getByText(query)).toBeVisible()
  expect(screen.getByText(/24 requests · 6 per host/)).toBeVisible()
  expect(screen.getByRole('button',{name:'Queue this source search'})).toBeEnabled()
  click('Manage loading data');expect(onManage).toHaveBeenCalledOnce();expect(transport).toHaveBeenCalledTimes(2)
 })
 it('invalidates the preview when variant/maximum changes and refuses invalid maximum locally',async()=>{
  const {transport}=mount();await preview()
  fill('Variant or model detail (optional)','A model');expect(screen.queryByRole('region',{name:'Source search preview'})).not.toBeInTheDocument()
  fill('Maximum originals to retain','0');click('Preview source search');await screen.findByRole('alert')
  expect(transport).toHaveBeenCalledTimes(2);expect(screen.getByText('Choose 1 to 5 originals.')).toBeVisible()
 })
 it('renders an unconfigured provider without enabling submission',async()=>{
  const {transport}=mount();await select()
  transport.mockResolvedValueOnce({...clone(fixtures.plan),provider:{configured:false,provider:null,status:'unconfigured'}})
  click('Preview source search');await screen.findByText(/Search provider: unconfigured/)
  expect(screen.getByRole('button',{name:'Queue this source search'})).toBeDisabled()
  expect(transport).toHaveBeenCalledTimes(2)
 })
 it('submits exactly the displayed plan once and only refreshes a job on request',async()=>{
  const {transport}=mount();await preview();click('Queue this source search')
  await screen.findByRole('heading',{name:'queued source search'})
  expect(JSON.parse(transport.mock.calls[2][1].body as string)).toEqual({...fixtures.plan.input,expected_plan_sha256:fixtures.plan.plan_sha256})
  expect(screen.getByRole('button',{name:'Queue this source search'})).toBeDisabled()
  click('Queue this source search');expect(transport).toHaveBeenCalledTimes(3)
  click('Refresh source job');await screen.findByRole('heading',{name:'completed source search'})
  expect(screen.getByText(/Numeric W&B records created: 0/)).toBeVisible()
  expect(screen.getByText('native indexed · partial')).toBeVisible()
  expect(screen.getAllByText(fixtures.completed.result!.indexing[0].document_id,{exact:true})[0]).toBeVisible()
  expect(transport).toHaveBeenCalledTimes(4)
  click('Prepare another source search')
  expect(screen.queryByRole('region',{name:'Source search preview'})).not.toBeInTheDocument()
  expect(transport).toHaveBeenCalledTimes(4)
 })
 it('holds an uncertain submission through a failed readback, then requires a separate new-search action',async()=>{
  const {transport}=mount();await preview()
  transport.mockRejectedValueOnce(new CatalogRequestError('Owned postcommit uncertainty',503,true))
  click('Queue this source search');await screen.findByRole('region',{name:'Unconfirmed source search'})
  expect(screen.getByLabelText('Variant or model detail (optional)')).toBeDisabled()
  expect(screen.getByRole('button',{name:'Queue this source search'})).toBeDisabled()
  expect(transport).toHaveBeenCalledTimes(3)
  transport.mockRejectedValueOnce(new CatalogRequestError('Owned read unavailable',503,false))
  click('Read jobs for submitted plan');await screen.findByText('Owned read unavailable')
  expect(screen.queryByRole('button',{name:'I reviewed stored jobs; prepare another search'})).not.toBeInTheDocument()
  transport.mockResolvedValueOnce({scope:'weight-balance-discovery-jobs',items:[],next_offset:null})
  click('Read jobs for submitted plan');await screen.findByRole('region',{name:'Stored discovery jobs'})
  const path=transport.mock.calls[4][0];expect(path).toContain('plan_sha256='+fixtures.plan.plan_sha256);expect(path).toContain('type_id='+type.id)
  expect(screen.getByText(/No matching jobs on this bounded page/)).toBeVisible()
  expect(screen.getByRole('button',{name:'Queue this source search'})).toBeDisabled()
  click('I reviewed stored jobs; prepare another search')
  expect(screen.queryByRole('region',{name:'Source search preview'})).not.toBeInTheDocument()
  expect(screen.getByLabelText('Variant or model detail (optional)')).toBeEnabled()
  expect(transport).toHaveBeenCalledTimes(5)
 })
 it('preserves the draft after known unavailability and clears a conflicting preview for explicit type reload',async()=>{
  const {transport}=mount();await preview()
  transport.mockRejectedValueOnce(new CatalogRequestError('Owned provider unavailable',503,false))
  click('Queue this source search');await screen.findByText('Owned provider unavailable')
  expect(screen.queryByRole('region',{name:'Unconfirmed source search'})).not.toBeInTheDocument()
  expect(screen.getByLabelText('Maximum originals to retain')).toHaveValue(5)
  transport.mockRejectedValueOnce(new CatalogRequestError('Owned stale plan',409,false))
  click('Queue this source search');await screen.findByText('Owned stale plan')
  expect(screen.queryByRole('region',{name:'Source search preview'})).not.toBeInTheDocument()
  click('Reload selected type');await screen.findByText(/Selected type: .*revision 2/)
  expect(transport).toHaveBeenCalledTimes(5)
 })
 it('reads history and paginates only when clicked, and exposes failed job details',async()=>{
  const {transport}=mount();await select()
  const summary={...clone(fixtures.queued)};delete (summary as Partial<typeof summary>).result
  transport.mockResolvedValueOnce({scope:'weight-balance-discovery-jobs',items:[summary],next_offset:10})
  click('Read stored discovery jobs');await screen.findByRole('region',{name:'Stored discovery jobs'})
  expect(transport).toHaveBeenCalledTimes(2)
  transport.mockResolvedValueOnce({scope:'weight-balance-discovery-jobs',items:[],next_offset:null})
  click('More discovery jobs');await waitFor(()=>expect(screen.queryByRole('button',{name:'More discovery jobs'})).not.toBeInTheDocument())
  expect(transport.mock.calls[2][0]).toContain('offset=10')
  transport.mockResolvedValueOnce({...clone(fixtures.queued),state:'failed',error:'Owned interrupted acquisition; inspect originals'})
  fireEvent.click(within(screen.getByRole('region',{name:'Stored discovery jobs'})).getByRole('button'))
  await screen.findByRole('heading',{name:'failed source search'})
  expect(screen.getByText('Owned interrupted acquisition; inspect originals')).toBeVisible()
  expect(within(screen.getByRole('region',{name:'Stored discovery jobs'})).getByRole('button')).toHaveTextContent('failed')
  expect(transport).toHaveBeenCalledTimes(4)
 })
 it('reads further type pages with the applied query and ignores a reply after unmount',async()=>{
  const {transport,unmount}=mount()
  transport.mockResolvedValueOnce({items:[type],next_offset:20,catalog_revision:1})
  fill('Find source aircraft by ICAO or name','Z8DJ');click('Find source aircraft')
  await screen.findByRole('button',{name:'More source aircraft'})
  let finish!:(value:unknown)=>void
  transport.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve}))
  click('More source aircraft');expect(transport.mock.calls[1][0]).toContain('offset=20&q=Z8DJ')
  unmount();finish({items:[],next_offset:null,catalog_revision:1})
  expect(transport).toHaveBeenCalledTimes(2)
 })
})
