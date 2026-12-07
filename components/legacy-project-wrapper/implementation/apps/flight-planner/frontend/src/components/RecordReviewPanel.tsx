import {useEffect,useRef,useState} from 'react'
import type {WBCurrentRecord,WBRecordReviewRequest,WBRecordReviewPage,WeightBalanceCatalogClient} from '@aviation/shared-sdk/aviation/aircraft-library'
import {recordName} from '../services/weightBalanceCatalog'

export default function RecordReviewPanel({record,client,dirty,disabled,deleted=false,onReview}:{record:WBCurrentRecord;client:WeightBalanceCatalogClient;dirty:boolean;disabled:boolean;deleted?:boolean;onReview:(input:WBRecordReviewRequest)=>Promise<void>}) {
  const [reviewer,setReviewer]=useState(''),[method,setMethod]=useState<WBRecordReviewRequest['method']>('operator-entry'),[note,setNote]=useState(''),[attestedKey,setAttestedKey]=useState<string|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[history,setHistory]=useState<WBRecordReviewPage|null>(null),[historyOffset,setHistoryOffset]=useState(0)
  const epoch=useRef(0)
  useEffect(()=>()=>{epoch.current++},[])
  useEffect(()=>{setError('')},[record.revision])
  const candidate=record.review_candidate
  const bindingKey=JSON.stringify([record.revision,candidate?.subject_sha256,candidate?.references.map(r=>[r.id,r.kind,r.subject_sha256])])
  const attested=!!candidate&&attestedKey===bindingKey
  const status=record.review_status||(record.data.review?'unbound':'none')
  async function submit(){
    if(!attested||!candidate)return
    const version=++epoch.current;setBusy(true);setError('')
    try{await onReview({expected_revision:record.revision,expected_subject_sha256:candidate.subject_sha256,expected_references:candidate.references,reviewer,method,note,attest_values_reviewed:true});if(version===epoch.current)setAttestedKey(null)}
    catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'Review could not be confirmed. Read the stored record before retrying.')}
    finally{if(version===epoch.current)setBusy(false)}
  }
  async function readHistory(offset=0){
    const version=++epoch.current;setBusy(true);setError('')
    try{const page=await client.reviews(record.id,{limit:20,offset});if(version===epoch.current){if(offset&&history&&history.catalog_revision!==page.catalog_revision){setError('The catalog changed while paging review history. Refresh history before continuing.');return}setHistory(page);setHistoryOffset(offset)}}
    catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'Review history could not be read.')}
    finally{if(version===epoch.current)setBusy(false)}
  }
  return <section className="wb-review-panel" aria-label="Saved values review">
    <h3>{deleted?'Retained review history':'Saved values review'}</h3>
    <p>{recordName(record)}{deleted?' · record deleted':` · saved revision ${record.revision}`}</p>
    {!deleted&&<>
      <p role="status">{status==='current'?'Review matches these saved values and direct reference values.':status==='stale'?'Review is stale: saved values or their direct references changed.':status==='unbound'?'Review metadata has no matching issued receipt.':'These values have no bound review.'}</p>
      {!!candidate?.references.length&&<details><summary>Saved reference bindings ({candidate.references.length})</summary><ul>{candidate.references.map(ref=><li key={ref.id}>{ref.kind.replace(/_/g,' ')} · revision {ref.revision}<br/><small>{ref.id}<br/>{ref.subject_sha256}</small></li>)}</ul></details>}
      <p>A review records your assertion about the displayed values. It does not establish source applicability or flight approval.</p>
      {dirty&&<p>Save your changes before reviewing them.</p>}{!candidate&&<p>Read and load the stored version before recording a bound review.</p>}
      <div className="wb-fields">
        <div className="wb-field"><label htmlFor="wb-reviewer">Reviewer name</label><input id="wb-reviewer" maxLength={256} value={reviewer} disabled={busy||disabled} onChange={e=>setReviewer(e.target.value)}/></div>
        <div className="wb-field"><label htmlFor="wb-review-method">Review method</label><select id="wb-review-method" value={method} disabled={busy||disabled} onChange={e=>setMethod(e.target.value as WBRecordReviewRequest['method'])}>
          <option value="operator-entry">Operator entry</option><option value="source-review">Source review</option><option value="reviewed-transcription">Reviewed transcription</option>
        </select></div>
        <div className="wb-field"><label htmlFor="wb-review-note">Review note</label><textarea id="wb-review-note" maxLength={256} rows={2} value={note} disabled={busy||disabled} onChange={e=>setNote(e.target.value)}/></div>
      </div>
      <label className="wb-checkbox"><input type="checkbox" checked={attested} disabled={busy||disabled||dirty||!candidate} onChange={e=>setAttestedKey(e.target.checked?bindingKey:null)}/>I reviewed these saved values and their referenced data.</label>
      <button type="button" disabled={busy||disabled||dirty||!attested||!reviewer.trim()||!note.trim()} onClick={()=>void submit()}>Record review of saved values</button>
    </>}
    <div className="wb-inline"><button type="button" disabled={busy||disabled} onClick={()=>void readHistory()}>{busy?'Reading or recording…':history?'Refresh review history':'Load review history'}</button></div>
    {error&&<p className="wb-error" role="alert">{error}</p>}
    {history&&<div aria-live="polite">
      <p>Review history read at catalog generation {history.catalog_revision}.{!history.record_present&&' The record has been deleted; its receipts are retained.'}</p>
      {!history.items.length&&<p>No issued reviews.</p>}
      <ol className="wb-review-history">{history.items.map(item=><li key={item.id}>
        <strong>{item.review.reviewer}</strong> · revision {item.record_revision} · <time dateTime={item.recorded_at}>{item.recorded_at}</time>
        <p>{item.review.method.replace(/-/g,' ')} · {item.review.note}</p>
        <details><summary>Receipt details</summary><dl><dt>Receipt</dt><dd>{item.id}</dd><dt>Values digest</dt><dd>{item.subject_sha256}</dd><dt>Direct references</dt><dd>{item.references.length}</dd></dl></details>
      </li>)}</ol>
      {historyOffset>0&&<button type="button" disabled={busy||disabled} onClick={()=>void readHistory(Math.max(0,historyOffset-20))}>Newer review receipts</button>}
      {history.next_offset!==null&&<button type="button" disabled={busy||disabled} onClick={()=>void readHistory(history.next_offset!)}>Older review receipts</button>}
    </div>}
  </section>
}
