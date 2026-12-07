import {useEffect,useRef,useState} from 'react'
import type {WBCandidatePreview,WBCandidatePreviewRequest,WBCurrentRecord,WBKind,WBStoredRecord,WeightBalanceCatalogClient} from '@aviation/shared-sdk/aviation/aircraft-library'
import {recordName} from '../services/weightBalanceCatalog'
import {importFields,matchingSource,numericDraft,sourceDraft,type ImportKind,type PreparedWBDraft} from '../services/weightBalanceImport'

function RecordPicker({client,kind,label,eligible,onSelect,disabled}:{client:WeightBalanceCatalogClient;kind:WBKind;label:string;eligible:(row:WBStoredRecord)=>boolean;onSelect:(row:WBCurrentRecord|null)=>void;disabled:boolean}){
 const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[rows,setRows]=useState<WBStoredRecord[]>([])
 const [next,setNext]=useState<number|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[searched,setSearched]=useState(false)
 const epoch=useRef(0),generation=useRef<number|null>(null),gate=useRef(false)
 useEffect(()=>()=>{epoch.current++},[])
 async function lookup(more=false){
  if(gate.current)return
  gate.current=true;setBusy(true);setError('');const version=epoch.current
  try{
   const page=await client.list(kind,{q:more?applied:query,limit:20,offset:more?(next??0):0})
   if(version!==epoch.current)return
   if(more&&generation.current!==page.catalog_revision)throw new Error('Records changed while paging. Find again to refresh.')
   generation.current=page.catalog_revision;setRows(old=>more?[...old,...page.items]:page.items)
   setNext(page.next_offset);setApplied(more?applied:query);setSearched(true)
  }catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'Records could not be read.')}
  finally{gate.current=false;setBusy(false)}
 }
 async function choose(row:WBStoredRecord){
  if(gate.current)return
  gate.current=true;setBusy(true);setError('');onSelect(null);const version=epoch.current
  try{
   const current=await client.get(row.id)
   if(version!==epoch.current)return
   if(current.kind!==kind||!eligible(current))throw new Error('The stored record no longer matches this source or aircraft context.')
   onSelect(current)
  }catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'Selected record could not be read.')}
  finally{gate.current=false;setBusy(false)}
 }
 return <section className="wb-import-picker" aria-label={label}>
  <form onSubmit={e=>{e.preventDefault();void lookup()}}><label>{label}<div className="wb-inline"><input aria-label={label+' query'} value={query} maxLength={128} disabled={disabled||busy} onChange={e=>{epoch.current++;setQuery(e.target.value);setRows([]);setNext(null);setSearched(false);onSelect(null)}}/><button disabled={disabled||busy}>Find {label.toLowerCase()}</button></div></label></form>
  {searched&&!rows.length&&<p>No matching records on this page. Change the search or create the missing record in the manager.</p>}
  <ul className="wb-records">{rows.map(row=><li key={row.id}><button type="button" disabled={disabled||busy||!eligible(row)} onClick={()=>void choose(row)}><strong>{recordName(row)}</strong><small>Revision {row.revision}{eligible(row)?'':' · does not match this source/aircraft context'}</small></button></li>)}</ul>
  {next!==null&&<button type="button" disabled={disabled||busy} onClick={()=>void lookup(true)}>More {label.toLowerCase()}</button>}
  {busy&&<p role="status">Reading records…</p>}{error&&<p role="alert" className="wb-error">{error}</p>}
 </section>
}
const kinds:{value:ImportKind;label:string}[]=[{value:'observation',label:'Candidate observation'},{value:'estimate',label:'Planning reference estimate'},
 {value:'configuration',label:'Configuration limits / seats / GPH'},{value:'empty_record',label:'Specific aircraft empty record'},{value:'tail',label:'Specific aircraft GPH correction'},{value:'type',label:'Aircraft type GPH correction'}]
type Phase=''|'cruise'|'climb'|'taxi'|'mixed'|'unspecified'
export default function WeightBalanceSourceReview({client,input,onPrepare,disabled=false}:{client:WeightBalanceCatalogClient;input:WBCandidatePreviewRequest;onPrepare:(draft:PreparedWBDraft)=>void;disabled?:boolean}){
 const [typeRevision,setTypeRevision]=useState(input.expected_revision),[pages,setPages]=useState(''),[preview,setPreview]=useState<WBCandidatePreview|null>(null)
 const [anchorID,setAnchorID]=useState(''),[mapping,setMapping]=useState<Record<string,string>>({}),[source,setSource]=useState<WBCurrentRecord|null>(null)
 const [kind,setKind]=useState<ImportKind>('observation'),[config,setConfig]=useState<WBCurrentRecord<'configuration'>|null>(null),[tail,setTail]=useState<WBCurrentRecord<'tail'>|null>(null)
 const [newConfig,setNewConfig]=useState(true),[name,setName]=useState(''),[basis,setBasis]=useState<''|'handbook-example'|'published-typical'|'manual-assumption'>('')
 const [allEngines,setAllEngines]=useState(false),[phase,setPhase]=useState<Phase>(''),[conditions,setConditions]=useState('')
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const epoch=useRef(0),gate=useRef(false)
 useEffect(()=>()=>{epoch.current++},[])
 const locked=disabled||!!busy,anchor=preview?.facts.find(f=>f.id===anchorID)
 function invalidate(){setAllEngines(false);setPhase('');setConditions('');epoch.current++;setPreview(null);setMapping({});setSource(null);setAnchorID('');setError('');setNotice('')}
 async function perform(task:string,work:(version:number)=>Promise<void>){
  if(gate.current||disabled)return
  gate.current=true;setBusy(task);setError('');setNotice('');const version=epoch.current
  try{await work(version)}catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'The numeric source could not be read.')}
  finally{gate.current=false;setBusy('')}
 }
 async function load(after=0){
  setPreview(null);setSource(null);setMapping({});setAnchorID('');setAllEngines(false);setPhase('');setConditions('')
  await perform('preview',async version=>{
   let selected:number[]|undefined
   if(pages.trim()){
    if(!/^\d+(?:\s*,\s*\d+)*$/.test(pages.trim()))throw new Error('Enter unique page numbers separated by commas, or leave blank for automatic pages.')
    selected=pages.split(',').map(Number)
    if(selected.length>10||new Set(selected).size!==selected.length||selected.some(p=>p<1||p>1500))throw new Error('Choose 1 to 10 unique page numbers between 1 and 1500.')
   }
   const value=await client.sourceCandidates({...input,expected_revision:typeRevision,pages:selected??null,after_page:selected?0:after})
   if(version===epoch.current){setPreview(value);setAnchorID(value.facts[0]?.id||'')}
  })
 }
 async function reloadType(){
  invalidate()
  await perform('reload',async version=>{
   const row=await client.get(input.type_id)
   if(row.kind!=='type')throw new Error('The aircraft type is no longer available.')
   if(version===epoch.current){setTypeRevision(row.revision);setNotice('Type revision reloaded. Preview the source again before mapping values.')}
  })
 }
 async function recheck(){
  if(!preview||!anchor||!preview.fingerprint)throw new Error('Preview and choose a source page first.')
  const fresh=await client.sourceCandidates(preview.request)
  if(fresh.fingerprint!==preview.fingerprint)throw new Error('The source preview changed. Preview again before preparing a draft.')
  return fresh
 }
 async function prepareSource(){
  await perform('prepare',async version=>{
   const fresh=await recheck(),fact=fresh.facts.find(f=>f.id===anchorID)
   if(!fact)throw new Error('The selected source quantity is no longer available.')
   if(version===epoch.current){onPrepare(sourceDraft(fresh,fact));setNotice('Separate source draft prepared. Save and review it in the manager, then return and find its saved association.')}
  })
 }
 async function prepareNumeric(){
  await perform('prepare',async version=>{
   if(!source)throw new Error('Find and select the saved source association first.')
   if(kind==='configuration'&&!newConfig&&!config)throw new Error('Choose the existing configuration before preparing its correction.')
   const fresh=await recheck(),fact=fresh.facts.find(f=>f.id===anchorID)
   if(version!==epoch.current)return
   const savedSource=await client.get(source.id)
   if(version!==epoch.current)return
   let existing:WBCurrentRecord|null=kind==='configuration'&&!newConfig?config:kind==='tail'?tail:null
   if(kind==='type')existing=await client.get(input.type_id)
   if(!fact)throw new Error('The source quantity is no longer available.')
   const draft=numericDraft(fresh,{kind,anchor:fact,source:savedSource,mapping,configuration:config,tail,existing,name,basis,allEngines,phase,conditions})
   if(version===epoch.current){onPrepare(draft);setNotice('Separate numeric candidate draft prepared. Inspect every field, save explicitly and review the saved values in the manager.')}
  })
 }
 const choices=preview?Array.from(new Map(preview.facts.map(f=>[f.page+'/'+f.method,f])).values()):[]
 const rateMapped=Object.values(mapping).includes('fuel_burn_gph')
 return <section className="wb-card wb-numeric-review" aria-label="Numeric source review">
  <h3>Numeric source review</h3><p>Inspect source evidence before preparing a record. Nothing is saved by this panel.</p>
  <details><summary>Retained source identity</summary><p>{input.document_id}<br/>{input.expected_sha256}<br/>{input.expected_index_identity}</p><p>Aircraft type revision {typeRevision}. Applicability, revision, units and rights still require review.</p></details>
  <div className="wb-field"><label htmlFor="wb-import-pages">Source pages (optional, comma-separated)</label><input id="wb-import-pages" value={pages} maxLength={60} disabled={locked} placeholder="Automatic relevant pages" onChange={e=>{invalidate();setPages(e.target.value)}}/></div>
  <div className="wb-actions"><button type="button" disabled={locked} onClick={()=>void load()}>Preview numeric quantities</button><button type="button" disabled={locked} onClick={()=>void reloadType()}>Reload source aircraft type</button></div>
  {busy&&<p role="status">{busy==='prepare'?'Rechecking source and preparing draft…':'Reading numeric source…'}</p>}
  {error&&<p role="alert" className="wb-error-box">{error}</p>}{notice&&<p role="status" className="wb-notice">{notice}</p>}
  {preview&&<><p className="wb-notice">{preview.status==='indeterminate'?'Source verification was exhausted. No quantities can be used.':preview.status==='no-candidates'?'No supported quantities on this page window. Inspect the original or choose other pages.':'Unreviewed quantities only. No numeric record or measured sample has been created.'}</p>
   <ul>{preview.limitations.map(reason=><li key={reason}>{reason.replace(/-/g,' ')}</li>)}</ul>
   {preview.pages.some(p=>p.limitations.length>0)&&<details><summary>Page limitations</summary><ul>{preview.pages.map(p=><li key={p.page}>Page {p.page}: {p.limitations.join(', ')||'No parser limitation reported'}</li>)}</ul></details>}
   {preview.document.context&&<details><summary>Unverified document context</summary><dl>{Object.entries(preview.document.context).filter(([,v])=>Array.isArray(v)?v.length:!!v).map(([key,value])=><div key={key}><dt>{key.replace(/_/g,' ')}</dt><dd>{Array.isArray(value)?value.join(', '):value}</dd></div>)}</dl></details>}
   {preview.next_after_page!==null&&<button type="button" disabled={locked} onClick={()=>void load(preview.next_after_page!)}>Next relevant source pages</button>}
   {!!choices.length&&<><div className="wb-field"><label htmlFor="wb-import-source-page">Source association page and extraction method</label><select id="wb-import-source-page" value={anchorID} disabled={locked} onChange={e=>{setAnchorID(e.target.value);setMapping({});setSource(null);setNotice('');setAllEngines(false);setPhase('');setConditions('')}}>{choices.map(f=><option key={f.id} value={f.id}>Page {f.page} · {f.method}</option>)}</select></div>
    <button type="button" disabled={locked} onClick={()=>void prepareSource()}>Prepare source record draft</button>
    {anchor&&<><RecordPicker key={preview.fingerprint+'/'+anchor.page+'/'+anchor.method+'/source'} kind="source" label="Saved source associations" client={client} disabled={locked}
      eligible={row=>matchingSource(preview,anchor,row as WBCurrentRecord)} onSelect={setSource}/>
     {source&&<p className="wb-notice">Selected source: {recordName(source)} · revision {source.revision}. {source.review_status==='current'?'Its saved values have a current review.':'Source review is pending; imported candidates will not be admitted by this selection.'}</p>}
     <fieldset className="wb-calculation-options" disabled={locked}><legend>Prepare numeric record</legend>
      <div className="wb-fields"><div className="wb-field"><label htmlFor="wb-import-kind">Numeric destination</label><select id="wb-import-kind" value={kind} onChange={e=>{setKind(e.target.value as ImportKind);setMapping({});setConfig(null);setTail(null);setAllEngines(false);setPhase('')}}>{kinds.map(k=><option key={k.value} value={k.value}>{k.label}</option>)}</select></div>
      {(kind==='estimate'||kind==='configuration'&&newConfig)&&<div className="wb-field"><label htmlFor="wb-import-name">Imported record name</label><input id="wb-import-name" value={name} maxLength={256} onChange={e=>setName(e.target.value)}/></div>}
      {kind==='estimate'&&<div className="wb-field"><label htmlFor="wb-import-basis">Explicit reference basis</label><select id="wb-import-basis" value={basis} onChange={e=>setBasis(e.target.value as typeof basis)}><option value="">Choose a basis</option><option value="handbook-example">Handbook example</option><option value="published-typical">Published typical value</option><option value="manual-assumption">Manual planning assumption</option></select></div>}
      </div>
      {kind==='configuration'&&<label className="wb-checkbox"><input type="checkbox" checked={newConfig} onChange={e=>{setNewConfig(e.target.checked);setConfig(null);setMapping({})}}/>Create a new configuration draft</label>}
      {kind!=='type'&&!(kind==='configuration'&&newConfig)&&<RecordPicker key={kind+'/config'} client={client} kind="configuration" label="Aircraft configurations" disabled={locked}
       eligible={row=>row.kind==='configuration'&&row.data.type_id===preview.request.type_id}
       onSelect={row=>{setConfig(row?.kind==='configuration'?row:null);setTail(null)}}/>}
      {config&&<p>Selected configuration: {recordName(config)} · revision {config.revision}</p>}
      {(kind==='tail'||kind==='empty_record')&&config&&<RecordPicker key={kind+'/'+config.id+'/'+config.revision} client={client} kind="tail" label="Specific aircraft" disabled={locked}
       eligible={row=>row.kind==='tail'&&row.data.configuration_id===config.id&&row.data.configuration_revision===config.revision}
       onSelect={row=>setTail(row?.kind==='tail'?row:null)}/>}
      {tail&&<p>Selected tail: {recordName(tail)} · revision {tail.revision}</p>}
      <p className="wb-muted">Map only values supported by this page. Add stations, tanks, envelope, datum, convention and aircraft identity explicitly in the manager. Observations remain candidates.</p>
      <ul className="wb-quantity-cards">{preview.facts.filter(f=>f.page===anchor.page&&f.method===anchor.method).map((f,i)=><li key={f.id}><article>
       <h4>Quantity {i+1}: {f.canonical.value.toLocaleString(undefined,{maximumFractionDigits:6})} {f.canonical.unit==='count'?'seats':f.canonical.unit}</h4><blockquote>{f.quote}</blockquote>
       <p>Source literal: {f.raw_number} {f.raw_unit} · page {f.page} ({f.page_label}) · {f.method}</p><small>Passage {f.passage_id} · offsets {f.start}–{f.end} · {f.review_status}</small>
       <details><summary>Context and exact conversion</summary><pre>{f.context}</pre><p>Canonical {f.canonical.decimal} {f.canonical.unit}<br/>Exact ratio {f.canonical.numerator} / {f.canonical.denominator}</p><small>{f.id}</small></details>
       {!!f.warnings.length&&<ul>{f.warnings.map(w=><li key={w}>{w.replace(/-/g,' ')}</li>)}</ul>}
       <div className="wb-field"><label htmlFor={'wb-import-map-'+i}>Map quantity {i+1} to</label><select id={'wb-import-map-'+i} value={mapping[f.id]||''} onChange={e=>{if(e.target.value==='fuel_burn_gph'||mapping[f.id]==='fuel_burn_gph')setAllEngines(false);setMapping(old=>({...old,[f.id]:e.target.value}))}}><option value="">Leave unmapped</option>{importFields.filter(field=>field.kinds.includes(kind)&&field.dimension===f.canonical.dimension).map(field=><option key={field.field} value={field.field}>{field.label}</option>)}</select></div>
      </article></li>)}</ul>
      {rateMapped&&<div className="wb-group"><label className="wb-checkbox"><input type="checkbox" checked={allEngines} onChange={e=>setAllEngines(e.target.checked)}/>Rate is total aircraft consumption across all engines.</label><div className="wb-fields"><div className="wb-field"><label htmlFor="wb-import-phase">Imported fuel rate phase</label><select id="wb-import-phase" value={phase} onChange={e=>setPhase(e.target.value as Phase)}><option value="">Choose phase</option>{['cruise','climb','taxi','mixed','unspecified'].map(p=><option key={p} value={p}>{p}</option>)}</select></div><div className="wb-field"><label htmlFor="wb-import-conditions">Imported fuel rate conditions (optional)</label><input id="wb-import-conditions" value={conditions} maxLength={256} onChange={e=>setConditions(e.target.value)}/></div></div></div>}
      {kind==='configuration'&&!newConfig&&<p className="wb-notice">Saving changed configuration values creates a new revision. Linked aircraft/empty records may need explicit rebind.</p>}
      <button type="button" className="wb-primary" disabled={locked||!source} onClick={()=>void prepareNumeric()}>Prepare numeric candidate draft</button>
     </fieldset></>}
   </>}
  </>}
  <p className="wb-muted">Save, correct and review prepared drafts in Manage W&B data. Candidate imports are not source admission, independent measured samples or flight approval.</p>
 </section>
}
