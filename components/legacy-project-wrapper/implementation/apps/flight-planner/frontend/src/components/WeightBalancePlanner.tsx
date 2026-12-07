import { useEffect, useRef, useState } from 'react'
import type { WBCurrentRecord, WBStoredRecord, WBCalculationReport, WBMissionSearchPage, WBMissionSearchRequest, WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import { CatalogRequestError, recordName } from '../services/weightBalanceCatalog'
import { newPlanningDraft, planningMission, planningDraftFromRecord, PlanningInputError, type PlanningDraft } from '../services/weightBalancePlanning'
import WeightBalanceReport from './WeightBalanceReport'

type Entry='type'|'tail'|'mission'
const errorText=(e:unknown)=>e instanceof Error?e.message:'The request could not be completed. Your draft is retained.'
const display=(v:number|null)=>v===null?'Unknown':v.toLocaleString(undefined,{maximumFractionDigits:1})
export default function WeightBalancePlanner({client,onManage}:{client:WeightBalanceCatalogClient;onManage:()=>void}) {
 const [entry,setEntry]=useState<Entry>('mission'),[draft,setDraft]=useState(newPlanningDraft)
 const [saved,setSaved]=useState<WBCurrentRecord<'mission'>|null>(null),[dirty,setDirty]=useState(true)
 const [query,setQuery]=useState(''),[applied,setApplied]=useState(''),[rows,setRows]=useState<WBStoredRecord[]>([])
 const [next,setNext]=useState<number|null>(null),[target,setTarget]=useState<WBStoredRecord|null>(null)
 const [policy,setPolicy]=useState<WBMissionSearchRequest['reference_policy']>('empirical-only'),[candidateRate,setCandidateRate]=useState(false)
 const [report,setReport]=useState<WBCalculationReport|null>(null),[page,setPage]=useState<WBMissionSearchPage|null>(null)
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[fieldError,setFieldError]=useState('')
 const [reconcile,setReconcile]=useState(false),[checked,setChecked]=useState(false),[stored,setStored]=useState<WBStoredRecord[]>([])
 const epoch=useRef(0),gate=useRef(false)
 useEffect(()=>()=>{epoch.current++},[])
 const invalidate=()=>{epoch.current++;setReport(null);setPage(null);setError('');setFieldError('')}
 function change<K extends keyof PlanningDraft>(key:K,value:PlanningDraft[K]){
   invalidate();setDraft(old=>({...old,[key]:value}));setDirty(true);if(reconcile)setChecked(false)
 }
 function mode(value:Entry){invalidate();setEntry(value);setTarget(null);setQuery('');setRows([]);setNext(null)}
 async function perform(name:string,work:(version:number)=>Promise<void>){
   if(gate.current)return
   gate.current=true;setBusy(name);setError('');const version=epoch.current
   try{await work(version)}catch(e){if(version===epoch.current){
     setError(errorText(e))
     if(e instanceof PlanningInputError){setFieldError(e.field);requestAnimationFrame(()=>document.getElementById('wb-plan-'+e.field)?.focus())}
     if(name==='save'&&e instanceof CatalogRequestError&&(e.unconfirmed||e.status===409||e.status===404)){setReconcile(true);setChecked(false)}
   }}finally{gate.current=false;setBusy('')}
 }
 async function lookup(more=false){
   if(entry==='mission')return
   await perform('lookup',async version=>{
     const search=more?applied:query
     const found=await client.list(entry,{q:search,offset:more?(next??0):0,limit:20})
     if(version!==epoch.current)return
     setRows(old=>more?[...old,...found.items]:found.items);setApplied(search);setNext(found.next_offset)
   })
 }
 async function save(){
   if(saved&&!dirty||reconcile&&(!checked||saved))return
   await perform('save',async version=>{
     const data=planningMission(draft,saved?.data)
     const result=saved?await client.update(saved.id,'mission',data,saved.revision):await client.create('mission',data)
     if(version!==epoch.current)return
     if(result.kind!=='mission'||saved&&(result.id!==saved.id||result.revision<=saved.revision))throw new CatalogRequestError('The saved load reply could not be confirmed. Read stored loads before trying again.',undefined,true)
     try{planningDraftFromRecord(result)}catch{throw new CatalogRequestError('The saved load values could not be confirmed. Read stored loads before trying again.',undefined,true)}
     setSaved(result);setDirty(false);setReconcile(false);setStored([]);setChecked(false);setReport(null);setPage(null)
   })
 }
 async function readback(){
   await perform('readback',async version=>{
     try{
       const found=saved?[await client.get(saved.id)]:(await client.list('mission',{q:Array.from(draft.name.trim()).slice(0,128).join(''),limit:20})).items
       if(version===epoch.current){setStored(found);setChecked(true)}
     }catch(e){
       if(saved&&e instanceof CatalogRequestError&&e.status===404&&version===epoch.current){setSaved(null);setStored([]);setChecked(true);setError('The stored load was deleted. Your draft is retained; you can explicitly save it as a new load.')}
       else throw e
     }
   })
 }
 async function adopt(row:WBStoredRecord,keep=false){
   invalidate()
   await perform('readback',async version=>{
     const current=await client.get(row.id)
     const loaded=planningDraftFromRecord(current)
     if(version!==epoch.current||current.kind!=='mission')return
     setSaved(current);if(!keep)setDraft(loaded)
     setDirty(keep);setReconcile(false);setChecked(false);setStored([])
   })
 }
 function fresh(){
   if(busy||dirty||reconcile)return
   invalidate();setDraft(newPlanningDraft());setSaved(null);setDirty(true);setStored([]);setChecked(false)
 }
 async function assess(more=false){
   if(!saved||dirty||reconcile||entry!=='mission'&&!target)return
   const cursor=more?page?.next_cursor:null
   const version=epoch.current;setReport(null);setPage(null)
   await perform('assessment',async()=>{
     const duration=draft.fuelMode==='duration'
     if(duration&&candidateRate&&draft.gph.trim())throw new Error('Clear the entered mission GPH before choosing linked aircraft cruise rates.')
     const assessment=duration?'mission':draft.assessment
     if(entry==='tail'&&target?.kind==='tail'){
       const result=await client.calculateMission(saved.id,{expected_revision:saved.revision,mode:assessment,basis:{kind:'actual-tail'},
         target:{kind:'tail',id:target.id,expected_revision:target.revision},
         ...(duration&&candidateRate?{rate_record_id:target.id,rate_expected_revision:target.revision}:{})})
       if(version===epoch.current)setReport(result)
     }else{
       const result=await client.searchMission(saved.id,{expected_revision:saved.revision,reference_policy:policy,mode:assessment,
         rate_policy:duration&&candidateRate?'candidate-cruise-rate':'mission-inputs',
         ...(entry==='type'&&target?.kind==='type'?{type_id:target.id,candidate_kinds:['configuration']}:{}),...(cursor?{cursor}:{})})
       if(version===epoch.current)setPage(result)
     }
   })
 }
 const ready=!!saved&&!dirty&&!reconcile&&(entry==='mission'||!!target)
 const field=(key:Exclude<keyof PlanningDraft,'weights'>,label:string,type='number',extra:Record<string,unknown>={})=><div className="wb-field">
   <label htmlFor={'wb-plan-'+key}>{label}</label><input id={'wb-plan-'+key} type={type} value={String(draft[key])} disabled={!!busy} aria-invalid={fieldError===key||undefined}
     onChange={e=>change(key,e.target.value as never)} {...extra}/></div>
 const count=Number(draft.occupants),weightCount=Number.isSafeInteger(count)&&count>=1&&count<=8?count:0
 return <section className="wb-planner" aria-label="Aircraft load planner">
   <header className="wb-planner-heading"><div><span className="wb-eyebrow">GENERAL AVIATION · 1–8 OCCUPANTS</span><h2>What would you like to carry?</h2><p>Start with a type, a tail number, or the load itself.</p></div><span className="wb-badge">Planning workspace</span></header>
   <div className="wb-entry-modes" role="group" aria-label="Plan by"><button type="button" disabled={!!busy} aria-pressed={entry==='type'} onClick={()=>mode('type')}>Type <small>ICAO designator</small></button><button type="button" disabled={!!busy} aria-pressed={entry==='tail'} onClick={()=>mode('tail')}>Tail <small>Specific aircraft</small></button><button type="button" disabled={!!busy} aria-pressed={entry==='mission'} onClick={()=>mode('mission')}>Mission <small>Find aircraft for a load</small></button></div>
   <div className="wb-planner-grid"><div>
     {entry!=='mission'&&<section className="wb-card" aria-label="Choose aircraft"><h3>{entry==='type'?'Choose an aircraft type':'Choose a tail number'}</h3>
       <form onSubmit={e=>{e.preventDefault();void lookup()}}><div className="wb-field"><label htmlFor="wb-plan-aircraft-search">{entry==='type'?'ICAO type or aircraft name':'Tail number or aircraft name'}</label><div className="wb-inline"><input id="wb-plan-aircraft-search" value={query} maxLength={128} disabled={!!busy} onChange={e=>{invalidate();setQuery(e.target.value);setTarget(null);setRows([]);setNext(null)}}/><button disabled={!!busy}>Find aircraft</button></div></div></form>
       <ul className="wb-records">{rows.map(row=><li key={row.id}><button type="button" disabled={!!busy} aria-pressed={target?.id===row.id} onClick={()=>{invalidate();setTarget(row)}}><strong>{recordName(row)}</strong><small>{row.kind==='type'?'Configuration-specific estimates':'Specific aircraft values'} · revision {row.revision}</small></button></li>)}</ul>
       {next!==null&&<button type="button" disabled={!!busy} onClick={()=>void lookup(true)}>More aircraft</button>}
       {target&&<p className="wb-notice">Selected: {recordName(target)}. {entry==='type'?'Each configuration keeps its own sample mean, limits and source basis.':'Assessment uses this aircraft’s actual empty condition; missing values remain unknown.'}</p>}
     </section>}
     <section className="wb-card" aria-labelledby="wb-plan-load-title"><h3 id="wb-plan-load-title">Your load</h3><p className="wb-muted">Save your load explicitly, then assess it. Aircraft selections and proposed allocations do not change the saved load.</p>
       <form onSubmit={e=>{e.preventDefault();void save()}} noValidate><fieldset className="wb-calculation-options" disabled={!!busy}><legend className="wb-sr-only">Planning load inputs</legend>
         <div className="wb-fields">{field('name','Load name','text',{maxLength:256})}{field('occupants','Total occupants — pilot and crew included','number',{min:1,max:8,step:1})}
           <div className="wb-field"><label htmlFor="wb-plan-weight-mode">Occupant weights</label><select id="wb-plan-weight-mode" value={draft.weightMode} onChange={e=>change('weightMode',e.target.value as PlanningDraft['weightMode'])}><option value="assumed-average">Editable average for everyone</option><option value="individual">Individual weights for everyone</option></select></div>
           {draft.weightMode==='assumed-average'?field('average','Assumed weight per occupant (lb)','number',{min:0,step:'any'}):Array.from({length:weightCount},(_,i)=><div className="wb-field" key={i}><label htmlFor={i===0?'wb-plan-weights':'wb-plan-weight-'+i}>Occupant {i+1} weight (lb){i===0?' · includes pilot':''}</label><input id={i===0?'wb-plan-weights':'wb-plan-weight-'+i} aria-label={'Occupant '+(i+1)+' weight (lb)'} type="number" min="0" step="any" aria-invalid={fieldError==='weights'||undefined} value={draft.weights[i]||''} onChange={e=>{const weights=[...draft.weights];weights[i]=e.target.value;change('weights',weights)}}/></div>)}
           {field('baggage','Total baggage (lb)','number',{min:0,step:'any'})}
         </div><h4>Fuel & mission assumptions</h4><div className="wb-fields"><div className="wb-field"><label htmlFor="wb-plan-fuel-mode">Fuel input</label><select id="wb-plan-fuel-mode" value={draft.fuelMode} onChange={e=>change('fuelMode',e.target.value as PlanningDraft['fuelMode'])}><option value="gallons">US gallons to carry</option><option value="duration">Cruise duration + optional GPH</option></select></div>
           {draft.fuelMode==='gallons'?field('gallons','Fuel to carry (US gal)','number',{min:0,step:'any'}):field('duration','Cruise duration (hours)','number',{min:0,step:'any'})}
           {draft.fuelMode==='gallons'&&<div className="wb-field"><label htmlFor="wb-plan-assessment">Assessment</label><select id="wb-plan-assessment" value={draft.assessment} onChange={e=>change('assessment',e.target.value as PlanningDraft['assessment'])}><option value="static-carried">Static carried load · no burn or range</option><option value="mission">Mission · model entered trip burn</option></select></div>}
         </div>{draft.fuelMode==='gallons'&&draft.assessment==='static-carried'?<p className="wb-notice">Static planning tests the carried load with zero burn. It does not calculate endurance or range. Taxi, climb and reserve inputs are not used in this assessment.</p>:<div className="wb-fields">
           {draft.fuelMode==='gallons'&&field('burn','Total trip burn, including taxi (US gal)','number',{min:0,step:'any'})}
           {field('taxi','Taxi fuel (US gal)','number',{min:0,step:'any'})}{field('climb','Climb fuel (US gal)','number',{min:0,step:'any'})}{field('reserve','Reserve time (minutes)','number',{min:0,step:'any'})}
           <div className="wb-field"><label htmlFor="wb-plan-reserve-policy">Reserve rate policy</label><select id="wb-plan-reserve-policy" value={draft.reservePolicy} onChange={e=>change('reservePolicy',e.target.value as PlanningDraft['reservePolicy'])}><option value="unknown">Unknown · no assumed reserve rate</option><option value="same-as-cruise">Use cruise GPH explicitly</option><option value="explicit">Enter a separate reserve GPH</option></select></div>
           {draft.reservePolicy==='explicit'&&field('reserveGph','Reserve GPH, all engines','number',{min:0,step:'any'})}
         </div>}
         <details><summary>Optional cruise fuel rate</summary><p className="wb-muted">Total US gallons per hour across all engines. Blank means unknown; entered values override linked rates.</p><div className="wb-fields">{field('gph','Cruise GPH, all engines (optional)','number',{min:0,step:'any'})}{field('conditions','Cruise rate conditions (optional)','text',{maxLength:256})}</div></details>
         <div className="wb-actions"><button className="wb-primary" disabled={!!busy||!!saved&&!dirty||reconcile&&(!checked||!!saved)}>{reconcile?'Save after reviewing records':saved?'Save load changes':'Save load'}</button>{saved&&<button type="button" disabled={!!busy||dirty||reconcile} onClick={fresh}>New load</button>}<span className="wb-muted">{saved?'Saved revision '+saved.revision+(dirty?' · unsaved changes':' · ready to assess'):'No load saved yet'}</span></div>
       </fieldset></form>
       {(reconcile||stored.length>0)&&<div className="wb-notice"><p>Review stored records before trying a save again. Your current inputs are retained.</p><button type="button" disabled={!!busy} onClick={()=>void readback()}>Read stored loads</button>
         {checked&&!stored.length&&<p>No matching loads on this bounded page. Inspect the full record manager if the outcome is still uncertain.</p>}
         {stored.map(row=><div key={row.id}><p>{recordName(row)} · revision {row.revision}</p><button type="button" disabled={!!busy} onClick={()=>void adopt(row)}>Use this stored load</button>{saved?.id===row.id&&<button type="button" disabled={!!busy} onClick={()=>void adopt(row,true)}>Keep my draft with this revision</button>}</div>)}
       </div>}
     </section>
   </div><div className="wb-planner-results"><section className="wb-card" aria-label="Assessment controls"><h3>{entry==='mission'?'Find aircraft for this load':entry==='type'?'Assess compatible configurations':'Assess this aircraft'}</h3>
     {entry!=='tail'&&<div className="wb-field"><label htmlFor="wb-plan-policy">Estimate policy</label><select id="wb-plan-policy" value={policy} disabled={!!busy} onChange={e=>{invalidate();setPolicy(e.target.value as typeof policy)}}><option value="empirical-only">Compatible sample means only</option><option value="published-reference">Allow published / handbook references</option><option value="include-manual-assumptions">Also allow manual planning assumptions</option></select><p className="wb-muted">{policy==='empirical-only'?'Only compatible empirical sample means are used.':policy==='published-reference'?'Published typical values and handbook examples may be used when no empirical mean is available.':'Manual planning assumptions may also be used when no empirical mean is available.'}</p></div>}
     {draft.fuelMode==='duration'&&<label className="wb-checkbox"><input type="checkbox" checked={candidateRate} disabled={!!busy} onChange={e=>{invalidate();setCandidateRate(e.target.checked)}}/>Use linked aircraft cruise GPH instead of a mission override</label>}
     <p>{!saved?'Save your load to begin.':dirty?'Save your edited load before assessing.':entry!=='mission'&&!target?'Find and select an aircraft above.':'Ready to assess the saved load.'}</p>
     <button type="button" className="wb-primary" disabled={!!busy||!ready} onClick={()=>void assess()}>{entry==='tail'?'Calculate aircraft loading':'Find matching aircraft'}</button>
     <p className="wb-muted">A numeric fit is planning evidence. Source and flight qualification remain separate.</p>
   </section>
   {busy&&<p role="status">{busy==='assessment'?'Assessing load…':busy==='save'?'Saving load…':'Reading library…'}</p>}{error&&<div role="alert" className="wb-error-box">{error}</div>}
   {page&&<section className="wb-card" aria-label="Aircraft candidates"><h3>Aircraft candidates</h3><p>Ranked within this page only. Unknown and incomplete candidates stay visible.</p>
     {!page.items.length&&<p>No eligible records on this page. Add or discover data through the library.</p>}
     <ul className="wb-candidate-grid">{page.items.map(row=><li key={row.target.id}><article className="wb-candidate"><span className="wb-eyebrow">Rank {row.rank} · {row.target.kind==='tail'?'Tail':'Configuration'}</span><h4>{row.target.label}</h4><p>{row.status.replace(/-/g,' ')}</p><dl><dt>Evidence basis</dt><dd>{row.rank_metric.data_quality.replace(/-/g,' ')}</dd><dt>Minimum phase weight margin</dt><dd>{display(row.rank_metric.minimum_weight_margin_lb)} lb</dd></dl><button type="button" disabled={!!busy||!row.report} aria-pressed={!!report&&report.aircraft[row.target.kind==='tail'?'tail_id':'configuration_id']===row.target.id} onClick={()=>setReport(row.report)}>Inspect loading</button>{!row.report&&<p>{row.missing.join(', ')}</p>}</article></li>)}</ul>
     <p>{page.coverage.outcomes_complete?'Every returned candidate has a numeric outcome.':'Some candidates need data or more search work.'}</p>
     {page.has_more&&<button type="button" disabled={!!busy||!ready} onClick={()=>void assess(true)}>Next candidate page</button>}
   </section>}
   {report&&<div className="wb-card"><WeightBalanceReport report={report}/></div>}
   {!report&&!page&&!busy&&<section className="wb-card wb-planner-empty" aria-label="Planning guidance"><h3>A load is more than useful weight</h3><p>Matching checks seats, baggage stations, fuel capacity, phase weights and center of gravity using the available aircraft data.</p><p>Missing geometry and limits remain unknown. Type estimates keep compatible configurations and source quality distinct.</p><button type="button" onClick={onManage}>Manage aircraft & source data</button></section>}
   </div></div>
 </section>
}
