import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Box, Typography, useTheme } from '@mui/material'
import type { WBCurrentRecord, WBDataByKind, WBKind, WBStoredRecord, WBRecordReviewRequest } from '@aviation/shared-sdk/aviation/aircraft-library'
import RecordReviewPanel from '../components/RecordReviewPanel'
import MissionFuelPreview from '../components/MissionFuelPreview'
import SavedMissionCalculator from '../components/SavedMissionCalculator'
import LiveLoadingWorkspace from '../components/LiveLoadingWorkspace'
import WeightBalancePlanner from '../components/WeightBalancePlanner'
import WeightBalanceDiscovery from '../components/WeightBalanceDiscovery'
import type {PreparedWBDraft} from '../services/weightBalanceImport'
import { WeightBalanceForm } from '../components/WeightBalanceFields'
import { CatalogRequestError, catalogSession, initialValue, recordKinds, recordName, type DraftData, type FieldIssue, type Schema } from '../services/weightBalanceCatalog'
import './WeightBalancePage.css'

interface Draft {
  kind:WBKind;data:DraftData;record?:WBCurrentRecord;dirty:boolean;message?:string;error?:string;
  issues:FieldIssue[];unconfirmed?:boolean;checked?:boolean;stored?:WBCurrentRecord;missing?:boolean;
}
type Session=ReturnType<typeof catalogSession>
const entryKey=(kind:WBKind,id='new')=>kind+'/'+id

export default function WeightBalancePage({documentLibraryHref='/aircraft-library'}:{documentLibraryHref?:string}={}) {
  const theme=useTheme()
  const [view,setView]=useState<'live'|'planner'|'records'|'discovery'>('live')
  const [key,setKey]=useState('');const [connectionOpen,setConnectionOpen]=useState(true);const [session,setSession]=useState<Session|null>(null)
  const active=useRef<Session|null>(null);const epoch=useRef(0)
  const [schemas,setSchemas]=useState<Partial<Record<WBKind,Schema>>>({})
  const [kind,setKind]=useState<WBKind>('type');const [selected,setSelected]=useState(entryKey('type'))
  const [drafts,setDrafts]=useState<Record<string,Draft>>({});const [rows,setRows]=useState<WBStoredRecord[]>([])
  const [query,setQuery]=useState('');const [appliedQuery,setAppliedQuery]=useState('')
  const [next,setNext]=useState<number|null>(null);const [busy,setBusy]=useState(false)
  const [connectionError,setConnectionError]=useState('');const [listError,setListError]=useState('')
  const [confirmDelete,setConfirmDelete]=useState(false)
  const [deletedReviewRecord,setDeletedReviewRecord]=useState<WBCurrentRecord|null>(null)
  const importSequence=useRef(0)
  const editor=useRef<HTMLHeadingElement>(null)
  const current=drafts[selected];const schema=current?schemas[current.kind]:undefined
  const referenceVersion=JSON.stringify(current?.record?.review_candidate?.references||[])
  // Changing current reference bindings invalidates the field readers.
  const referenceContext=useMemo(()=>({session,version:referenceVersion}),[session,referenceVersion])
  const readReference=useCallback((id:string)=>{if(!referenceContext.session)return Promise.reject(new Error('Library disconnected'));return referenceContext.session.client.get(id)},[referenceContext])
  const descriptor=recordKinds.find(item=>item.kind===kind)!
  useEffect(()=>()=>{epoch.current++;active.current?.close()},[])

  const updateDraft=(id:string,values:Partial<Draft>)=>setDrafts(old=>old[id]?{...old,[id]:{...old[id],...values}}:old)
  function fresh(target:WBKind,known:Partial<Record<WBKind,Schema>>=schemas) {
    const root=known[target]
    if(!root)return
    const id=entryKey(target)
    setDrafts(old=>old[id]?old:{...old,[id]:{kind:target,data:initialValue(root,root) as DraftData,dirty:false,issues:[]}})
    setSelected(id);setConfirmDelete(false)
  }
  function prepareImport(draft:PreparedWBDraft) {
    const root=schemas[draft.kind]
    if(!session||busy||!root)throw new Error('Connect and finish the current editor action before preparing a draft.')
    const id=draft.kind+'/import-'+(++importSequence.current)
    const data={...(draft.record?{}:initialValue(root,root) as DraftData),...structuredClone(draft.data)}
    setDrafts(old=>({...old,[id]:{kind:draft.kind,data,record:draft.record,dirty:true,issues:[],
      message:'Imported candidate draft. Inspect and complete its fields, then save and review explicitly.'}}))
    setKind(draft.kind);setSelected(id);setRows([]);setNext(null);setQuery('');setAppliedQuery('')
    setConfirmDelete(false);setDeletedReviewRecord(null);setListError('');setView('records')
    requestAnimationFrame(()=>editor.current?.focus())
  }
  function openImport(id:string,draft:Draft) {
    setKind(draft.kind);setSelected(id);setRows([]);setNext(null);setQuery('');setAppliedQuery('');setConfirmDelete(false)
    requestAnimationFrame(()=>editor.current?.focus())
  }
  async function list(target:WBKind,search:string,offset=0,using=session) {
    if(!using)return
    const version=epoch.current;setListError('')
    const page=await using.client.list(target,{q:search,offset,limit:20})
    if(version!==epoch.current)return
    setRows(old=>offset?[...old,...page.items]:page.items);setNext(page.next_offset);setAppliedQuery(search)
  }
  async function connect() {
    if(busy)return
    setBusy(true);setConnectionError('');epoch.current++;active.current?.close()
    const candidate=catalogSession(key);active.current=candidate
    try {
      const found=await candidate.client.schemas()
      if(found.schema_version!=='aviation/wb-records@1'||!recordKinds.every(item=>found.schemas?.[item.kind]?.properties))throw new Error('The catalog returned unsupported record schemas')
      const known=found.schemas as unknown as Record<WBKind,Schema>
      setSchemas(known);setSession(candidate);fresh(kind,known)
      await list(kind,query,0,candidate);setConnectionOpen(false)
    } catch(error) {
      candidate.close();active.current=null;setSession(null)
      setConnectionError(error instanceof Error?error.message:'The private library could not be connected')
    } finally {setBusy(false)}
  }
  async function changeKind(target:WBKind) {
    setKind(target);setQuery('');setRows([]);setNext(null);fresh(target)
    if(!session)return
    setBusy(true)
    try{await list(target,'')}catch(error){setListError(error instanceof Error?error.message:'Records could not be read')}
    finally{setBusy(false)}
  }
  async function search(more=false) {
    if(!session)return
    setBusy(true)
    try {await list(kind,more?appliedQuery:query,more?(next??0):0)}
    catch(error){setListError(error instanceof Error?error.message:'Records could not be read')}
    finally{setBusy(false)}
  }
  async function select(row:WBStoredRecord) {
    if(!session)return
    setBusy(true);setListError('');setConfirmDelete(false)
    try {
      const stored=await session.client.get(row.id);const id=entryKey(stored.kind,stored.id)
      setDrafts(old=>({...old,[id]:old[id]?.dirty||old[id]?.unconfirmed?{...old[id],stored,message:'Stored revision read. Your draft is retained.'}:
        {kind:stored.kind,data:structuredClone(stored.data) as DraftData,record:stored,dirty:false,issues:[]}}))
      setSelected(id);requestAnimationFrame(()=>editor.current?.focus())
    } catch(error){setListError(error instanceof Error?error.message:'Record could not be read')}
    finally{setBusy(false)}
  }
  async function save() {
    if(!current||!session||busy)return
    const id=selected;setBusy(true);setConfirmDelete(false);updateDraft(id,{error:undefined,issues:[],message:undefined})
    try {
      const data=current.data as WBDataByKind[WBKind]
      const stored=current.record?await session.client.update(current.record.id,current.kind,data,current.record.revision):await session.client.create(current.kind,data)
      const savedKey=id.includes('/import-')?id:entryKey(stored.kind,stored.id)
      setDrafts(old=>{const result={...old,[savedKey]:{kind:stored.kind,data:structuredClone(stored.data) as DraftData,record:stored,dirty:false,issues:[],message:'Saved.'}}
        if(savedKey!==id)delete result[id];return result})
      setSelected(savedKey)
      try{await list(kind,appliedQuery)}catch{setListError('The record was saved, but the list could not be refreshed. Your saved revision is shown.')}
    } catch(error) {
      updateDraft(id,{error:error instanceof Error?error.message:'Save failed',issues:error instanceof CatalogRequestError?error.issues:[],
        unconfirmed:error instanceof CatalogRequestError&&error.unconfirmed,checked:false})
      requestAnimationFrame(()=>document.querySelector<HTMLElement>('.wb-editor [aria-invalid="true"]')?.focus())
    } finally{setBusy(false)}
  }
  async function reviewValues(input:WBRecordReviewRequest) {
    if(!current?.record||!session||busy||current.dirty||current.unconfirmed||current.missing)throw new Error('Load unchanged saved values before review.')
    const id=selected;setBusy(true);updateDraft(id,{error:undefined,issues:[],message:undefined})
    try{
      const stored=await session.client.review(current.record.id,input)
      updateDraft(id,{record:stored,data:structuredClone(stored.data) as DraftData,dirty:false,issues:[],message:'Review recorded for these saved values.'})
      try{await list(kind,appliedQuery)}catch{setListError('The review was recorded, but the list could not be refreshed.')}
    }catch(error){
      updateDraft(id,{error:error instanceof Error?error.message:'Review failed',issues:error instanceof CatalogRequestError?error.issues:[],unconfirmed:error instanceof CatalogRequestError&&error.unconfirmed,checked:false})
      throw error
    }finally{setBusy(false)}
  }
  async function readback() {
    if(!current||!session)return
    const id=selected;setBusy(true)
    try {
      if(current.record) {
        const stored=await session.client.get(current.record.id)
        updateDraft(id,{stored,checked:true,message:'Stored revision read. Your draft has not been replaced.'})
      } else {
        await list(kind,query)
        updateDraft(id,{checked:true,message:'Catalog refreshed. Review the records before explicitly trying to save again.'})
      }
    } catch(error) {
      if(error instanceof CatalogRequestError&&error.status===404)updateDraft(id,{missing:true,checked:true,unconfirmed:false,error:undefined,issues:[],message:'The record is no longer stored. Your draft is retained.'})
      else updateDraft(id,{message:error instanceof Error?error.message:'Readback failed'})
    } finally{setBusy(false)}
  }
  async function remove() {
    if(!current?.record||!session)return
    const id=selected;setBusy(true);setConfirmDelete(false)
    try {
      await session.client.delete(current.record.id,current.record.revision)
      setDeletedReviewRecord(current.record)
      setDrafts(old=>{const result={...old};delete result[id];return result});fresh(kind)
      try{await list(kind,appliedQuery);setListError('')}catch{setListError('The record was deleted, but the list could not be refreshed. Refresh the catalog before selecting another record.')}
    } catch(error) {
      updateDraft(id,{error:error instanceof Error?error.message:'Delete failed',unconfirmed:error instanceof CatalogRequestError&&error.unconfirmed,checked:false})
    } finally{setBusy(false)}
  }
  return <Box className={'wb-workspace'+(session&&view==='live'?' wb-live-mode':'')} data-aviation-private="true" sx={{
    '--wb-surface':theme.palette.background.paper,'--wb-text':theme.palette.text.primary,'--wb-muted':theme.palette.text.secondary,
    '--wb-border':theme.palette.divider,'--wb-accent':theme.palette.primary.main,'--wb-error':theme.palette.error.main,
  }}>
    <header className="wb-heading"><div><Typography component="h2" variant="h4">Weight & balance</Typography>
      <p>Aircraft, loading limits and planning assumptions.</p></div><span className="wb-badge">General aviation · up to 8 seats</span></header>
    <div className="wb-context"><p>Keep individual aircraft records, sourced observations and planning estimates distinct.</p><Link to={documentLibraryHref}>Open aircraft document library</Link></div>
    <section className={'wb-card'+(session&&!connectionOpen?' wb-connection-compact':'')} aria-labelledby="wb-connect-title"><h2 id="wb-connect-title">Private library connection</h2>
      {(!session||connectionOpen)&&<div className="wb-inline"><div className="wb-field"><label htmlFor="wb-key">Library access key</label>
        <input id="wb-key" type="password" autoComplete="off" value={key} disabled={busy} onChange={e=>{setKey(e.target.value);epoch.current++;active.current?.close();active.current=null;setSession(null);setRows([]);setNext(null);setConnectionError('')}} aria-describedby="wb-key-help"/>
        <small id="wb-key-help">Kept in this page’s memory only. Cleared when you leave.</small></div>
        <button type="button" className="wb-primary" disabled={busy||!key} onClick={()=>void connect()}>{busy&&!session?'Connecting…':session?'Reconnect':'Connect'}</button>
        {session&&<button type="button" disabled={busy} onClick={()=>{epoch.current++;active.current?.close();active.current=null;setSession(null);setKey('');setRows([]);setNext(null)}}>Disconnect</button>}
      </div>}{connectionError&&<p role="alert" className="wb-error">{connectionError}</p>}
      {session&&<div className="wb-inline"><p role="status" className="wb-muted">Connected to your private aircraft library.</p>{!connectionOpen&&<><button type="button" disabled={busy} onClick={()=>setConnectionOpen(true)}>Change key</button><button type="button" disabled={busy} onClick={()=>{epoch.current++;active.current?.close();active.current=null;setSession(null);setKey('');setRows([]);setNext(null)}}>Disconnect</button></>}</div>}
    </section>
    {session&&<><nav className="wb-view-switch" aria-label="Weight and balance workspace"><button type="button" aria-pressed={view==='live'} onClick={()=>setView('live')}>Live loading</button><button type="button" aria-pressed={view==='planner'} onClick={()=>setView('planner')}>Plan a load</button><button type="button" aria-pressed={view==='records'} onClick={()=>setView('records')}>Manage W&B data</button><button type="button" aria-pressed={view==='discovery'} onClick={()=>setView('discovery')}>Find source data</button></nav>
      <div hidden={view!=='live'}><LiveLoadingWorkspace key={'live/'+epoch.current} client={session.client} onManage={()=>setView('records')}/></div>
      <div hidden={view!=='discovery'}><WeightBalanceDiscovery key={'discovery/'+epoch.current} client={session.client} onManage={()=>setView('records')} onPrepare={prepareImport}/></div>
      <div hidden={view!=='planner'}><WeightBalancePlanner key={'planner/'+epoch.current} client={session.client} onManage={()=>setView('records')}/></div></>}
    {session&&<div className="wb-columns" hidden={view!=='records'}>
      <section className="wb-card wb-catalog" aria-labelledby="wb-records-title"><h2 id="wb-records-title">Loading records</h2><a href="#wb-editor-title">Skip to editor</a>
        <div className="wb-field"><label htmlFor="wb-kind">Record collection</label><select id="wb-kind" value={kind} disabled={busy} onChange={e=>void changeKind(e.target.value as WBKind)}>{recordKinds.map(item=><option key={item.kind} value={item.kind}>{item.label}</option>)}</select></div>
        <form className="wb-search" onSubmit={e=>{e.preventDefault();void search()}}><label htmlFor="wb-query">Find a record</label><div className="wb-inline"><input id="wb-query" value={query} maxLength={128} disabled={busy} placeholder="Name, ICAO code or tail" onChange={e=>setQuery(e.target.value)}/><button disabled={busy}>Search</button></div></form>
        <button type="button" disabled={busy} onClick={()=>fresh(kind)}>New {descriptor.singular}</button>
        {listError&&<p role="alert" className="wb-error">{listError}</p>}
        {!rows.length&&!busy&&<p className="wb-muted">No matching {descriptor.label.toLowerCase()}. Create a record or change the search.</p>}
        {Object.keys(drafts).some(id=>id.includes('/import-'))&&<details><summary>Prepared import drafts</summary><ul className="wb-records">{Object.entries(drafts).filter(([id])=>id.includes('/import-')).map(([id,draft])=><li key={id}><button type="button" disabled={busy} aria-pressed={selected===id} onClick={()=>openImport(id,draft)}>{recordKinds.find(k=>k.kind===draft.kind)!.singular} · {draft.dirty?'unsaved draft':'saved draft'}<small>{String(draft.data.name||draft.data.title||draft.data.registration||id)}</small></button></li>)}</ul></details>}
        <ul className="wb-records">{rows.map(row=><li key={row.id}><button type="button" data-wb-record-id={row.id} disabled={busy} aria-pressed={selected===entryKey(row.kind,row.id)} onClick={()=>void select(row)}>
          <strong>{recordName(row)}</strong><small>{String(row.data.state||'draft')} · revision {row.revision} · review {row.review_status||'none'}</small>
        </button></li>)}</ul>
        {next!==null&&<button type="button" disabled={busy} onClick={()=>void search(true)}>Load more records</button>}
        {busy&&<p role="status">Working…</p>}
      </section>
      <section className="wb-card wb-editor" aria-labelledby="wb-editor-title">
        <h2 ref={editor} tabIndex={-1} id="wb-editor-title">{current?.record?'Edit':'New'} {descriptor.singular}</h2>
        {current&&schema&&<>
          <div className="wb-editor-meta"><span className="wb-badge">{current.dirty?'Unsaved draft':current.record?'Stored record':'New draft'}</span>
            {current.record&&<small>Revision {current.record.revision} · {current.record.id}</small>}</div>
          {current.message&&<p role="status" className="wb-notice">{current.message}</p>}
          {current.error&&<div role="alert" className="wb-error-box"><strong>{current.unconfirmed?'Change unconfirmed': 'Record not saved'}</strong><p>{current.error}</p>
            {current.issues.length>0&&<ul>{current.issues.map((issue,i)=><li key={i}>{issue.path}: {issue.message}</li>)}</ul>}</div>}
          {(current.record||current.unconfirmed)&&<button type="button" disabled={busy} onClick={()=>void readback()}>{current.record?'Read stored version':'Refresh catalog before retry'}</button>}
          {current.stored&&<div className="wb-notice"><p>Stored revision {current.stored.revision} is available. Your draft is still shown.</p>
            <details><summary>Inspect stored values</summary><WeightBalanceForm schema={schema} data={current.stored.data as DraftData} onChange={()=>undefined} lookup={(k,q,o)=>session.client.list(k,{q,offset:o,limit:20})} readReference={readReference} disabled issues={[]}/></details>
            <button type="button" disabled={busy} onClick={()=>updateDraft(selected,{data:structuredClone(current.stored!.data) as DraftData,record:current.stored,stored:undefined,dirty:false,error:undefined,issues:[],unconfirmed:false,missing:false,message:'Stored revision loaded.'})}>Use stored version</button>
            <button type="button" disabled={busy} onClick={()=>updateDraft(selected,{record:current.stored,dirty:true,stored:undefined,error:undefined,issues:[],unconfirmed:false,missing:false,message:'Draft kept against the stored revision. Review other changes before saving.'})}>Keep draft with this revision</button>
          </div>}
          <form noValidate onSubmit={e=>{e.preventDefault();void save()}}>
            <fieldset className="wb-form-body" disabled={busy}><legend className="wb-sr-only">{descriptor.label} fields</legend>
              <WeightBalanceForm key={selected} schema={schema} data={current.data} onChange={data=>updateDraft(selected,{data,dirty:true,message:undefined,issues:[]})}
                lookup={(k,q,o)=>session.client.list(k,{q,offset:o,limit:20})} readReference={readReference} disabled={busy} issues={current.issues}/>
            </fieldset>
            <div className="wb-actions"><button className="wb-primary" disabled={busy||current.missing||(current.unconfirmed&&!current.checked)}>{busy?'Working…':current.unconfirmed?'Save after reviewing catalog':'Save record'}</button>
              {current.record&&<button type="button" disabled={busy||current.unconfirmed||current.missing} onClick={()=>setConfirmDelete(true)}>Delete record</button>}
              <button type="button" disabled={busy||(current.unconfirmed&&!current.checked)} onClick={()=>updateDraft(selected,{data:current.record?structuredClone(current.record.data) as DraftData:initialValue(schema,schema) as DraftData,dirty:false,error:undefined,issues:[],unconfirmed:false,checked:false,stored:undefined,message:'Draft reset to its loaded values.'})}>Reset draft</button>
</div>
          </form>
          {current.record?.kind==='mission'&&<SavedMissionCalculator key={'calculator/'+current.record.id+'/'+current.record.revision} record={current.record} client={session.client} dirty={current.dirty} disabled={busy||!!current.unconfirmed||!!current.missing}/>}
          {current.record?.kind==='mission'&&<MissionFuelPreview key={'fuel/'+current.record.id+'/'+current.record.revision} record={current.record} client={session.client} dirty={current.dirty} disabled={busy||!!current.unconfirmed||!!current.missing}/>}
          {confirmDelete&&<div role="alertdialog" aria-labelledby="wb-delete-title" className="wb-error-box"><h3 id="wb-delete-title">Delete this {descriptor.singular}?</h3><p>Referenced records are protected. Original library documents are retained.</p>
            <div className="wb-inline"><button type="button" disabled={busy} onClick={()=>void remove()}>Confirm delete</button><button type="button" disabled={busy} onClick={()=>setConfirmDelete(false)}>Cancel</button></div></div>}
        </>}
        {(current?.record||deletedReviewRecord)&&<RecordReviewPanel key={(current?.record||deletedReviewRecord)!.id} record={(current?.record||deletedReviewRecord)!} client={session.client}
          dirty={!!current?.dirty} disabled={busy||!!current?.unconfirmed||!!current?.missing} deleted={!current?.record} onReview={reviewValues}/>}
      </section>
    </div>}
  </Box>
}
