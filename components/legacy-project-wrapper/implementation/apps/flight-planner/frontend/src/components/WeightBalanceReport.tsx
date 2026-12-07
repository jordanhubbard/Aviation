import { useId } from 'react'
import type { WBCalculationReport } from '@aviation/shared-sdk/aviation/aircraft-library'

const statuses:Record<WBCalculationReport['status'],string>={
  'within-supplied-limits':'Within supplied limits',
  'constraint-violation':'Supplied limit exceeded',
  'allocation-violation':'Loading allocation failed',
  'insufficient-data':'More aircraft or load data needed',
  indeterminate:'Search incomplete',
}
const bases:Record<WBCalculationReport['data_basis'],string>={
  'tail-record':'Specific aircraft empty-weight record',
  'compatible-cohort-mean':'Compatible aircraft sample mean',
  'published-typical':'Published typical values',
  'handbook-example':'Handbook example',
  'manual-assumption':'Manual planning assumption',
  'unresolved-estimate':'No usable estimate',
}
const number=(v:number|null|undefined,digits=1)=>v===null||v===undefined?'Unknown':v.toLocaleString(undefined,{maximumFractionDigits:digits})
const axisNumber=(v:number)=>Math.abs(v)>=1e7||Math.abs(v)>0&&Math.abs(v)<1e-4?v.toExponential(2):number(v,2)
const phaseName=(v:string)=>({ramp:'Ramp',takeoff:'Takeoff',landing:'Landing',zeroFuel:'Zero fuel'})[v]||v

export function WeightBalancePlot({report}:{report:WBCalculationReport}) {
  const title=useId(),description=useId(),r=report.result
  if(!r||report.envelope.length<2)return <p className="wb-muted">CG plot unavailable: a numeric loading path and complete envelope are required.</p>
  const points=r.knots.flatMap((a,i,all)=>{
    const b=all[i+1]
    if(!b)return [{cg:a.moment/a.weight,weight:a.weight}]
    return Array.from({length:17},(_,j)=>{
      const t=j/17,w=a.weight*(1-t)+b.weight*t,m=a.moment*(1-t)+b.moment*t
      return {cg:m/w,weight:w}
    })
  })
  const failures=r.envelope.checks.filter(v=>!v.withinEnvelope)
  const xs=[...report.envelope.flatMap(v=>[v.forward,v.aft]),...points.map(v=>v.cg),...r.phaseConditions.map(v=>v.cg),...failures.map(v=>v.cg)]
  const ys=[...report.envelope.map(v=>v.weight),...points.map(v=>v.weight),...r.phaseConditions.map(v=>v.weight),...failures.map(v=>v.weight)]
  const lowX=Math.min(...xs),highX=Math.max(...xs),lowY=Math.min(...ys),highY=Math.max(...ys)
  const dx=highX-lowX,dy=highY-lowY
  if(![...xs,...ys,dx,dy].every(Number.isFinite)||dx<0||dy<0)
    return <p className="wb-muted">CG plot unavailable at this numeric scale. The complete phase table remains below.</p>
  const x=(v:number)=>55+(dx===0?.5:(v-lowX)/dx)*500
  const y=(v:number)=>285-(dy===0?.5:(v-lowY)/dy)*240
  const path=(values:{cg:number;weight:number}[])=>values.map(v=>x(v.cg)+','+y(v.weight)).join(' ')
  const envelope=[...report.envelope.map(v=>({cg:v.forward,weight:v.weight})),...report.envelope.slice().reverse().map(v=>({cg:v.aft,weight:v.weight}))]
  return <figure className="wb-cg-figure" tabIndex={0} role="region" aria-label="Scrollable CG plot"><svg viewBox="0 0 620 345" role="img" aria-labelledby={title+' '+description}>
    <title id={title}>Weight and center of gravity</title>
    <desc id={description}>Shaded declared CG envelope with the loading path, phase points and failing checks. Weight in pounds, center of gravity in inches. The phase table gives numeric values. Plot samples illustrate the path; continuous checks determine the result.</desc>
    <line x1="55" y1="285" x2="555" y2="285" className="wb-plot-axis"/><line x1="55" y1="45" x2="55" y2="285" className="wb-plot-axis"/>
    <polygon points={path(envelope)} className="wb-plot-envelope"/>
    <polyline points={path(points)} className="wb-plot-path"/>
    {failures.map((v,i)=><path key={i} d={`M ${x(v.cg)-4} ${y(v.weight)-4} l 8 8 m -8 0 l 8 -8`} className="wb-plot-failure"/>)}
    {r.phaseConditions.map((v,i)=><g key={v.phase}><circle cx={x(v.cg)} cy={y(v.weight)} r="4" className="wb-plot-point"/><title>{phaseName(v.phase)+': '+number(v.weight)+' lb, '+number(v.cg,3)+' in'}</title><text x={x(v.cg)+7} y={y(v.weight)+i*12-12}>{phaseName(v.phase)}</text></g>)}
    <text x="55" y="308">{axisNumber(lowX)}</text><text x="555" y="308" textAnchor="end">{axisNumber(highX)}</text>
    <text x="305" y="334" textAnchor="middle">Center of gravity (in)</text>
    <text x="50" y="46" textAnchor="end">{axisNumber(highY)}</text><text x="50" y="285" textAnchor="end">{axisNumber(lowY)}</text>
    <text x="55" y="24">Weight (lb)</text>
  </svg><figcaption>Shading: declared envelope · line: loading path · ×: failing continuous check. Phase points include zero fuel. Plot sampling is for display only. Scroll horizontally on a narrow screen.</figcaption></figure>
}

export default function WeightBalanceReport({report}:{report:WBCalculationReport}) {
  const r=report.result,e=report.estimate_basis,q=report.tail_source_qualification
  return <section className="wb-calculation-report" aria-label="Weight and balance result">
    <div className="wb-result-heading"><div><span className="wb-eyebrow">{report.aircraft.registration||report.aircraft.icao||'Aircraft data incomplete'}</span>
      <h3>{statuses[report.status]}</h3><p>{report.aircraft.configuration_name||'Configuration unknown'}</p></div>
      <span className="wb-badge">{report.data_basis==='tail-record'?'Actual aircraft data':'Planning estimate'}</span></div>
    <p className="wb-notice">{q?(q.status==='admitted'?(report.flight_eligibility==='eligible-tail-data'?'Reviewed tail data and entered loading checked.':'Retained tail sources checked; loading still requires attention.'):'Aircraft source checks are incomplete.'):'Source and flight qualification have not been completed.'} This result is not flight approval.</p>
    {q&&<section aria-label="Actual aircraft source checks"><h4>Actual aircraft source checks</h4>
      <p>{q.status==='admitted'?q.sources.length+' retained source associations checked for the current tail, configuration and empty record.':q.status==='indeterminate'?'Source verification could not finish within its bounds.':'Complete applicable aircraft evidence and current value reviews are required before a flight calculation.'}</p>
      {q.status==='admitted'&&<p>These checks bind the reviewed entered values and retained evidence. They do not independently verify transcribed aircraft values.</p>}
    </section>}
    <dl className="wb-fuel-amounts">
      <div><dt>Basis</dt><dd>{bases[report.data_basis]}</dd></div>
      <div><dt>Everyone aboard</dt><dd>{report.total_occupants} occupants <small>including pilot and crew</small></dd></div>
      <div><dt>Fuel assessment</dt><dd>{report.fuel_path_mode==='static-carried'?'Static carried load':'Mission burn path'}</dd></div>
      <div><dt>Loading search</dt><dd>{report.coverage.complete?'Complete within declared scope':'Bounded; incomplete'}<small>{report.coverage.evaluated_assignments} assignments · {report.coverage.evaluated_fuel_paths} fuel paths</small></dd></div>
    </dl>
    {e&&<div className="wb-notice"><strong>{bases[report.data_basis]}</strong>
      {e.kind==='compatible-cohort-mean'?<p>{e.empirical_sample_count} compatible paired samples · observations {e.observation_dates.first||'unknown'} to {e.observation_dates.last||'unknown'}. Population confidence has not been established.</p>:<p>Explicit reference, not an empirical sample mean. Flight use is ineligible.</p>}</div>}
    {e?.condition&&<p className="wb-notice">Estimated empty condition: {number(e.condition.weight)} lb · {number(e.condition.moment)} lb-in · CG {number(e.condition.cg,3)} in.</p>}
    {e?.kind==='compatible-cohort-mean'&&<dl className="wb-sample-statistics">
      <div><dt>Sample empty weight (lb)</dt><dd>Mean {number(e.empty_weight_lb.mean)} · observed range {number(e.empty_weight_lb.minimum)} to {number(e.empty_weight_lb.maximum)} · sample standard deviation {number(e.empty_weight_lb.sample_stddev)}</dd></div>
      <div><dt>Sample empty moment (lb-in)</dt><dd>Mean {number(e.empty_moment_lb_in.mean)} · observed range {number(e.empty_moment_lb_in.minimum)} to {number(e.empty_moment_lb_in.maximum)} · sample standard deviation {number(e.empty_moment_lb_in.sample_stddev)}</dd></div>
      <div><dt>Paired weight/moment covariance (lb²·in)</dt><dd>{number(e.paired_sample_covariance,3)}</dd></div>
      <div><dt>Interpretation</dt><dd>Observed sample spread is not a population confidence interval.</dd></div>
    </dl>}
    {report.result_role==='example-failure'&&<p className="wb-error">This is an example failing allocation, not a feasible loading witness.</p>}
    {report.fuel_path_mode==='static-carried'&&<p>Static assessment assumes no taxi or trip burn; it does not calculate range or endurance.</p>}
    {report.missing.length>0&&<div><h4>Data still needed</h4><ul>{report.missing.map((v,i)=><li key={i}>{v.replace(/-/g,' ')}</li>)}</ul></div>}
    {report.violations.length>0&&<div className="wb-error"><h4>Limits and loading issues</h4><ul>{report.violations.map((v,i)=><li key={i}>{v.replace(/-/g,' ')}</li>)}</ul></div>}
    <WeightBalancePlot report={report}/>
    {r&&<><div className="wb-table-scroll" tabIndex={0} role="region" aria-label="Phase loading table"><table><caption>Calculated phases · lb and inches. Scroll horizontally on a narrow screen.</caption>
      <thead><tr><th scope="col">Phase</th><th scope="col">Weight (lb)</th><th scope="col">CG (in)</th><th scope="col">Weight margin (lb)</th><th scope="col">Weight limit</th></tr></thead>
      <tbody>{r.phaseConditions.map(v=><tr key={v.phase}><th scope="row">{phaseName(v.phase)}</th><td>{number(v.weight)}</td><td>{number(v.cg,3)}</td><td>{v.notApplicable?'Not applicable':number(v.margin)}</td><td>{v.notApplicable|| (v.maximum===null?'Unknown':v.withinLimit?'Within limit':'Exceeded')}</td></tr>)}</tbody></table></div>
      <details><summary>Station, group and fuel-rule checks</summary><ul>
        {[...r.stationMargins,...r.groupMargins].map((v,i)=><li key={i}>{v.id}: {number(v.weight)} lb · margin {number(v.margin)} lb{v.notApplicable?' · '+v.notApplicable:''} · {v.withinLimit?'within limit':'limit exceeded'}</li>)}
        {r.fuelRuleMargins.map((v,i)=><li key={'fuel'+i}>{v.id} at path progress {number(v.progress,4)}: imbalance {number(v.imbalance)} · margin {number(v.margin)} · {v.withinLimit?'within limit':'limit exceeded'}</li>)}
      </ul></details></>}
    {report.allocation&&<details><summary>{report.allocation.origin==='saved'?'Inspect saved allocation':'Inspect proposed allocation — not saved'}</summary><p>No changes are applied by this calculator.</p><pre>{JSON.stringify(report.allocation.mission_patch,null,2)}</pre></details>}
    <details><summary>Calculation identity and assumptions</summary><p>Mission revision {report.mission.revision} · catalog revision {report.catalog_revision} · {report.context_origin==='proposed-target'?'proposed aircraft context':'saved mission context'}.</p>
      <p>{report.mission.id}</p><ul>{report.bindings.map(v=><li key={v.kind+'/'+v.id}>{v.kind.replace(/_/g,' ')} · revision {v.revision} · {v.id}</li>)}</ul><ul>{report.assumptions.map((v,i)=><li key={i}>{v.kind.replace(/-/g,' ')}</li>)}</ul></details>
  </section>
}
