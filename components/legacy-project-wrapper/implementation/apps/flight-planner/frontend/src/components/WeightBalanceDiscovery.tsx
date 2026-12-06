import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { WBStoredRecord, WBSourceDiscoveryPlan, WBSourceDiscoveryJob, WBSourceDiscoveryJobSummary, WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import WeightBalanceSourceReview from './WeightBalanceSourceReview'
import type {PreparedWBDraft} from '../services/weightBalanceImport'
import type {WBCandidatePreviewRequest} from '@aviation/shared-sdk/aviation/aircraft-library'
import { CatalogRequestError, recordName } from '../services/weightBalanceCatalog'

const message=(e:unknown)=>e instanceof Error?e.message:'The library could not be read. Try an explicit refresh.'
const words=(v:string)=>v.replace(/-/g,' ')
const date=(v:string)=>new Date(v).toLocaleString()
export default function WeightBalanceDiscovery({client,onManage,onPrepare}:{client:WeightBalanceCatalogClient;onManage:()=>void;onPrepare?:(draft:PreparedWBDraft)=>void}) {
 const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[types,setTypes]=useState<WBStoredRecord<'type'>[]>([])
 const [typeNext,setTypeNext]=useState<number|null>(null),[target,setTarget]=useState<WBStoredRecord<'type'>|null>(null)
 const [variant,setVariant]=useState(''),[maximum,setMaximum]=useState('5')
 const [plan,setPlan]=useState<WBSourceDiscoveryPlan|null>(null),[job,setJob]=useState<WBSourceDiscoveryJob|null>(null)
 const [jobs,setJobs]=useState<WBSourceDiscoveryJobSummary[]>([]),[jobNext,setJobNext]=useState<number|null>(null)
 const [historyRead,setHistoryRead]=useState(false),[uncertain,setUncertain]=useState(false),[reviewed,setReviewed]=useState(false)
 const [submitted,setSubmitted]=useState(false),[busy,setBusy]=useState(''),[error,setError]=useState('')
 const [numeric,setNumeric]=useState<WBCandidatePreviewRequest|null>(null)
 const epoch=useRef(0),gate=useRef(false)
 useEffect(()=>()=>{epoch.current++},[client])
 useEffect(()=>{setNumeric(null)},[job?.id])
 const locked=!!busy||uncertain
 function invalidate(){epoch.current++;setPlan(null);setSubmitted(false);setError('');setJobs([]);setJobNext(null);setHistoryRead(false);setReviewed(false)}
 async function perform(name:string,work:(version:number)=>Promise<void>){
  if(gate.current)return
  gate.current=true;setBusy(name);setError('');const version=epoch.current
  try{await work(version)}catch(e){if(version===epoch.current){
   setError(message(e))
   if(name==='queue'){
    if(e instanceof CatalogRequestError&&e.unconfirmed){setUncertain(true);setReviewed(false);setJobs([]);setJobNext(null);setHistoryRead(false)}
    else if(e instanceof CatalogRequestError&&e.status===409){setPlan(null);setSubmitted(false)}
   }
  }}finally{gate.current=false;setBusy('')}
 }
 async function lookup(more=false){
  await perform('types',async version=>{
   const text=more?applied:query
   const page=await client.list('type',{q:text,limit:20,offset:more?(typeNext??0):0})
   if(version!==epoch.current)return
   setTypes(old=>more?[...old,...page.items]:page.items);setTypeNext(page.next_offset);setApplied(text)
  })
 }
 function select(row:WBStoredRecord<'type'>){invalidate();setTarget(row);setJob(null)}
 async function reload(){
  if(!target)return
  invalidate()
  await perform('reload',async version=>{
   const row=await client.get(target.id)
   if(version!==epoch.current)return
   if(row.kind!=='type')throw new Error('The selected record is no longer an aircraft type.')
   setTarget(row as WBStoredRecord<'type'>)
  })
 }
 async function preview(){
  if(!target||uncertain)return
  setPlan(null);setSubmitted(false);setJobs([]);setJobNext(null);setHistoryRead(false)
  await perform('preview',async version=>{
   const count=Number(maximum)
   if(!Number.isSafeInteger(count)||count<1||count>5)throw new Error('Choose 1 to 5 originals.')
   if(Array.from(variant).some(char=>{const code=char.charCodeAt(0);return code<=31||code===127})||Array.from(variant).length>80)throw new Error('Use a variant of at most 80 characters without control characters.')
   const found=await client.discoveryPlan({type_id:target.id,expected_revision:target.revision,variant:variant.trim(),maximum:count})
   if(version===epoch.current)setPlan(found)
  })
 }
 async function queue(){
  if(!plan||!plan.provider.configured||submitted||uncertain)return
  await perform('queue',async version=>{
   const found=await client.createDiscoveryJob({...plan.input,expected_plan_sha256:plan.plan_sha256})
   if(version===epoch.current){setJob(found);setSubmitted(true);setJobs([]);setHistoryRead(false);setJobNext(null)}
  })
 }
 async function refresh(id=job?.id){
  if(!id)return
  await perform('job',async version=>{
   const found=await client.discoveryJob(id)
   if(version===epoch.current){
    setJob(found);setJobs(old=>old.map(row=>row.id===found.id?{...row,state:found.state,error:found.error,updated_at:found.updated_at,has_result:found.has_result}:row))
   }
  })
 }
 async function history(more=false){
  if(!target)return
  await perform('history',async version=>{
   const page=await client.discoveryJobs({type_id:target.id,limit:10,offset:more?(jobNext??0):0,
    ...(uncertain&&plan?{plan_sha256:plan.plan_sha256}:{})})
   if(version!==epoch.current)return
   setJobs(old=>more?[...old,...page.items]:page.items);setJobNext(page.next_offset);setHistoryRead(true);if(uncertain)setReviewed(true)
  })
 }
 function another(){
  if(busy||uncertain&&!reviewed)return
  invalidate();setUncertain(false);setJob(null)
 }
 const result=job?.result
 return <section className="wb-discovery" aria-label="Weight and balance source discovery">
  <header className="wb-planner-heading"><div><span className="wb-eyebrow">BUILD THE AIRCRAFT LIBRARY</span><h2>Find source data</h2><p>Target a GA type, review the search, then retain candidate originals.</p></div><span className="wb-badge">Up to 8 seats · applicability unverified</span></header>
  <div className="wb-discovery-grid"><div><section className="wb-card" aria-labelledby="wb-discovery-aircraft"><h3 id="wb-discovery-aircraft">Choose an aircraft type</h3>
   <form onSubmit={e=>{e.preventDefault();void lookup()}}><div className="wb-field"><label htmlFor="wb-discovery-query">Find source aircraft by ICAO or name</label><div className="wb-inline"><input id="wb-discovery-query" maxLength={128} value={query} disabled={locked} onChange={e=>{invalidate();setQuery(e.target.value);setTarget(null);setTypes([]);setTypeNext(null)}}/><button disabled={locked}>Find source aircraft</button></div></div></form>
   <ul className="wb-records">{types.map(row=><li key={row.id}><button type="button" disabled={locked} aria-pressed={target?.id===row.id} onClick={()=>select(row)}><strong>{recordName(row)}</strong><small>Aircraft type · revision {row.revision}</small></button></li>)}</ul>
   {typeNext!==null&&<button type="button" disabled={locked} onClick={()=>void lookup(true)}>More source aircraft</button>}
   {!target&&<p className="wb-muted">Find and select a saved type. Create a missing type in Manage W&B data.</p>}
   {target&&<><p className="wb-notice">Selected type: {recordName(target)} · revision {target.revision}</p><button type="button" disabled={locked} onClick={()=>void reload()}>Reload selected type</button>
    <div className="wb-fields wb-discovery-inputs"><div className="wb-field"><label htmlFor="wb-discovery-variant">Variant or model detail (optional)</label><input id="wb-discovery-variant" value={variant} maxLength={80} disabled={locked} onChange={e=>{invalidate();setVariant(e.target.value)}}/></div>
    <div className="wb-field"><label htmlFor="wb-discovery-maximum">Maximum originals to retain</label><input id="wb-discovery-maximum" type="number" min="1" max="5" step="1" value={maximum} disabled={locked} onChange={e=>{invalidate();setMaximum(e.target.value)}}/></div></div>
    <div className="wb-actions"><button type="button" disabled={locked} onClick={()=>void preview()}>Preview source search</button><button type="button" disabled={!!busy} onClick={()=>void history()}>Read stored discovery jobs</button></div></>}
   <p><Link to="/aircraft-library">Open aircraft document library</Link></p><button type="button" disabled={!!busy} onClick={onManage}>Manage loading data</button>
  </section>
  {plan&&<section className="wb-card" aria-label="Source search preview"><h3>Review this source search</h3><p>{plan.type.icao} · {plan.type.name||'Aircraft type'} · revision {plan.type.revision}</p>
   <p className={plan.provider.configured?'wb-notice':'wb-error-box'}>Search provider: {plan.provider.status}{plan.provider.provider?' · '+plan.provider.provider:''}. {!plan.provider.configured?'A configured search provider is required before a job can be queued.':'Preview has not executed these queries.'}</p>
   <ol className="wb-source-queries">{plan.source_plan.queries.map(query=><li key={query}>{query}</li>)}</ol>
   <dl className="wb-source-limits"><div><dt>Search budget</dt><dd>{plan.limits.queries} queries · up to {plan.limits.results_per_query} results each · {plan.limits.candidates} candidates</dd></div><div><dt>Source budget</dt><dd>{plan.limits.source_requests} requests · {plan.limits.requests_per_host} per host · {plan.limits.candidate_attempts} candidate attempts · {plan.limits.links_per_page} PDF links per page</dd></div><div><dt>Transfer limits</dt><dd>{plan.limits.pdf_bytes/1048576} MiB per PDF · {plan.limits.html_bytes/1048576} MiB per page · {plan.limits.source_bytes/1048576} MiB total source bodies · {plan.limits.search_response_bytes/1048576} MiB per search response</dd></div><div><dt>Time and retention</dt><dd>{plan.limits.deadline_seconds} second cooperative budget · at least {plan.limits.host_interval_seconds} second between host requests · up to {plan.input.maximum??5} originals</dd></div></dl>
   <p>New originals receive native-text indexing only. Models and OCR are not invoked. Aircraft identity, variant, rights, page values and the eight-seat scope need review.</p>
   <details><summary>Exact plan identifier</summary><p>{plan.plan_sha256}</p></details>
   <button className="wb-primary" type="button" disabled={!!busy||uncertain||submitted||!plan.provider.configured} onClick={()=>void queue()}>Queue this source search</button>
   {submitted&&<p role="status">Submission recorded. Refresh this job manually to check progress.</p>}
  </section>}
  {uncertain&&<section className="wb-card wb-error-box" aria-label="Unconfirmed source search"><h3>Submission unconfirmed</h3><p>The job may have been queued. Inputs and repeat submission are held until you inspect stored jobs for this exact plan.</p><button type="button" disabled={!!busy} onClick={()=>void history()}>Read jobs for submitted plan</button>
   {reviewed&&<><p>A bounded page cannot prove that no job exists. Inspect any matching job before preparing another search, which could repeat provider requests.</p><button type="button" disabled={!!busy} onClick={another}>I reviewed stored jobs; prepare another search</button></>}</section>}
  {plan&&!uncertain&&submitted&&<button type="button" disabled={!!busy} onClick={another}>Prepare another source search</button>}
  </div><div>
  {busy&&<p role="status">{busy==='queue'?'Submitting one source search…':busy==='preview'?'Preparing query preview…':'Reading source discovery…'}</p>}
  {error&&<div role="alert" className="wb-error-box">{error}</div>}
  {historyRead&&<section className="wb-card" aria-label="Stored discovery jobs"><h3>Stored discovery jobs</h3><p>{uncertain?'Filtered to the exact submitted plan.':'For the selected aircraft type.'} Read only when requested.</p>
   {!jobs.length&&<p>No matching jobs on this bounded page. This does not prove that an uncertain submission was never stored.</p>}
   <ul className="wb-records">{jobs.map(row=><li key={row.id}><button type="button" disabled={!!busy} aria-pressed={job?.id===row.id} onClick={()=>void refresh(row.id)}><strong>{row.type.icao} · {words(row.state)}</strong><small>{row.id} · {date(row.created_at)} · revision {row.type.revision}</small></button></li>)}</ul>
   {jobNext!==null&&<button type="button" disabled={!!busy} onClick={()=>void history(true)}>More discovery jobs</button>}</section>}
  {job?<section className="wb-card" aria-label="Source discovery job"><div className="wb-result-heading"><div><span className="wb-eyebrow">SOURCE ACQUISITION</span><h3>{words(job.state)} source search</h3></div><button type="button" disabled={!!busy} onClick={()=>void refresh()}>Refresh source job</button></div>
   <p>{job.type.icao} · {job.type.name||'Aircraft type'} · revision {job.type.revision}{job.request.variant?' · '+job.request.variant:''}</p><p className="wb-muted">{job.id}<br/>Created {date(job.created_at)}<br/>Updated {date(job.updated_at)}</p>
   {job.error&&<p className="wb-error-box">{job.error}</p>}
   {!result&&<p>{job.state==='queued'||job.state==='running'?'No completed result yet. Refresh when you want to check again.':'No source result is available. Inspect the failure before explicitly planning another search.'}</p>}
   {result&&<><p className="wb-notice">{result.unique_originals} unique originals retained. Numeric W&B records created: {result.numeric_records_created}. Candidate sources require review before use.</p>
    <dl className="wb-source-limits"><div><dt>Bounded coverage</dt><dd>{result.queries_attempted} queries attempted · {result.candidate_attempts} candidates attempted · {result.rejected_candidates} rejected candidates</dd></div><div><dt>Source requests</dt><dd>{result.coverage.source_request_attempts} requests across {result.coverage.hosts} hosts · {result.coverage.consumed_source_body_bytes.toLocaleString()} source-body bytes</dd></div></dl>
    <p>This search is incomplete coverage of one aircraft type. {result.limit_reached?'The original-retention limit was reached. ':''}{result.attempt_limit_reached?'The candidate-attempt limit was reached. ':''}{result.coverage.bound_refusals.length?'Stopped or refused by: '+result.coverage.bound_refusals.map(words).join(', ')+'.':''}</p>
    <h4>Retained originals and native indexing</h4>{!result.indexing.length&&<p>No originals available for native indexing.</p>}<ul className="wb-source-outcomes">{result.indexing.map(row=><li key={row.document_id}><strong>{words(row.action)} · {row.status}</strong><dl><dt>Document</dt><dd>{row.document_id}</dd><dt>Original SHA256</dt><dd>{row.sha256}</dd>{row.index_identity&&<><dt>Index identity</dt><dd>{row.index_identity}</dd></>}{row.representative_document_id&&<><dt>Representative original</dt><dd>{row.representative_document_id}</dd></>}</dl>{row.error&&<p>{row.error}</p>}{onPrepare&&row.index_identity&&['indexed','partial'].includes(row.status)&&<button type="button" disabled={!!busy||uncertain} onClick={()=>setNumeric({type_id:job.type.id,expected_revision:job.type.revision,document_id:row.document_id,expected_sha256:row.sha256,expected_index_identity:row.index_identity!})}>Review numeric data</button>}</li>)}</ul>
    <details><summary>Acquisition outcomes ({result.results.length})</summary><ul className="wb-source-outcomes">{result.results.map((row,i)=><li key={i}><strong>{words(row.status)}</strong>{row.url&&<p><a href={row.url} target="_blank" rel="noreferrer noopener">{row.url}</a></p>}{row.document_id&&<p>{row.document_id}</p>}{row.error&&<p>{row.error}</p>}{row.pdf_links!==null&&row.pdf_links!==undefined&&<p>{row.pdf_links} PDF links found</p>}</li>)}</ul></details>
    {result.search_errors.length>0&&<details open><summary>Search errors ({result.search_errors.length})</summary><ul>{result.search_errors.map((row,i)=><li key={i}><p>{row.query}</p><p>{row.error}</p></li>)}</ul></details>}
    <p>{result.next_action}</p></>}
   <p className="wb-muted">Retained documents are candidates. No source review, numeric promotion or flight approval is implied.</p>
  </section>:<section className="wb-card wb-planner-empty"><h3>Build a reviewable source library</h3><p>Preview a type-specific search, queue it explicitly, then refresh its status. Originals and indexing outcomes appear here. Numeric aircraft values remain in the reviewed W&B data workflow.</p></section>}
  {numeric&&onPrepare&&<WeightBalanceSourceReview key={numeric.document_id+'/'+numeric.expected_index_identity} client={client} input={numeric} onPrepare={onPrepare} disabled={!!busy||uncertain}/>}
  </div></div>
 </section>
}
