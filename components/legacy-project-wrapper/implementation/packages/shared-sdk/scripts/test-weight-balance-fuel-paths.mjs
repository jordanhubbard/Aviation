import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const [modulePath,mode,output]=process.argv.slice(2);
const sdk=mode==='cjs'?createRequire(import.meta.url)(resolve(modulePath)):await import(pathToFileURL(resolve(modulePath)).href);
assert.equal(typeof sdk.proposeFuelPaths,'function');
const vectors=JSON.parse(readFileSync(new URL('../conformance/fuel-paths.json',import.meta.url),'utf8'));
const results=[];let groups=0;
function verify(input,result){
 assert.equal(result.complete,false);assert.ok(result.work<=input.maxWork&&result.examinedNodes<=input.maxNodes&&result.plans.length<=input.maxPlans);
 for(const plan of result.plans){
  const states=plan.states,totals=[input.rampGallons,input.takeoffGallons,input.landingGallons];
  const phases=[states[0],states.find(s=>s.progress===plan.takeoffProgress),states.at(-1)];
  for(let j=0;j<phases.length;j++){
   const state=phases[j];assert.equal(Object.keys(state.fuel).length,input.tanks.length);
   // The exact Fraction oracle is in Python; these small integer/half-unit
   // cases also have exact JS arithmetic and must preserve every constraint.
   for(const tank of input.tanks)assert.ok(state.fuel[tank.id]>=0&&state.fuel[tank.id]<=tank.capacity);
   for(const rule of input.rules){const q=rule.tankIds.map(id=>state.fuel[id]);assert.ok(Math.max(...q)-Math.min(...q)<=rule.maximumImbalance)}
   const total=Object.values(state.fuel).reduce((a,b)=>a+b,0);
   assert.ok(Math.abs(total-totals[j])<=Number.EPSILON*Math.max(1,totals[j])*8);
  }
  for(let j=1;j<states.length;j++)for(const tank of input.tanks)assert.ok(states[j].fuel[tank.id]<=states[j-1].fuel[tank.id]);
 }
}
for(const c of vectors.cases){
 const original=structuredClone(c.input),result=sdk.proposeFuelPaths(c.input);
 assert.deepEqual(c.input,original);verify(c.input,result);
 assert.ok(result.plans.length>=c.minimumPlans);if(!c.minimumPlans)assert.deepEqual(result.plans,[]);
 if(c.reason)assert.equal(result.reason,c.reason);
 results.push({name:c.name,result});groups++;
}
for(const value of [...vectors.invalid,null,[],true]){assert.throws(()=>sdk.proposeFuelPaths(value));groups++}
for(let a=0;a<4;a++)for(let b=0;b<4;b++)for(let total=0;total<7;total++)for(const imbalance of [0,1,3]){
 const input={rampGallons:total,takeoffGallons:Math.floor(total/2),landingGallons:0,
  tanks:[{id:'a',capacity:a},{id:'b',capacity:b}],rules:[{id:'balance',tankIds:['a','b'],maximumImbalance:imbalance}],maxPlans:8,maxNodes:128,maxWork:20000};
 const result=sdk.proposeFuelPaths(input);verify(input,result);
 let exists=false;for(let x=0;x<=2*a;x++)for(let y=0;y<=2*b;y++)if(x+y===2*total&&Math.abs(x-y)<=2*imbalance)exists=true;
 if(!exists)assert.deepEqual(result.plans,[]);groups++;
}
if(output)writeFileSync(output,JSON.stringify(results)+'\n');
console.log(JSON.stringify({mode,groups,vectorCases:results.length}));
