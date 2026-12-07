import type { WBCandidatePreview, WBCalculationReport, WBMissionSearchPage, WBSourceDiscoveryPlan, WBSourceDiscoveryJob, WBSourceDiscoveryJobPage } from '@aviation/shared-sdk/aviation/aircraft-library'
import schemas from './weightBalanceReportSchemas.js'

type Shape={ [key:string]:unknown; $ref?:string; type?:string; properties?:Record<string,Shape>; $defs?:Record<string,Shape>; required?:string[]; items?:Shape; patternProperties?:Record<string,Shape>; additionalProperties?:boolean|Shape; propertyNames?:Shape; anyOf?:Shape[]; oneOf?:Shape[]; enum?:unknown[] }
type Budget={remaining:number;depth:number}
type Check=(value:unknown,budget:Budget)=>boolean
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)
const own=(v:object,key:string)=>Object.prototype.hasOwnProperty.call(v,key)
const annotations=new Set(['$defs','$ref','type','properties','required','items','patternProperties','additionalProperties','propertyNames','anyOf','oneOf','enum','const','minimum','maximum','exclusiveMinimum','minLength','maxLength','minItems','maxItems','minProperties','maxProperties','pattern','format','title','description','default','discriminator'])

/** Bounded admission against our generated schemas, never aircraft arithmetic. */
function compile(root:Shape):Check {
  const memo=new Map<Shape,Check>(),active=new Set<Shape>()
  function build(s:Shape):Check {
    const cached=memo.get(s);if(cached)return cached
    if(active.has(s)||Object.keys(s).some(k=>!annotations.has(k)))throw new Error('Unsupported display schema')
    active.add(s)
    const tests:Check[]=[]
    if(s.$ref){
      if(!s.$ref.startsWith('#/$defs/'))throw new Error('Nonlocal display schema')
      const target=root.$defs?.[s.$ref.slice(8)];if(!target)throw new Error('Unresolved display schema')
      tests.push(build(target))
    }
    if(own(s,'const'))tests.push(v=>v===s.const)
    if(s.enum)tests.push(v=>s.enum!.includes(v))
    for(const k of ['anyOf','oneOf'] as const)if(s[k]){
      const variants=s[k]!.map(build)
      tests.push((v,b)=>k==='anyOf'?variants.some(check=>check(v,b)):variants.filter(check=>check(v,b)).length===1)
    }
    if(s.type)tests.push(v=>s.type==='null'?v===null:s.type==='object'?object(v):s.type==='array'?Array.isArray(v):
      s.type==='integer'?Number.isSafeInteger(v):s.type==='number'?typeof v==='number'&&Number.isFinite(v):s.type==='boolean'?typeof v==='boolean':s.type==='string'?typeof v==='string':false)
    for(const [name,compare] of [['minimum',(v:number,n:number)=>v>=n],['maximum',(v:number,n:number)=>v<=n],['exclusiveMinimum',(v:number,n:number)=>v>n]] as const){
      const n=s[name];if(typeof n==='number')tests.push(v=>typeof v!=='number'||compare(v,n))
    }
    if(typeof s.minLength==='number')tests.push(v=>typeof v!=='string'||Array.from(v).length>=Number(s.minLength))
    if(typeof s.maxLength==='number')tests.push(v=>typeof v!=='string'||Array.from(v).length<=Number(s.maxLength))
    if(typeof s.pattern==='string'){const regex=new RegExp(s.pattern);tests.push(v=>typeof v!=='string'||regex.test(v))}
    if(s.format){
      if(!['date','date-time'].includes(String(s.format)))throw new Error('Unsupported display format')
      tests.push(v=>{
        if(typeof v!=='string')return false
        const date=v.slice(0,10)
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number(date.slice(0,4))<=0||!Number.isFinite(Date.parse(date+'T00:00:00Z'))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date)return false
        return s.format==='date'?v===date:/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,6})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v)&&Number.isFinite(Date.parse(v))
      })
    }
    const item=s.items?build(s.items):null
    if(item||s.minItems!==undefined||s.maxItems!==undefined)tests.push((v,b)=>!Array.isArray(v)||
      (s.minItems===undefined||v.length>=Number(s.minItems))&&(s.maxItems===undefined||v.length<=Number(s.maxItems))&&(!item||v.every(x=>item(x,b))))
    if(s.properties||s.patternProperties||s.propertyNames||s.additionalProperties!==undefined||s.minProperties!==undefined||s.maxProperties!==undefined){
      const properties=Object.fromEntries(Object.entries(s.properties||{}).map(([key,shape])=>[key,build(shape)]))
      const patterns=Object.entries(s.patternProperties||{}).map(([pattern,shape])=>[new RegExp(pattern),build(shape)] as const)
      const names=s.propertyNames?build(s.propertyNames):null
      const extra=object(s.additionalProperties)?build(s.additionalProperties as Shape):null
      tests.push((v,b)=>{
        if(!object(v))return true
        const keys=Object.keys(v)
        return (!s.required||s.required.every(k=>own(v,k)))&&(s.minProperties===undefined||keys.length>=Number(s.minProperties))&&
          (s.maxProperties===undefined||keys.length<=Number(s.maxProperties))&&keys.every(key=>{
            if(names&&!names(key,b))return false
            let matched=false
            if(own(properties,key)){matched=true;if(!properties[key](v[key],b))return false}
            for(const [pattern,check] of patterns)if(pattern.test(key)){matched=true;if(!check(v[key],b))return false}
            return matched||extra!==null&&extra(v[key],b)||!extra&&s.additionalProperties!==false
          })
      })
    }
    const check:Check=(v,b)=>{
      if(--b.remaining<0||b.depth>=48)return false
      b.depth++;try{return tests.every(test=>test(v,b))}finally{b.depth--}
    }
    active.delete(s);memo.set(s,check);return check
  }
  return build(root)
}
function validator(schema:unknown) {
  try{const check=compile(schema as Shape);return (value:unknown)=>check(value,{remaining:250000,depth:0})}
  catch{return ()=>false}
}
const calculationShape=validator(schemas.calculation),searchShape=validator(schemas.search)

function reportIdentity(report:WBCalculationReport):boolean {
  if(report.mission.kind!=='mission')return false
  if((report.result===null)!==(report.result_role===null))return false
  if(report.data_basis!=='tail-record'&&(report.flight_eligibility!=='ineligible-estimated-condition'||report.calculation_mode==='flight'&&report.result!==null))return false
  const q=report.tail_source_qualification
  if(report.calculation_mode==='flight'&&report.data_basis==='tail-record'){
    if(!q||report.source_admission!==q.status)return false
    if(q.status!=='admitted'){
      if(!q.missing.length||q.records.length||q.sources.length||q.fingerprint!==null||
        report.flight_eligibility!=='ineligible-source-data'||report.result!==null||
        !['insufficient-data','indeterminate'].includes(report.status)||!q.missing.every(code=>report.missing.includes(code)))return false
    }else{
      const ids=new Set(q.records.map(row=>row.id)),pairs=new Set(q.sources.map(row=>row.record_id+'/'+row.source_id))
      if(q.missing.length||!q.fingerprint||ids.size!==q.records.length||pairs.size!==q.sources.length||
        ['configuration','tail','empty_record'].some(kind=>q.records.filter(row=>row.kind===kind).length!==1)||
        q.records.some(row=>!report.bindings.some(binding=>binding.id===row.id&&binding.kind===row.kind&&binding.revision===row.revision))||
        q.sources.some(row=>!ids.has(row.record_id))||
        q.records.some(row=>['configuration','empty_record'].includes(row.kind)&&!q.sources.some(source=>source.record_id===row.id)))return false
      const passing=report.status==='within-supplied-limits'
      if(report.flight_eligibility!==(passing?'eligible-tail-data':'ineligible-loading'))return false
      if(passing&&(!report.aircraft.tail_id||!report.aircraft.registration||report.fuel_path_mode!=='mission'||
        report.context_origin!=='saved-mission'||report.allocation?.origin!=='saved'||report.allocation.fuel_origin==='proposed-not-saved'))return false
    }
  }else if(q||report.source_admission!=='not-evaluated'||!['not-evaluated','ineligible-estimated-condition'].includes(report.flight_eligibility))return false
  if(report.context_origin==='proposed-target'&&(report.calculation_mode!=='planning'||report.source_target===null))return false
  if(report.status!=='within-supplied-limits')return report.result_role!=='witness'&&report.allocation===null
  if(report.result_role!=='witness'||!report.result?.withinLimits||!report.allocation)return false
  if(report.context_origin==='proposed-target'){
    const patch=report.allocation.mission_patch
    if(report.allocation.origin!=='proposed-not-saved'||patch.type_id!==report.aircraft.type_id||
      patch.configuration_id!==report.aircraft.configuration_id||patch.tail_id!==report.aircraft.tail_id)return false
  }
  return true
}
export function isCalculationReport(value:unknown):value is WBCalculationReport {
  return calculationShape(value)&&reportIdentity(value as WBCalculationReport)
}
export function isMissionSearchPage(value:unknown):value is WBMissionSearchPage {
  if(!searchShape(value))return false
  const p=value as WBMissionSearchPage
  if(p.items.length!==p.coverage.returned_candidates||p.has_more!==(p.next_cursor!==null))return false
  if(p.next_cursor&&(p.next_cursor.catalog_revision!==p.catalog_revision||p.next_cursor.query_sha256!==p.query_sha256))return false
  return p.items.every(row=>{
    if(!row.report)return ['insufficient-data','indeterminate'].includes(row.status)
    const r=row.report
    return reportIdentity(r)&&r.mission.id===p.mission.id&&r.mission.revision===p.mission.revision&&r.catalog_revision===p.catalog_revision&&
      r.context_origin==='proposed-target'&&r.status===row.status&&
      (row.target.kind==='tail'?r.aircraft.tail_id===row.target.id&&r.bindings.some(b=>b.kind==='tail'&&b.id===row.target.id&&b.revision===row.target.revision):
        r.aircraft.configuration_id===row.target.id&&r.aircraft.configuration_revision===row.target.revision)
  })
}


const discoveryPlanShape=validator(schemas.discoveryPlan),discoveryJobShape=validator(schemas.discoveryJob),discoveryPageShape=validator(schemas.discoveryPage)
export function isDiscoveryPlan(value:unknown):value is WBSourceDiscoveryPlan {
  if(!discoveryPlanShape(value))return false
  const p=value as WBSourceDiscoveryPlan
  return p.input.type_id===p.type.id&&p.input.expected_revision===p.type.revision&&p.source_plan.icao===p.type.icao&&p.provider.configured===(p.provider.status==='configured')
}
function discoverySummaryBinding(job:{request:WBSourceDiscoveryJob['request'];type:WBSourceDiscoveryJob['type']}){
  return job.request.type_id===job.type.id&&job.request.expected_revision===job.type.revision
}
export function isDiscoveryJob(value:unknown):value is WBSourceDiscoveryJob {
  if(!discoveryJobShape(value))return false
  const j=value as WBSourceDiscoveryJob
  return discoverySummaryBinding(j)&&j.has_result===(j.result!==null)&&(!j.result||j.result.icao===j.type.icao&&j.result.batch_limit===(j.request.maximum??5))
}
export function isDiscoveryJobPage(value:unknown):value is WBSourceDiscoveryJobPage {
  return discoveryPageShape(value)&&(value as WBSourceDiscoveryJobPage).items.every(discoverySummaryBinding)
}

const candidateShape=validator(schemas.numericCandidates)
function sourceFraction(number:string):[bigint,bigint]|null {
 const raw=number.replace(/,/g,'').replace('−','-')
 if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw))return null
 const negative=raw.startsWith('-'),unsigned=raw.replace(/^[+-]/,'')
 const [whole,fraction='']=unsigned.split('.')
 return [BigInt((whole||'0')+fraction)*(negative?-1n:1n),10n**BigInt(fraction.length)]
}
function quantityIdentity(f:WBCandidatePreview['facts'][number]):boolean{
 const source=sourceFraction(f.raw_number);if(!source)return false
 const unit=f.raw_unit.replace(/[\s.\u00b7*_-]/g,'').toLowerCase()
 let ratio:[bigint,bigint],canonical:string,dimension:string
 if(f.raw_unit==='seats'){ratio=[1n,1n];canonical='count';dimension='count';if(!/^\d{1,8}$/.test(f.raw_number))return false}
 else if(['lb','lbs','pound','pounds'].includes(unit)){ratio=[1n,1n];canonical='lb';dimension='mass'}
 else if(['kg','kilogram','kilograms'].includes(unit)){ratio=[100000000n,45359237n];canonical='lb';dimension='mass'}
 else if(['in','inch','inches'].includes(unit)){ratio=[1n,1n];canonical='in';dimension='length'}
 else if(['ft','foot','feet'].includes(unit)){ratio=[12n,1n];canonical='in';dimension='length'}
 else if(unit==='mm'){ratio=[5n,127n];canonical='in';dimension='length'}
 else if(unit==='cm'){ratio=[50n,127n];canonical='in';dimension='length'}
 else if(['m','meter','meters','metre','metres'].includes(unit)){ratio=[5000n,127n];canonical='in';dimension='length'}
 else if(['lbin','lbsin'].includes(unit)){ratio=[1n,1n];canonical='lb-in';dimension='moment'}
 else if(unit==='kgm'){ratio=[500000000000n,5760623099n];canonical='lb-in';dimension='moment'}
 else if(/^usgal(?:lon|lons)?$/.test(unit)){ratio=[1n,1n];canonical='USgal';dimension='volume'}
 else if(/^usgal(?:lon|lons)?(?:\/|per)(?:h|hr|hrs|hour|hours)$/.test(unit)){ratio=[1n,1n];canonical='USgal/h';dimension='rate'}
 else return false
 const c=f.canonical,n=BigInt(c.numerator),d=BigInt(c.denominator)
 if(c.unit!==canonical||c.dimension!==dimension||n*source[1]*ratio[1]!==d*source[0]*ratio[0])return false
 const expected=Number(n)/Number(d),decimal=Number(c.decimal),near=(a:number,b:number)=>a===b||Math.abs(a-b)<=Math.max(Math.abs(a),Math.abs(b))*Number.EPSILON*4
 if(!Number.isFinite(expected)||!Number.isFinite(decimal)||!near(c.value,expected)||!near(decimal,expected)||f.end<=f.start)return false
 return f.field_hints.every(h=>h.kind===(h.field.startsWith('weight_limits.')||h.field==='seat_count'?'configuration':h.field.startsWith('empty_')?'empty-condition':h.field==='fuel_burn_gph'?'fuel-rate':'fuel-quantity'))
}
export function isCandidatePreview(value:unknown):value is WBCandidatePreview {
 if(!candidateShape(value))return false
 try{
  const p=value as WBCandidatePreview,r=p.request,d=p.document,selected=p.pages.map(v=>v.page)
  if(d.id!==r.document_id||d.sha256!==r.expected_sha256||d.index_identity!==r.expected_index_identity||
    p.type&&(p.type.id!==r.type_id||p.type.revision!==r.expected_revision))return false
  if(r.pages&&(new Set(r.pages).size!==r.pages.length||(r.after_page??0)!==0))return false
  if(p.status==='indeterminate')return p.facts.length===0&&p.pages.length===0&&p.fingerprint===null&&p.next_after_page===null
  if(!p.type||!d.page_count||!d.context||!p.fingerprint||(p.status==='candidates')!==(p.facts.length>0)||
    new Set(selected).size!==selected.length||selected.some(n=>n>d.page_count!))return false
  if(r.pages){if(JSON.stringify(selected)!==JSON.stringify([...r.pages].sort((a,b)=>a-b))||p.next_after_page!==null)return false}
  else if(selected.some(n=>n<=(r.after_page??0))||p.next_after_page!==null&&p.next_after_page!==selected[selected.length-1])return false
  return p.facts.every(f=>selected.includes(f.page)&&quantityIdentity(f))
 }catch{return false}
}
