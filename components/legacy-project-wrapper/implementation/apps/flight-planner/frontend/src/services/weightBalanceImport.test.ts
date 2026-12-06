import {describe,it,expect} from 'vitest'
import type {WBCandidatePreview,WBCurrentRecord} from '@aviation/shared-sdk/aviation/aircraft-library'
import fixture from '../components/__fixtures__/weightBalanceCandidates.js'
import {recordName} from './weightBalanceCatalog'
import {sourceDraft,numericDraft,matchingSource} from './weightBalanceImport'
const p=fixture.complete as WBCandidatePreview
const anchor=p.facts[0],weight=p.facts.find(f=>f.canonical.dimension==='mass')!,arm=p.facts.find(f=>f.canonical.dimension==='length')!,rate=p.facts.find(f=>f.canonical.dimension==='rate')!,seats=p.facts.find(f=>f.canonical.dimension==='count')!
const row=(kind:string,id:string,data:unknown)=>({kind,id,revision:1,catalog_revision:1,created_at:'2026-01-01T00:00:00Z',updated_at:'2026-01-01T00:00:00Z',data}) as WBCurrentRecord
const source=row('source','wb_'+'a'.repeat(32),sourceDraft(p,anchor).data)
const config=row('configuration','wb_'+'b'.repeat(32),{type_id:p.request.type_id,name:'Owned config',variant:'owned',source_ids:[],notes:'Keep these notes',
 state:'reviewed',review:{reviewer:'old'},seat_count:4,stations:[{station_id:'front',name:'Seats',kind:'occupant',arm_in:37}],envelope:[],
 weight_limits:{landing_lb:2400,not_applicable:{takeoff_lb:'Previously unknown'}},fuel_burn_gph:10,fuel_burn_conditions:'Old unrelated setting'}) as WBCurrentRecord<'configuration'>
const tail=row('tail','wb_'+'c'.repeat(32),{registration:'OWN-991',configuration_id:config.id,configuration_revision:1,source_ids:[]}) as WBCurrentRecord<'tail'>
const options={kind:'observation' as const,anchor,source,configuration:config,mapping:{[weight.id]:'empty_weight_lb',[arm.id]:'empty_position.arm_in'}}
describe('pure explicit import draft preparation',()=>{
 it('labels an observation without measured identity as Candidate rather than Reference',()=>{
  const draft=numericDraft(p,options)
  expect(recordName(row('observation','wb_'+'d'.repeat(32),draft.data))).toContain('Candidate')
 })
 it('pins a source candidate without inferring revision, retrieval, datum or sample identity',()=>{
  const draft=sourceDraft(p,anchor)
  expect(draft.kind).toBe('source');expect(draft.data).toMatchObject({document_id:p.document.id,document_sha256:p.document.sha256,
   document_index_identity:p.document.index_identity,page:1,extraction_method:anchor.method,state:'candidate',review:null})
  expect(draft.data.notes).toContain(p.fingerprint);expect(draft.data).not.toHaveProperty('retrieved_at')
  expect(draft.data).not.toHaveProperty('document_revision')
 })
 it('keeps observations candidates with signed positions and provenance rather than measured samples',()=>{
  const draft=numericDraft(p,options)
  expect(draft.data).toMatchObject({sample_class:'candidate',state:'candidate',review:null,empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:-1},
   configuration_id:config.id,configuration_revision:1,source_id:source.id})
  for(const key of ['datum_id','empty_weight_convention','independent_sample_id','observed_on'])expect(draft.data).not.toHaveProperty(key)
  expect(draft.data.notes).toContain(weight.id);expect(draft.data.source_ids).toEqual([source.id])
 })
 it('requires an explicit estimate basis and name and never invents measured identity',()=>{
  expect(()=>numericDraft(p,{...options,kind:'estimate',name:'Reference'})).toThrow('basis')
  const draft=numericDraft(p,{...options,kind:'estimate',name:'Reference',basis:'handbook-example'})
  expect(draft.data).toMatchObject({basis:'handbook-example',name:'Reference',state:'candidate'})
  expect(draft.data).not.toHaveProperty('sample_class')
 })
 it('preserves configuration topology, notes and other limits while clearing current review',()=>{
  const before=structuredClone(config),draft=numericDraft(p,{...options,kind:'configuration',existing:config,
   mapping:{[weight.id]:'weight_limits.takeoff_lb'}})
  expect(draft.record).toBe(config);expect(config).toEqual(before)
  expect(draft.data.stations).toEqual(config.data.stations);expect(draft.data.notes).toContain('Keep these notes')
  expect(draft.data.weight_limits).toEqual({landing_lb:2400,takeoff_lb:1000,not_applicable:{}})
  expect(draft.data).toMatchObject({state:'candidate',review:null,source_ids:[source.id]})
 })
 it('prepares a new partial configuration without inventing stations, tanks or envelope',()=>{
  const draft=numericDraft(p,{...options,kind:'configuration',configuration:null,name:'New owned config',mapping:{[seats.id]:'seat_count'}})
  expect(draft.data).toMatchObject({type_id:p.request.type_id,name:'New owned config',seat_count:4,state:'candidate'})
  for(const key of ['stations','fuel_tanks','envelope','datum_id'])expect(draft.data).not.toHaveProperty(key)
 })
 it('requires a total-aircraft assertion and explicit phase before changing GPH context',()=>{
  const input={...options,kind:'configuration' as const,existing:config,mapping:{[rate.id]:'fuel_burn_gph'}}
  expect(()=>numericDraft(p,input)).toThrow('all engines')
  const draft=numericDraft(p,{...input,allEngines:true,phase:'cruise'})
  expect(draft.data).toMatchObject({fuel_burn_gph:9,fuel_burn_phase:'cruise',fuel_burn_conditions:null,fuel_burn_source_id:source.id})
 })
 it('requires real exact tail/configuration bindings for empty records and tail corrections',()=>{
  const draft=numericDraft(p,{...options,kind:'empty_record',tail})
  expect(draft.data.tail_id).toBe(tail.id);expect(draft.data).not.toHaveProperty('current_empty_record_id')
  expect(()=>numericDraft(p,{...options,kind:'empty_record',tail:{...tail,data:{...tail.data,configuration_revision:2}}})).toThrow('revision')
  const corrected=numericDraft(p,{...options,kind:'tail',tail,existing:tail,mapping:{[rate.id]:'fuel_burn_gph'},allEngines:true,phase:'cruise'})
  expect(corrected.data.registration).toBe('OWN-991');expect(corrected.record).toBe(tail)
 })
 it('refuses stale/mismatched source associations and another aircraft configuration',()=>{
  const wrong={...source,data:{...source.data,document_sha256:'f'.repeat(64)}} as WBCurrentRecord
  expect(matchingSource(p,anchor,wrong)).toBe(false)
  expect(()=>numericDraft(p,{...options,source:wrong})).toThrow('exact saved source')
  expect(()=>numericDraft(p,{...options,configuration:{...config,data:{...config.data,type_id:'wb_'+'f'.repeat(32)}}})).toThrow('another aircraft type')
 })
 it('refuses duplicate fields, incompatible dimensions, out-of-scope seats and arm/moment conflicts',()=>{
  const extra={...arm,id:'wbf_'+'f'.repeat(32)},dupe={...p,facts:[...p.facts,extra]}
  expect(()=>numericDraft(dupe,{...options,mapping:{[arm.id]:'empty_position.arm_in',[extra.id]:'empty_position.arm_in'}})).toThrow('one quantity')
  expect(()=>numericDraft(p,{...options,mapping:{[weight.id]:'empty_position.arm_in'}})).toThrow('quantity unit')
  const moment={...arm,id:'wbf_'+'e'.repeat(32),canonical:{...arm.canonical,dimension:'moment' as const,unit:'lb-in' as const}}
  expect(()=>numericDraft({...p,facts:[...p.facts,moment]},{...options,mapping:{[arm.id]:'empty_position.arm_in',[moment.id]:'empty_position.moment_lb_in'}})).toThrow('either')
  const many={...seats,canonical:{...seats.canonical,value:9}}
  expect(()=>numericDraft({...p,facts:p.facts.map(f=>f.id===seats.id?many:f)},{...options,kind:'configuration',name:'Bad',mapping:{[seats.id]:'seat_count'}})).toThrow('1 to 8')
 })
 it('refuses provenance overflow and changed type revisions without erasing prior notes',()=>{
  expect(()=>numericDraft(p,{...options,kind:'configuration',existing:{...config,data:{...config.data,notes:'x'.repeat(8192)}},mapping:{[seats.id]:'seat_count'}})).toThrow('notes')
  const type=row('type',p.request.type_id,{icao:p.type!.icao})
  expect(()=>numericDraft(p,{...options,kind:'type',existing:{...type,revision:99},mapping:{[rate.id]:'fuel_burn_gph'},allEngines:true,phase:'cruise'})).toThrow('Reload')
 })
})
