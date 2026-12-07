import { useEffect, useId, useState, type ChangeEvent } from 'react'
import type { WBKind, WBRecordPage, WBStoredRecord } from '@aviation/shared-sdk/aviation/aircraft-library'
import { initialValue, recordName, resolveSchema, type JSONValue, type Schema, type FieldIssue } from '../services/weightBalanceCatalog'

const labels:Record<string,string>={
  icao:'ICAO type code',registration:'Tail number',type_id:'Aircraft type',configuration_id:'Configuration',
  configuration_revision:'Configuration revision',tail_id:'Individual aircraft',empty_record_id:'Empty-weight record',
  current_empty_record_id:'Current empty-weight record',source_id:'Primary source',source_ids:'Supporting sources',
  fuel_burn_source_id:'Fuel-burn source',empty_position:'Empty aircraft position',empty_weight_lb:'Empty weight (lb)',
  duration_hours:'Cruise time (hours)',planned_burn_gallons:'Total trip burn including taxi (US gal)',reserve_minutes:'Planned reserve time (minutes)',reserve_rate_mode:'Reserve rate choice',reserve_fuel_burn_gph:'Reserve burn (US gal/h, all engines)',reserve_fuel_burn_conditions:'Reserve-rate conditions',reserve_fuel_burn_source_id:'Reserve-rate source',
  fuel_burn_gph:'Fuel burn (US gal/h, all engines)',fuel_burn_conditions:'Fuel-burn conditions',
  occupants:'Total occupants (pilot and crew included)',assumed_occupant_weight_lb:'Assumed weight per occupant (lb)',
  occupant_weights_lb:'Individual occupant weights (lb)',baggage_weight_lb:'Total luggage (lb)',
  fuel_gallons:'Fuel to carry (US gal)',fuel_states:'Fuel loading states',tank_gallons:'Usable fuel by tank (US gal)',progress:'Path position (0 ramp, 1 landing)',takeoff_progress:'Takeoff path position',
  datum_id:'Datum identity',empty_weight_convention:'Empty-weight fuel convention',
  empty_weight_convention_missing:'Unknown convention',state:'Record status',review:'Review details',
  envelope:'CG envelope rows',moment_curve:'Fuel moment curve points',not_applicable:'Limits that do not apply',
  source_url:'Source URL',document_sha256:'Original document SHA-256',document_index_identity:'Document index identity',
  arm_in:'Arm (in)',moment_lb_in:'Moment (lb-in)',weight_lb:'Weight (lb)',forward_in:'Forward CG (in)',aft_in:'Aft CG (in)',
}
export const fieldLabel=(name:string)=>labels[name]||name.replace(/_/g,' ').replace(/\b(lb|gal|gph|in)\b/g,'($1)').replace(/^./,c=>c.toUpperCase())
const enumLabel=(value:JSONValue)=>String(value).replace(/[-_]/g,' ').replace(/^./,c=>c.toUpperCase())
const refKinds:Record<string,WBKind>={type_id:'type',configuration_id:'configuration',tail_id:'tail',empty_record_id:'empty_record',
  current_empty_record_id:'empty_record',source_id:'source',source_ids:'source',fuel_burn_source_id:'source',reserve_fuel_burn_source_id:'source'}
export type ReferenceSearch=(kind:WBKind,q:string,offset:number)=>Promise<WBRecordPage>
const object=(value:JSONValue|undefined):Record<string,JSONValue>=>value && typeof value==='object' && !Array.isArray(value)?value:{}

function ReferenceField({name,path,value,onChange,lookup,readReference,disabled,error}:{name:string;path:string;value:JSONValue|undefined;onChange:(value:JSONValue,row?:WBStoredRecord)=>void;lookup:ReferenceSearch;readReference?:(id:string)=>Promise<WBStoredRecord>;disabled:boolean;error?:string}) {
  const id=useId();const [query,setQuery]=useState('');const [rows,setRows]=useState<WBStoredRecord[]>([])
  const [next,setNext]=useState<number|null>(null);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('')
  const [selectedRow,setSelectedRow]=useState<WBStoredRecord|null>(null)
  useEffect(()=>{
    let live=true;setSelectedRow(null);setMessage('')
    if(typeof value==='string'&&value&&readReference)void readReference(value).then(row=>{
      if(live&&row.kind===refKinds[name])setSelectedRow(row)
    }).catch(e=>{if(live)setMessage(e instanceof Error?e.message:'Selected reference could not be read')})
    return ()=>{live=false}
  },[value,name,readReference])
  async function search(offset=0) {
    setBusy(true);setMessage('')
    try {const page=await lookup(refKinds[name],query,offset);setRows(offset?[...rows,...page.items]:page.items);setNext(page.next_offset)}
    catch(e){setMessage(e instanceof Error?e.message:'References could not be read')}
    finally{setBusy(false)}
  }
  return <div className="wb-field wb-reference" data-wb-path={path}>
    <label htmlFor={id}>{fieldLabel(name)}</label>
    <select id={id} value={typeof value==='string'?value:''} disabled={disabled} aria-invalid={!!error}
      onChange={e=>onChange(e.target.value||null,rows.find(row=>row.id===e.target.value))}>
      <option value="">Choose a record</option>
      {!!value&&!rows.some(row=>row.id===value)&&<option value={String(value)}>{selectedRow?`${recordName(selectedRow)} · revision ${selectedRow.revision}`:`Selected record · ${String(value)}`}</option>}
      {rows.map(row=>{const current=selectedRow?.id===row.id?selectedRow:row;return <option key={row.id} value={row.id}>{recordName(current)} · revision {current.revision}</option>})}
    </select>
    <div className="wb-inline">
      <input aria-label={`Search ${fieldLabel(name)}`} value={query} maxLength={128} disabled={disabled||busy} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void search()}}} placeholder="Search by name or identity"/>
      <button type="button" disabled={disabled||busy} onClick={()=>void search()}>{busy?'Finding…':'Find records'}</button>
      {next!==null&&<button type="button" disabled={disabled||busy} onClick={()=>void search(next)}>More matches</button>}
    </div>
    {(error||message)&&<span className="wb-error" role="alert">{error||message}</span>}
  </div>
}

interface FieldProps {
  name:string;schema:Schema;root:Schema;value:JSONValue|undefined;path:string;
  onChange:(value:JSONValue,row?:WBStoredRecord)=>void;lookup:ReferenceSearch;readReference?:(id:string)=>Promise<WBStoredRecord>;disabled:boolean;issues:FieldIssue[];
}
export function WeightBalanceField(props:FieldProps) {
  const {name,root,value,path,onChange,lookup,readReference,disabled,issues}=props
  const id=useId();const [branches,setBranches]=useState<Record<number,JSONValue>>({});const [mapKey,setMapKey]=useState('')
  let schema=resolveSchema(props.schema,root)
  const nullable=!!schema.anyOf?.some(s=>s.type==='null')
  if(nullable) {
    const choices=schema.anyOf!.filter(s=>s.type!=='null')
    schema=resolveSchema(choices.length===1?choices[0]:{oneOf:choices},root)
  }
  const error=issues.find(issue=>issue.path===path)?.message
  const label=fieldLabel(name)
  if(schema.const!==undefined)return null
  if(['receipt_id','subject_sha256'].includes(name))return <div className="wb-field" data-wb-path={path}><span>{name==='receipt_id'?'Issued review receipt':'Reviewed values digest'}</span><output>{value?String(value):'Not issued'}</output><span className="wb-muted">Created by recording a review of saved values.</span></div>
  if(refKinds[name]&&schema.type==='string')return <ReferenceField {...{name,path,value,onChange,lookup,readReference,disabled,error}}/>
  const alternatives=schema.oneOf||schema.anyOf
  if(alternatives) {
    if((value===null||value===undefined)&&nullable)return <div className="wb-field" data-wb-path={path}><span>{label}</span><button type="button" disabled={disabled} onClick={()=>onChange(initialValue(alternatives[0],root))}>Add {label.toLowerCase()}</button></div>
    const options=alternatives.map(s=>resolveSchema(s,root))
    const selected=Math.max(0,options.findIndex(s=>s.properties?.kind?.const===object(value).kind))
    return <fieldset className="wb-group" data-wb-path={path}><legend>{label}</legend>
      <label htmlFor={id}>Position basis</label><select id={id} disabled={disabled} value={selected} onChange={e=>{
        const index=Number(e.target.value);setBranches({...branches,[selected]:value??null});onChange(branches[index]??initialValue(options[index],root))
      }}>{options.map((option,index)=><option key={index} value={index}>{option.properties?.kind?.const==='arm'?'Arm from datum':'Unscaled moment'}</option>)}</select>
      <WeightBalanceField {...props} schema={options[selected]} name={name} />
      {nullable&&<button type="button" disabled={disabled} onClick={()=>onChange(null)}>Clear {label.toLowerCase()}</button>}
    </fieldset>
  }
  if(schema.type==='object') {
    if((value===null||value===undefined)&&nullable)return <div className="wb-field" data-wb-path={path}><span>{label}</span><button type="button" disabled={disabled} onClick={()=>onChange(initialValue(schema,root))}>Add {label.toLowerCase()}</button></div>
    const data=object(value)
    if(schema.properties)return <fieldset className="wb-group" data-wb-path={path}><legend>{label}</legend><div className="wb-fields">
      {Object.entries(schema.properties).map(([key,child])=><WeightBalanceField key={key} {...props} name={key} schema={child} value={data[key]} path={path?path+'.'+key:key}
        onChange={(v,row)=>onChange({...data,[key]:v},row)}/>)}
      {nullable&&<button type="button" disabled={disabled} onClick={()=>onChange(null)}>Clear {label.toLowerCase()}</button>}
    </div>{error&&<p className="wb-error" role="alert">{error}</p>}</fieldset>
    const keyOptions=schema.propertyNames?.enum
    const mapSchema=(key:string):Schema|undefined=>{
      const matches=Object.entries(schema.patternProperties||{}).filter(([pattern])=>new RegExp(pattern).test(key)).map(([,definition])=>definition)
      if(matches.length)return matches[0]
      return typeof schema.additionalProperties==='object'?schema.additionalProperties:schema.additionalProperties===false?undefined:{type:'string'}
    }
    const candidate=mapSchema(mapKey)
    const validKey=!!mapKey&&!!candidate&&(!keyOptions||keyOptions.includes(mapKey))&&
      (!schema.propertyNames?.maxLength||mapKey.length<=schema.propertyNames.maxLength)
    const full=schema.maxProperties!==undefined&&Object.keys(data).length>=schema.maxProperties
    return <fieldset className="wb-group" data-wb-path={path}><legend>{label}</legend>
      {Object.entries(data).map(([key,item])=><div className="wb-map-row" key={key}>
        <WeightBalanceField {...props} name={key} schema={mapSchema(key)||{type:'string'}} value={item} path={path+'.'+key} onChange={v=>onChange({...data,[key]:v})}/>
        <button type="button" disabled={disabled} aria-label={`Remove ${label} ${key}`} onClick={()=>{const next={...data};delete next[key];onChange(next)}}>Remove</button>
      </div>)}
      <div className="wb-inline">
        {keyOptions?<select aria-label={`New ${label} key`} disabled={disabled} value={mapKey} onChange={e=>setMapKey(e.target.value)}><option value="">Choose a limit</option>{keyOptions.map(key=><option key={String(key)} value={String(key)}>{fieldLabel(String(key))}</option>)}</select>:
          <input aria-label={`New ${label} key`} disabled={disabled} value={mapKey} maxLength={48} placeholder={name==='tank_gallons'?'Tank ID':'Station ID'} onChange={e=>setMapKey(e.target.value)}/>}
        <button type="button" disabled={disabled||full||!validKey||Object.prototype.hasOwnProperty.call(data,mapKey)} onClick={()=>{if(candidate){onChange({...data,[mapKey]:initialValue(candidate,root)});setMapKey('')}}}>Add entry</button>
      </div>{error&&<p className="wb-error" role="alert">{error}</p>}
    </fieldset>
  }
  if(schema.type==='array') {
    const rows=Array.isArray(value)?value:[];const child=schema.items||{type:'string'}
    return <fieldset className="wb-group" data-wb-path={path}><legend>{label} <small>({rows.length})</small></legend>
      {rows.map((item,index)=><details key={index} className="wb-array-row" open={rows.length<=3||undefined}>
        <summary>{label} · {index+1}</summary>
        <WeightBalanceField {...props} schema={child} name={name} value={item} path={path+'.'+index} onChange={(v,row)=>onChange(rows.map((old,i)=>i===index?v:old),row)}/>
        <button type="button" disabled={disabled} aria-label={`Remove ${label} ${index+1}`} onClick={()=>onChange(rows.filter((_,i)=>i!==index))}>Remove row</button>
      </details>)}
      {!rows.length&&<p className="wb-muted">No entries.</p>}
      <button type="button" disabled={disabled||(schema.maxItems!==undefined&&rows.length>=schema.maxItems)} onClick={()=>onChange([...rows,initialValue(child,root)])}>Add {label.toLowerCase()}</button>
      {error&&<p className="wb-error" role="alert">{error}</p>}
    </fieldset>
  }
  if(schema.type==='boolean')return <label className="wb-checkbox" data-wb-path={path}><input type="checkbox" checked={value===true} disabled={disabled} onChange={e=>onChange(e.target.checked)}/>{label}</label>
  const numeric=schema.type==='number'||schema.type==='integer'
  const multiline=name==='notes'||(!numeric&&(schema.maxLength||0)>500)
  const common={id,disabled,'aria-invalid':!!error,'aria-describedby':id+'-help',value:value===null||value===undefined?'':String(value),
    onChange:(e:ChangeEvent<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>)=>{
      const raw=e.target.value;onChange(raw===''&&nullable?null:numeric&&raw!==''&&Number.isFinite(Number(raw))?Number(raw):raw)
    }}
  return <div className="wb-field" data-wb-path={path}>
    <label htmlFor={id}>{label}{props.schema.description&&<span className="wb-sr-only">. {props.schema.description}</span>}</label>
    {schema.enum?<select {...common}><option value="">{nullable?'Not provided':'Choose a value'}</option>{schema.enum.map(v=><option key={String(v)} value={String(v)}>{enumLabel(v)}</option>)}</select>:
      multiline?<textarea {...common} rows={3} maxLength={schema.maxLength}/>:
      <input {...common} type={numeric?'number':schema.format==='date'?'date':'text'} step={schema.type==='integer'?1:'any'} min={schema.minimum} max={schema.maximum} maxLength={schema.maxLength}/>}
    <span id={id+'-help'} className={error?'wb-error':'wb-muted'} role={error?'alert':undefined}>
      {error|| (name==='fuel_burn_gph'?'Optional total for all engines. Blank means unknown.':nullable?'Optional · blank means not provided.':schema.description||'')}
    </span>
    {schema.format==='date-time'&&<button type="button" disabled={disabled} onClick={()=>onChange(new Date().toISOString())}>Use current time</button>}
  </div>
}

const sections: {title:string;fields:string[]}[]=[
  {title:'Identity',fields:['icao','name','title','source_kind','manufacturer','model_family','variant','registration','serial_number','type_id','configuration_id','configuration_revision','tail_id','current_empty_record_id','empty_record_id','basis','sample_class','airframe_context','independent_sample_id','observed_on']},
  {title:'Loading and geometry',fields:['seat_count','minimum_crew','datum_id','empty_weight_convention','empty_weight_lb','empty_position','measured_on','equipment_revision','stations','seats','required_crew_seat_ids','station_group_limits','weight_limits','envelope']},
  {title:'Mission load',fields:['calculation_mode','occupants','occupant_weight_mode','assumed_occupant_weight_lb','occupant_weights_lb','occupant_seat_ids','baggage_weight_lb','baggage_station_weights_lb']},
  {title:'Fuel',fields:['fuel_type','fuel_quantity_basis','fuel_tanks','fuel_loading_rules','fuel_states','takeoff_progress','fuel_input_mode','fuel_gallons','duration_hours','planned_burn_gallons','taxi_fuel_gallons','climb_fuel_gallons','reserve_minutes','reserve_rate_mode','reserve_fuel_burn_gph','reserve_fuel_burn_conditions','reserve_fuel_burn_source_id','fuel_burn_gph','fuel_burn_phase','fuel_burn_conditions','fuel_burn_source_id']},
  {title:'Source evidence',fields:['source_id','source_ids','source_url','document_id','document_sha256','document_index_identity','retrieved_at','effective_date','document_revision','page','section','registrations','lineage_id','extraction_method']},
  {title:'Status and notes',fields:['state','review','notes']},
]
export function WeightBalanceForm({schema,data,onChange,lookup,readReference,disabled,issues}:{schema:Schema;data:Record<string,JSONValue>;onChange:(value:Record<string,JSONValue>)=>void;lookup:ReferenceSearch;readReference?:(id:string)=>Promise<WBStoredRecord>;disabled:boolean;issues:FieldIssue[]}) {
  const properties=schema.properties||{}
  const declared=new Set(sections.flatMap(section=>section.fields))
  const groups=[...sections,{title:'Other record details',fields:Object.keys(properties).filter(name=>!declared.has(name))}]
  return <div className="wb-form-sections">{groups.map(section=>{
    const fields=section.fields.filter(name=>properties[name])
    if(!fields.length)return null
    return <fieldset key={section.title} className="wb-section"><legend>{section.title}</legend><div className="wb-fields">
      {fields.map(name=><WeightBalanceField key={name} name={name} schema={properties[name]} root={schema} value={data[name]} path={name} lookup={lookup} readReference={readReference} disabled={disabled} issues={issues}
        onChange={(value,row)=>onChange({...data,[name]:value,...(name==='configuration_id'&&row&&properties.configuration_revision?{configuration_revision:row.revision}:{})})}/>)}
    </div></fieldset>
  })}</div>
}
