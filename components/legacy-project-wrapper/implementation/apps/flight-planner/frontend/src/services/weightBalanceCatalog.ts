import { isCandidatePreview, isCalculationReport, isMissionSearchPage, isDiscoveryPlan, isDiscoveryJob, isDiscoveryJobPage } from './weightBalanceReports'
import { WeightBalanceCatalogClient, type WBKind, type WBStoredRecord } from '@aviation/shared-sdk/aviation/aircraft-library'

export const recordKinds: {kind:WBKind;label:string;singular:string}[] = [
  {kind:'type',label:'Aircraft types',singular:'aircraft type'},
  {kind:'configuration',label:'Configurations & limits',singular:'configuration'},
  {kind:'tail',label:'Individual aircraft',singular:'aircraft'},
  {kind:'empty_record',label:'Empty-weight records',singular:'empty-weight record'},
  {kind:'source',label:'Sources',singular:'source'},
  {kind:'observation',label:'Sourced observations',singular:'observation'},
  {kind:'estimate',label:'Planning estimates',singular:'planning estimate'},
  {kind:'mission',label:'Saved missions',singular:'mission'},
]
export type JSONValue=null|boolean|number|string|JSONValue[]|{[key:string]:JSONValue}
export type DraftData=Record<string,JSONValue>
export interface Schema {
  type?:string;title?:string;description?:string;format?:string;pattern?:string;
  default?:JSONValue;const?:JSONValue;enum?:JSONValue[];anyOf?:Schema[];oneOf?:Schema[];
  properties?:Record<string,Schema>;required?:string[];items?:Schema;
  patternProperties?:Record<string,Schema>;minProperties?:number;maxProperties?:number;
  additionalProperties?:Schema|boolean;propertyNames?:Schema;$ref?:string;$defs?:Record<string,Schema>;
  minimum?:number;maximum?:number;exclusiveMinimum?:number;maxLength?:number;maxItems?:number;
}
export interface FieldIssue {path:string;message:string}
export class CatalogRequestError extends Error {
  constructor(message:string,public status:number|undefined,public unconfirmed:boolean,public issues:FieldIssue[]=[]) {super(message)}
}
export const recordName=(row:WBStoredRecord):string=>{
  const data=row.data as unknown as Record<string,unknown>
  return String(data.registration||data.name||data.title||data.icao||((row.kind==='empty_record'||row.kind==='observation')?`${data.empty_weight_lb??'Unknown'} lb · ${data.measured_on||data.observed_on||'Undated'} · ${String(data.independent_sample_id||data.tail_id||(data.sample_class==='candidate'?'Candidate':'Reference')).slice(-12)}`:'Loading record'))
}
export function resolveSchema(schema:Schema,root:Schema):Schema {
  let value=schema
  for(let depth=0;value.$ref && depth<8;depth++) {
    const name=value.$ref.startsWith('#/$defs/')?value.$ref.slice(8):''
    const definition=root.$defs?.[name]
    if(!definition)throw new Error('An unsupported record schema was returned')
    const extra={...value};delete extra.$ref
    value={...definition,...extra}
  }
  return value
}
export function initialValue(schema:Schema,root:Schema):JSONValue {
  const value=resolveSchema(schema,root)
  if(value.default!==undefined)return structuredClone(value.default)
  if(value.const!==undefined)return value.const
  const variants=value.anyOf||value.oneOf
  if(variants) {
    if(variants.some(s=>s.type==='null'))return null
    return initialValue(variants[0],root)
  }
  if(value.type==='object')return Object.fromEntries(Object.entries(value.properties||{}).filter(([key,s])=>s.default!==undefined||s.const!==undefined||value.required?.includes(key)).map(([key,s])=>[key,initialValue(s,root)]))
  if(value.type==='array')return []
  if(value.type==='boolean')return false
  return ''
}

/** One explicit request per SDK operation. Body completion is part of success. */
export function catalogSession(key:string) {
  const controllers=new Set<AbortController>()
  const client=new WeightBalanceCatalogClient(async(path,options={})=>{
    const calculation=/^\/weight-balance\/missions\/wb_[0-9a-f]{32}\/(calculate|search)$/.test(path)
    const discoveryPlan=path==='/weight-balance/discovery/plan'
    const discovery=path.startsWith('/weight-balance/discovery/')
    const numericPreview=path==='/weight-balance/sources/candidates'
    const writing=options.method!==undefined && options.method!=='GET'&&!calculation&&!discoveryPlan&&!numericPreview
    const controller=new AbortController();controllers.add(controller)
    const timer=setTimeout(()=>controller.abort(),20000)
    try {
      const headers=new Headers(options.headers);headers.set('Authorization','Bearer '+key)
      const response=await fetch('/api/aircraft-library'+path,{...options,signal:controller.signal,headers})
      if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Unexpected catalog response')
      const reader=response.body?.getReader()
      if(!reader)throw new Error('Incomplete catalog response')
      let size=0;const chunks:Uint8Array[]=[]
      try {
        for(;;) {
          const next=await reader.read();if(next.done)break
          size+=next.value.byteLength
          if(size>2*1024*1024)throw new Error('Catalog response exceeded its limit')
          chunks.push(next.value)
        }
      } finally {void reader.cancel().catch(()=>undefined)}
      const bytes=new Uint8Array(size);let offset=0
      for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
      const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),(_key,value)=>{if(typeof value==='number'&&!Number.isFinite(value))throw new Error('Nonfinite catalog response');return value})
      if(!response.ok) {
        const detail=body.detail
        const issues:FieldIssue[]=Array.isArray(detail)?detail.slice(0,64).map((item:{loc?:unknown[];msg?:string})=>{
          const location=item.loc||[];const start=location.indexOf('data')
          return {path:location.slice(start>=0?start+1:0).join('.'),message:String(item.msg||'Invalid value')}
        }):[]
        const message=typeof detail==='string'?detail:detail?.message||issues.map(i=>i.message).join('; ')||`Catalog request failed (${response.status})`
        const unknown=writing && response.status>=500 && !['catalog-unavailable','discovery-unavailable'].includes(detail?.code)
        throw new CatalogRequestError(String(message),response.status,unknown,issues)
      }
      const object=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value)
      const sha=(v:unknown)=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v)
      const reference=(v:unknown)=>object(v)&&validID(v.id)&&recordKinds.some(k=>k.kind===v.kind)&&Number.isSafeInteger(v.revision)&&Number(v.revision)>0&&sha(v.subject_sha256)
      const candidate=(v:unknown)=>object(v)&&sha(v.subject_sha256)&&Array.isArray(v.references)&&v.references.length<=68&&v.references.every(reference)
      const record=(value:unknown)=>object(value)&&validID(value.id)&&recordKinds.some(item=>item.kind===value.kind)&&Number.isSafeInteger(value.revision)&&Number(value.revision)>0&&object(value.data)&&
        (value.review_status===undefined||['none','unbound','current','stale'].some(s=>s===value.review_status))&&(value.review_candidate===undefined||candidate(value.review_candidate))
      const validID=(v:unknown)=>typeof v==='string'&&/^wb_[0-9a-f]{32}$/.test(v)
      const binding=(v:unknown)=>object(v)&&validID(v.id)&&Number.isSafeInteger(v.revision)&&Number(v.revision)>0&&['mission','type','tail','configuration'].some(k=>k===v.kind)
      const boundedText=(v:unknown)=>typeof v==='string'&&Array.from(v).length<=256
      const texts=(v:unknown)=>Array.isArray(v)&&v.length<=16&&v.every(boundedText)
      const rate=(v:unknown)=>v===null||(binding(v)&&object(v)&&boundedText(v.label)&&(v.gph===null||typeof v.gph==='number'&&v.gph>0)&&
        ['mission-override','selected-catalog','reserve-explicit','same-as-cruise'].some(k=>k===v.origin)&&
        ['cruise','climb','taxi','mixed','unspecified','reserve-planning'].some(k=>k===v.phase)&&
        ['draft','candidate','entered','reviewed','rejected','archived'].some(k=>k===v.state)&&
        (v.conditions===null||boundedText(v.conditions))&&Array.isArray(v.source_ids)&&v.source_ids.length<=64&&v.source_ids.every(validID))
      const fuelReply=object(body)&&body.schema_version==='aviation/wb-mission-fuel@1'&&body.planning_only===true&&
        ['calculated','partial','insufficient-data'].some(k=>k===body.status)&&binding(body.mission)&&object(body.mission)&&body.mission.kind==='mission'&&
        Array.isArray(body.context)&&body.context.length<=3&&body.context.every(binding)&&rate(body.selected_rate)&&rate(body.reserve_rate)&&
        texts(body.missing)&&texts(body.warnings)&&texts(body.unused_fields)&&(body.status==='insufficient-data'?body.fuel===null:object(body.fuel))&&Number.isSafeInteger(body.catalog_revision)&&Number(body.catalog_revision)>=0&&
        (body.fuel===null||object(body.fuel)&&['rampGallons','takeoffGallons','landingGallons','totalBurnGallons','taxiGallons','climbGallons','cruiseGallons','reserveGallons'].every(k=>{
          const v=(body.fuel as Record<string,unknown>)[k];return v===null&&!['rampGallons','takeoffGallons','taxiGallons'].includes(k)||typeof v==='number'&&v>=0
        }))
      const receipt=(v:unknown)=>object(v)&&typeof v.id==='string'&&/^wbr_[0-9a-f]{32}$/.test(v.id)&&validID(v.record_id)&&
        recordKinds.some(k=>k.kind===v.kind)&&Number.isSafeInteger(v.record_revision)&&Number(v.record_revision)>0&&sha(v.subject_sha256)&&sha(v.integrity_sha256)&&
        object(v.review)&&v.review.receipt_id===v.id&&v.review.subject_sha256===v.subject_sha256&&boundedText(v.review.reviewer)&&boundedText(v.review.note)&&
        typeof v.recorded_at==='string'&&v.recorded_at.length<=64&&Array.isArray(v.references)&&v.references.length<=68&&v.references.every(reference)
      const reviewHistory=object(body)&&Array.isArray(body.items)&&body.items.length<=100&&body.items.every(v=>receipt(v)&&object(v)&&v.record_id===path.split('/')[3])&&
        typeof body.record_present==='boolean'&&Number.isSafeInteger(body.catalog_revision)&&(body.next_offset===null||Number.isSafeInteger(body.next_offset))
      const issuedReview=object(body)&&record(body)&&body.id===path.split('/')[3]&&body.review_status==='current'&&candidate(body.review_candidate)&&object(body.review_candidate)&&object(body.data)&&
        object(body.data.review)&&body.data.review.subject_sha256===body.review_candidate.subject_sha256&&typeof body.data.review.receipt_id==='string'&&/^wbr_[0-9a-f]{32}$/.test(body.data.review.receipt_id)
      const valid=object(body)&&(numericPreview?isCandidatePreview(body):discoveryPlan?isDiscoveryPlan(body):path==='/weight-balance/discovery/jobs'&&options.method==='POST'?isDiscoveryJob(body):path.startsWith('/weight-balance/discovery/jobs?')?isDiscoveryJobPage(body):path.startsWith('/weight-balance/discovery/jobs/job_')?isDiscoveryJob(body)&&body.id===path.split('/').slice(-1)[0]:path.includes('/reviews?')?reviewHistory:options.method==='POST'&&path.endsWith('/review')?issuedReview:path.endsWith('/calculate')?isCalculationReport(body)&&object(body.mission)&&body.mission.id===path.split('/')[3]:path.endsWith('/search')?isMissionSearchPage(body)&&object(body.mission)&&body.mission.id===path.split('/')[3]:path.startsWith('/weight-balance/missions/')?fuelReply:path==='/weight-balance/schemas'?body.schema_version==='aviation/wb-records@1'&&object(body.schemas):
        options.method==='DELETE'?body.deleted===true&&typeof body.id==='string'&&Number.isSafeInteger(body.catalog_revision):
        path.startsWith('/weight-balance/records?')?Array.isArray(body.items)&&body.items.length<=100&&body.items.every(record)&&Number.isSafeInteger(body.catalog_revision)&&(body.next_offset===null||Number.isSafeInteger(body.next_offset)):
        record(body)&&Number.isSafeInteger(body.catalog_revision))
      if(!valid)throw new Error('Incomplete catalog reply')
      if(numericPreview){
        const input=typeof options.body==='string'?JSON.parse(options.body):null
        const echoed=body.request
        if(!object(input)||!object(echoed)||['type_id','expected_revision','document_id','expected_sha256','expected_index_identity'].some(k=>echoed[k]!==input[k])||
          (echoed.after_page??0)!==(input.after_page??0)||JSON.stringify(echoed.pages??null)!==JSON.stringify(input.pages??null))throw new Error('Mismatched numeric candidate reply')
      }
      if(discoveryPlan||path==='/weight-balance/discovery/jobs'&&options.method==='POST'){
        const input=typeof options.body==='string'?JSON.parse(options.body):null
        const echoed=discoveryPlan?body.input:body.request
        if(!object(input)||!object(echoed)||echoed.type_id!==input.type_id||echoed.expected_revision!==input.expected_revision||
          (echoed.variant??'')!==(input.variant??'')||(echoed.maximum??5)!==(input.maximum??5)||
          (!discoveryPlan&&echoed.expected_plan_sha256!==input.expected_plan_sha256))throw new Error('Mismatched discovery reply')
      }
      if(path.startsWith('/weight-balance/discovery/jobs?')){
        const params=new URLSearchParams(path.split('?')[1])
        const type=params.get('type_id'),plan=params.get('plan_sha256')
        const limit=Number(params.get('limit')||20),offset=Number(params.get('offset')||0)
        if(!Array.isArray(body.items)||body.items.length>limit||body.items.some(v=>!object(v)||!object(v.request)||
          type&&v.request.type_id!==type||plan&&object(v.request)&&v.request.expected_plan_sha256!==plan)||
          body.next_offset!==null&&(Number(body.next_offset)<=offset||Number(body.next_offset)>1000000))
          throw new Error('Mismatched discovery page')
      }
      if(calculation){
        const input=typeof options.body==='string'?JSON.parse(options.body):null
        if(!object(input)||!object(body.mission)||body.mission.revision!==input.expected_revision||
          (path.endsWith('/calculate')?body.fuel_path_mode!== (input.mode??'mission'):body.fuel_path_mode!== (input.mode??'mission')||
            body.reference_policy!==input.reference_policy||body.rate_policy!==(input.rate_policy??'mission-inputs')))
          throw new Error('Mismatched calculation reply')
        if(path.endsWith('/calculate')&&object(input.target)){
          const target=input.target
          if(!object(body.aircraft)||body.context_origin!=='proposed-target'||
            body.aircraft[target.kind==='tail'?'tail_id':'configuration_id']!==target.id||
            !Array.isArray(body.bindings)||!body.bindings.some(v=>object(v)&&v.kind===target.kind&&v.id===target.id&&v.revision===target.expected_revision))
            throw new Error('Mismatched proposed aircraft reply')
        }
      }
      if(controller.signal.aborted)throw new Error('Catalog response was abandoned')
      return body
    } catch(error) {
      if(error instanceof CatalogRequestError)throw error
      throw new CatalogRequestError(discovery?(writing?'The discovery job could not be confirmed. Read stored jobs before trying again.':'Discovery status could not be read. Refresh to try again.'):calculation?'The calculation could not be read. Your saved load is unchanged.':writing?'The change could not be confirmed. Read the stored record before trying again.':'The catalog could not be read. Your draft is retained.',undefined,writing)
    } finally {clearTimeout(timer);controllers.delete(controller)}
  })
  return {client,close:()=>controllers.forEach(c=>c.abort())}
}
