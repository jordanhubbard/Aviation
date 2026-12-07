import {afterEach,describe,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,within} from '@testing-library/react'
import {WeightBalanceCatalogClient} from '@aviation/shared-sdk/aviation/aircraft-library'
import type {WBCandidatePreview} from '@aviation/shared-sdk/aviation/aircraft-library'
import WeightBalanceSourceReview from './WeightBalanceSourceReview'
import fixture from './__fixtures__/weightBalanceCandidates.js'
import {sourceDraft} from '../services/weightBalanceImport'
import {CatalogRequestError} from '../services/weightBalanceCatalog'
const p=fixture.complete as WBCandidatePreview
const meta={revision:1,catalog_revision:1,created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z'}
const source={...meta,id:'wb_'+'a'.repeat(32),kind:'source',data:sourceDraft(p,p.facts[0]).data,review_status:'none'}
const config={...meta,id:'wb_'+'b'.repeat(32),kind:'configuration',data:{type_id:p.request.type_id,name:'Owned mapping configuration',source_ids:[],notes:''}}
afterEach(cleanup)
function mount(){
 const transport=vi.fn(async(path:string,options:RequestInit)=>{
  if(path.endsWith('/sources/candidates'))return structuredClone(fixture.complete)
  if(path.startsWith('/weight-balance/records?')){
   const kind=new URLSearchParams(path.split('?')[1]).get('kind')
   return {items:[kind==='source'?source:config],next_offset:null,catalog_revision:1}
  }
  if(path.endsWith('/'+source.id))return structuredClone(source)
  if(path.endsWith('/'+config.id))return structuredClone(config)
  if(path.endsWith('/'+p.request.type_id))return {...meta,id:p.request.type_id,kind:'type',data:{icao:p.type!.icao}}
  throw new Error('Unexpected record mutation or request '+path+' '+options.method)
 })
 const client=new WeightBalanceCatalogClient(transport),onPrepare=vi.fn()
 const view=render(<WeightBalanceSourceReview client={client} input={p.request} onPrepare={onPrepare}/>)
 return {...view,transport,onPrepare}
}
const click=(name:string)=>fireEvent.click(screen.getByRole('button',{name,exact:true}))
async function preview(){click('Preview numeric quantities');await screen.findByRole('heading',{name:'Quantity 1: 1,000 lb'})}
async function pickSource(){
 click('Find saved source associations')
 const picker=screen.getByRole('region',{name:'Saved source associations'})
 const row=await within(picker).findByRole('button',{name:/Owned numeric source.*Revision/})
 fireEvent.click(row);await screen.findByText(/Selected source:/)
}
async function pickConfig(){
 click('Find aircraft configurations')
 const picker=screen.getByRole('region',{name:'Aircraft configurations'})
 fireEvent.click(await within(picker).findByRole('button',{name:/Owned mapping configuration.*Revision/}))
 await screen.findByText(/Selected configuration:/)
}
describe('maintained numeric source review',()=>{
 it('does no mount/typing requests and shows complete quoted evidence only after explicit preview',async()=>{
  const {transport}=mount();expect(transport).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Source pages (optional, comma-separated)'),{target:{value:'1'}})
  expect(transport).not.toHaveBeenCalled();await preview()
  expect(screen.getByText(p.facts[0].quote)).toBeVisible()
  expect(screen.getByText(/Source literal: 453.59237 kg/)).toBeVisible()
  expect(screen.getByRole('button',{name:'Prepare numeric candidate draft'})).toBeDisabled()
  expect(transport).toHaveBeenCalledTimes(1)
 })
 it('rechecks pinned evidence and prepares an unsaved source candidate without mutation',async()=>{
  const {transport,onPrepare}=mount();await preview();click('Prepare source record draft')
  await screen.findByText(/Separate source draft prepared/)
  expect(onPrepare).toHaveBeenCalledOnce()
  expect(onPrepare.mock.calls[0][0]).toMatchObject({kind:'source',data:{state:'candidate',review:null,document_id:p.document.id,page:1}})
  expect(transport).toHaveBeenCalledTimes(2)
  expect(transport.mock.calls.every(([path])=>path.endsWith('/sources/candidates'))).toBe(true)
 })
 it('requires explicit source/configuration selection and field mapping before preparing a candidate observation',async()=>{
  const {transport,onPrepare}=mount();await preview();await pickSource();await pickConfig()
  fireEvent.change(screen.getByLabelText('Map quantity 1 to'),{target:{value:'empty_weight_lb'}})
  fireEvent.change(screen.getByLabelText('Map quantity 2 to'),{target:{value:'empty_position.arm_in'}})
  click('Prepare numeric candidate draft');await screen.findByText(/Separate numeric candidate draft prepared/)
  expect(onPrepare).toHaveBeenCalledOnce()
  const draft=onPrepare.mock.calls[0][0]
  expect(draft.data).toMatchObject({source_id:source.id,configuration_id:config.id,configuration_revision:1,empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:-1},sample_class:'candidate',review:null})
  expect(draft.data).not.toHaveProperty('independent_sample_id')
  expect(transport.mock.calls.some(([path,options])=>path.includes('/records')&&options.method!=='GET')).toBe(false)
 })
 it('refuses changed previews and read failures without a draft or retry',async()=>{
  const {transport,onPrepare}=mount();await preview()
  transport.mockResolvedValueOnce({...structuredClone(fixture.complete),fingerprint:'f'.repeat(64)})
  click('Prepare source record draft');await screen.findByText(/source preview changed/)
  expect(onPrepare).not.toHaveBeenCalled();expect(transport).toHaveBeenCalledTimes(2)
  transport.mockRejectedValueOnce(new CatalogRequestError('Owned source unavailable',503,false))
  click('Prepare source record draft');await screen.findByText('Owned source unavailable')
  expect(transport).toHaveBeenCalledTimes(3);expect(onPrepare).not.toHaveBeenCalled()
 })
 it('requires a selected existing configuration and resets fuel assertions when its mapping changes',async()=>{
  const {onPrepare}=mount();await preview();await pickSource()
  fireEvent.change(screen.getByLabelText('Numeric destination'),{target:{value:'configuration'}})
  fireEvent.change(screen.getByLabelText('Imported record name'),{target:{value:'Previous new-config name'}})
  fireEvent.click(screen.getByRole('checkbox',{name:'Create a new configuration draft'}))
  click('Prepare numeric candidate draft');await screen.findByText('Choose the existing configuration before preparing its correction.')
  expect(onPrepare).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Map quantity 4 to'),{target:{value:'fuel_burn_gph'}})
  const assertion=screen.getByRole('checkbox',{name:'Rate is total aircraft consumption across all engines.'})
  fireEvent.click(assertion);expect(assertion).toBeChecked()
  fireEvent.change(screen.getByLabelText('Map quantity 4 to'),{target:{value:''}})
  fireEvent.change(screen.getByLabelText('Map quantity 4 to'),{target:{value:'fuel_burn_gph'}})
  expect(screen.getByRole('checkbox',{name:'Rate is total aircraft consumption across all engines.'})).not.toBeChecked()
 })
 it('ignores a source preview that finishes after unmount without fetching or preparing anything else',async()=>{
  const {transport,onPrepare,unmount}=mount()
  let resolve!:(value:unknown)=>void
  transport.mockImplementationOnce(()=>new Promise(done=>{resolve=done}))
  click('Preview numeric quantities');unmount();resolve(structuredClone(fixture.complete))
  expect(transport).toHaveBeenCalledTimes(1);expect(onPrepare).not.toHaveBeenCalled()
 })
 it('invalidates mappings on page edits and rejects malformed page input before any request',async()=>{
  const {transport}=mount();await preview()
  fireEvent.change(screen.getByLabelText('Map quantity 1 to'),{target:{value:'empty_weight_lb'}})
  fireEvent.change(screen.getByLabelText('Source pages (optional, comma-separated)'),{target:{value:'1,1'}})
  expect(screen.queryByLabelText('Map quantity 1 to')).not.toBeInTheDocument()
  click('Preview numeric quantities');await screen.findByText(/Choose 1 to 10 unique page numbers/)
  expect(transport).toHaveBeenCalledTimes(1)
 })
})
