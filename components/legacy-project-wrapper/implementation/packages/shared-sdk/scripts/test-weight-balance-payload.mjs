import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [modulePath,mode,output]=process.argv.slice(2);
const sdk=mode==='cjs'?createRequire(import.meta.url)(resolve(modulePath)):await import(pathToFileURL(resolve(modulePath)).href);
assert.equal(typeof sdk.allocatePayload,'function');assert.equal(typeof sdk.payloadMomentWindow,'function');
const vectors=JSON.parse(readFileSync(new URL('../conformance/payload.json',import.meta.url),'utf8'));
const results=[];
for(const c of vectors.cases){
 const before=structuredClone(c.input),result=sdk.allocatePayload(c.input);
 assert.equal(result.status,c.status,c.name);assert.deepEqual(c.input,before);
 results.push({name:c.name,result});
}
let groups=results.length;
for(const value of [...vectors.invalid,null,[],true]){assert.throws(()=>sdk.allocatePayload(value));groups++}
for(const arms of [[-2,0,2],[0,1,3]])for(let total=0;total<10;total++)for(const [low,high] of [[-100,100],[0,0],[2,4],[30,40]])for(const grouped of [false,true]){
 const input={totalWeight:total,stations:['a','b','c'].map((id,i)=>({id,arm:arms[i],maximum:3})),
  groups:grouped?[{id:'ab',stationIds:['a','b'],maximum:3,fixedWeights:[1]},{id:'bc',stationIds:['b','c'],maximum:4,fixedWeights:[1]}]:[],
  momentWindow:{minimum:low,maximum:high},maxNodes:64,maxWork:20000};
 let witness=false;
 for(let a=0;a<=3;a++)for(let b=0;b<=3;b++)for(let c=0;c<=3;c++){
  const moment=a*arms[0]+b*arms[1]+c*arms[2];
  if(a+b+c===total&&moment>=low&&moment<=high&&(!grouped||(a+b+1<=3&&b+c+1<=4)))witness=true;
 }
 const result=sdk.allocatePayload(input);
 assert.ok(result.examinedNodes<=input.maxNodes&&result.work<=input.maxWork);
 if(witness)assert.notEqual(result.status,'infeasible',JSON.stringify(input));
 if(result.status==='witness-found'){
  const weights=Object.fromEntries(result.allocation.map(row=>[row.id,row.weight]));
  assert.equal(weights.a+weights.b+weights.c,total);
  for(const w of Object.values(weights))assert.ok(w>=0&&w<=3);
  const moment=weights.a*arms[0]+weights.b*arms[1]+weights.c*arms[2];
  assert.ok(moment>=low&&moment<=high);
  if(grouped)assert.ok(weights.a+weights.b+1<=3&&weights.b+weights.c+1<=4);
 }
 groups++;
}
if(output)writeFileSync(output,JSON.stringify(results)+'\n');
console.log(JSON.stringify({mode,groups,vectorCases:results.length}));
