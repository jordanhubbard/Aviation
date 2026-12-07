/** Bounded planning fuel-volume proposals; no exhaustive W&B claim. */
import {dyad,dadd,compare,type Dyad} from './weight-balance-exact.js';
export interface FuelPathProposalInput {
 rampGallons:number;takeoffGallons:number;landingGallons:number;
 tanks:readonly {id:string;capacity:number}[];
 rules:readonly {id:string;tankIds:readonly string[];maximumImbalance:number}[];
 maxPlans:number;maxNodes:number;maxWork:number;
}
export interface ProposedFuelPath {states:{progress:number;fuel:Record<string,number>}[];takeoffProgress:number}
export interface FuelPathProposalResult {plans:ProposedFuelPath[];complete:false;examinedNodes:number;work:number;rejectedCandidates:number;reason:string}
function fields(value:unknown,keys:string[]):asserts value is Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
 keys.some(key=>!Object.prototype.hasOwnProperty.call(value,key)))throw new TypeError('Unexpected fuel proposal fields');
}
function number(value:unknown,maximum=1e6):number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>maximum)throw new RangeError('Fuel quantity outside bounds');return value;
}
function bound(value:unknown,maximum:number):number{const n=number(value,maximum);if(!Number.isInteger(n)||n<1)throw new RangeError('Integer fuel proposal bound required');return n}
function rows(value:unknown,minimum:number,maximum:number):unknown[]{if(!Array.isArray(value)||value.length<minimum||value.length>maximum)throw new RangeError('Bounded fuel rows required');return Array.from(value)}
function id(value:unknown):string{
 if(typeof value!=='string'||value.length<1||value.length>48||!/[A-Za-z0-9]/.test(value[0])||/[^A-Za-z0-9_.-]/.test(value))throw new TypeError('Whole fuel identifier required');return value;
}
class Stop extends Error {constructor(readonly reason:string){super(reason)}}
const plainSum=(values:Iterable<number>):number=>{let answer=0;for(const value of values)answer+=value;return answer};
export function proposeFuelPaths(input:FuelPathProposalInput):FuelPathProposalResult{
 fields(input,['rampGallons','takeoffGallons','landingGallons','tanks','rules','maxPlans','maxNodes','maxWork']);
 const ramp=number(input.rampGallons),takeoff=number(input.takeoffGallons),landing=number(input.landingGallons);
 if(!(landing<=takeoff&&takeoff<=ramp))throw new RangeError('Ordered fuel phase totals required');
 const tanks=rows(input.tanks,0,8).map(row=>{fields(row,['id','capacity']);return {id:id(row.id),capacity:number(row.capacity)}}).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const index=new Map(tanks.map((row,i)=>[row.id,i]));
 if(index.size!==tanks.length)throw new RangeError('Duplicate fuel tank');
 const seen=new Set<string>();
 const rules=rows(input.rules,0,16).map(row=>{
  fields(row,['id','tankIds','maximumImbalance']);const key=id(row.id),ids=rows(row.tankIds,2,8).map(id);
  if(seen.has(key)||new Set(ids).size!==ids.length||ids.some(key=>!index.has(key)))throw new RangeError('Invalid fuel rule identities');
  seen.add(key);return {id:key,indices:ids.map(key=>index.get(key)!).sort((a,b)=>a-b),maximum:number(row.maximumImbalance)};
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const plans=bound(input.maxPlans,128),nodes=bound(input.maxNodes,8192),budget=bound(input.maxWork,2000000);
 const result:FuelPathProposalResult={plans:[],complete:false,examinedNodes:0,work:0,rejectedCandidates:0,reason:'exhausted-strategies'};
 function charge():void{if(result.work>=budget)throw new Stop('work-limit');result.work++}
 const parents=tanks.map((_,i)=>i);
 function root(i:number):number{while(parents[i]!==i)i=parents[i];return i}
 for(const rule of rules)if(rule.maximum===0)for(const i of rule.indices.slice(1))parents[root(i)]=root(rule.indices[0]);
 const members=new Map<number,number[]>();
 for(let i=0;i<tanks.length;i++){const r=root(i);if(!members.has(r))members.set(r,[]);members.get(r)!.push(i)}
 const units=[...members.values()].sort((a,b)=>tanks[a[0]].id<tanks[b[0]].id?-1:tanks[a[0]].id>tanks[b[0]].id?1:0);
 const counts=units.map(group=>group.length),capacities=units.map(group=>Math.min(...group.map(i=>tanks[i].capacity)));
 const unitIndex=new Map<number,number>();units.forEach((group,j)=>group.forEach(i=>unitIndex.set(i,j)));
 function valid(values:number[],total:number,caps:number[]):boolean{
  charge();if(values.some((q,i)=>!Number.isFinite(q)||q<0||q>caps[i]))return false;
  let exact:Dyad={n:0n,e:0};
  for(let i=0;i<values.length;i++){charge();const q=dyad(values[i]);exact=dadd(exact,{n:q.n*BigInt(counts[i]),e:q.e})}
  return compare(exact,dyad(total))===0;
 }
 function repair(values:number[],total:number,caps:number[]):number[]|null{
  for(const unit of [null,...units.map((_,i)=>i)]){
   const attempt=[...values];
   if(unit!==null){charge();attempt[unit]+=(total-plainSum(attempt.map((q,i)=>q*counts[i])))/counts[unit]}
   if(valid(attempt,total,caps))return attempt;
  }return null;
 }
 function distribute(total:number,caps:number[],style:string|number[]):number[]|null{
  const values=units.map(()=>0);
  if(style==='proportional'){
   const available=plainSum(caps.map((cap,i)=>cap*counts[i]));charge();
   if(available){const fraction=total/available;for(let i=0;i<caps.length;i++){charge();values[i]=caps[i]*fraction}}
  }else if(style==='equal'){
   let remaining=total,active=units.map((_,i)=>i);
   while(active.length){
    charge();const level=remaining/plainSum(active.map(i=>counts[i])),capped=active.filter(i=>caps[i]<level);
    if(!capped.length){for(const i of active){charge();values[i]=level}break}
    for(const i of capped){charge();values[i]=caps[i];remaining-=caps[i]*counts[i]}
    active=active.filter(i=>!capped.includes(i));
   }
  }else{
   let remaining=total;
   for(const i of style as number[]){charge();values[i]=Math.max(0,Math.min(caps[i],remaining/counts[i]));remaining-=values[i]*counts[i]}
  }return repair(values,total,caps);
 }
 function legal(values:number[]):boolean{
  for(const rule of rules){
   charge();const quantities=rule.indices.map(i=>values[unitIndex.get(i)!]),high=dyad(Math.max(...quantities)),low=dyad(Math.min(...quantities));
   if(compare(dadd(high,{n:-low.n,e:low.e}),dyad(rule.maximum))>0)return false;
  }return true;
 }
 const seenRamps=new Set<string>(),seenPlans=new Set<string>(),corners:number[][]=[];
 function emit(raw:number[]|null):void{
  if(raw===null){result.rejectedCandidates++;return}
  const signature=JSON.stringify(raw);if(seenRamps.has(signature))return;seenRamps.add(signature);
  const forward=units.map((_,i)=>i);
  for(const style of ['proportional','equal',forward,[...forward].reverse()]){
   if(result.examinedNodes>=nodes)throw new Stop('node-limit');
   result.examinedNodes++;charge();
   const middle=takeoff===ramp?[...raw]:distribute(takeoff,raw,style);
   const last=middle===null?null:landing===takeoff?[...middle]:distribute(landing,middle,style);
   if(last===null||![raw,middle!,last].every(legal)){result.rejectedCandidates++;continue}
   const key=JSON.stringify([raw,middle,last]);if(seenPlans.has(key))continue;seenPlans.add(key);
   const state=(progress:number,values:number[])=>({progress,fuel:Object.fromEntries(tanks.map((tank,i)=>[tank.id,values[unitIndex.get(i)!]]))});
   const states=[state(0,raw)];if(takeoff!==ramp)states.push(state(.5,middle!));states.push(state(1,last));
   result.plans.push({states,takeoffProgress:takeoff===ramp?0:.5});
   if(result.plans.length>=plans)throw new Stop('plan-limit');
  }
 }
 try{
  emit(distribute(ramp,capacities,'equal'));emit(distribute(ramp,capacities,'proportional'));
  const size=units.length,orders:number[][]=[];
  if(!size)orders.push([]);
  for(let offset=0;offset<size;offset++){
   const order=[...Array.from({length:size-offset},(_,i)=>offset+i),...Array.from({length:offset},(_,i)=>i)];
   orders.push(order,[...order].reverse());
  }
  for(const order of orders){
   charge();const corner=distribute(ramp,capacities,order);
   if(corner!==null&&!corners.some(q=>JSON.stringify(q)===JSON.stringify(corner)))corners.push(corner);
   emit(corner);
  }
  for(let depth=1;depth<=4;depth++){
   const divisor=2**depth;
   for(let numerator=1;numerator<divisor;numerator+=2){
    const fraction=numerator/divisor;
    for(let a=0;a<corners.length;a++)for(let b=a+1;b<corners.length;b++){
     charge();const mixed:number[]=[];for(let i=0;i<size;i++){charge();mixed.push(corners[a][i]+(corners[b][i]-corners[a][i])*fraction)}
     emit(repair(mixed,ramp,capacities));
    }
   }
  }
 }catch(error){if(error instanceof Stop)result.reason=error.reason;else throw error}
 return result;
}
