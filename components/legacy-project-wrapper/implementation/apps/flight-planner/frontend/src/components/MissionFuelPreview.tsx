import {useEffect,useRef,useState} from 'react'
import type {WBCurrentRecord,WBMissionFuelPreview,WeightBalanceCatalogClient} from '@aviation/shared-sdk/aviation/aircraft-library'

const amount=(value:number|null|undefined)=>value===null||value===undefined?'Unknown':value!==0&&(Math.abs(value)<.001||Math.abs(value)>=1e6)?value.toExponential(4):new Intl.NumberFormat(undefined,{maximumSignificantDigits:6}).format(value)
export default function MissionFuelPreview({record,client,dirty,disabled}:{record:WBCurrentRecord<'mission'>;client:WeightBalanceCatalogClient;dirty:boolean;disabled:boolean}) {
  const [rateID,setRateID]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('')
  const [result,setResult]=useState<WBMissionFuelPreview|null>(null);const epoch=useRef(0)
  useEffect(()=>()=>{epoch.current++},[])
  const data=record.data
  async function calculate(){
    const version=++epoch.current;setBusy(true);setError('');setResult(null)
    try{
      const selected=rateID?await client.get(rateID):null
      const value=await client.missionFuel(record.id,record.revision,selected?{id:selected.id,revision:selected.revision}:undefined)
      if(version===epoch.current)setResult(value)
    }catch(e){if(version===epoch.current)setError(e instanceof Error?e.message:'The fuel preview could not be read. Your draft is retained.')}
    finally{if(version===epoch.current)setBusy(false)}
  }
  const choices=[['tail_id','Use the linked aircraft’s rate'],['configuration_id','Use the linked configuration’s rate'],['type_id','Use the linked type’s rate']] as const
  return <section className="wb-fuel-preview" aria-label="Mission fuel preview">
    <h3>Mission fuel preview</h3>
    <p>Planning only · saved mission revision {record.revision}. Fuel amounts do not establish an aircraft loading fit.</p>
    {dirty&&<p role="status">Save your changes before previewing their fuel calculation. Any displayed preview uses the saved values.</p>}
    <div className="wb-field"><label htmlFor="wb-fuel-rate">Cruise rate source</label>
      <select id="wb-fuel-rate" value={rateID} disabled={busy||disabled||dirty} onChange={e=>{setRateID(e.target.value);setResult(null);setError('')}}>
        <option value="">Use the mission’s entered GPH</option>
        {choices.map(([key,label])=>data[key]&&<option key={key} value={data[key]!} disabled={data.fuel_burn_gph!==null&&data.fuel_burn_gph!==undefined}>{label}</option>)}
      </select>
      {data.fuel_burn_gph!==null&&data.fuel_burn_gph!==undefined&&<span className="wb-muted">The mission has its own rate. Clear and save it before selecting a linked rate.</span>}
      <span className="wb-muted">Explicit gallons needs no rate. Duration mode uses cruise hours, separate taxi/climb fuel and your reserve choice.</span>
    </div>
    <div className="wb-inline"><button type="button" disabled={busy||disabled||dirty} onClick={()=>void calculate()}>{busy?'Calculating fuel…':'Preview fuel'}</button>
      {result&&<button type="button" disabled={busy} onClick={()=>setResult(null)}>Clear fuel preview</button>}</div>
    {error&&<p className="wb-error" role="alert">{error}</p>}
    {result&&<div role="status" aria-live="polite">
      <h4>{result.status==='calculated'?'Fuel calculated':result.status==='partial'?'Fuel partially calculated':'More fuel information needed'}</h4>
      {result.selected_rate&&<p>Selected rate: {result.selected_rate.label} · {amount(result.selected_rate.gph)} US gal/h · {result.selected_rate.phase}. {result.selected_rate.conditions||'Conditions not recorded.'} Entry state: {result.selected_rate.state}; revision {result.selected_rate.revision}.</p>}
      {result.reserve_rate&&<p>Reserve rate: {amount(result.reserve_rate.gph)} US gal/h · {result.reserve_rate.origin==='same-as-cruise'?'your choice to use the cruise rate':'your separately entered reserve rate'}. {result.reserve_rate.conditions||'Conditions not recorded.'}</p>}
      {!!result.missing.length&&<ul>{result.missing.map(message=><li key={message}>{message}</li>)}</ul>}
      {result.fuel&&<><p>Fuel amounts in US gallons, rounded for display.</p><dl className="wb-fuel-amounts">
        {([['Fuel to carry at ramp','rampGallons'],['Fuel at takeoff','takeoffGallons'],['Fuel at landing','landingGallons'],['Total trip burn (taxi included)','totalBurnGallons'],['Taxi fuel','taxiGallons'],['Climb fuel','climbGallons'],['Cruise fuel','cruiseGallons'],['Declared reserve fuel','reserveGallons']] as const).map(([label,key])=><div key={key}><dt>{label}</dt><dd>{amount(result.fuel![key])}</dd></div>)}
      </dl></>}
      {!!result.warnings.length&&<ul>{result.warnings.map(message=><li key={message}>{message}</li>)}</ul>}
    </div>}
  </section>
}
