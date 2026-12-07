import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const binding=process.argv[2],flavor=process.argv[3];
const sdk=flavor==='cjs'?createRequire(import.meta.url)(binding):await import(pathToFileURL(binding));
const enumerate=sdk.enumerateSeating;
assert.equal(typeof enumerate,'function','public weight-balance export');
const vectors=JSON.parse(fs.readFileSync(new URL('../conformance/seating.json',import.meta.url)));
let groups=0;
const results=[];
for(const c of vectors.cases){
  const original=structuredClone(c.input),result=enumerate(c.input);
  assert.deepEqual(result.assignments,c.assignments,c.name);assert.equal(result.complete,c.complete,c.name);
  assert.deepEqual(c.input,original);assert.ok(result.examinedNodes<=c.input.maxNodes);
  results.push({name:c.name,result});groups++;
}
for(const input of [...vectors.invalid,null,[],true]){assert.throws(()=>enumerate(input));groups++;}
for(const value of [NaN,Infinity,-Infinity,undefined]){
  assert.throws(()=>enumerate({...vectors.cases[0].input,occupantWeights:[value]}));groups++;
}
assert.throws(()=>enumerate({...vectors.cases[0].input,occupantWeights:Array(1)}));groups++;
assert.throws(()=>enumerate({...vectors.cases[0].input,seatIds:Array(1)}));groups++;
// Independent Cartesian-product oracle: enumerate all tuples, then filter the
// mathematical constraints, without DFS pruning or work-limit implementation.
for(let count=1;count<=4;count++){
  const seats=Array.from({length:count},(_,i)=>'s'+i),crew=seats.filter((_,i)=>i%2===0);
  for(let people=1;people<=count;people++){
    for(const weights of [Array(people).fill(180),Array.from({length:people},(_,i)=>100+40*i),Array.from({length:people},(_,i)=>100+100*(i%2))]){
      for(const minimum of [0,1]){
        const required=minimum?crew.slice(0,1):[];
        const tuples=Array.from({length:people}).reduce(items=>items.flatMap(tuple=>seats.map(seat=>[...tuple,seat])),[[]]);
        const expected=tuples.filter(tuple=>new Set(tuple).size===people&&required.every(id=>tuple.includes(id))&&
          tuple.filter(id=>crew.includes(id)).length>=minimum&&tuple.every((seat,index)=>weights.every((weight,j)=>j>=index||weight!==weights[index]||tuple[j]<seat)));
        const result=enumerate({seatIds:[...seats].reverse(),occupantWeights:weights,crewSeatIds:crew,minimumCrew:minimum,
          requiredSeatIds:required,maxAssignments:4096,maxNodes:200000});
        assert.equal(result.complete,true);assert.deepEqual(result.assignments,expected);groups++;
      }
    }
  }
}
if(process.argv[4])fs.writeFileSync(process.argv[4],JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify({binding,flavor,groups,cases:vectors.cases.length,passed:true}));
