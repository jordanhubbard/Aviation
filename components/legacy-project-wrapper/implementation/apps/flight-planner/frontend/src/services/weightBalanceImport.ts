import type {WBCandidatePreview,WBCurrentRecord,WBKind} from '@aviation/shared-sdk/aviation/aircraft-library'
import type {DraftData,JSONValue} from './weightBalanceCatalog'

export type ImportKind='observation'|'estimate'|'configuration'|'empty_record'|'type'|'tail'
export type PreparedWBDraft={kind:WBKind;data:DraftData;record?:WBCurrentRecord}
type Quantity=WBCandidatePreview['facts'][number]
export const importFields:{field:string;label:string;dimension:string;kinds:ImportKind[]}[]=[
 {field:'empty_weight_lb',label:'Empty weight (lb)',dimension:'mass',kinds:['observation','estimate','empty_record']},
 {field:'empty_position.arm_in',label:'Empty arm (in)',dimension:'length',kinds:['observation','estimate','empty_record']},
 {field:'empty_position.moment_lb_in',label:'Empty moment (lb-in)',dimension:'moment',kinds:['observation','estimate','empty_record']},
 {field:'fuel_burn_gph',label:'Total aircraft fuel burn (US gal/h)',dimension:'rate',kinds:['observation','estimate','configuration','type','tail']},
 {field:'seat_count',label:'Total installed seats',dimension:'count',kinds:['configuration']},
 {field:'weight_limits.ramp_lb',label:'Maximum ramp weight (lb)',dimension:'mass',kinds:['configuration']},
 {field:'weight_limits.takeoff_lb',label:'Maximum takeoff weight (lb)',dimension:'mass',kinds:['configuration']},
 {field:'weight_limits.landing_lb',label:'Maximum landing weight (lb)',dimension:'mass',kinds:['configuration']},
 {field:'weight_limits.zero_fuel_lb',label:'Maximum zero-fuel weight (lb)',dimension:'mass',kinds:['configuration']},
]
const checked=(p:WBCandidatePreview)=>{if(p.status!=='candidates'||!p.type||!p.fingerprint||!p.facts.length)throw new Error('Load a complete pinned candidate preview first.')}
const note=(previous:unknown,p:WBCandidatePreview,ids:string[])=>{
 const provenance='Unreviewed W&B candidate import\nPreview '+p.fingerprint+'\nType '+p.request.type_id+' @ '+p.request.expected_revision+
  '\nOriginal '+p.document.id+' / '+p.document.sha256+'\nIndex '+p.document.index_identity+'\nFacts '+ids.join(', ')
 const text=[typeof previous==='string'?previous:'',provenance].filter(Boolean).join('\n\n')
 if(text.length>8192)throw new Error('Existing notes leave insufficient room for import provenance. Edit them in the manager first.')
 return text
}
export function matchingSource(p:WBCandidatePreview,anchor:Quantity,source:WBCurrentRecord):source is WBCurrentRecord<'source'>{
 return source.kind==='source'&&source.data.document_id===p.document.id&&source.data.document_sha256===p.document.sha256&&
  source.data.document_index_identity===p.document.index_identity&&source.data.page===anchor.page&&source.data.extraction_method===anchor.method&&
  source.data.icao===p.type?.icao&&!['rejected','archived'].includes(source.data.state||'draft')
}
export function sourceDraft(p:WBCandidatePreview,anchor:Quantity):PreparedWBDraft{
 checked(p)
 if(!p.facts.some(f=>f.id===anchor.id))throw new Error('Choose a quantity from this source preview.')
 const facts=p.facts.filter(f=>f.page===anchor.page&&f.method===anchor.method)
 return {kind:'source',data:{title:(p.document.context?.title||p.type!.icao+' source page '+anchor.page).slice(0,256),
  source_kind:'aircraft-document',document_id:p.document.id,document_sha256:p.document.sha256,
  document_index_identity:p.document.index_identity,page:anchor.page,icao:p.type!.icao,extraction_method:anchor.method,
  source_ids:[],state:'candidate',review:null,notes:note('',p,facts.map(f=>f.id))}}
}
export function numericDraft(p:WBCandidatePreview,options:{
 kind:ImportKind;anchor:Quantity;source:WBCurrentRecord;mapping:Record<string,string>;
 configuration?:WBCurrentRecord<'configuration'>|null;tail?:WBCurrentRecord<'tail'>|null;existing?:WBCurrentRecord|null;
 name?:string;basis?:'handbook-example'|'published-typical'|'manual-assumption'|'';allEngines?:boolean;
 phase?:'cruise'|'climb'|'taxi'|'mixed'|'unspecified'|'';conditions?:string;
}):PreparedWBDraft{
 checked(p)
 const {kind,anchor,source,configuration:config,tail,existing}=options
 if(!p.facts.some(f=>f.id===anchor.id&&f.page===anchor.page&&f.method===anchor.method))throw new Error('Choose a source quantity from this pinned preview.')
 if(!matchingSource(p,anchor,source))throw new Error('Read and select an exact saved source association for this page and extraction method.')
 if(config&&(config.data.type_id!==p.request.type_id||config.kind!=='configuration'))throw new Error('The configuration belongs to another aircraft type.')
 if(existing&&existing.kind!==kind)throw new Error('The selected saved record has another kind.')
 if(['observation','estimate','empty_record','tail'].includes(kind)&&!config)throw new Error('Choose a saved configuration for these values.')
 if(['empty_record','tail'].includes(kind)&&(!tail||tail.data.configuration_id!==config!.id||tail.data.configuration_revision!==config!.revision))
  throw new Error('Choose a real tail bound to this exact configuration revision.')
 if(kind==='type'&&(!existing||existing.id!==p.request.type_id||existing.revision!==p.request.expected_revision))
  throw new Error('Reload the aircraft type and preview before preparing this correction.')
 if(kind==='tail'&&existing?.id!==tail?.id)throw new Error('Read the selected real tail before preparing its correction.')
 if(kind==='configuration'&&existing&&(existing.data as {type_id?:string}).type_id!==p.request.type_id)throw new Error('The selected configuration belongs to another type.')
 const mapped=Object.entries(options.mapping).filter(([,field])=>field)
 if(!mapped.length)throw new Error('Map at least one quantity explicitly.')
 const fields=new Set<string>(),selected:Quantity[]=[]
 for(const [id,field] of mapped){
  const fact=p.facts.find(f=>f.id===id),spec=importFields.find(f=>f.field===field)
  if(!fact||fact.page!==anchor.page||fact.method!==anchor.method||!spec||!spec.kinds.includes(kind)||spec.dimension!==fact.canonical.dimension)
   throw new Error('A mapping does not match this record, source page or quantity unit.')
  if(fields.has(field))throw new Error('Choose only one quantity for each destination field.')
  if(!Number.isFinite(fact.canonical.value))throw new Error('A mapped value is not finite.')
  if((spec.dimension==='mass'||spec.dimension==='rate')&&fact.canonical.value<=0)throw new Error('Mapped weights and fuel rates must be greater than zero.')
  if(field==='seat_count'&&(!Number.isInteger(fact.canonical.value)||fact.canonical.value<1||fact.canonical.value>8))
   throw new Error('Choose a GA configuration with 1 to 8 installed seats.')
  fields.add(field);selected.push(fact)
 }
 if(fields.has('empty_position.arm_in')&&fields.has('empty_position.moment_lb_in'))throw new Error('Choose either the empty arm or the empty moment.')
 if(fields.has('fuel_burn_gph')&&(!options.allEngines||!options.phase))throw new Error('Confirm total consumption across all engines and choose its phase.')
 const base=existing?structuredClone(existing.data) as unknown as DraftData:{} as DraftData
 const data:DraftData={...base,state:'candidate',review:null}
 if(kind==='configuration'&&!existing){
  if(!options.name?.trim()||options.name.trim().length>256)throw new Error('Name the new configuration.')
  data.type_id=p.request.type_id;data.name=options.name.trim()
 }
 if(kind==='observation'||kind==='estimate'||kind==='empty_record'){data.configuration_id=config!.id;data.configuration_revision=config!.revision}
 if(kind==='observation'){data.source_id=source.id;data.sample_class='candidate'}
 if(kind==='empty_record')data.tail_id=tail!.id
 if(kind==='estimate'){
  if(!options.basis||!['handbook-example','published-typical','manual-assumption'].includes(options.basis))throw new Error('Choose the reference basis explicitly.')
  if(!options.name?.trim()||options.name.trim().length>256)throw new Error('Name this planning reference.')
  data.basis=options.basis;data.name=options.name.trim()
 }
 const sources=Array.isArray(base.source_ids)?base.source_ids as string[]:[]
 const refs=Array.from(new Set([...sources,source.id]))
 if(refs.length>64)throw new Error('The selected record cannot add another source reference.')
 data.source_ids=refs;data.notes=note(base.notes,p,selected.map(f=>f.id))
 for(const fact of selected){
  const field=options.mapping[fact.id],value=fact.canonical.value
  if(field.startsWith('empty_position.'))data.empty_position=field.endsWith('arm_in')?{kind:'arm',arm_in:value}:{kind:'moment',moment_lb_in:value}
  else if(field.startsWith('weight_limits.')){
   const leaf=field.slice('weight_limits.'.length),limits={...((data.weight_limits||{}) as Record<string,JSONValue>)}
   const exceptions={...((limits.not_applicable||{}) as Record<string,JSONValue>)};delete exceptions[leaf]
   limits.not_applicable=exceptions;limits[leaf]=value;data.weight_limits=limits
  }else data[field]=value
 }
 if(fields.has('fuel_burn_gph')){
  const conditions=options.conditions?.trim()||null
  if(conditions&&conditions.length>256)throw new Error('Fuel rate conditions must fit 256 characters.')
  data.fuel_burn_phase=options.phase!;data.fuel_burn_conditions=conditions;data.fuel_burn_source_id=source.id
 }
 return {kind,data,...(existing?{record:existing}:{})}
}
