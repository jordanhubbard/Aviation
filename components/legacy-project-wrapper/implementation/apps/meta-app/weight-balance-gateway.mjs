/** Actual private Planner W&B upstream with direct, gateway and MCP transports. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createGateway, contract, sendJson } from './gateway.mjs';
import { WeightBalanceCatalogClient } from '../../packages/shared-sdk/dist-esm/aviation/weight-balance-client.js';

const prefix='/api/aircraft-library/weight-balance';
const python=process.env.AVIATION_WEIGHT_BALANCE_TEST_PYTHON;
const owner=process.env.AVIATION_WEIGHT_BALANCE_RESULT_DIR;
if (!python || !owner) throw new Error('Explicit private Python and result directory are required');
const deadline=(promise,label,ms=10000)=>Promise.race([promise,new Promise((_,reject)=>{
  const timer=setTimeout(()=>reject(new Error(label+' timed out')),ms);timer.unref();
})]);

test('maintained catalog API has direct/gateway/MCP discovery, auth, CRUD and refusal parity',async () => {
  await mkdir(owner,{recursive:true,mode:0o700});
  const directory=await mkdtemp(join(owner,'owned-wb-upstream-'));
  const fixture=fileURLToPath(new URL('../flight-planner/tests/weight_balance_fixture.py',import.meta.url));
  const child=spawn(python,['-I','-B',fixture,directory],{
    env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1',GITHUB_ISSUES_AUTOREPORT:'0'},stdio:['ignore','pipe','pipe'],
  });
  let stderr='';child.stderr.on('data',value=>{stderr+=value.toString();});
  let ready,client,gateway,server;
  const checks=[];let assertions=0;let failure;
  const eq=(actual,expected,label)=>{assert.deepEqual(actual,expected,label);assertions++;};
  const originHeaders=()=>({'content-type':'application/json',authorization:'Bearer '+ready.token});
  async function direct(path,method='GET',body,authorized=true) {
    const response=await fetch(ready.origin+path,{method,headers:authorized?originHeaders():{'content-type':'application/json'},
      ...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
    return {status:response.status,headers:Object.fromEntries(response.headers),body:await response.json()};
  }
  async function control(action,seconds) {
    const response=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},
      body:JSON.stringify({action,...(seconds===undefined?{}:{seconds})}),signal:AbortSignal.timeout(5000)});
    eq(response.status,200,'private control');await response.arrayBuffer();
  }
  async function status() {
    const response=await fetch(ready.origin+'/__wb_fixture/status',{headers:{'x-wb-fixture':ready.capability},signal:AbortSignal.timeout(5000)});
    eq(response.status,200,'private fixture status');return await response.json();
  }
  try {
    const lines=createInterface({input:child.stdout});
    const first=await deadline(Promise.race([once(lines,'line').then(([line])=>line),once(child,'exit').then(([code])=>{throw new Error('Fixture exited before ready '+code+': '+stderr);})]),'fixture readiness');
    ready=JSON.parse(first);assert.match(ready.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
    eq((await status()).store_acquisitions,0,'no eager Store');
    const planning=contract.services.find(s=>s.namespace==='planning');
    gateway=createGateway({services:[planning],bindings:{planning:{origin:ready.origin}}});
    server=createServer(async(req,res)=>{if(!(await gateway.handle(req,res)))sendJson(res,404,{error:'owned route missing'});});
    server.listen(0,'127.0.0.1');await once(server,'listening');
    const edge='http://127.0.0.1:'+server.address().port;
    client=new Client({name:'owned-wb-api-qualification',version:'1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp')));
    async function viaGateway(path,method='GET',body,authorized=true) {
      const response=await fetch(edge+'/api/v1/planning'+path,{method,headers:authorized?originHeaders():{'content-type':'application/json'},
        ...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
      return {status:response.status,headers:Object.fromEntries(response.headers),body:await response.json()};
    }
    async function mcp(path,method='GET',body,authorized=true) {
      const result=await client.callTool({name:'v1.planning.request',arguments:{path,method,headers:authorized?originHeaders():{'content-type':'application/json'},
        ...(body===undefined?{}:{body:typeof body==='string'?body:JSON.stringify(body)})}});
      const value=result.structuredContent;
      eq(result.isError,value.status>=400,'MCP error flag preserves upstream refusal');
      const text=value.bodyEncoding==='base64'?Buffer.from(value.body,'base64').toString():value.body;
      return {status:value.status,headers:value.headers,body:JSON.parse(text)};
    }
    const transports=[['direct',direct],['gateway',viaGateway],['mcp',mcp]];
    const catalog=await(await fetch(edge+'/api/v1/services')).json();
    eq(catalog.services[0].operations,planning.operations,'registered operation catalog');
    eq(catalog.services[0].weightBalanceLimits,planning.weightBalanceLimits,'rate discovery');
    eq(catalog.services[0].weightBalanceCohortVerificationLimits,planning.weightBalanceCohortVerificationLimits,'cohort verification discovery');
    eq(catalog.services[0].weightBalanceCalculationLimits,planning.weightBalanceCalculationLimits,'calculator work discovery');
    eq(catalog.services[0].weightBalanceSearchLimits,planning.weightBalanceSearchLimits,'mission search work discovery');
    eq(catalog.services[0].weightBalanceDiscoveryLimits,planning.weightBalanceDiscoveryLimits,'source discovery work limits');
    eq(catalog.services[0].weightBalanceCandidateLimits,planning.weightBalanceCandidateLimits,'numeric candidate work discovery');
    eq(catalog.services[0].weightBalanceCandidateVerificationLimits,planning.weightBalanceCandidateVerificationLimits,'candidate verification discovery');
    const tools=await client.listTools();
    assert.ok(tools.tools.some(t=>t.name==='v1.planning.request'));assert.ok(tools.tools.some(t=>t.name==='v1.planning.describe'));
    const resources=await client.listResources();
    assert.ok(resources.resources.some(r=>r.uri==='aviation://v1/planning/openapi'));
    const schema=await direct('/api/openapi.json');
    const gatewaySchema=await viaGateway('/api/openapi.json');eq(gatewaySchema.body,schema.body,'full OpenAPI HTTP parity');
    const described=await client.callTool({name:'v1.planning.describe',arguments:{}});
    eq(described.isError??false,false,'describe succeeds');
    eq(JSON.parse(described.content.find(item=>item.type==='text').text),schema.body,'full OpenAPI describe parity');
    const serviceResource=await client.readResource({uri:'aviation://v1/services'});
    eq(JSON.parse(serviceResource.contents[0].text),catalog,'MCP service registry parity');
    const resource=await client.readResource({uri:'aviation://v1/planning/openapi'});
    eq(JSON.parse(resource.contents[0].text),schema.body,'full OpenAPI MCP resource parity');
    for (const operation of planning.operations) {
      const actual=schema.body.paths[operation.path][operation.method.toLowerCase()];
      eq(actual.operationId,operation.operationId,'registered operation identity');
      eq(actual.security,[{HTTPBearer:[]}],'downstream Bearer schema');
    }
    eq(Object.keys(schema.body.paths).some(path=>path.startsWith('/__wb_fixture')),false,'private controls absent from public OpenAPI');
    for (const [name,request] of transports) {
      const schemas=await request(prefix+'/schemas');eq(schemas.status,200,name+' schemas');
      eq(schemas.body.maximum_seats,8);eq(schemas.body.occupants_include_crew,true);
      const unauthorized=await request(prefix+'/records','POST','{broken',false);eq(unauthorized.status,401,name+' auth before body');
      assert.match(unauthorized.headers['cache-control'],/no-store/);
      const oversize=await request(prefix+'/records','POST',' '.repeat(1000001));eq(oversize.status,413,name+' payload bound');assert.match(oversize.headers['cache-control'],/no-store/);
      const unexpectedBody=await request(prefix+'/records/wb_'+'0'.repeat(32)+'?expected_revision=1','DELETE',{expected_revision:2});eq(unexpectedBody.status,422,name+' unexpected DELETE body');
      const invalid=await request(prefix+'/records','POST',{kind:'type',data:{icao:'ZZ78',fuel_burn_gph:true}});
      eq(invalid.status,422,name+' field validation');assert.match(invalid.headers['cache-control'],/no-store/);
      const fuelPath=prefix+'/missions/wb_'+'0'.repeat(32)+'/fuel?expected_revision=1';
      eq((await request(fuelPath,'GET',undefined,false)).status,401,name+' fuel authentication');
      eq((await request(fuelPath+'&rate_expected_revision=1')).status,422,name+' fuel pair before storage');
      const cohortPath=prefix+'/configurations/wb_'+'0'.repeat(32)+'/cohort?expected_revision=1';
      eq((await request(cohortPath,'GET',undefined,false)).status,401,name+' cohort authentication');
      eq((await request(cohortPath+'&fuel_phase=reserve')).status,422,name+' cohort phase validation');
      eq((await request(cohortPath+'&expected_revision=2')).status,422,name+' cohort repeated query');
      const reviewPath=prefix+'/records/wb_'+'0'.repeat(32)+'/review';
      eq((await request(reviewPath,'POST','{broken',false)).status,401,name+' review auth before body');
      eq((await request(reviewPath,'POST',{expected_revision:1,expected_subject_sha256:'0'.repeat(64),expected_references:[],reviewer:'Owned',method:'operator-entry',note:'Synthetic',attest_values_reviewed:1})).status,422,name+' exact review attestation');
      eq((await request(reviewPath+'s?limit=101')).status,422,name+' review history validation');
      checks.push({phase:'schema-auth-validation',transport:name,passed:true});
    }
    const privateStatus=await fetch(ready.origin+'/__wb_fixture/status');eq(privateStatus.status,404,'fixture status capability required');await privateStatus.arrayBuffer();
    const privateControl=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',body:'{broken'});eq(privateControl.status,404,'control auth before body');await privateControl.arrayBuffer();
    const oversizedControl=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',headers:{'x-wb-fixture':ready.capability},body:' '.repeat(1025)});eq(oversizedControl.status,413,'control bound');await oversizedControl.arrayBuffer();
    eq((await status()).store_acquisitions,0,'schema/auth/refusal do not acquire storage');
    // Distinct records give each transport the same create/edit/delete lifecycle.
    for (const [index,[name,request]] of transports.entries()) {
      const typeData={icao:'Z7'+index,name:'Owned '+name};
      const created=await request(prefix+'/records','POST',{kind:'type',data:typeData});eq(created.status,201,name+' create');
      const id=created.body.id;eq(created.body.revision,1);eq(created.body.data.icao,typeData.icao);
      const get=await request(prefix+'/records/'+id);eq(get.status,200);eq(get.body.data,created.body.data);
      const list=await request(prefix+'/records?kind=type&q='+typeData.icao);eq(list.status,200);eq(list.body.items[0].id,id);
      const updated=await request(prefix+'/records/'+id,'PUT',{kind:'type',data:{...typeData,fuel_burn_gph:8},expected_revision:1});
      eq(updated.status,200);eq(updated.body.revision,2);eq(updated.body.data.fuel_burn_gph,8);
      const stale=await request(prefix+'/records/'+id,'PUT',{kind:'type',data:typeData,expected_revision:1});eq(stale.status,409);eq(stale.body.detail.code,'record-conflict');
      const deleted=await request(prefix+'/records/'+id+'?expected_revision=2','DELETE');eq(deleted.status,200);eq(deleted.body.deleted,true);
      eq((await request(prefix+'/records/'+id)).status,404);
      checks.push({phase:'CRUD-and-stale-revision',transport:name,passed:true});
    }
    const aircraft=await direct(prefix+'/records','POST',{kind:'type',data:{icao:'Z7RF'}});
    const config=await direct(prefix+'/records','POST',{kind:'configuration',data:{type_id:aircraft.body.id,name:'Owned reference'}});
    for (const [name,request] of transports) {
      const refused=await request(prefix+'/records/'+aircraft.body.id+'?expected_revision=1','DELETE');eq(refused.status,409,name+' referenced delete');
      eq((await request(prefix+'/records?kind=type&kind=tail')).status,422,name+' repeated query');
    }
    const fuelMission=await direct(prefix+'/records','POST',{kind:'mission',data:{name:'Owned fuel parity',occupants:3,fuel_input_mode:'duration',duration_hours:2,fuel_burn_gph:10,fuel_burn_phase:'cruise',taxi_fuel_gallons:1,climb_fuel_gallons:2,reserve_minutes:45,reserve_rate_mode:'explicit',reserve_fuel_burn_gph:8}});
    eq(fuelMission.status,201);
    const fuelPath=prefix+'/missions/'+fuelMission.body.id+'/fuel?expected_revision=1';
    const fuelBaseline=await direct(fuelPath);eq(fuelBaseline.status,200);eq(fuelBaseline.body.fuel.rampGallons,29);eq(fuelBaseline.body.fuel.landingGallons,6);
    for(const [name,request] of transports){
      const actual=await request(fuelPath);eq(actual.status,200,name+' fuel result');eq(actual.body,fuelBaseline.body,name+' full mission fuel parity');
      assert.match(actual.headers['cache-control'],/no-store/);eq(actual.headers['x-content-type-options'],'nosniff');
      eq((await request(fuelPath.replace('expected_revision=1','expected_revision=2'))).status,409,name+' stale fuel revision');
      eq((await request(fuelPath+'&unexpected=1')).status,422,name+' fuel query validation');
    }
    eq((await direct(prefix+'/records/'+fuelMission.body.id)).body,fuelMission.body,'fuel GET preserves record and generation');
    checks.push({phase:'mission-fuel',passed:true});
    const reviewInput=row=>({expected_revision:row.revision,expected_subject_sha256:row.review_candidate.subject_sha256,expected_references:row.review_candidate.references,reviewer:'Owned synthetic wire reviewer',method:'operator-entry',note:'Synthetic fixture values only',attest_values_reviewed:true});
    await control('advance',61);
    const seedResponse=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',
      headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action:'seed-cohort-documents'})});
    eq(seedResponse.status,200,'owned document seed');
    const seed=await seedResponse.json();eq(seed.documents.length,2);
    const seedAgain=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',
      headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action:'seed-cohort-documents'})});
    eq(seedAgain.status,422,'seed is one-shot');await seedAgain.arrayBuffer();
    const cohortType=await direct(prefix+'/records','POST',{kind:'type',data:{icao:'Z8GW'}});
    const reviewWire=async row=>{
      const result=await direct(prefix+'/records/'+row.id+'/review','POST',reviewInput(row));eq(result.status,200);return result.body;
    };
    const cohortCreated=await direct(prefix+'/records','POST',{kind:'configuration',data:{
      type_id:cohortType.body.id,name:'Owned cohort wire',variant:'Owned wire',seat_count:2,minimum_crew:1,datum_id:'owned-wire',
      empty_weight_convention:'basic-empty-includes-unusable',
      stations:[{station_id:'front',name:'Front',kind:'occupant',arm_in:0,maximum_weight_lb:500},
        {station_id:'bags',name:'Bags',kind:'baggage',arm_in:30,maximum_weight_lb:100}],
      seats:[{seat_id:'pilot',station_id:'front',role:'pilot'},{seat_id:'pax',station_id:'front'}],required_crew_seat_ids:['pilot'],
      envelope:[{weight_lb:1000,forward_in:0,aft_in:30},{weight_lb:3000,forward_in:0,aft_in:30}],
      weight_limits:{ramp_lb:3000,takeoff_lb:3000,landing_lb:3000,not_applicable:{zero_fuel_lb:'No separate zero-fuel limit in this fixture'}},
      fuel_type:'avgas',fuel_quantity_basis:'usable',
      fuel_tanks:['left','right'].map(tank_id=>({tank_id,name:tank_id,usable_capacity_gal:20,density_lb_per_gal:6,arm_in:20})),
      fuel_loading_rules:[{rule_id:'equal',name:'Equal tanks',tank_ids:['left','right'],kind:'equal-quantity'}]}});
    const cohortConfig=await reviewWire(cohortCreated.body);
    for(const [index,pins] of seed.documents.entries()){
      const source=await direct(prefix+'/records','POST',{kind:'source',data:{...pins,title:'Owned source '+index,
        source_kind:'aircraft-document',icao:'Z8GW',document_revision:'A',page:1,extraction_method:'native-text'}});
      const reviewedSource=await reviewWire(source.body);
      const observation=await direct(prefix+'/records','POST',{kind:'observation',data:{
        configuration_id:cohortConfig.id,configuration_revision:cohortConfig.revision,source_id:reviewedSource.id,
        sample_class:'measured-aircraft',independent_sample_id:'owned-wire-'+index,observed_on:'2026-01-01',
        datum_id:'owned-wire',empty_weight_convention:'basic-empty-includes-unusable',
        empty_weight_lb:1000+200*index,empty_position:{kind:'moment',moment_lb_in:10000+14000*index},
        fuel_burn_gph:9+2*index,fuel_burn_phase:'cruise',fuel_burn_conditions:'65 percent'}});
      await reviewWire(observation.body);
    }
    const cohortPath=prefix+'/configurations/'+cohortConfig.id+'/cohort?expected_revision='+cohortConfig.revision+'&fuel_conditions=65%20percent';
    const cohortBaseline=await direct(cohortPath);eq(cohortBaseline.status,200);
    eq(cohortBaseline.body.empirical_sample_count,2);eq(cohortBaseline.body.empty_weight_lb.mean,1100);
    eq(cohortBaseline.body.representative.moment,17000);eq(cohortBaseline.body.fuel_burn_gph.mean,10);
    eq(cohortBaseline.body.planning_only,true);
    for(const [name,request] of transports){
      const result=await request(cohortPath);eq(result.status,200,name+' cohort');eq(result.body,cohortBaseline.body,name+' full empirical cohort parity');
      assert.match(result.headers['cache-control'],/no-store/);eq(result.headers['x-content-type-options'],'nosniff');
      eq((await request(cohortPath.replace('expected_revision=2','expected_revision=1'))).status,409,name+' stale cohort');
      eq((await request(cohortPath+'&unexpected=1')).status,422,name+' cohort query');
    }
    await control('advance',61);
    const candidatePath=prefix+'/sources/candidates';
    const candidateInput={type_id:cohortType.body.id,expected_revision:cohortType.body.revision,
      document_id:seed.documents[0].document_id,expected_sha256:seed.documents[0].document_sha256,
      expected_index_identity:seed.documents[0].document_index_identity};
    const candidateBaseline=await direct(candidatePath,'POST',candidateInput);
    eq(candidateBaseline.status,200,'numeric candidate baseline');
    eq(candidateBaseline.body.facts.length,4);eq(candidateBaseline.body.numeric_records_created,0);
    eq(candidateBaseline.body.facts[0].canonical.value,1000);eq(candidateBaseline.body.facts[1].canonical.value,10000);
    for(const [name,request] of transports){
      const value=await request(candidatePath,'POST',candidateInput);
      eq(value.status,200,name+' numeric candidates');eq(value.body,candidateBaseline.body,name+' full quoted candidate parity');
      assert.match(value.headers['cache-control'],/no-store/);eq(value.headers['x-content-type-options'],'nosniff');
      eq((await request(candidatePath,'POST','{broken',false)).status,401,name+' candidate auth before parsing');
      eq((await request(candidatePath,'POST',{...candidateInput,pages:[1,1]})).status,422,name+' candidate unique pages');
      eq((await request(candidatePath,'POST',{...candidateInput,pages:[1],after_page:1})).status,422,name+' exclusive page selection');
      eq((await request(candidatePath+'?unexpected=1','POST',candidateInput)).status,422,name+' candidate unknown query');
      eq((await request(candidatePath,'POST',{...candidateInput,expected_index_identity:'f'.repeat(64)})).status,409,name+' stale source index');
      eq((await request(candidatePath,'POST',' '.repeat(1000001))).status,413,name+' candidate payload bound');
      await control('exhaust-next-candidates');
      const exhausted=await request(candidatePath,'POST',candidateInput);
      eq(exhausted.status,200,name+' bounded candidate exhaustion');eq(exhausted.body.status,'indeterminate');
      eq(exhausted.body.facts,[]);eq(exhausted.body.fingerprint,null);
      await control('unavailable-next-candidates');
      eq((await request(candidatePath,'POST',candidateInput,false)).status,401,name+' candidate auth does not consume private fault');
      const unavailable=await request(candidatePath,'POST',candidateInput);
      eq(unavailable.status,503,name+' known candidate read unavailable');eq(unavailable.body.detail.code,'catalog-unavailable');
    }
    eq((await direct(cohortPath)).body,cohortBaseline.body,'candidate preview does not alter records/reviews/source cohort');
    checks.push({phase:'numeric-candidate-preview',passed:true,transports:3,quotedSourcePins:true,readOnly:true,noNumericPromotion:true});
    await control('advance',61);
    const loadingData={name:'Owned calculator wire',occupants:2,occupant_seat_ids:['pilot','pax'],
      baggage_weight_lb:20,baggage_station_weights_lb:{bags:20},fuel_gallons:20,taxi_fuel_gallons:2,planned_burn_gallons:10,
      takeoff_progress:.5,fuel_states:[{progress:0,tank_gallons:{left:10,right:10}},
        {progress:.5,tank_gallons:{left:9,right:9}},{progress:1,tank_gallons:{left:5,right:5}}]};
    const calculatorMission=await direct(prefix+'/records','POST',{kind:'mission',data:{...loadingData,configuration_id:cohortConfig.id}});
    eq(calculatorMission.status,201);
    const calculatorPath=prefix+'/missions/'+calculatorMission.body.id+'/calculate';
    const calculatorInput={expected_revision:1,basis:{kind:'empirical-mean',configuration_expected_revision:cohortConfig.revision}};
    const calculatorBaseline=await direct(calculatorPath,'POST',calculatorInput);eq(calculatorBaseline.status,200);
    eq(calculatorBaseline.body.status,'within-supplied-limits');eq(calculatorBaseline.body.result_role,'witness');
    eq(calculatorBaseline.body.data_basis,'compatible-cohort-mean');eq(calculatorBaseline.body.estimate_basis.empirical_sample_count,2);
    eq(calculatorBaseline.body.result.zeroFuel.weight,1480);eq(calculatorBaseline.body.flight_eligibility,'ineligible-estimated-condition');
    eq(calculatorBaseline.body.occupants_include_crew,true);eq(calculatorBaseline.body.total_occupants,2);
    for(const [name,request] of transports){
      const result=await request(calculatorPath,'POST',calculatorInput);eq(result.status,200,name+' calculator');eq(result.body,calculatorBaseline.body,name+' full calculator parity');
      assert.match(result.headers['cache-control'],/no-store/);eq(result.headers['x-content-type-options'],'nosniff');
      eq((await request(calculatorPath,'POST','{broken',false)).status,401,name+' calculator auth before body');
      eq((await request(calculatorPath,'POST',{...calculatorInput,cohort:{}})).status,422,name+' calculator rejects external evidence');
      eq((await request(calculatorPath+'?unexpected=1','POST',calculatorInput)).status,422,name+' calculator query');
      eq((await request(calculatorPath,'POST',{...calculatorInput,expected_revision:2})).status,409,name+' calculator stale revision');
      eq((await request(prefix+'/missions/wb_'+'0'.repeat(32)+'/calculate','POST',calculatorInput)).status,404,name+' missing calculator mission');
      eq((await request(calculatorPath,'POST',' '.repeat(1000001))).status,413,name+' calculator body bound');
      await control('unavailable-next-calculation');
      const duplicateControl=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',
        headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action:'unavailable-next-calculation'})});
      eq(duplicateControl.status,422,name+' availability flag is one-shot');await duplicateControl.arrayBuffer();
      eq((await request(calculatorPath,'POST','{broken',false)).status,401,name+' auth cannot consume availability flag');
      const unavailable=await request(calculatorPath,'POST',calculatorInput);
      eq(unavailable.status,503,name+' calculator availability parity');eq(unavailable.body.detail.code,'catalog-unavailable');

    }
    eq((await direct(prefix+'/records/'+calculatorMission.body.id)).body,calculatorMission.body,'calculator makes no record/generation write');
    await control('advance',61);
    const tailCreated=await direct(prefix+'/records','POST',{kind:'tail',data:{registration:'OWN-WIRE',state:'entered',
      configuration_id:cohortConfig.id,configuration_revision:cohortConfig.revision}});eq(tailCreated.status,201);
    const emptyCreated=await direct(prefix+'/records','POST',{kind:'empty_record',data:{tail_id:tailCreated.body.id,
      configuration_id:cohortConfig.id,configuration_revision:cohortConfig.revision,state:'entered',datum_id:'owned-wire',
      empty_weight_convention:'basic-empty-includes-unusable',empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:10}}});eq(emptyCreated.status,201);
    const tailUpdated=await direct(prefix+'/records/'+tailCreated.body.id,'PUT',{kind:'tail',expected_revision:1,
      data:{...tailCreated.body.data,current_empty_record_id:emptyCreated.body.id}});eq(tailUpdated.status,200);
    const tailMission=await direct(prefix+'/records','POST',{kind:'mission',data:{...loadingData,tail_id:tailCreated.body.id}});eq(tailMission.status,201);
    const actualPath=prefix+'/missions/'+tailMission.body.id+'/calculate';
    const actualBaseline=await direct(actualPath,'POST',{expected_revision:1});eq(actualBaseline.status,200);
    eq(actualBaseline.body.data_basis,'tail-record');eq(actualBaseline.body.result.zeroFuel.weight,1380);
    eq(actualBaseline.body.source_admission,'not-evaluated');
    for(const [name,request] of transports){
      const result=await request(actualPath,'POST',{expected_revision:1});eq(result.status,200,name+' actual tail calculator');
      eq(result.body,actualBaseline.body,name+' actual tail calculator parity');
      eq((await request(actualPath,'POST',calculatorInput)).status,422,name+' no estimated fallback for actual tail');
    }
    await control('advance',61);
    const targetInput={expected_revision:1,target:{kind:'tail',id:tailCreated.body.id,expected_revision:tailUpdated.body.revision}};
    const targetBaseline=await direct(calculatorPath,'POST',targetInput);eq(targetBaseline.status,200);
    eq(targetBaseline.body.context_origin,'proposed-target');eq(targetBaseline.body.result.zeroFuel.weight,1380);
    eq(targetBaseline.body.allocation.origin,'proposed-not-saved');
    eq(targetBaseline.body.allocation.mission_patch.tail_id,tailCreated.body.id);
    for(const [name,request] of transports){
      const result=await request(calculatorPath,'POST',targetInput);eq(result.status,200,name+' proposed target calculator');
      eq(result.body,targetBaseline.body,name+' proposed target parity');
    }
    const searchPath=prefix+'/missions/'+calculatorMission.body.id+'/search';
    const searchInput={expected_revision:1,reference_policy:'published-reference',type_id:cohortType.body.id};
    const searchBaseline=await direct(searchPath,'POST',searchInput);eq(searchBaseline.status,200);
    eq(searchBaseline.body.items.length,2);eq(searchBaseline.body.items.map(row=>row.target.kind),['tail','configuration']);
    eq(searchBaseline.body.items.every(row=>row.status==='within-supplied-limits'),true);
    eq(searchBaseline.body.coverage.ranking_scope,'returned-page');eq(searchBaseline.body.planning_only,true);
    for(const [name,request] of transports){
      const result=await request(searchPath,'POST',searchInput);eq(result.status,200,name+' reverse search');
      eq(result.body,searchBaseline.body,name+' full reverse search parity');
      assert.match(result.headers['cache-control'],/no-store/);eq(result.headers['x-content-type-options'],'nosniff');
      const first=await request(searchPath,'POST',{...searchInput,page_size:1});eq(first.status,200);
      eq(first.body.has_more,true,name+' paginated scope');
      const second=await request(searchPath,'POST',{...searchInput,cursor:first.body.next_cursor});
      eq(second.status,200,name+' continuation');eq(second.body.has_more,false);
      eq(second.body.items[0].target.kind,'configuration',name+' no skipped continuation');
      eq((await request(searchPath,'POST',{...searchInput,cursor:{...first.body.next_cursor,query_sha256:'0'.repeat(64)}})).status,409,name+' changed cursor criteria');
      eq((await request(searchPath,'POST',{...searchInput,cohort:{}})).status,422,name+' external search evidence refused');
      eq((await request(searchPath,'POST',{...searchInput,expected_revision:2})).status,409,name+' stale search mission');
      eq((await request(prefix+'/missions/wb_'+'0'.repeat(32)+'/search','POST',searchInput)).status,404,name+' missing search mission');
      eq((await request(searchPath,'POST',' '.repeat(1000001))).status,413,name+' search body bound');
      await control('unavailable-next-search');
      eq((await request(searchPath,'POST','{broken',false)).status,401,name+' search auth preserves availability flag');
      const unavailable=await request(searchPath,'POST',searchInput);
      eq(unavailable.status,503,name+' search availability parity');eq(unavailable.body.detail.code,'catalog-unavailable');
    }
    checks.push({phase:'reverse-mission-pages-and-proposed-targets',passed:true});
    checks.push({phase:'calculator-coherent-estimate-and-actual-tail',passed:true});
    checks.push({phase:'retained-source-empirical-cohort',passed:true});
    await control('advance',61);
    const sourcePlanPath=prefix+'/discovery/plan',sourceJobsPath=prefix+'/discovery/jobs';
    const sourceInput={type_id:cohortType.body.id,expected_revision:cohortType.body.revision,maximum:1};
    const unconfiguredPlan=await direct(sourcePlanPath,'POST',sourceInput);
    eq(unconfiguredPlan.status,200);eq(unconfiguredPlan.body.provider.configured,false);
    eq(unconfiguredPlan.body.source_plan.queries.length,4);eq((await status()).discovery_queries,0);
    for(const [name,request] of transports){
      const plan=await request(sourcePlanPath,'POST',sourceInput);
      eq(plan.body,unconfiguredPlan.body,name+' complete unconfigured preview parity');
      eq((await request(sourceJobsPath,'POST',{...sourceInput,expected_plan_sha256:plan.body.plan_sha256})).status,503,name+' known prequeue unavailable');
    }
    await control('configure-discovery');
    const sourcePlan=await direct(sourcePlanPath,'POST',sourceInput);eq(sourcePlan.status,200);eq(sourcePlan.body.provider.configured,true);
    const sourceQueue={...sourceInput,expected_plan_sha256:sourcePlan.body.plan_sha256};
    for(const [name,request] of transports){
      eq((await request(sourcePlanPath,'POST',sourceInput)).body,sourcePlan.body,name+' complete configured preview parity');
      eq((await request(sourceJobsPath,'POST',sourceQueue,false)).status,401,name+' job auth before mutation');
      eq((await request(sourceJobsPath,'POST',{...sourceQueue,expected_plan_sha256:'0'.repeat(64)})).status,409,name+' changed plan refused');
      eq((await request(sourceJobsPath,'POST',{...sourceQueue,maximum:true})).status,422,name+' strict job input');
      eq((await request(sourceJobsPath,'POST',{...sourceQueue,urls:['https://secret.invalid/']})).status,422,name+' caller URLs refused');
      eq((await request(sourceJobsPath,'POST',JSON.stringify({padding:'x'.repeat(1000001)}))).status,413,name+' job request bound');
      const queued=await request(sourceJobsPath,'POST',sourceQueue);eq(queued.status,202,name+' explicit job queued');
      eq(queued.body.state,'queued');eq(queued.body.request.type_id,sourceInput.type_id);
      const beforeStep=await status();eq(beforeStep.discovery_worker_steps*4,beforeStep.discovery_queries,name+' no automatic job execution');
      await control('run-next-discovery-job');
      const jobPath=sourceJobsPath+'/'+queued.body.id;
      const completed=await request(jobPath);eq(completed.status,200);eq(completed.body.state,'completed');
      eq(completed.body.result.numeric_records_created,0);eq(completed.body.result.automatic_model_processing,false);
      eq(completed.body.result.index_policy,'native-text-only-new-originals');
      for(const [other,read] of transports)eq((await read(jobPath)).body,completed.body,name+'/'+other+' complete job result parity');
      const page=await request(sourceJobsPath+'?type_id='+sourceInput.type_id+'&plan_sha256='+sourceQueue.expected_plan_sha256);
      eq(page.status,200);eq(page.body.items.some(row=>row.id===queued.body.id),true);
      eq(page.body,(await direct(sourceJobsPath+'?type_id='+sourceInput.type_id+'&plan_sha256='+sourceQueue.expected_plan_sha256)).body,name+' filtered page parity');
      await control('unconfirm-next-discovery-job');
      eq((await request(sourceJobsPath,'POST',sourceQueue,false)).status,401,name+' unauthorized request does not consume queue fault');
      const uncertain=await request(sourceJobsPath,'POST',sourceQueue);eq(uncertain.status,503);eq(uncertain.body.detail.code,'write-unconfirmed');
      const recovered=await request(sourceJobsPath+'?plan_sha256='+sourceQueue.expected_plan_sha256);
      eq(recovered.status,200);eq(recovered.body.items.some(row=>row.state==='queued'),true,name+' uncertain queue is recoverable without retry');
      // Leave the uncertain job retained, but explicitly process it before the
      // next transport's new job so each one-step control has a known target.
      await control('run-next-discovery-job');
    }
    for(const [name,request] of transports){
      eq((await request(sourceJobsPath+'/job_'+'0'.repeat(32))).status,404,name+' missing discovery job');
      eq((await request(sourceJobsPath+'?limit=21')).status,422,name+' discovery page bound');
      eq((await request(sourceJobsPath+'?offset=0&offset=1')).status,422,name+' repeated discovery query');
    }
    eq((await status()).discovery_worker_steps,6);eq((await status()).discovery_queries,24);
    checks.push({phase:'discovery-plan-job-native-recovery',passed:true});

    await control('advance',61);
    for(const [index,[name,request]] of transports.entries()){
      const created=await request(prefix+'/records','POST',{kind:'type',data:{icao:'R8'+index,name:'Owned review '+name}});eq(created.status,201);
      const id=created.body.id,path=prefix+'/records/'+id;
      eq((await request(path+'/reviews')).body.items,[]);
      const reviewed=await request(path+'/review','POST',reviewInput(created.body));eq(reviewed.status,200,name+' issue review');eq(reviewed.body.review_status,'current');eq(reviewed.body.revision,2);
      const firstHistory=await request(path+'/reviews');eq(firstHistory.status,200);eq(firstHistory.body.items.length,1);eq(firstHistory.body.items[0].id,reviewed.body.data.review.receipt_id);
      const edited=await request(path,'PUT',{kind:'type',expected_revision:2,data:{...reviewed.body.data,name:'Changed '+name}});eq(edited.status,200);eq(edited.body.review_status,'stale');
      await control('unconfirm-next-write');
      const uncertain=await request(path+'/review','POST',reviewInput(edited.body));eq(uncertain.status,503,name+' review commit uncertainty');eq(uncertain.body.detail.code,'write-unconfirmed');
      const stored=await request(path);eq(stored.body.revision,4);eq(stored.body.review_status,'current');
      const history=await request(path+'/reviews');eq(history.body.items.length,2,name+' one new committed receipt');eq(history.body.items[1],firstHistory.body.items[0],'previous receipt retained');
      eq((await request(path+'/review','POST',reviewInput(edited.body))).status,409,name+' stale review does not duplicate');
      eq((await request(path+'?expected_revision=4','DELETE')).status,200);
      const retained=await request(path+'/reviews');eq(retained.body.record_present,false);eq(retained.body.items,history.body.items,name+' history retained after delete');
      checks.push({phase:'bound-review-history-uncertainty',transport:name,passed:true});
    }
    // A deliberate postcommit uncertainty must remain503, and readback proves
    // the mutation persisted rather than allowing an implicit duplicate retry.
    for (const [index,[name,request]] of transports.entries()) {
      await control('unconfirm-next-write');
      const icao='ZU'+index;
      const refused=await request(prefix+'/records','POST',{kind:'type',data:{icao}});
      eq(refused.status,503,name+' uncertain status');eq(refused.body.detail.code,'write-unconfirmed');
      const found=await direct(prefix+'/records?kind=type&q='+icao);eq(found.body.items.length,1,name+' persisted readback');
    }
    await control('advance',61);
    // Exhaust the real declared60-write window using invalid requests; this
    // exercises rate admission without creating or changing any user records.
    for (let i=0;i<60;i++)eq((await direct(prefix+'/records','POST',{})).status,422);
    for (const [name,request] of transports) {
      const refused=await request(prefix+'/records','POST',{});eq(refused.status,429,name+' rate parity');eq(refused.headers['retry-after'],'60');
      eq((await request(calculatorPath,'POST',calculatorInput)).status,429,name+' calculator shares non-GET window');
      eq((await request(searchPath,'POST',searchInput)).status,429,name+' search shares non-GET window');
      eq((await request(sourcePlanPath,'POST',sourceInput)).status,429,name+' source preview shares non-GET window');
      eq((await request(candidatePath,'POST',candidateInput)).status,429,name+' candidate preview shares non-GET window');
      eq((await request(sourceJobsPath,'POST',sourceQueue)).status,429,name+' source queue shares non-GET window');
      assert.match(refused.headers['cache-control'],/no-store/);
    }
    await control('advance',61);
    const missingPath=prefix+'/records/wb_'+'0'.repeat(32);
    for (let i=0;i<240;i++)eq((await direct(missingPath)).status,404);
    for (const [name,request] of transports) {
      const refused=await request(missingPath);eq(refused.status,429,name+' read-rate parity');eq(refused.headers['retry-after'],'60');
      assert.match(refused.headers['cache-control'],/no-store/);
      eq((await request(fuelPath)).status,429,name+' fuel uses read-rate window');
      eq((await request(cohortPath)).status,429,name+' cohort uses read-rate window');
      eq((await request(sourceJobsPath)).status,429,name+' discovery status uses read-rate window');
    }
    await control('advance',61);
    for (const [name,request] of [['sdk-direct',direct],['sdk-gateway',viaGateway]]) {
      let attempts=0;
      const sdk=new WeightBalanceCatalogClient(async(path,options={})=>{
        attempts++;
        const result=await request('/api/aircraft-library'+path,options.method||'GET',options.body);
        if(result.status>=400)throw Object.assign(new Error('Owned catalog refusal'),{status:result.status});
        return result.body;
      });
      const record=await sdk.create('mission',{name:'Owned '+name,occupants:3,fuel_gallons:20});
      eq(record.data.occupants,3);eq((await sdk.get(record.id)).id,record.id);
      const edited=await sdk.update(record.id,'mission',{name:'Owned '+name,occupants:4,fuel_gallons:20},1);eq(edited.revision,2);
      const fuel=await sdk.missionFuel(record.id,2);eq(fuel.status,'partial');eq(fuel.fuel.rampGallons,20);eq(fuel.fuel.landingGallons,null);
      const reviewed=await sdk.review(record.id,reviewInput(edited));eq(reviewed.review_status,'current');eq((await sdk.reviews(record.id)).items.length,1);
      const cohort=await sdk.cohort(cohortConfig.id,cohortConfig.revision,{fuel_conditions:'65 percent'});eq(cohort,(await direct(cohortPath)).body,name+' typed SDK cohort');
      const calculation=await sdk.calculateMission(calculatorMission.body.id,calculatorInput);
      eq(calculation,(await direct(calculatorPath,'POST',calculatorInput)).body,name+' typed SDK calculator');
      await control('unavailable-next-calculation');
      const calculatorAttempts=attempts;
      await assert.rejects(sdk.calculateMission(calculatorMission.body.id,calculatorInput),error=>error.status===503);
      eq(attempts,calculatorAttempts+1,name+' calculator503 has no retry');
      const search=await sdk.searchMission(calculatorMission.body.id,{...searchInput,page_size:1});
      eq(search,(await direct(searchPath,'POST',{...searchInput,page_size:1})).body,name+' typed SDK reverse page');
      eq(search.has_more,true,name+' SDK does not secretly fetch continuation');
      await control('unavailable-next-search');
      const searchAttempts=attempts;
      await assert.rejects(sdk.searchMission(calculatorMission.body.id,searchInput),error=>error.status===503);
      eq(attempts,searchAttempts+1,name+' search503 has no retry');


      const candidateAttempts=attempts;
      eq(await sdk.sourceCandidates(candidateInput),candidateBaseline.body,name+' typed SDK numeric source preview');
      eq(attempts,candidateAttempts+1,name+' candidate preview is one call without pagination');
      await control('unavailable-next-candidates');
      await assert.rejects(sdk.sourceCandidates(candidateInput),error=>error.status===503);
      eq(attempts,candidateAttempts+2,name+' read503 candidate preview has no retry');
      const discoveryPlan=await sdk.discoveryPlan(sourceInput);eq(discoveryPlan,sourcePlan.body,name+' SDK discovery preview');
      const queuedSource=await sdk.createDiscoveryJob(sourceQueue);eq(queuedSource.state,'queued',name+' SDK source queue');
      eq((await sdk.discoveryJob(queuedSource.id)).id,queuedSource.id,name+' SDK explicit job read');
      const sourcePage=await sdk.discoveryJobs({type_id:sourceInput.type_id,limit:1});
      eq(sourcePage.items.length,1);eq(sourcePage.next_offset,1,name+' SDK does not follow discovery pagination');
      await control('disable-discovery');
      const sourceAttempts=attempts;
      await assert.rejects(sdk.createDiscoveryJob(sourceQueue),error=>error.status===503);
      eq(attempts,sourceAttempts+1,name+' source503 is not retried');
      await control('configure-discovery');

      const before=attempts;await assert.rejects(sdk.update(record.id,'mission',{name:'stale',occupants:1},1));eq(attempts,before+1,'one SDK attempt');
      eq((await sdk.delete(record.id,3)).deleted,true);
    }
    await control('advance',61);
    const flightSeedResponse=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',
      headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action:'seed-flight-documents'})});
    eq(flightSeedResponse.status,200);const flightSeed=await flightSeedResponse.json();eq(flightSeed.documents.length,2);
    const flightPins=flightSeed.documents[0];
    const flightSourceCreated=await direct(prefix+'/records','POST',{kind:'source',data:{
      title:'Owned aircraft flight source',source_kind:'aircraft-document',icao:'Z8GW',document_revision:'F1',page:1,extraction_method:'native-text',
      document_id:flightPins.document_id,document_sha256:flightPins.document_sha256,document_index_identity:flightPins.document_index_identity}});
    eq(flightSourceCreated.status,201);const flightSource=await reviewWire(flightSourceCreated.body);
    const flightConfigCreated=await direct(prefix+'/records','POST',{kind:'configuration',data:{
      ...cohortConfig.data,name:'Owned actual flight wire',datum_id:'owned-flight',source_ids:[flightSource.id],
      fuel_tanks:[{tank_id:'main',name:'Main',usable_capacity_gal:40,density_lb_per_gal:6,arm_in:20}],fuel_loading_rules:[]}});
    eq(flightConfigCreated.status,201);const flightConfig=await reviewWire(flightConfigCreated.body);
    const flightTailCreated=await direct(prefix+'/records','POST',{kind:'tail',data:{registration:flightPins.registration,
      serial_number:flightPins.serial_number,configuration_id:flightConfig.id,configuration_revision:flightConfig.revision,state:'entered'}});
    eq(flightTailCreated.status,201);
    const flightEmptyCreated=await direct(prefix+'/records','POST',{kind:'empty_record',data:{tail_id:flightTailCreated.body.id,
      configuration_id:flightConfig.id,configuration_revision:flightConfig.revision,state:'entered',datum_id:'owned-flight',
      empty_weight_convention:'basic-empty-includes-unusable',empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:10},
      source_ids:[flightSource.id],measured_on:'2026-01-01',equipment_revision:'Owned F1'}});
    eq(flightEmptyCreated.status,201);
    const flightTailLinked=await direct(prefix+'/records/'+flightTailCreated.body.id,'PUT',{kind:'tail',expected_revision:1,
      data:{...flightTailCreated.body.data,current_empty_record_id:flightEmptyCreated.body.id}});
    eq(flightTailLinked.status,200);const flightEmpty=await reviewWire((await direct(prefix+'/records/'+flightEmptyCreated.body.id)).body);await reviewWire(flightTailLinked.body);
    const flightMission=await direct(prefix+'/records','POST',{kind:'mission',data:{
      name:'Owned actual flight mission',tail_id:flightTailCreated.body.id,calculation_mode:'flight',
      occupants:2,occupant_weight_mode:'individual',assumed_occupant_weight_lb:null,occupant_weights_lb:[160,200],
      occupant_seat_ids:['pilot','pax'],baggage_weight_lb:20,baggage_station_weights_lb:{bags:20},
      fuel_gallons:20,taxi_fuel_gallons:2,planned_burn_gallons:10,takeoff_progress:.25,
      fuel_states:[{progress:0,tank_gallons:{main:20}},{progress:.25,tank_gallons:{main:18}},{progress:1,tank_gallons:{main:10}}]}});
    eq(flightMission.status,201);
    const flightPath=prefix+'/missions/'+flightMission.body.id+'/calculate',flightInput={expected_revision:1};
    const flightBaseline=await direct(flightPath,'POST',flightInput);eq(flightBaseline.status,200);
    eq(flightBaseline.body.flight_eligibility,'eligible-tail-data');eq(flightBaseline.body.source_admission,'admitted');
    eq(flightBaseline.body.tail_source_qualification.flight_approval,false);
    eq(flightBaseline.body.result.zeroFuel.weight,1380);
    for(const [name,request] of transports){
      const value=await request(flightPath,'POST',flightInput);eq(value.status,200,name+' flight calculation');
      eq(value.body,flightBaseline.body,name+' actual tail evidence and numeric parity');
      assert.match(value.headers['cache-control'],/no-store/);eq(value.headers['x-content-type-options'],'nosniff');
      const staticValue=await request(flightPath,'POST',{...flightInput,mode:'static-carried'});
      eq(staticValue.status,200);eq(staticValue.body.flight_eligibility,'ineligible-loading');eq(staticValue.body.result,null);
    }
    eq((await direct(prefix+'/records/'+flightMission.body.id)).body,flightMission.body,'admitted flight calculation writes no mission/generation');
    const staleEmpty=await direct(prefix+'/records/'+flightEmpty.id,'PUT',{kind:'empty_record',expected_revision:flightEmpty.revision,
      data:{...flightEmpty.data,equipment_revision:'Owned unreviewed F2'}});
    eq(staleEmpty.status,200);
    const beforeRefusedFlight=(await direct(prefix+'/records/'+flightMission.body.id)).body;
    const refusedFlight=await direct(flightPath,'POST',flightInput);eq(refusedFlight.status,200);
    eq(refusedFlight.body.source_admission,'refused');eq(refusedFlight.body.flight_eligibility,'ineligible-source-data');
    eq(refusedFlight.body.result,null);eq(refusedFlight.body.tail_source_qualification.fingerprint,null);
    for(const [name,request] of transports){
      const value=await request(flightPath,'POST',flightInput);eq(value.status,200,name+' stale flight evidence read');
      eq(value.body,refusedFlight.body,name+' source refusal parity');
    }
    eq((await direct(prefix+'/records/'+flightMission.body.id)).body,beforeRefusedFlight,'refused flight calculation writes no mission/generation');
    checks.push({phase:'actual-flight-retained-evidence-and-loading',passed:true});
    const terminal=await status();eq(terminal.store_acquisitions,1);eq(terminal.forbidden_effects,0);
    eq(terminal.models_initialized,false);eq(terminal.worker_started,false);eq(terminal.committed_uncertainties,6);eq(terminal.calculator_availability_refusals,5);eq(terminal.search_availability_refusals,5);eq(terminal.candidate_availability_refusals,5);eq(terminal.candidate_verification_exhaustions,3);eq(terminal.discovery_queries,24);eq(terminal.discovery_worker_steps,6);eq(terminal.committed_discovery_uncertainties,3);
    checks.push({phase:'reference-query-uncertainty-rate-SDK',passed:true});
  } catch(error) { failure=error; }
  const cleanup=[];
  for (const [name,close] of [
    ['MCP',()=>client?.close()],['gateway',()=>gateway?.close()],
    ['HTTP',()=>server?new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())):undefined],
    ['upstream',async()=>{if(child.exitCode===null){const exited=once(child,'exit');if(ready)await control('stop');else child.kill('SIGTERM');await deadline(exited,'fixture shutdown',10000);}eq(child.exitCode,0,'normal upstream exit');}],
  ]) {
    try {await deadline(Promise.resolve().then(close),name+' cleanup',12000);cleanup.push({name,normal:true});}
    catch(error){cleanup.push({name,normal:false,error:String(error)});failure ||= error;}
  }
  if (child.exitCode===null) { child.kill('SIGKILL');failure ||= new Error('Forced fixture termination is not success'); }
  if (!failure) {
    try {
      const terminal=JSON.parse(await readFile(join(directory,'terminal.json'),'utf8'));
      eq(terminal.forbidden_effects,0);eq(terminal.models_initialized,false);eq(terminal.worker_started,false);eq(terminal.calculator_availability_refusals,5);eq(terminal.search_availability_refusals,5);eq(terminal.candidate_availability_refusals,5);eq(terminal.candidate_verification_exhaustions,3);eq(terminal.discovery_queries,24);eq(terminal.discovery_worker_steps,6);eq(terminal.committed_discovery_uncertainties,3);
    } catch (error) {failure=error;}
  }
  await writeFile(join(owner,'gateway-result.json'),JSON.stringify({passed:!failure,assertions,checks,cleanup,fixtureDirectory:directory,error:failure?String(failure):null},null,2)+'\n');
  await writeFile(join(owner,'upstream-stderr.log'),stderr);
  if(failure)throw failure;
  console.log(JSON.stringify({passed:true,assertions,checks:checks.length,normalShutdown:true,forbiddenEffects:0}));
});
