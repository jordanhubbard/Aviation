import { useEffect, useRef, useState } from 'react'
import type { WBCurrentRecord, WeightBalanceCatalogClient, WBCalculationReport, WBMissionSearchPage, WBMissionSearchRequest } from '@aviation/shared-sdk/aviation/aircraft-library'
import WeightBalanceReport from './WeightBalanceReport'

export default function SavedMissionCalculator({record,client,dirty,disabled}:{record:WBCurrentRecord;client:WeightBalanceCatalogClient;dirty:boolean;disabled:boolean}) {
  const [mode,setMode]=useState<'mission'|'static-carried'>('mission')
  const [policy,setPolicy]=useState<WBMissionSearchRequest['reference_policy']>('empirical-only')
  const [ratePolicy,setRatePolicy]=useState<WBMissionSearchRequest['rate_policy']>('mission-inputs')
  const [report,setReport]=useState<WBCalculationReport|null>(null)
  const [page,setPage]=useState<WBMissionSearchPage|null>(null)
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const epoch=useRef(0),inFlight=useRef(false)
  const data=record.kind==='mission'?record.data:null
  useEffect(()=>{epoch.current++;setReport(null);setPage(null);setError('')},[record.id,record.revision,dirty,disabled,mode,policy,ratePolicy,client])
  useEffect(()=>{if(data?.calculation_mode==='flight')setMode('mission')},[data?.calculation_mode])
  useEffect(()=>()=>{epoch.current++},[])
  if(!data)return null
  async function run(search:boolean,more=false){
    if(dirty||disabled||inFlight.current)return
    const version=epoch.current;inFlight.current=true;setBusy(true);setError('');setReport(null)
    setPage(null)
    try{
      if(search){
        const result=await client.searchMission(record.id,{expected_revision:record.revision,reference_policy:policy,rate_policy:ratePolicy,mode,
          ...(more&&page?.next_cursor?{cursor:page.next_cursor}:{})})
        if(version===epoch.current)setPage(result)
      }else{
        let basis:Parameters<typeof client.calculateMission>[1]['basis']={kind:'actual-tail'}
        if(!data?.tail_id){
          if(!data?.configuration_id)throw new Error('Choose an aircraft or configuration in the saved load, or search for matching aircraft.')
          const configuration=await client.get(data.configuration_id)
          if(configuration.kind!=='configuration')throw new Error('The saved configuration is unavailable.')
          if(version!==epoch.current)return
          basis={kind:'empirical-mean',configuration_expected_revision:configuration.revision}
        }
        const result=await client.calculateMission(record.id,{expected_revision:record.revision,basis,mode})
        if(version===epoch.current)setReport(result)
      }
    }catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'The calculation could not be read. Your saved load is unchanged.')}
    finally{inFlight.current=false;setBusy(false)}
  }
  return <section className="wb-saved-calculator" aria-label="Saved load calculator">
    <h3>Assess this load</h3><p>Calculate the saved aircraft context, or find aircraft for this load. Everyone aboard includes pilot and crew.</p>
    {dirty&&<p role="status" className="wb-notice">Save the load before calculating. Results always identify the saved revision.</p>}
    <fieldset disabled={dirty||disabled||busy} className="wb-calculation-options"><legend className="wb-sr-only">Calculation options</legend>
      <div className="wb-fields"><div className="wb-field"><label htmlFor="wb-assessment-mode">Fuel assessment</label><select id="wb-assessment-mode" value={mode} onChange={e=>setMode(e.target.value as typeof mode)}>
        <option value="mission">Mission fuel burn</option>{data.calculation_mode==='planning'&&<option value="static-carried">Static carried load — no burn or range calculation</option>}</select></div>
        {data.calculation_mode==='planning'&&<><div className="wb-field"><label htmlFor="wb-reference-policy">Search estimate policy</label><select id="wb-reference-policy" value={policy} onChange={e=>setPolicy(e.target.value as typeof policy)}>
          <option value="empirical-only">Compatible sample means only</option><option value="published-reference">Allow published / handbook references</option><option value="include-manual-assumptions">Also allow manual planning assumptions</option></select></div>
        <div className="wb-field"><label htmlFor="wb-rate-policy">Search fuel rate</label><select id="wb-rate-policy" value={ratePolicy} onChange={e=>setRatePolicy(e.target.value as typeof ratePolicy)}>
          <option value="mission-inputs">Use saved mission inputs</option><option value="candidate-cruise-rate">Use each aircraft’s linked cruise GPH</option></select></div></>}
      </div>{mode==='static-carried'&&<p className="wb-notice">Static assessment requires explicit gallons, zero taxi fuel, no declared trip burn and no saved tank path. Edit and save those inputs first; this option never discards mission fuel data.</p>}<div className="wb-actions"><button type="button" className="wb-primary" onClick={()=>void run(false)}>Calculate saved context</button>
        {data.calculation_mode==='planning'&&<button type="button" onClick={()=>void run(true)}>Find matching aircraft</button>}</div>
    </fieldset>
    {busy&&<p role="status">Assessing saved load…</p>}{error&&<p role="alert" className="wb-error">{error}</p>}
    {page&&<section aria-label="Matching aircraft"><h4>Matching aircraft — this page</h4><p>Ranked within this page only. Unknown and incomplete candidates remain listed. Loading proposals are not saved.</p>
      {!page.items.length&&<p>No candidates on this page.</p>}<ul className="wb-records">{page.items.map(row=><li key={row.target.id}><button type="button" disabled={busy||!row.report} onClick={()=>setReport(row.report)} aria-pressed={!!report&&report.aircraft[row.target.kind==='tail'?'tail_id':'configuration_id']===row.target.id}>
        <strong>Rank {row.rank} · {row.target.label}</strong><span>{row.status.replace(/-/g,' ')}</span><small>{row.rank_metric.data_quality.replace(/-/g,' ')} · {row.target.kind==='tail'?'Individual aircraft':'Configuration estimate'}</small>
      </button>{!row.report&&<p>{row.missing.join(', ')}</p>}</li>)}</ul>
      <p>{page.coverage.outcomes_complete?'Every returned candidate has a numeric outcome.':'Some candidates need data or more search work.'}</p>
      {page.has_more&&<button type="button" disabled={busy||dirty||disabled} onClick={()=>void run(true,true)}>Next aircraft page</button>}</section>}
    {report&&<WeightBalanceReport report={report}/>}
  </section>
}
