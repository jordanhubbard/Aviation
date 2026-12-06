import { cleanup,fireEvent,render,screen,waitFor,within } from '@testing-library/react'
import { afterEach,describe,expect,it,vi } from 'vitest'
import type { WBCurrentRecord, WBCalculationReport } from '@aviation/shared-sdk/aviation/aircraft-library'
import { WeightBalanceCatalogClient } from '@aviation/shared-sdk/aviation/aircraft-library'
import fixtures from './__fixtures__/weightBalanceReports.js'
import flightFixtures from './__fixtures__/weightBalanceFlightReports.js'
import SavedMissionCalculator from './SavedMissionCalculator'
import WeightBalanceReport from './WeightBalanceReport'
import { isCalculationReport,isMissionSearchPage } from '../services/weightBalanceReports'
import { catalogSession } from '../services/weightBalanceCatalog'
const record=fixtures.record as WBCurrentRecord
afterEach(()=>{cleanup();vi.unstubAllGlobals()})
const json=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}})
const clone=<T,>(v:T):T=>structuredClone(v)

describe('real owned HTTP report fixtures in the maintained browser boundary',()=>{
 it('admits complete actual, empirical, unknown and reverse reports from the owned backend fixture',()=>{
   for(const v of [fixtures.actual,fixtures.empirical,fixtures.unknown,fixtures.failure])expect(isCalculationReport(v)).toBe(true)
   expect(isMissionSearchPage(fixtures.search)).toBe(true)
 })
 it('rejects every missing required top-level field and malformed nested data',()=>{
   for(const key of Object.keys(fixtures.actual)){
     const v=clone(fixtures.actual) as Record<string,unknown>;delete v[key]
     expect(isCalculationReport(v),key).toBe(false)
   }
   const bad=clone(fixtures.actual);bad.result!.phaseConditions[0].cg=Infinity;expect(isCalculationReport(bad)).toBe(false)
   const missing=clone(fixtures.actual);Reflect.deleteProperty(missing.result!.knots[0],'moment');expect(isCalculationReport(missing)).toBe(false)
   const unbound=clone(fixtures.actual);unbound.result_role='example-failure';expect(isCalculationReport(unbound)).toBe(false)
   const extra={...fixtures.actual,flight_approved:true};expect(isCalculationReport(extra)).toBe(false)
   const page=clone(fixtures.search);page.items[0].report!.mission.revision++;expect(isMissionSearchPage(page)).toBe(false)
   const count=clone(fixtures.search);count.coverage.returned_candidates++;expect(isMissionSearchPage(count)).toBe(false)
 })
 it('refuses valid-shaped replies for a different mission revision or requested mode',async()=>{
   for(const body of [{...fixtures.actual,mission:{...fixtures.actual.mission,revision:99}},{...fixtures.actual,fuel_path_mode:'static-carried'}]){
     const fetcher=vi.fn(async()=>json(body));vi.stubGlobal('fetch',fetcher)
     const session=catalogSession('owned-synthetic-only')
     await expect(session.client.calculateMission(record.id,{expected_revision:record.revision})).rejects.toMatchObject({unconfirmed:false})
     expect(fetcher).toHaveBeenCalledTimes(1);session.close()
   }
 })
 it('treats read-only POST failures as reads and preserves write uncertainty',async()=>{
   const fetcher=vi.fn(async()=>json({}));vi.stubGlobal('fetch',fetcher)
   const session=catalogSession('owned-synthetic-only')
   await expect(session.client.calculateMission(record.id,{expected_revision:record.revision})).rejects.toMatchObject({unconfirmed:false})
   await expect(session.client.searchMission(record.id,{expected_revision:record.revision,reference_policy:'empirical-only'})).rejects.toMatchObject({unconfirmed:false})
   await expect(session.client.create('type',{icao:'Z8CL'})).rejects.toMatchObject({unconfirmed:true})
   expect(fetcher).toHaveBeenCalledTimes(3);session.close()
 })
 it('admits a complete calculator reply through the existing bounded authenticated transport',async()=>{
   const fetcher=vi.fn(async(_path:string,_options:RequestInit)=>json(fixtures.actual));vi.stubGlobal('fetch',fetcher)
   const session=catalogSession('owned-synthetic-only')
   await expect(session.client.calculateMission(record.id,{expected_revision:record.revision})).resolves.toEqual(fixtures.actual)
   expect(new Headers(fetcher.mock.calls[0]?.[1]?.headers).get('Authorization')).toBe('Bearer owned-synthetic-only')
   expect(fetcher).toHaveBeenCalledTimes(1);session.close()
 })
})

describe('saved mission calculator and truthful numeric presentation',()=>{
 it('calculates once, shows actual phase values and inspectable unsaved proposals',async()=>{
   const transport=vi.fn(async()=>fixtures.actual);const client=new WeightBalanceCatalogClient(transport)
   render(<SavedMissionCalculator record={record} client={client} dirty={false} disabled={false}/>)
   expect(transport).not.toHaveBeenCalled()
   fireEvent.click(screen.getByRole('button',{name:'Calculate saved context'}))
   await screen.findByRole('heading',{name:'Within supplied limits'})
   expect(transport).toHaveBeenCalledTimes(1)
   expect(screen.getByRole('img',{name:/Weight and center of gravity/})).toBeInTheDocument()
   expect(screen.getByText(/not flight approval/)).toBeInTheDocument()
   expect(screen.getByRole('table')).toHaveTextContent('Landing')
   expect(screen.getByRole('table')).toHaveTextContent('1,')
   expect(screen.getByText(/Inspect saved allocation|Inspect proposed allocation/)).toBeInTheDocument()
   expect(screen.queryByRole('button',{name:/apply|approve|save allocation/i})).toBeNull()
 })
 it('does not use a late reply after load edits and blocks requests while dirty',async()=>{
   let resolve!:(v:unknown)=>void;const transport=vi.fn(()=>new Promise(r=>{resolve=r}));const client=new WeightBalanceCatalogClient(transport)
   const props={record,client,dirty:false,disabled:false}
   const view=render(<SavedMissionCalculator {...props}/>)
   fireEvent.click(screen.getByRole('button',{name:'Calculate saved context'}))
   view.rerender(<SavedMissionCalculator {...props} dirty/>)
   resolve(fixtures.actual)
   await waitFor(()=>expect(screen.queryByText('Assessing saved load…')).toBeNull())
   expect(screen.queryByRole('heading',{name:'Within supplied limits'})).toBeNull()
   expect(screen.getByRole('button',{name:'Calculate saved context'})).toBeDisabled()
   expect(transport).toHaveBeenCalledTimes(1)
 })
 it('shows page-scoped matching results without automatic pagination or writes',async()=>{
   const transport=vi.fn(async()=>fixtures.search);const client=new WeightBalanceCatalogClient(transport)
   render(<SavedMissionCalculator record={record} client={client} dirty={false} disabled={false}/>)
   fireEvent.click(screen.getByRole('button',{name:'Find matching aircraft'}))
   const results=await screen.findByRole('region',{name:'Matching aircraft'})
   expect(results).toHaveTextContent('Ranked within this page only')
   expect(transport).toHaveBeenCalledTimes(1)
   const row=within(results).getAllByRole('button')[0];fireEvent.click(row)
   await screen.findByRole('region',{name:'Weight and balance result'})
   expect(transport).toHaveBeenCalledTimes(1)
 })
 it('labels a real failed-envelope allocation as an example and draws failing checks',()=>{
   const {container}=render(<WeightBalanceReport report={fixtures.failure as WBCalculationReport}/>)
   expect(screen.getByRole('heading',{name:'Supplied limit exceeded'})).toBeInTheDocument()
   expect(screen.getByText(/example failing allocation/)).toBeInTheDocument()
   expect(container.querySelectorAll('.wb-plot-failure').length).toBeGreaterThan(0)
   expect(screen.queryByText(/Inspect proposed allocation|Inspect saved allocation/)).toBeNull()
 })
 it('retains sample provenance and unknown results without an invented plot',()=>{
   const view=render(<WeightBalanceReport report={fixtures.empirical as WBCalculationReport}/>)
   expect(screen.getByText(/compatible paired samples/)).toHaveTextContent('2 compatible paired samples')
   expect(screen.getByText(/Population confidence/)).toBeInTheDocument()
   expect(screen.getByText('Sample empty weight (lb)')).toBeInTheDocument()
   expect(screen.getByText('Observed sample spread is not a population confidence interval.')).toBeInTheDocument()
   view.rerender(<WeightBalanceReport report={fixtures.unknown as WBCalculationReport}/>)
   expect(screen.getByRole('heading',{name:'More aircraft or load data needed'})).toBeInTheDocument()
   expect(screen.queryByRole('img')).toBeNull()
   expect(screen.getByText(/CG plot unavailable/)).toBeInTheDocument()
 })
})


describe('actual-tail source qualification in flight reports',()=>{
 it('admits complete and refused actual HTTP reports while rejecting forged eligibility and bindings',()=>{
   for(const report of Object.values(flightFixtures))expect(isCalculationReport(report)).toBe(true)
   const changes:Array<(report:typeof flightFixtures.admitted)=>void>=[
     r=>{Reflect.deleteProperty(r,'tail_source_qualification')},
     r=>{r.tail_source_qualification.flight_approval=true},
     r=>{r.tail_source_qualification.independent_value_verification=true},
     r=>{r.tail_source_qualification.records[0].revision++},
     r=>{r.tail_source_qualification.records=[]},
     r=>{r.tail_source_qualification.sources=[]},
     r=>{r.flight_eligibility='not-evaluated'},
     r=>{r.source_admission='not-evaluated'},
     r=>{r.allocation.origin='proposed-not-saved'},
   ]
   for(const change of changes){const report=clone(flightFixtures.admitted);change(report);expect(isCalculationReport(report)).toBe(false)}
   const refused=clone(flightFixtures.refused)
   refused.flight_eligibility='eligible-tail-data';expect(isCalculationReport(refused)).toBe(false)
   const planning={...fixtures.actual,tail_source_qualification:flightFixtures.admitted.tail_source_qualification}
   expect(isCalculationReport(planning)).toBe(false)
 })
 it('shows checked actual tail sources and entered loading without claiming flight approval',()=>{
   render(<WeightBalanceReport report={flightFixtures.admitted as WBCalculationReport}/>)
   expect(screen.getByText('Reviewed tail data and entered loading checked. This result is not flight approval.')).toBeVisible()
   expect(screen.getByRole('region',{name:'Actual aircraft source checks'})).toHaveTextContent('2 retained source associations')
   expect(screen.getByRole('table')).toBeVisible()
   expect(screen.getByText(/do not independently verify transcribed aircraft values/)).toBeVisible()
 })
 it('shows refused sources and no numeric phase table, keeping unknowns visible',()=>{
   render(<WeightBalanceReport report={flightFixtures.refused as WBCalculationReport}/>)
   expect(screen.getByText('Aircraft source checks are incomplete. This result is not flight approval.')).toBeVisible()
   expect(screen.getByRole('heading',{name:'More aircraft or load data needed'})).toBeVisible()
   expect(screen.queryByRole('table')).toBeNull()
   expect(screen.getByText(/CG plot unavailable/)).toBeVisible()
 })
})
