/** Built maintained Planner + actual owned W&B Store; no normal app factory. */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn,execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createInterface } from 'node:readline';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { join, resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { launchOwnedBrowser } from '../../../../deploy/browser-runner.mjs';
const require=createRequire(new URL('../package.json',import.meta.url));
const {chromium,expect}=require('@playwright/test');
const python=process.env.AVIATION_WEIGHT_BALANCE_TEST_PYTHON,owner=process.env.AVIATION_WEIGHT_BALANCE_RESULT_DIR;
if(!python||!owner)throw new Error('Explicit private Python and result directory required');
await mkdir(owner,{recursive:true,mode:0o700});
const directory=await mkdtemp(join(owner,'owned-wb-browser-'));
const child=spawn(python,['-I','-B',fileURLToPath(new URL('../../tests/weight_balance_fixture.py',import.meta.url)),directory],{
  env:{PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1',GITHUB_ISSUES_AUTOREPORT:'0'},stdio:['ignore','pipe','pipe'],
});
let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk.toString()});
let ready,server,browser,failure;const checks=[],observations=[],unexpected=[],lifecycle=[],substitutions=[];let phase='startup';
const timeout=(promise,label,ms=15000)=>Promise.race([promise,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error(label+' timed out')),ms);timer.unref()})]);
async function control(action,seconds){const r=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action,...(seconds===undefined?{}:{seconds})}),signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);await r.arrayBuffer()}
const api='/api/aircraft-library/weight-balance';
async function request(path,method='GET',data){const r=await fetch(ready.origin+api+path,{method,headers:{authorization:'Bearer '+ready.token,'content-type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(10000)});const body=await r.json();assert.ok(r.ok,JSON.stringify(body));return body}
const cleanup=[];
try {
  const lines=createInterface({input:child.stdout});
  ready=JSON.parse(await timeout(Promise.race([once(lines,'line').then(([line])=>line),once(child,'exit').then(([code])=>{throw new Error('Fixture startup failed '+code+': '+stderr)})]),'fixture readiness'));
  assert.match(ready.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  const packPath=fileURLToPath(new URL('../../reference/wb-candidates.json',import.meta.url));
  const cli=fileURLToPath(new URL('../../scripts/wb_reference_pack.py',import.meta.url));
  const packBytes=await readFile(packPath),packSHA=createHash('sha256').update(packBytes).digest('hex');
  const cliEnv={PATH:process.env.PATH,PYTHONDONTWRITEBYTECODE:'1'};
  const runCLI=async(args)=>promisify(execFile)(python,['-I','-B',cli,...args],{env:cliEnv,timeout:15000,maxBuffer:2097152});
  const plan=JSON.parse((await runCLI(['plan',packPath])).stdout);
  assert.equal(plan.pack_sha256,packSHA);assert.equal(plan.records.length,61);
  const before=await request('/records?kind=type');assert.deepEqual(before.items,[]);
  const imported=JSON.parse((await runCLI(['apply',packPath,'--store-dir',join(directory,'library'),'--expected-sha256',packSHA])).stdout);
  assert.equal(imported.records.length,61);
  for(const proposed of plan.records){
    const stored=await request('/records/'+proposed.id);
    assert.equal(stored.kind,proposed.kind);assert.equal(stored.revision,1);
    assert.deepEqual(stored.data,proposed.data);assert.equal(stored.review_status,'none');
  }
  try {await runCLI(['apply',packPath,'--store-dir',join(directory,'library'),'--expected-sha256',packSHA]);throw new Error('Repeated import unexpectedly succeeded')}
  catch(error){assert.equal(error.code,2);assert.equal(JSON.parse(error.stderr).error,'reference-pack-refused')}
  await writeFile(join(owner,'offline-import.json'),JSON.stringify({packSHA,imported,recordsReadBack:61,repeatRefused:true},null,2)+'\n');
  checks.push({phase:'offline-import',records:61,deterministicReadback:true,repeatRefused:true,allCandidate:true,noReview:true});
  const dist=resolve(fileURLToPath(new URL('../dist/',import.meta.url)));
  server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://owned');
      if(url.pathname==='/api/meta') {res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({repo_url:'https://github.com/jordanhubbard/Aviation',revision:'owned-wb-browser-fixture'}));return}
      if(url.pathname.startsWith(api+'/')) {
        const chunks=[];let size=0;
        for await(const chunk of req){size+=chunk.length;if(size>1000000){res.writeHead(413,{'content-type':'application/json'});res.end('{"detail":"fixture proxy request limit"}');return}chunks.push(chunk)}
        const body=Buffer.concat(chunks);
        const upstream=await fetch(ready.origin+url.pathname+url.search,{method:req.method,headers:{authorization:req.headers.authorization||'',accept:'application/json','content-type':req.headers['content-type']||'application/json'},...(body.length?{body}:{}),signal:AbortSignal.timeout(15000)});
        res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type')||'application/json','cache-control':upstream.headers.get('cache-control')||'private, no-store','x-content-type-options':'nosniff'});
        res.end(Buffer.from(await upstream.arrayBuffer()));return;
      }
      if(url.pathname.startsWith('/api/')||url.pathname.startsWith('/__')){unexpected.push({phase,path:req.url});res.writeHead(404,{'content-type':'application/json'});res.end('{"detail":"unregistered private fixture path"}');return}
      const pathname=decodeURIComponent(url.pathname);
      const path=pathname==='/'||pathname==='/weight-balance'?join(dist,'index.html'):resolve(dist,'.'+pathname);
      if(path!==dist&&!path.startsWith(dist+sep))throw new Error('Unsafe static path');
      const bytes=await readFile(path);
      res.writeHead(200,{'content-type':({'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'})[extname(path)]||'application/octet-stream','cache-control':'no-store'});res.end(bytes);
    }catch(error){unexpected.push({phase,error:String(error),path:req.url});res.writeHead(500);res.end('Owned fixture failure')}
  });
  server.listen(0,'127.0.0.1');await once(server,'listening');const origin='http://127.0.0.1:'+server.address().port;
  browser=await launchOwnedBrowser(chromium,{headless:true},{report:event=>{lifecycle.push(event);console.error(JSON.stringify(event))}});
  const byKey=Object.fromEntries(plan.records.map(row=>[row.key,row]));
  for(const [tag,width,height] of [['desktop',1280,900],['mobile',320,800]]) {
    await control('advance',61);
    const context=await browser.newContext({viewport:{width,height}}),page=await context.newPage();
    const errors=[],requests=[];
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());if(url.origin===origin)return route.continue();
      if(route.request().resourceType()==='script'&&['https://meta-app.jordanhubbard.net/feedback-widget.js','https://meta-app.jordanhubbard.net/aviation-data.js'].includes(url.href)){
        substitutions.push({phase,url:url.href,kind:'inert-global-script'});
        return route.fulfill({status:200,contentType:'text/javascript',body:'/* Owned fixture: unrelated script inert. */'});
      }
      unexpected.push({phase,url:url.href});return route.abort('blockedbyclient');
    });
    page.on('pageerror',error=>errors.push({phase,kind:'pageerror',message:String(error)}));
    page.on('requestfailed',request=>errors.push({phase,kind:'requestfailed',url:request.url()}));
    page.on('console',message=>{if(message.type()==='error')errors.push({phase,kind:'console',message:message.text()})});
    page.on('request',request=>requests.push({phase,url:request.url(),method:request.method()}));
    page.on('response',response=>{if(response.status()>=400)errors.push({phase,kind:'http',url:response.url(),status:response.status()})});
    async function inspect(name){
      await page.evaluate(()=>document.fonts.ready);
      const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
      assert.equal(overflow,false,'Unexpected document overflow');
      assert.ok(!/\b(?:NaN|Infinity)\b/.test(await page.locator('main').innerText()));
      await page.screenshot({path:join(owner,tag+'-'+name+'.png'),fullPage:true});
      await writeFile(join(owner,tag+'-'+name+'.aria.txt'),await page.locator('body').ariaSnapshot());
    }
    const editor=page.locator('.wb-editor .wb-form-body');
    const field=path=>editor.locator('[data-wb-path="'+path+'"]').first();
    async function open(key){
      const row=byKey[key];
      await page.getByLabel('Record collection').selectOption(row.kind);
      await page.getByLabel('Find a record',{exact:true}).fill(row.data.title||row.data.name||row.data.icao);
      await page.getByRole('button',{name:'Search',exact:true}).click();
      const button=page.locator('[data-wb-record-id="'+row.id+'"]');
      await expect(button).toBeVisible();await button.click();
      await expect(page.getByRole('heading',{name:'Edit '+(row.kind==='estimate'?'planning estimate':row.kind),exact:true})).toBeVisible();
    }
    phase=tag+'-connect';await page.goto(origin+'/weight-balance');
    await expect(page.getByRole('heading',{name:'Weight & balance',exact:true})).toBeVisible();
    assert.equal(requests.filter(r=>r.url.includes(api)).length,0);
    await page.getByLabel('Library access key').fill(ready.token);await page.getByRole('button',{name:'Connect',exact:true}).click();
    await expect(page.getByText('Connected to your private aircraft library.')).toBeVisible();
    await page.getByRole('button',{name:'Manage W&B data',exact:true}).click();
    phase=tag+'-g36-source';await open('g36-source');
    assert.equal(await field('page').locator('input').inputValue(),'13');
    assert.equal(await field('document_sha256').locator('input').inputValue(),byKey['g36-source'].data.document_sha256);
    assert.equal(await field('document_id').locator('input').inputValue(),'');
    assert.equal(await field('state').locator('select').inputValue(),'candidate');
    await expect(field('notes').locator('textarea')).toHaveValue(/Landing mass pair conflicts/);
    checks.push({viewport:tag,phase:'source-provenance',exactPageAndHash:true,unbound:true,candidate:true});
    phase=tag+'-g36-config';await open('g36-config');
    assert.equal(await field('weight_limits.landing_lb').locator('input').inputValue(),'');
    assert.equal(await field('weight_limits.takeoff_lb').locator('input').inputValue(),'3805');
    checks.push({viewport:tag,phase:'unresolved-limit',landingUnknown:true,takeoffRetained:true});
    phase=tag+'-g36-estimate';await open('g36-empty-reference');
    assert.equal(await field('basis').locator('select').inputValue(),'published-typical');
    assert.equal(await field('empty_weight_lb').locator('input').inputValue(),'2605');
    const old=await request('/records/'+byKey['g36-empty-reference'].id);
    const note=old.data.notes+' Owned '+tag+' CRUD qualification; numeric values unchanged.';
    await field('notes').locator('textarea').fill(note);
    const saved=page.waitForResponse(response=>response.url().endsWith('/records/'+old.id)&&response.request().method()==='PUT');
    await page.getByRole('button',{name:'Save record',exact:true}).click();
    assert.equal((await saved).status(),200);
    const after=await request('/records/'+old.id);
    assert.equal(after.revision,old.revision+1);assert.equal(after.data.notes,note);
    assert.equal(after.data.empty_weight_lb,2605);assert.equal(after.data.state,'candidate');assert.equal(after.review_status,'none');
    checks.push({viewport:tag,phase:'ordinary-crud',savedRevision:true,numericsUnchanged:true,noReview:true});
    phase=tag+'-tbm-example';await open('tbm960-empty-example');
    assert.equal(await field('basis').locator('select').inputValue(),'handbook-example');
    assert.equal(await field('empty_weight_lb').locator('input').inputValue(),'4740');
    assert.equal(await field('empty_position.moment_lb_in').locator('input').inputValue(),'883741');
    await expect(field('notes').locator('textarea')).toHaveValue(/before|precedes?/);
    await inspect('handbook-example');
    checks.push({viewport:tag,phase:'handbook-example',distinctFromMeasured:true,pairedWeightMoment:true});
    phase=tag+'-sr22-variant';await open('sr22-config');
    assert.equal(await field('weight_limits.takeoff_lb').locator('input').inputValue(),'3400');
    await expect(field('notes').locator('textarea')).toHaveValue(/3600 lb/);
    checks.push({viewport:tag,phase:'variant',takeoff3400:true,no3600Substitution:true});
    phase=tag+'-c172-geometry';await open('c172s-config');
    assert.equal(await field('seat_count').locator('input').inputValue(),'4');
    assert.equal(await field('stations.0.arm_in').locator('input').inputValue(),'37');
    assert.equal(await field('fuel_tanks.0.usable_capacity_gal').locator('input').inputValue(),'26.5');
    assert.equal(await field('fuel_tanks.0.arm_in').locator('input').inputValue(),'48');
    assert.equal(await field('weight_limits.zero_fuel_lb').locator('input').inputValue(),'');
    await open('c172s-empty-example');
    assert.equal(await field('empty_position.moment_lb_in').locator('input').inputValue(),'62600');
    assert.equal(await field('basis').locator('select').inputValue(),'handbook-example');
    await inspect('c172-handbook-reference');
    checks.push({viewport:tag,phase:'c172-geometry',knownStationsAndTanks:true,scaledMoment62600:true,zeroFuelLimitUnknown:true});
    phase=tag+'-variant-gph';await open('da40-ng-config');
    assert.equal(await field('fuel_type').locator('select').inputValue(),'jet-a');
    assert.equal(await field('fuel_burn_gph').locator('input').inputValue(),'5.1');
    await open('da40-xlt-config');
    assert.equal(await field('fuel_type').locator('select').inputValue(),'avgas');
    assert.equal(await field('fuel_burn_gph').locator('input').inputValue(),'8.2');
    checks.push({viewport:tag,phase:'variant-gph',ngAndXltSeparate:true,explicitAllEngineUSGallons:true});
    phase=tag+'-da42-unresolved';await open('da42ng-config');
    assert.equal(await field('weight_limits.takeoff_lb').locator('input').inputValue(),'4189');
    assert.equal(await field('weight_limits.ramp_lb').locator('input').inputValue(),'');
    assert.equal(await field('fuel_tanks.0.density_lb_per_gal').locator('input').inputValue(),'');
    assert.equal(await field('envelope.2.weight_lb').locator('input').inputValue(),'3748');
    checks.push({viewport:tag,phase:'da42-base',baseLimitsAndUnionKnot:true,unknownRampAndDensityPreserved:true});
    phase=tag+'-reverse';await page.getByRole('button',{name:'Plan a load',exact:true}).click();
    const planner=page.getByRole('region',{name:'Aircraft load planner'});
    await planner.getByRole('button',{name:/^Mission/}).click();
    await planner.getByLabel('Load name',{exact:true}).fill('Owned reference-pack load '+tag);
    await planner.getByLabel('Total occupants — pilot and crew included',{exact:true}).fill('4');
    await planner.getByLabel('Total baggage (lb)',{exact:true}).fill('50');
    await planner.getByLabel('Fuel to carry (US gal)',{exact:true}).fill('40');
    await planner.getByLabel('Estimate policy',{exact:true}).selectOption('published-reference');
    const posted=page.waitForResponse(response=>response.url().endsWith(api+'/records')&&response.request().method()==='POST');
    await planner.getByRole('button',{name:'Save load',exact:true}).click();
    assert.equal((await posted).status(),201);
    await expect(planner.getByText('Saved revision 1 · ready to assess')).toBeVisible();
    const searched=page.waitForResponse(response=>response.url().endsWith('/search'));
    await planner.getByRole('button',{name:'Find matching aircraft',exact:true}).click();
    const response=await searched;assert.equal(response.status(),200);const result=await response.json();
    assert.equal(result.items.length,4);assert.ok(result.items.every(item=>item.status==='insufficient-data'));
    await expect(planner.getByRole('region',{name:'Aircraft candidates'}).getByRole('article')).toHaveCount(4);
    await inspect('incomplete-aircraft');
    const seen=new Set(result.items.map(item=>item.target.id));let current=result,pages=1;
    while(current.has_more){
      assert.ok(pages<4,'bounded expected catalog pages');
      const next=page.waitForResponse(response=>response.url().endsWith('/search'));
      await planner.getByRole('button',{name:'Next candidate page',exact:true}).click();
      const reply=await next;assert.equal(reply.status(),200);current=await reply.json();pages++;
      assert.ok(current.items.every(item=>item.status==='insufficient-data'));
      for(const item of current.items){assert.ok(!seen.has(item.target.id));seen.add(item.target.id)}
      await expect(planner.getByRole('region',{name:'Aircraft candidates'}).getByRole('article')).toHaveCount(current.items.length);
    }
    assert.equal(seen.size,11);assert.equal(pages,3);
    await expect(planner.getByRole('button',{name:'Next candidate page',exact:true})).toHaveCount(0);
    checks.push({viewport:tag,phase:'reverse-incomplete',elevenCandidatesAcrossThreePages:true,noFalseFit:true,occupantsIncludingCrew:4});
    assert.deepEqual(errors,[]);observations.push({viewport:tag,requests,errors});
    await context.close();
  }
  assert.deepEqual(unexpected,[]);
}catch(error){failure=error}
for(const [name,close] of [['browser',()=>browser?.close()],['HTTP',()=>server?new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())):undefined],['upstream',async()=>{if(child.exitCode===null){const ended=once(child,'exit');if(ready)await control('stop');else child.kill('SIGTERM');await timeout(ended,'upstream stop')}assert.equal(child.exitCode,0)}]]){
  try{await timeout(Promise.resolve().then(close),name+' cleanup',20000);cleanup.push({name,normal:true})}catch(error){failure ||= error;cleanup.push({name,normal:false,error:String(error)})}
}
if(child.exitCode===null){child.kill('SIGKILL');failure ||= new Error('Forced upstream termination')}
if(!failure && lifecycle.some(event=>event.phase==='server.kill'||event.status==='recovered'))failure=new Error('Recovered or forced browser shutdown is not normal completion');
if(!failure){try{const end=JSON.parse(await readFile(join(directory,'terminal.json'),'utf8'));assert.equal(end.forbidden_effects,0);assert.equal(end.models_initialized,false);assert.equal(end.worker_started,false);assert.equal(end.discovery_worker_steps,0);assert.equal(end.discovery_queries,0)}catch(error){failure=error}}
await writeFile(join(owner,'browser-result.json'),JSON.stringify({passed:!failure,checks,observations,substitutions,unexpected,cleanup,lifecycle,error:failure?String(failure):null},null,2)+'\n');await writeFile(join(owner,'upstream-stderr.log'),stderr);
if(failure)throw failure;
console.log(JSON.stringify({passed:true,checks:checks.length,viewports:2,normalShutdown:true}));
