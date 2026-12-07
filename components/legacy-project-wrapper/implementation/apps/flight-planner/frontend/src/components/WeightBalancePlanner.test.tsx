import { cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react'
import { afterEach,describe,expect,it,vi } from 'vitest'
import { WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import type { WBCurrentRecord } from '@aviation/shared-sdk/aviation/aircraft-library'
import WeightBalancePlanner from './WeightBalancePlanner'
import fixtures from './__fixtures__/weightBalanceReports.js'
import { CatalogRequestError } from '../services/weightBalanceCatalog'
import { newPlanningDraft,planningMission,planningDraftFromRecord } from '../services/weightBalancePlanning'
const clone=<T,>(v:T):T=>structuredClone(v)
const saved=clone(fixtures.plannerRecord as WBCurrentRecord<'mission'>)
// Model a record created by this short editor; the generated API fixture has an unspecified phase.
saved.data=planningMission({...newPlanningDraft(),name:saved.data.name,occupants:'2',baggage:'20',gallons:'20'},saved.data)
afterEach(cleanup)
function fill(label:string,value:string){fireEvent.change(screen.getByLabelText(label,{exact:true}),{target:{value}})}
function load(){fill('Load name','Owned planner load');fill('Total occupants — pilot and crew included','2');fill('Total baggage (lb)','20');fill('Fuel to carry (US gal)','20')}
function setup(extra?:(path:string,options:RequestInit)=>unknown|Promise<unknown>){
 type RequestBody=Record<string,unknown>&{data?:Record<string,unknown>}
 const calls:{path:string;options:RequestInit;body:RequestBody|undefined}[]=[]
 const transport=vi.fn(async(path:string,options:RequestInit={})=>{
   const body:RequestBody|undefined=options.body?JSON.parse(String(options.body)):undefined;calls.push({path,options,body})
   if(extra){const result=await extra(path,options);if(result!==undefined)return result}
   if(path.endsWith('/records')&&options.method==='POST')return {...saved,data:{...saved.data,...body?.data}}
   if(path.endsWith('/search'))return fixtures.plannerSearch
   if(path.endsWith('/calculate'))return fixtures.plannerActual
   if(path.includes('kind=type'))return {items:[fixtures.plannerType],next_offset:null,catalog_revision:1}
   if(path.includes('kind=tail'))return {items:[fixtures.plannerTail],next_offset:null,catalog_revision:1}
   return saved
 })
 const manage=vi.fn()
 render(<WeightBalancePlanner client={new WeightBalanceCatalogClient(transport)} onManage={manage}/>)
 return {calls,transport,manage}
}
async function saveLoad(){fireEvent.click(screen.getByRole('button',{name:'Save load',exact:true}));await screen.findByText('Saved revision 1 · ready to assess')}

describe('planning load parsing and isolation',()=>{
 it('counts all occupants once, preserves explicit zero fuel and uses no aircraft placements',()=>{
   const d={...newPlanningDraft(),occupants:'8',average:'175',gallons:'0'}
   const m=planningMission(d)
   expect(m.occupants).toBe(8);expect(m.assumed_occupant_weight_lb).toBe(175)
   expect(m.fuel_gallons).toBe(0);expect(m.tail_id).toBeNull();expect(m.occupant_seat_ids).toEqual([])
   expect(m.planned_burn_gallons).toBeNull()
 })
 it('keeps missing GPH unknown and requires every individual weight',()=>{
   const d={...newPlanningDraft(),fuelMode:'duration' as const,duration:'2',occupants:'2',weightMode:'individual' as const,weights:['170']}
   expect(()=>planningMission(d)).toThrow('occupant 2')
   d.weights=['170','150'];const m=planningMission(d)
   expect(m.occupant_weights_lb).toEqual([170,150]);expect(m.assumed_occupant_weight_lb).toBeNull()
   expect(m.fuel_gallons).toBeNull();expect(m.fuel_burn_gph).toBeNull()
   expect(m.duration_hours).toBe(2);expect(m.reserve_rate_mode).toBe('unknown')
 })
 it('refuses blank/hex/nonfinite loads, extra occupants and trip burn beyond carried fuel',()=>{
   for(const [key,value] of [['gallons',''],['gallons','0x20'],['gallons','1e999'],['gallons','1e-999'],['occupants','9'],['occupants','1.5']]){
     expect(()=>planningMission({...newPlanningDraft(),gallons:'20',[key]:value})).toThrow()
   }
   expect(()=>planningMission({...newPlanningDraft(),gallons:'10',assessment:'mission',burn:'11'})).toThrow('exceed')
 })
 it('round-trips every stored field in its own static, trip and duration loads',()=>{
   for(const edits of [
     {},{assessment:'mission' as const,burn:'10',taxi:'2'},
     {fuelMode:'duration' as const,duration:'2',gph:'8',conditions:'Owned cruise',climb:'3',taxi:'2',reserve:'30',reservePolicy:'same-as-cruise' as const},
     {fuelMode:'duration' as const,duration:'2',reserve:'30',reservePolicy:'explicit' as const,reserveGph:'7'},
     {fuelMode:'duration' as const,duration:'2',reserve:'30'},
     {weightMode:'individual' as const,occupants:'2',weights:['170','150']},
   ]){
     const record=clone(saved);record.data=planningMission({...newPlanningDraft(),gallons:'20',...edits},record.data)
     const before=clone(record)
     expect(planningMission(planningDraftFromRecord(record),record.data)).toEqual(record.data)
     expect(record).toEqual(before)
   }
 })
 it('refuses advanced or inactive fuel values rather than silently changing them',()=>{
   const changes:Partial<typeof saved.data>[]=[
     {fuel_burn_gph:8,fuel_burn_phase:'climb'},{fuel_burn_phase:'unspecified'},
     {reserve_fuel_burn_conditions:'Owned reserve conditions'},
     {climb_fuel_gallons:2},{reserve_minutes:30,reserve_rate_mode:'explicit',reserve_fuel_burn_gph:7},
     {duration_hours:2},{reserve_rate_mode:'same-as-cruise'},{reserve_fuel_burn_gph:7},
     {fuel_burn_conditions:'  Owned cruise  '},
     {fuel_input_mode:'duration',duration_hours:2,fuel_gallons:20},
     {fuel_input_mode:'duration',duration_hours:2,fuel_gallons:null,planned_burn_gallons:3},
   ]
   for(const change of changes){
     const record=clone(saved);Object.assign(record.data,change);const before=clone(record)
     expect(()=>planningDraftFromRecord(record)).toThrow('Manage W&B data')
     expect(record).toEqual(before)
   }
 })
 it('round-trips a neutral load and refuses aircraft-specific or flight records',()=>{
   const d=planningDraftFromRecord(saved);expect(planningMission(d).occupants).toBe(saved.data.occupants)
   expect(()=>planningDraftFromRecord(fixtures.record as WBCurrentRecord)).toThrow('Manage W&B data')
   const flight=clone(saved);flight.data.calculation_mode='flight';expect(()=>planningDraftFromRecord(flight)).toThrow('Manage W&B data')
 })
})

describe('dedicated maintained planning workspace',()=>{
 it('saves explicitly, searches once and preserves unknown candidates without hidden writes',async()=>{
   const {calls}=setup();expect(calls).toHaveLength(0);load();await saveLoad()
   expect(calls).toHaveLength(1);expect(calls[0].body?.data?.tail_id).toBeNull()
   expect(screen.getByRole('button',{name:'Save load changes'})).toBeDisabled()
   fireEvent.click(screen.getByRole('button',{name:'Find matching aircraft',exact:true}))
   const candidates=await screen.findByRole('region',{name:'Aircraft candidates'})
   expect(candidates).toHaveTextContent('Unknown and incomplete candidates stay visible')
   expect(candidates).toHaveTextContent('insufficient data')
   expect(calls).toHaveLength(2);expect(calls[1].body?.mode).toBe('static-carried')
   fireEvent.click(within(candidates).getAllByRole('button',{name:'Inspect loading'})[0])
   await screen.findByRole('heading',{name:'Within supplied limits'})
   expect(calls).toHaveLength(2)
   fill('Total baggage (lb)','21')
   expect(screen.queryByRole('region',{name:'Aircraft candidates'})).toBeNull()
   expect(screen.queryByRole('region',{name:'Weight and balance result'})).toBeNull()
   expect(screen.getByRole('button',{name:'Find matching aircraft',exact:true})).toBeDisabled()
 })
 it('uses an explicit ICAO lookup and requests only that type’s configuration estimates',async()=>{
   const {calls}=setup();load();await saveLoad()
   fireEvent.click(screen.getByRole('button',{name:/^Type /}))
   fill('ICAO type or aircraft name','Z8CL');fireEvent.click(screen.getByRole('button',{name:'Find aircraft',exact:true}))
   fireEvent.click(await screen.findByRole('button',{name:/Z8CL.*Configuration-specific estimates/}))
   fireEvent.click(screen.getByRole('button',{name:'Find matching aircraft',exact:true}))
   await screen.findByRole('region',{name:'Aircraft candidates'})
   expect(calls.at(-1)?.body).toMatchObject({type_id:fixtures.plannerType.id,candidate_kinds:['configuration'],reference_policy:'empirical-only'})
 })
 it('passes a real tail identity and expected revision to a proposed-context calculation',async()=>{
   const {calls}=setup();load();await saveLoad()
   fireEvent.click(screen.getByRole('button',{name:/^Tail /}))
   fill('Tail number or aircraft name','OWN-CALC');fireEvent.click(screen.getByRole('button',{name:'Find aircraft',exact:true}))
   fireEvent.click(await screen.findByRole('button',{name:/OWN-CALC.*Specific aircraft values/}))
   fireEvent.click(screen.getByRole('button',{name:'Calculate aircraft loading'}))
   await screen.findByRole('heading',{name:'Within supplied limits'})
   expect(calls.at(-1)?.body).toMatchObject({target:{kind:'tail',id:fixtures.plannerTail.id,expected_revision:fixtures.plannerTail.revision},basis:{kind:'actual-tail'}})
 })
 it('retains inputs after an uncertain create and requires readback before an explicit retry',async()=>{
   let writes=0
   const {calls}=setup((path,options)=>{
     if(path.endsWith('/records')&&options.method==='POST'&&++writes===1)throw new CatalogRequestError('Owned uncertain create',503,true)
     if(path.includes('kind=mission'))return {items:[],next_offset:null,catalog_revision:0}
   })
   load();fireEvent.click(screen.getByRole('button',{name:'Save load',exact:true}))
   await screen.findByRole('alert');expect(screen.getByLabelText('Fuel to carry (US gal)')).toHaveValue(20)
   expect(screen.getByRole('button',{name:'Save after reviewing records'})).toBeDisabled()
   fireEvent.click(screen.getByRole('button',{name:'Read stored loads'}))
   await screen.findByText(/No matching loads on this bounded page/)
   expect(writes).toBe(1);expect(calls).toHaveLength(2)
   fireEvent.click(screen.getByRole('button',{name:'Save after reviewing records'}))
   await screen.findByText('Saved revision 1 · ready to assess');expect(writes).toBe(2)
 })
 it('retains the draft and performs no write when an advanced stored load is selected',async()=>{
   const advanced=clone(saved);advanced.data.fuel_burn_gph=8;advanced.data.fuel_burn_phase='climb'
   const {calls,manage}=setup((path,options)=>{
     if(path.endsWith('/records')&&options.method==='POST')throw new CatalogRequestError('Owned uncertain create',503,true)
     if(path.includes('kind=mission'))return {items:[advanced],next_offset:null,catalog_revision:1}
     if(path.endsWith('/records/'+advanced.id))return advanced
   })
   load();fireEvent.click(screen.getByRole('button',{name:'Save load',exact:true}));await screen.findByRole('alert')
   fireEvent.click(screen.getByRole('button',{name:'Read stored loads'}))
   fireEvent.click(await screen.findByRole('button',{name:'Use this stored load'}))
   await waitFor(()=>expect(screen.getByRole('alert')).toHaveTextContent('Manage W&B data'))
   expect(screen.getByLabelText('Fuel to carry (US gal)')).toHaveValue(20)
   expect(calls.filter(call=>['POST','PUT'].includes(call.options.method||''))).toHaveLength(1)
   fireEvent.click(screen.getByRole('button',{name:'Manage aircraft & source data',exact:true}));expect(manage).toHaveBeenCalledOnce()
 })
 it('requires explicit revision readback after conflict and keeps the edited load on retry',async()=>{
   let puts=0;const newer={...saved,revision:2,data:{...saved.data,fuel_gallons:22}}
   const {calls}=setup((path,options)=>{
     if(path.endsWith('/records/'+saved.id)&&options.method==='PUT'){
       if(++puts===1)throw new CatalogRequestError('Owned planner conflict',409,false)
       return {...newer,revision:3,data:{...newer.data,...JSON.parse(String(options.body)).data}}
     }
     if(path.endsWith('/records/'+saved.id)&&options.method==='GET')return newer
   })
   load();await saveLoad();fill('Fuel to carry (US gal)','21')
   fireEvent.click(screen.getByRole('button',{name:'Save load changes'}));await screen.findByRole('alert')
   expect(screen.getByRole('button',{name:'Save after reviewing records'})).toBeDisabled()
   fireEvent.click(screen.getByRole('button',{name:'Read stored loads'}));await screen.findByRole('button',{name:'Keep my draft with this revision'})
   fireEvent.click(screen.getByRole('button',{name:'Keep my draft with this revision'}))
   await waitFor(()=>expect(screen.getByRole('button',{name:'Save load changes'})).toBeEnabled())
   expect(screen.getByLabelText('Fuel to carry (US gal)')).toHaveValue(21)
   fireEvent.click(screen.getByRole('button',{name:'Save load changes'}))
   await screen.findByText('Saved revision 3 · ready to assess')
   expect(calls.at(-1)?.body?.expected_revision).toBe(2);expect(calls.at(-1)?.body?.data?.fuel_gallons).toBe(21)
 })
})
