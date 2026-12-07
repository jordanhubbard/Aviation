import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

// Explicit compiled binding argument allows CJS and ESM acceptance without a
// source transformer, network, normal app factory or package installation.
const { evaluateLoadingPath: evaluate, resolveEmptyCondition, buildLoadingPath, evaluateLoading, planMissionFuel } = await import(pathToFileURL(process.argv[2]));
const cases = JSON.parse(fs.readFileSync(new URL('../conformance/loading-path.json', import.meta.url))).cases;
let count = 0;
for (const c of cases) {
  const original = structuredClone(c);
  const result = evaluate(c.knots, c.envelope);
  assert.equal(result.withinEnvelope, c.withinEnvelope, c.name);
  assert.deepEqual(c, original);
  if (c.endpointPass) {
    assert.equal(result.checks[0].withinEnvelope, true);
    assert.equal(result.checks.at(-1).withinEnvelope, true);
  }
  if ('witness' in c) assert.ok(result.checks.some(p => p.progress === c.witness && !p.withinEnvelope));
  const reflected = c.envelope.map(r => ({ weight:r.weight, forward:-r.aft, aft:-r.forward }));
  assert.equal(evaluate(c.knots.map(k => ({...k, moment:-k.moment})),reflected).withinEnvelope,c.withinEnvelope);
  assert.equal(evaluate(c.knots.map(k => ({...k, weight:k.weight*8, moment:k.moment*8})),
    c.envelope.map(r => ({...r, weight:r.weight*8}))).withinEnvelope,c.withinEnvelope);
  count++;
}
for (const invalid of [true,false,'100',null,undefined,Infinity,-Infinity,NaN]) {
  for (const key of ['progress','weight','moment']) {
    const c = structuredClone(cases[0]); c.knots[0][key] = invalid;
    assert.throws(() => evaluate(c.knots,c.envelope)); count++;
  }
  for (const key of ['weight','forward','aft']) {
    const c = structuredClone(cases[0]); c.envelope[0][key] = invalid;
    assert.throws(() => evaluate(c.knots,c.envelope)); count++;
  }
}
for (const mutate of [
  c => c.knots.pop(), c => c.knots[0].progress=.1, c => c.knots.at(-1).progress=.9,
  c => c.knots[0].weight=0, c => c.knots[0].extra=1, c => c.envelope[0].aft=-1,
  c => c.envelope[0].weight=200, c => c.knots=Array(257).fill(c.knots[0]),
  c => c.envelope=Array(257).fill(c.envelope[0]), c => c.knots.splice(1,0,{...c.knots[0]}),
]) {
  const c = structuredClone(cases[0]); mutate(c);
  assert.throws(() => evaluate(c.knots,c.envelope)); count++;
}
assert.throws(() => evaluate([{progress:0,weight:1e308,moment:0},{progress:1,weight:1e308,moment:0}],
  [{weight:1e307,forward:-10,aft:10},{weight:1e308,forward:-10,aft:10}])); count++;
assert.throws(() => evaluate(Array.from({length:64},(_,i)=>({progress:i/63,weight:i%2?200:100,moment:0})),
  Array.from({length:101},(_,i)=>({weight:100+i,forward:-1,aft:1}))),/4096/); count++;
assert.throws(() => evaluate([{progress:0,weight:2643.6,moment:0},{progress:1,weight:9257.6,moment:0}],
  [2643.6,6844.8,9257.6].map(weight=>({weight,forward:-1,aft:1}))),/numerical resolution/); count++;
const emptyVectors = JSON.parse(fs.readFileSync(new URL('../conformance/empty-condition.json', import.meta.url)));
for (const c of emptyVectors.cases) { assert.deepEqual(resolveEmptyCondition(c.weight,c.position),c.expected); count++; }
for (const c of emptyVectors.invalid) { assert.throws(() => resolveEmptyCondition(c.weight,c.position)); count++; }
assert.deepEqual(resolveEmptyCondition(10,Object.assign(Object.create({arm:999}),{moment:20})),{weight:10,moment:20,cg:2}); count++;

const assembly = JSON.parse(fs.readFileSync(new URL('../conformance/loading-assembly.json', import.meta.url))).cases;
const assemble = c => buildLoadingPath(c.empty, c.stations, c.tanks, c.states);
let assemblyGroups = 0;
for(const c of JSON.parse(fs.readFileSync(new URL('../conformance/loading-assembly.json',import.meta.url))).invalid){
  assert.throws(()=>buildLoadingPath(c.empty,c.stations,c.tanks,c.states),undefined,c.name);assemblyGroups++;
}

for (const c of assembly) {
  const original = structuredClone(c), result = assemble(c);
  assert.deepEqual(result, c.expected, c.name); assert.deepEqual(c, original);
  if (c.envelope) {
    const checked = evaluate(result.knots, c.envelope);
    assert.equal(checked.withinEnvelope, c.withinEnvelope);
    assert.equal(checked.checks[0].withinEnvelope, true);
    assert.equal(checked.checks.at(-1).withinEnvelope, true);
    assert.ok(checked.checks.some(p => p.progress === .5 && !p.withinEnvelope));
  }
  // Reflection and mass scaling exercise the whole assembly, not only endpoints.
  const reflected = structuredClone(c);
  reflected.empty.moment *= -1;
  reflected.stations.forEach(s => { s.arm *= -1; });
  reflected.tanks.forEach(t => { if ('arm' in t) t.arm *= -1; else t.curve.forEach(p => { p.moment *= -1; }); });
  const mirror = assemble(reflected);
  result.knots.forEach((k, i) => { assert.equal(mirror.knots[i].weight,k.weight); assert.equal(mirror.knots[i].moment || 0,-k.moment || 0); });
  const scaled = structuredClone(c);
  scaled.empty.weight *= 8; scaled.empty.moment *= 8;
  scaled.stations.forEach(s => { s.weight *= 8; });
  scaled.tanks.forEach(t => { t.density *= 8; if ('curve' in t) t.curve.forEach(p => { p.moment *= 8; }); });
  const large = assemble(scaled);
  result.knots.forEach((k, i) => { assert.equal(large.knots[i].weight,k.weight*8); assert.equal(large.knots[i].moment,k.moment*8); });
  assemblyGroups++;
}
for (const mutate of [
  c=>c.empty.extra=1,c=>c.empty.weight=0,c=>c.stations.push({...c.stations[0]}),
  c=>c.stations[0].weight=-1,c=>c.stations[0].id='__proto__',c=>c.tanks.push({...c.tanks[0]}),
  c=>c.tanks[0].density=0,c=>c.tanks[0].capacity=-1,c=>c.tanks[0].curve=[],
  c=>delete c.states[0].fuel.main,c=>c.states[0].fuel.unknown=0,c=>c.states[0].fuel.main=21,
  c=>c.states.at(-1).fuel.main=-1,c=>c.states.at(-1).fuel.main=11,c=>c.states[1].progress=0,
  c=>c.states[0].progress=.1,c=>c.states.at(-1).progress=.9,c=>c.states[0].extra=1,
  c=>c.states.pop()&&c.states.pop(),c=>c.stations=Array.from({length:33},(_,i)=>({...c.stations[0],id:String(i)})),
  c=>c.tanks=Array.from({length:9},(_,i)=>({...c.tanks[0],id:String(i)})),c=>c.states=Array(129).fill(c.states[0]),
]) {
  const c=structuredClone(assembly[0]);mutate(c);assert.throws(()=>assemble(c));assemblyGroups++;
}
for (const curve of [[],[{gallons:0,moment:0}],
  [{gallons:1,moment:0},{gallons:20,moment:0}], [{gallons:0,moment:1},{gallons:20,moment:0}],
  [{gallons:0,moment:0},{gallons:19,moment:0}], [{gallons:0,moment:0},{gallons:0,moment:0},{gallons:20,moment:0}],
  Array.from({length:129},(_,i)=>({gallons:i/128,moment:0})),
]) { const c=structuredClone(assembly[1]);c.tanks[0].curve=curve;assert.throws(()=>assemble(c));assemblyGroups++; }
for (const bad of [true,false,null,undefined,'1',NaN,Infinity,-Infinity]) {
  for (const [section,index,key] of [['empty',null,'weight'],['empty',null,'moment'],['stations',0,'weight'],['stations',0,'arm'],['tanks',0,'capacity'],['tanks',0,'density'],['tanks',0,'arm'],['states',0,'progress']]) {
    const c=structuredClone(assembly[0]);(index===null?c[section]:c[section][index])[key]=bad;
    assert.throws(()=>assemble(c));assemblyGroups++;
  }
  const c=structuredClone(assembly[0]);c.states[0].fuel.main=bad;assert.throws(()=>assemble(c));assemblyGroups++;
  for (const key of ['gallons','moment']) { const c=structuredClone(assembly[1]);c.tanks[0].curve[1][key]=bad;assert.throws(()=>assemble(c));assemblyGroups++; }
}
{
  const c=structuredClone(assembly[0]);c.stations[0].weight=1e308;c.stations[0].arm=10;assert.throws(()=>assemble(c));assemblyGroups++;
}
{
  const c=structuredClone(assembly[0]);c.tanks[0].density=1e308;assert.throws(()=>assemble(c));assemblyGroups++;
}
{
  const c=structuredClone(assembly[1]);c.states=[{progress:0,fuel:{main:20}},{progress:.5,fuel:{main:20}},{progress:.5+Number.EPSILON/2,fuel:{main:0}},{progress:1,fuel:{main:0}}];
  assert.throws(()=>assemble(c),/numerical resolution/);assemblyGroups++;
}
{
  const tanks=Array.from({length:3},(_,j)=>({id:String(j),capacity:1,density:1,curve:[{gallons:0,moment:0},...Array.from({length:126},(_,i)=>({gallons:(3*(i+1)+j)/512,moment:0})),{gallons:1,moment:0}]}));
  assert.throws(()=>buildLoadingPath({weight:100,moment:0},[],tanks,[{progress:0,fuel:{0:1,1:1,2:1}},{progress:1,fuel:{0:0,1:0,2:0}}]),/256 knots/);assemblyGroups++;
}
assert.throws(()=>buildLoadingPath(Object.assign(Object.create({weight:100}),{moment:0}),[],[],[{progress:0,fuel:{}},{progress:1,fuel:{}}]));assemblyGroups++;

const constraints=JSON.parse(fs.readFileSync(new URL('../conformance/loading-constraints.json',import.meta.url))).cases;
let constraintGroups=0;
for (const c of constraints) {
  const original=structuredClone(c),r=evaluateLoading(c.input),e=c.expected;
  assert.deepEqual(c,original);assert.equal(r.withinLimits,e.withinLimits);assert.equal(r.envelope.withinEnvelope,e.withinEnvelope);
  if(e.interiorWitness!==undefined){assert.equal(r.envelope.checks[0].withinEnvelope,true);assert.equal(r.envelope.checks.at(-1).withinEnvelope,true);assert.ok(r.envelope.checks.some(k=>k.progress===e.interiorWitness&&!k.withinEnvelope));}
  for (const [output,expected,key] of [['phaseConditions','phaseWeights','phase'],['phaseConditions','phaseMoments','phase'],['phaseConditions','phaseMargins','phase'],['stationMargins','stationMargins','id'],['groupMargins','groupMargins','id']]) {
    const field=expected==='phaseWeights'?'weight':expected==='phaseMoments'?'moment':'margin';
    assert.deepEqual(Object.fromEntries(r[output].map(row=>[row[key],row[field]])),e[expected]);
  }
  assert.deepEqual(r.fuelRuleMargins.map(row=>row.margin),e.fuelRuleMargins);
  r.phaseConditions.forEach(row=>{assert.equal(row.withinLimit,row.margin===null||row.margin>=0);assert.equal(row.cg,row.moment/row.weight);assert.equal(row.notApplicable,c.input.phaseLimits[row.phase].notApplicable??null)});
  r.stationMargins.forEach((row,i)=>assert.equal(row.notApplicable,c.input.stations[i].limit.notApplicable??null));
  constraintGroups++;
}
for (const mutate of [
  c=>c.extra=1,c=>delete c.phaseLimits,c=>delete c.phaseLimits.landing,
  c=>c.phaseLimits.ramp=null,c=>c.phaseLimits.ramp={},c=>c.phaseLimits.ramp={maximum:2000,notApplicable:'ambiguous'},
  c=>delete c.stations[0].limit,c=>c.stations[0].limit=null,c=>c.takeoffProgress=.5,
  c=>c.stationGroups[0].stationIds=['missing'],c=>c.stationGroups[0].stationIds=['front','front'],c=>c.stationGroups[0].stationIds=[],
  c=>c.stationGroups.push({...c.stationGroups[0]}),c=>c.fuelRules[0].tankIds=['missing'],c=>c.fuelRules[0].tankIds=['left','left'],
  c=>c.fuelRules[0].tankIds=[],c=>c.fuelRules.push({...c.fuelRules[0]}),
  c=>c.stationGroups=Array.from({length:33},(_,i)=>({...c.stationGroups[0],id:String(i)})),
  c=>c.fuelRules=Array.from({length:17},(_,i)=>({...c.fuelRules[0],id:String(i)})),
]) {const c=structuredClone(constraints[0].input);mutate(c);assert.throws(()=>evaluateLoading(c));constraintGroups++;}
for (const bad of [true,false,null,undefined,'100',-1,NaN,Infinity,-Infinity]) {
  for (const target of ['phase','station','group','rule','takeoff']) {
    const c=structuredClone(constraints[0].input);
    if(target==='phase')c.phaseLimits.ramp.maximum=bad;
    else if(target==='station')c.stations[0].limit.maximum=bad;
    else if(target==='group')c.stationGroups[0].maximum=bad;
    else if(target==='rule')c.fuelRules[0].maximumImbalance=bad;
    else c.takeoffProgress=bad;
    assert.throws(()=>evaluateLoading(c));constraintGroups++;
  }
}
for(const reason of [null,true,1,'','  ',' \ufeff\u0085\u001c','x'.repeat(257)]) {
  const c=structuredClone(constraints[0].input);c.phaseLimits.ramp={notApplicable:reason};assert.throws(()=>evaluateLoading(c));constraintGroups++;
}
{const c=structuredClone(constraints[0].input);c.phaseLimits.ramp={notApplicable:'✈'.repeat(256)};assert.equal(evaluateLoading(c).withinLimits,true);constraintGroups++;}

const fuelCases=JSON.parse(fs.readFileSync(new URL('../conformance/mission-fuel.json',import.meta.url))).cases;
let fuelGroups=0;
for(const c of fuelCases){const original=structuredClone(c);assert.deepEqual(planMissionFuel(c.input),c.expected);assert.deepEqual(c,original);fuelGroups++;}
for(const base of [fuelCases[0].input,fuelCases[2].input]){
  for(const field of Object.keys(base)){
    const c=structuredClone(base);delete c[field];assert.throws(()=>planMissionFuel(c));fuelGroups++;
    if(field==='mode')continue;
    for(const bad of [true,false,'1',NaN,Infinity,-Infinity,-1]){const c=structuredClone(base);c[field]=bad;assert.throws(()=>planMissionFuel(c));fuelGroups++;}
  }
  const c=structuredClone(base);c.extra=1;assert.throws(()=>planMissionFuel(c));fuelGroups++;
}
for(const field of ['cruiseHours','cruiseGPH','reserveGPH'])for(const bad of [null,0]){const c=structuredClone(fuelCases[0].input);c[field]=bad;assert.throws(()=>planMissionFuel(c));fuelGroups++;}
for(const changes of [{taxiGallons:21},{totalBurnGallons:21},{totalBurnGallons:1}]){const c={...fuelCases[2].input,...changes};assert.throws(()=>planMissionFuel(c));fuelGroups++;}
for(const c of [null,[],{},{mode:[]},{mode:'unknown'}]){assert.throws(()=>planMissionFuel(c));fuelGroups++;}
for(const changes of [{cruiseHours:1e308},{cruiseHours:1e-300,cruiseGPH:1e-300},{reserveMinutes:Number.MIN_VALUE},{taxiGallons:1e20},{cruiseHours:1e20}]){assert.throws(()=>planMissionFuel({...fuelCases[0].input,...changes}));fuelGroups++;}
console.log(JSON.stringify({binding:process.argv[2],assertionGroups:count+assemblyGroups+constraintGroups+fuelGroups,analyticalCases:cases.length+assembly.length+constraints.length+fuelCases.length,assemblyGroups,constraintGroups,fuelGroups,passed:true}));
