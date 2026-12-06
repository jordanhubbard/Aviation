import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import schemas from '../../../../../packages/shared-sdk/conformance/weight-balance-records.json'
import WeightBalancePage from './WeightBalancePage'
import calculationFixtures from '../components/__fixtures__/weightBalanceReports.js'
import { catalogSession } from '../services/weightBalanceCatalog'

const id='wb_'+'a'.repeat(32)
const record=(name='Stored type',revision=1)=>({id,kind:'type',revision,catalog_revision:revision,
  created_at:'2026-01-01T00:00:00+00:00',updated_at:'2026-01-01T00:00:00+00:00',data:{icao:'Z801',name,state:'draft',source_ids:[]}})
const json=(value:unknown,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}})
const schemaReply={schema_version:'aviation/wb-records@1',schemas:schemas.schemas,units:{},maximum_seats:8,occupants_include_crew:true,fuel_rate_basis:'total-aircraft-US-gallons-per-hour'}
let fetcher:ReturnType<typeof vi.fn>
beforeEach(()=>{
  fetcher=vi.fn(async(input:string)=>input.endsWith('/schemas')?json(schemaReply):json({items:[],next_offset:null,catalog_revision:0}))
  vi.stubGlobal('fetch',fetcher)
})
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
function mount(){return render(<MemoryRouter><WeightBalancePage/></MemoryRouter>)}
async function connect(){fireEvent.change(screen.getByLabelText('Library access key'),{target:{value:'owned-synthetic-key-for-component-780'}});fireEvent.click(screen.getByRole('button',{name:'Connect',exact:true}));await screen.findByText('Connected to your private aircraft library.');fireEvent.click(screen.getByRole('button',{name:'Manage W&B data',exact:true}))}
function field(container:HTMLElement,path:string){return container.querySelector<HTMLInputElement>(`.wb-editor .wb-form-body [data-wb-path="${path}"] input`)!}

describe('maintained weight and balance record workspace',()=>{
  it('does not acquire catalog data before an explicit private connection and retains kind drafts',async()=>{
    const {container}=mount();expect(fetcher).not.toHaveBeenCalled()
    await connect();expect(fetcher).toHaveBeenCalledTimes(2)
    fireEvent.change(field(container,'icao'),{target:{value:'Z801'}})
    fireEvent.change(field(container,'name'),{target:{value:'Owned unsaved aircraft'}})
    fireEvent.change(screen.getByLabelText('Record collection'),{target:{value:'mission'}})
    await screen.findByRole('heading',{name:'New mission'})
    expect(field(container,'occupants')).toBeInTheDocument()
    expect(screen.getByText('Total occupants (pilot and crew included)')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Record collection'),{target:{value:'type'}})
    await screen.findByRole('heading',{name:'New aircraft type'})
    expect(field(container,'name').value).toBe('Owned unsaved aircraft')
    expect(localStorage.getItem('owned-synthetic-key-for-component-780')).toBeNull()
    expect(container.querySelector('[data-aviation-private="true"]')).toBeInTheDocument()
  })

  it('retains inputs and field errors after a validation refusal without retrying',async()=>{
    fetcher.mockImplementation(async(input:string,options:RequestInit={})=>{
      if(input.endsWith('/schemas'))return json(schemaReply)
      if(options.method==='POST')return json({detail:[{loc:['body','type','data','icao'],msg:'Owned invalid ICAO',type:'value_error'}],truncated:false},422)
      return json({items:[],next_offset:null,catalog_revision:0})
    })
    const {container}=mount();await connect()
    fireEvent.change(field(container,'icao'),{target:{value:'bad'}})
    fireEvent.change(field(container,'name'),{target:{value:'Preserve this draft'}})
    fireEvent.click(screen.getByRole('button',{name:'Save record'}))
    await screen.findByText('Record not saved')
    expect(field(container,'name').value).toBe('Preserve this draft')
    expect(field(container,'icao')).toHaveAttribute('aria-invalid','true')
    expect(fetcher.mock.calls.filter(([,options])=>options?.method==='POST')).toHaveLength(1)
  })

  it('reads a conflicted stored version without replacing the draft',async()=>{
    let reads=0
    fetcher.mockImplementation(async(input:string,options:RequestInit={})=>{
      if(input.endsWith('/schemas'))return json(schemaReply)
      if(input.includes('?'))return json({items:[record()],next_offset:null,catalog_revision:1})
      if(options.method==='PUT')return json({detail:{code:'record-conflict',message:'Owned revision conflict'}},409)
      return json(record(++reads>1?'Other editor change':'Stored type',reads>1?2:1))
    })
    const {container}=mount();await connect()
    fireEvent.click(await screen.findByRole('button',{name:/Stored type.*revision 1/}))
    await screen.findByRole('heading',{name:'Edit aircraft type'})
    fireEvent.change(field(container,'name'),{target:{value:'My private draft'}})
    fireEvent.click(screen.getByRole('button',{name:'Save record'}));await screen.findByText('Owned revision conflict')
    fireEvent.click(screen.getByRole('button',{name:'Read stored version'}));await screen.findByText(/Stored revision 2 is available/)
    expect(field(container,'name').value).toBe('My private draft')
    fireEvent.click(screen.getByRole('button',{name:'Keep draft with this revision'}))
    expect(field(container,'name').value).toBe('My private draft')
    expect(screen.getByText(/Draft kept against the stored revision/)).toBeInTheDocument()
  })

  it('requires readback before an explicit retry after an unconfirmed create',async()=>{
    let persisted=false
    fetcher.mockImplementation(async(input:string,options:RequestInit={})=>{
      if(input.endsWith('/schemas'))return json(schemaReply)
      if(options.method==='POST'){persisted=true;return json({detail:{code:'write-unconfirmed',message:'Owned uncertain commit'}},503)}
      return json({items:persisted?[record('Maybe saved')]:[],next_offset:null,catalog_revision:persisted?1:0})
    })
    const {container}=mount();await connect()
    fireEvent.change(field(container,'icao'),{target:{value:'Z801'}})
    fireEvent.change(field(container,'name'),{target:{value:'Maybe saved'}})
    fireEvent.click(screen.getByRole('button',{name:'Save record'}));await screen.findByText('Change unconfirmed')
    expect(screen.getByRole('button',{name:'Save after reviewing catalog'})).toBeDisabled()
    expect(field(container,'name').value).toBe('Maybe saved')
    fireEvent.click(screen.getByRole('button',{name:'Refresh catalog before retry'}))
    await waitFor(()=>expect(screen.getByRole('button',{name:'Save after reviewing catalog'})).not.toBeDisabled())
    expect(fetcher.mock.calls.filter(([,options])=>options?.method==='POST')).toHaveLength(1)
  })
})

describe('bounded private catalog response admission',()=>{
  it('classifies malformed successful write replies as unconfirmed',async()=>{
    fetcher.mockResolvedValue(json({},201))
    const session=catalogSession('synthetic')
    await expect(session.client.create('type',{icao:'Z801'})).rejects.toMatchObject({unconfirmed:true})
    expect(fetcher).toHaveBeenCalledTimes(1);session.close()
  })
  it('refuses nonfinite data rather than displaying it as a stored result',async()=>{
    fetcher.mockResolvedValue(new Response('{"id":"'+id+'","kind":"type","revision":1,"catalog_revision":1,"data":{"fuel_burn_gph":1e999}}',{headers:{'content-type':'application/json'}}))
    const session=catalogSession('synthetic')
    await expect(session.client.get(id)).rejects.toMatchObject({unconfirmed:false});session.close()
  })
})

it('refuses incomplete or nonplanning fuel replies without retrying a read',async()=>{
  const base={schema_version:'aviation/wb-mission-fuel@1',planning_only:true,status:'calculated',catalog_revision:1,
    mission:{id,kind:'mission',revision:1},context:[],selected_rate:null,reserve_rate:null,missing:[],warnings:[],unused_fields:[],
    fuel:{rampGallons:20,takeoffGallons:20,landingGallons:10,totalBurnGallons:10,taxiGallons:0,climbGallons:null,cruiseGallons:null,reserveGallons:null}}
  for(const value of [{...base,planning_only:false},{...base,fuel:null},{...base,fuel:{rampGallons:20}}]){
    fetcher.mockReset();fetcher.mockResolvedValue(json(value));const session=catalogSession('owned-synthetic-fuel-key')
    await expect(session.client.missionFuel(id,1)).rejects.toMatchObject({unconfirmed:false})
    expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][1].method).toBe('GET');session.close()
  }
})

it('treats a malformed successful review response as unconfirmed without resubmission',async()=>{
  fetcher.mockResolvedValue(json(record()));const session=catalogSession('owned-synthetic-review-key')
  await expect(session.client.review(id,{expected_revision:1,expected_subject_sha256:'0'.repeat(64),expected_references:[],reviewer:'Owned synthetic',method:'operator-entry',note:'Synthetic only',attest_values_reviewed:true})).rejects.toMatchObject({unconfirmed:true})
  expect(fetcher).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][1].method).toBe('POST');session.close()
})


it('retains exactly one calculator and fuel preview across mission revisions',async()=>{
  let row=structuredClone(calculationFixtures.record)
  fetcher.mockImplementation(async(input:string)=>{
    if(input.endsWith('/schemas'))return json(schemaReply)
    if(input.includes('?'))return json({items:input.includes('kind=mission')?[row]:[],next_offset:null,catalog_revision:row.revision})
    return json(row)
  })
  mount();await connect()
  fireEvent.change(screen.getByLabelText('Record collection'),{target:{value:'mission'}})
  fireEvent.click(await screen.findByRole('button',{name:/Owned calculator load.*revision 1/}))
  await screen.findByRole('heading',{name:'Edit mission'})
  for(let revision=2;revision<=4;revision++){
    row={...row,revision}
    fireEvent.click(screen.getByRole('button',{name:'Read stored version',exact:true}))
    await screen.findByText('Stored revision '+revision+' is available. Your draft is still shown.')
    fireEvent.click(screen.getByRole('button',{name:'Use stored version',exact:true}))
    expect(screen.getAllByRole('region',{name:'Saved load calculator'})).toHaveLength(1)
    expect(screen.getAllByRole('button',{name:'Calculate saved context'})).toHaveLength(1)
    expect(screen.getAllByRole('button',{name:'Preview fuel',exact:true})).toHaveLength(1)
  }
})
