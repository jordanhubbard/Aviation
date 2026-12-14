import type { WBCurrentRecord, WBMission } from '@aviation/shared-sdk/aviation/aircraft-library'

export interface PlanningDraft {
 name:string;occupants:string;weightMode:'assumed-average'|'individual';average:string;weights:string[];
 baggage:string;fuelMode:'gallons'|'duration';gallons:string;duration:string;gph:string;conditions:string;
 assessment:'static-carried'|'mission';burn:string;taxi:string;climb:string;reserve:string;
 reservePolicy:'unknown'|'same-as-cruise'|'explicit';reserveGph:string;
}
export const newPlanningDraft=():PlanningDraft=>({
 name:'Planning load',occupants:'1',weightMode:'assumed-average',average:'180',weights:[''],
 baggage:'0',fuelMode:'gallons',gallons:'',duration:'',gph:'',conditions:'',
 assessment:'static-carried',burn:'',taxi:'0',climb:'0',reserve:'0',reservePolicy:'unknown',reserveGph:'',
})
export class PlanningInputError extends Error {constructor(public field:keyof PlanningDraft,message:string){super(message)}}
function numeric(value:string,field:keyof PlanningDraft,label:string,maximum:number,positive=false):number {
 if(!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim()))throw new PlanningInputError(field,'Enter '+label+'.')
 const n=Number(value)
 if(n===0&&/[1-9]/.test(value.trim().split(/[eE]/)[0]))throw new PlanningInputError(field,label+' is below the supported numeric range.')
 if(!Number.isFinite(n)||n<0||n>maximum||positive&&n===0)throw new PlanningInputError(field,label+' must be '+(positive?'greater than zero':'zero or greater')+' and at most '+maximum+'.')
 return n
}
export function planningMission(d:PlanningDraft,base?:WBMission):WBMission {
 const name=d.name.trim()
 if(!name||Array.from(name).length>256)throw new PlanningInputError('name','Give this load a name, up to 256 characters.')
 const occupants=numeric(d.occupants,'occupants','total occupants',8,true)
 if(!Number.isSafeInteger(occupants))throw new PlanningInputError('occupants','Total occupants must be a whole number, including pilot and crew.')
 const individual=d.weightMode==='individual'
 const weights=individual?Array.from({length:occupants},(_,i)=>numeric(d.weights[i]||'','weights','weight for occupant '+(i+1),1e6,true)):[]
 const duration=d.fuelMode==='duration'
 const staticLoad=!duration&&d.assessment==='static-carried'
 const gph=d.gph.trim()?numeric(d.gph,'gph','total aircraft cruise GPH',100000,true):null
 const reserve=staticLoad?0:numeric(d.reserve,'reserve','reserve minutes',10000)
 const value:WBMission={...base,name,calculation_mode:'planning',occupants,
   occupant_weight_mode:d.weightMode,assumed_occupant_weight_lb:individual?null:numeric(d.average,'average','assumed weight per occupant',1e6,true),
   occupant_weights_lb:weights,baggage_weight_lb:numeric(d.baggage,'baggage','total baggage weight',1e6),
   type_id:null,configuration_id:null,tail_id:null,occupant_seat_ids:[],baggage_station_weights_lb:{},fuel_states:[],takeoff_progress:null,
   fuel_input_mode:duration?'duration':'explicit-gallons',fuel_gallons:duration?null:numeric(d.gallons,'gallons','fuel gallons',100000),
   duration_hours:duration?numeric(d.duration,'duration','cruise duration in hours',10000,true):null,
   planned_burn_gallons:staticLoad?null:duration?null:d.burn.trim()?numeric(d.burn,'burn','total trip burn gallons',100000):null,
   taxi_fuel_gallons:staticLoad?0:numeric(d.taxi,'taxi','taxi fuel gallons',100000),
   climb_fuel_gallons:staticLoad?0:numeric(d.climb,'climb','climb fuel gallons',100000),
   reserve_minutes:reserve,reserve_rate_mode:reserve>0?d.reservePolicy:'unknown',
   reserve_fuel_burn_gph:reserve>0&&d.reservePolicy==='explicit'?numeric(d.reserveGph,'reserveGph','reserve GPH',100000,true):null,
   reserve_fuel_burn_conditions:null,reserve_fuel_burn_source_id:null,
   fuel_burn_gph:gph,fuel_burn_phase:'cruise',fuel_burn_conditions:d.conditions.trim()||null,
   fuel_burn_source_id:null,source_ids:base?.source_ids||[],state:base?.state||'draft',
 }
 if(!duration&&value.planned_burn_gallons!==null&&value.planned_burn_gallons!==undefined&&value.planned_burn_gallons>value.fuel_gallons!)
   throw new PlanningInputError('burn','Trip burn cannot exceed the fuel carried.')
 return value
}
export function planningDraftFromRecord(record:WBCurrentRecord):PlanningDraft {
 if(record.kind!=='mission')throw new Error('Choose a saved planning load.')
 const m=record.data
 if(m.calculation_mode!=='planning'||m.type_id||m.configuration_id||m.tail_id||(m.occupant_seat_ids||[]).length||
   Object.keys(m.baggage_station_weights_lb||{}).length||(m.fuel_states||[]).length||(m.source_ids||[]).length||m.fuel_burn_source_id||m.reserve_fuel_burn_source_id)
   throw new Error('This load has aircraft placements or sourced/flight details. Use Manage W&B data to preserve and edit those values.')
 const text=(v:number|null|undefined)=>v===null||v===undefined?'':String(v)
 const draft:PlanningDraft={name:m.name,occupants:String(m.occupants),weightMode:m.occupant_weight_mode||'assumed-average',average:text(m.assumed_occupant_weight_lb)||'180',
   weights:(m.occupant_weights_lb||[]).map(String),baggage:text(m.baggage_weight_lb),fuelMode:m.fuel_input_mode==='duration'?'duration':'gallons',
   gallons:text(m.fuel_gallons),duration:text(m.duration_hours),gph:text(m.fuel_burn_gph),conditions:m.fuel_burn_conditions||'',
   assessment:m.fuel_input_mode==='explicit-gallons'&&m.taxi_fuel_gallons===0&&m.planned_burn_gallons===null?'static-carried':'mission',
   burn:text(m.planned_burn_gallons),taxi:text(m.taxi_fuel_gallons),climb:text(m.climb_fuel_gallons),reserve:text(m.reserve_minutes),
   reservePolicy:m.reserve_rate_mode||'unknown',reserveGph:text(m.reserve_fuel_burn_gph)}
 // The detailed manager owns every value this short editor cannot retain,
 // including inactive fuel fields. Never silently normalize a stored load.
 const guidance='This load has details the short editor cannot preserve. Use Manage W&B data to edit those values.'
 let roundTrip:WBMission
 try{roundTrip=planningMission(draft,m)}catch(error){
   // eslint-disable-next-line preserve-caught-error -- The short editor directs users to the lossless editor.
   if(error instanceof PlanningInputError)throw new Error(guidance)
   throw error
 }
 if(Object.entries(m).some(([key,value])=>JSON.stringify(value)!==JSON.stringify(roundTrip[key as keyof WBMission])))
   throw new Error(guidance)
 return draft
}
