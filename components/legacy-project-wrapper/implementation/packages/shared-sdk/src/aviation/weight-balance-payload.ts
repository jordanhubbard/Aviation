/** Bounded continuous payload allocation; exact witnesses and outer pruning. */
import { evaluateLoadingPath,type LoadingPathKnot,type LoadingPathEnvelopeRow } from './weight-balance-path.js';
export interface PayloadStation {id:string;arm:number;maximum:number}
export interface PayloadGroup {id:string;stationIds:readonly string[];maximum:number;fixedWeights:readonly number[]}
export interface PayloadAllocationInput {totalWeight:number;stations:readonly PayloadStation[];groups:readonly PayloadGroup[];
  momentWindow:{minimum:number;maximum:number}|null;maxNodes:number;maxWork:number}
export interface PayloadAllocationResult {status:'witness-found'|'infeasible'|'indeterminate';allocation:{id:string;weight:number}[]|null;
 totalWeight:number|null;moment:number|null;examinedNodes:number;work:number;unresolvedNodes:number;reason:string}
function fields(value:unknown,keys:string[]):asserts value is Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||
 keys.some(key=>!Object.prototype.hasOwnProperty.call(value,key)))throw new TypeError('Unexpected payload fields');
}
function number(value:unknown,low=-1e12,high=1e12):number{
 if(typeof value!=='number'||!Number.isFinite(value)||value<low||value>high)throw new RangeError('Payload number outside bounds');return value;
}
function integer(value:unknown,high:number):number{const n=number(value,1,high);if(!Number.isInteger(n))throw new RangeError('Integer payload work bound required');return n}
function id(value:unknown):string{if(typeof value!=='string'||value.length<1||value.length>48||
 !/[A-Za-z0-9]/.test(value[0])||/[^A-Za-z0-9_.-]/.test(value))throw new TypeError('Whole payload identifier required');return value}
function rows(value:unknown,maximum:number):unknown[]{if(!Array.isArray(value)||value.length>maximum)throw new RangeError('Bounded payload rows required');return Array.from(value)}
import {next,dyad,dadd,compare,display,type Dyad} from './weight-balance-exact.js';
const plainSum=(items:Iterable<number>):number=>{let answer=0;for(const item of items)answer+=item;return answer};
export function payloadMomentWindow(input:{knots:readonly LoadingPathKnot[];envelope:readonly LoadingPathEnvelopeRow[];assignedMoment:number}):
 {status:'available'|'infeasible';minimum:number|null;maximum:number|null;checks:number}{
 fields(input,['knots','envelope','assignedMoment']);const assigned=number(input.assignedMoment);
 const checked=evaluateLoadingPath(input.knots,input.envelope);let low=-Infinity,high=Infinity;
 for(const point of checked.checks){
  if(point.limits===null)return {status:'infeasible',minimum:null,maximum:null,checks:checked.checks.length};
  const lower=next(next(next(point.limits.forward*point.weight,false)-point.moment,false)+assigned,false);
  const upper=next(next(next(point.limits.aft*point.weight,true)-point.moment,true)+assigned,true);
  low=Math.max(low,lower);high=Math.min(high,upper);
 }
 if(!Number.isFinite(low)||!Number.isFinite(high))throw new RangeError('Moment window is unresolved');
 return {status:low<=high?'available':'infeasible',minimum:low,maximum:high,checks:checked.checks.length};
}
class WorkLimit extends Error{}
export function allocatePayload(input:PayloadAllocationInput):PayloadAllocationResult{
 fields(input,['totalWeight','stations','groups','momentWindow','maxNodes','maxWork']);
 const total=number(input.totalWeight,0,1e6);
 const stations=rows(input.stations,32).map(raw=>{fields(raw,['id','arm','maximum']);return {id:id(raw.id),arm:number(raw.arm,-1e6,1e6),maximum:number(raw.maximum,0,1e6)}}).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const index=new Map(stations.map((row,i)=>[row.id,i]));
 if(index.size!==stations.length)throw new RangeError('Duplicate payload station');
 const seen=new Set<string>();
 const groups=rows(input.groups,32).map(raw=>{
  fields(raw,['id','stationIds','maximum','fixedWeights']);const key=id(raw.id),members=rows(raw.stationIds,32).map(id);
  if(seen.has(key)||new Set(members).size!==members.length||members.some(item=>!index.has(item)))throw new RangeError('Invalid payload group identities');
  seen.add(key);return {id:key,members:members.map(item=>index.get(item)!).sort((a,b)=>a-b),maximum:number(raw.maximum,0,1e6),fixed:rows(raw.fixedWeights,32).map(item=>number(item,0,1e6))};
 }).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 let window:{minimum:number;maximum:number}|null=null;
 if(input.momentWindow!==null){fields(input.momentWindow,['minimum','maximum']);window={minimum:number(input.momentWindow.minimum),maximum:number(input.momentWindow.maximum)};
  if(window.minimum>window.maximum)throw new RangeError('Ordered payload moment interval required')}
 const nodes=integer(input.maxNodes,4096),budget=integer(input.maxWork,2000000);
 const result:PayloadAllocationResult={status:'indeterminate',allocation:null,totalWeight:null,moment:null,examinedNodes:0,work:0,unresolvedNodes:0,reason:'node-limit'};
 function charge():void{if(result.work>=budget)throw new WorkLimit();result.work++}
 function add(a:number,b:number,up:boolean):number{charge();return next(a+b,up)}
 function sub(a:number,b:number,up:boolean):number{charge();return next(a-b,up)}
 function summed(items:Iterable<number>,up:boolean):number{let answer=0;for(const item of items)answer=add(answer,item,up);return answer}
 function exactSum(items:Iterable<number>):Dyad{let answer:Dyad={n:0n,e:0};for(const item of items){charge();answer=dadd(answer,dyad(item))}return answer}
 function exactMoment(weights:number[]):Dyad{let answer:Dyad={n:0n,e:0};for(let i=0;i<weights.length;i++){charge();const a=dyad(weights[i]),b=dyad(stations[i].arm);answer=dadd(answer,{n:a.n*b.n,e:a.e+b.e})}return answer}
 function proposal(weights:number[]):number|null{
  charge();if(weights.some((w,i)=>!Number.isFinite(w)||w<0||w>stations[i].maximum))return null;
  if(compare(exactSum(weights),dyad(total))!==0)return null;
  for(const group of groups)if(compare(exactSum([...group.fixed,...group.members.map(i=>weights[i])]),dyad(group.maximum))>0)return null;
  const moment=exactMoment(weights);
  if(window&&(compare(moment,dyad(window.minimum))<0||compare(moment,dyad(window.maximum))>0))return null;
  const value=display(moment);if(!Number.isFinite(value)||(moment.n!==0n&&value===0))return null;return value;
 }
 function greedy(lo:number[],hi:number[],order:number[]):number[]|null{
  const weights=[...lo];
  for(const i of order){
   charge();const remaining=total-plainSum(weights);if(remaining<=0)break;
   let room=hi[i]-weights[i];
   for(const group of groups)if(group.members.includes(i)){charge();room=Math.min(room,group.maximum-plainSum(group.fixed)-plainSum(group.members.map(j=>weights[j])))}
   weights[i]+=Math.max(0,Math.min(remaining,room));
  }
  for(const i of [null,...order]){
   const attempt=[...weights];if(i!==null)attempt[i]+=total-plainSum(attempt);
   if(attempt.some((w,j)=>w<lo[j]||w>hi[j]))continue;
   if(compare(exactSum(attempt),dyad(total))!==0)continue;
   if(groups.some(g=>compare(exactSum([...g.fixed,...g.members.map(j=>attempt[j])]),dyad(g.maximum))>0))continue;
   return attempt;
  }return null;
 }
 const stack:[number[],number[]][]=[[stations.map(()=>0),stations.map(row=>row.maximum)]];
 try{
  while(stack.length){
   if(result.examinedNodes>=nodes)break;
   const [lo,hi]=stack.pop()!;result.examinedNodes++;
   if(summed(lo,false)>total||summed(hi,true)<total)continue;
   let rejected=false;
   for(let i=0;i<stations.length;i++){
    lo[i]=Math.max(lo[i],sub(total,summed(hi.filter((_,j)=>j!==i),true),false),0);
    hi[i]=Math.min(hi[i],sub(total,summed(lo.filter((_,j)=>j!==i),false),true));
   }
   for(const group of groups){
    if(summed([...group.fixed,...group.members.map(i=>lo[i])],false)>group.maximum){rejected=true;break}
    for(const i of group.members)hi[i]=Math.min(hi[i],sub(group.maximum,summed([...group.fixed,...group.members.filter(j=>j!==i).map(j=>lo[j])],false),true));
   }
   if(rejected||lo.some((a,i)=>a>hi[i]))continue;
   if(window){
    const lower:number[]=[],upper:number[]=[];
    for(let i=0;i<stations.length;i++){
     const arm=stations[i].arm,[a,b]=arm>=0?[lo[i],hi[i]]:[hi[i],lo[i]];
     charge();lower.push(next(a*arm,false));charge();upper.push(next(b*arm,true));
    }
    if(summed(lower,false)>window.maximum||summed(upper,true)<window.minimum)continue;
   }
   const order=stations.map((_,i)=>i).sort((a,b)=>stations[a].arm-stations[b].arm||(stations[a].id<stations[b].id?-1:stations[a].id>stations[b].id?1:0));
   const first=greedy(lo,hi,order),last=greedy(lo,hi,[...order].reverse());
   const candidates:number[][]=[];if(first)candidates.push(first);if(last)candidates.push(last);
   if(first&&last&&window){
    const a=display(exactMoment(first)),b=display(exactMoment(last));
    if(a!==b){const target=Math.max(Math.min((window.minimum+window.maximum)/2,Math.max(a,b)),Math.min(a,b)),fraction=(target-a)/(b-a);
     if(fraction>=0&&fraction<=1)candidates.push(first.map((w,i)=>w+(last[i]-w)*fraction))}
   }
   for(const weights of candidates){
    const moment=proposal(weights);
    if(moment!==null){result.status='witness-found';result.allocation=stations.map((row,i)=>({id:row.id,weight:weights[i]}));result.totalWeight=total;result.moment=moment;result.reason='witness';return result}
   }
   if(!lo.length||lo.every((a,i)=>a===hi[i])){result.unresolvedNodes++;continue}
   let i=0;for(let j=1;j<lo.length;j++)if(hi[j]-lo[j]>hi[i]-lo[i])i=j;
   const middle=lo[i]+(hi[i]-lo[i])/2;
   if(!(lo[i]<middle&&middle<hi[i])){result.unresolvedNodes++;continue}
   const upperLo=[...lo],lowerHi=[...hi];upperLo[i]=middle;lowerHi[i]=middle;
   stack.push([upperLo,[...hi]],[[...lo],lowerHi]);
  }
  if(!stack.length){result.status=result.unresolvedNodes?'indeterminate':'infeasible';result.reason=result.unresolvedNodes?'unresolved-numbers':'exhausted-boxes'}
 }catch(error){if(error instanceof WorkLimit)result.reason='work-limit';else throw error}
 return result;
}
