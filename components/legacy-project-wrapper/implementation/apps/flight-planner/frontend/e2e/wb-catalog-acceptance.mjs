/** Built maintained Planner + actual owned W&B Store; no normal app factory. */
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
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
let ready,server,browser,failure,flightDocuments,flightType;const checks=[],observations=[],unexpected=[],lifecycle=[],substitutions=[];let phase='startup';
const timeout=(promise,label,ms=15000)=>Promise.race([promise,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(new Error(label+' timed out')),ms);timer.unref()})]);
async function control(action,seconds){const r=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action,...(seconds===undefined?{}:{seconds})}),signal:AbortSignal.timeout(5000)});assert.equal(r.status,200);await r.arrayBuffer()}
const api='/api/aircraft-library/weight-balance';
async function request(path,method='GET',data){const r=await fetch(ready.origin+api+path,{method,headers:{authorization:'Bearer '+ready.token,'content-type':'application/json'},...(data===undefined?{}:{body:JSON.stringify(data)}),signal:AbortSignal.timeout(10000)});const body=await r.json();assert.ok(r.ok,JSON.stringify(body));return body}
const cleanup=[];
try {
  const lines=createInterface({input:child.stdout});
  ready=JSON.parse(await timeout(Promise.race([once(lines,'line').then(([line])=>line),once(child,'exit').then(([code])=>{throw new Error('Fixture startup failed '+code+': '+stderr)})]),'fixture readiness'));
  assert.match(ready.origin,/^http:\/\/127\.0\.0\.1:\d+$/);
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
  for(const [tag,width,height] of [['desktop',1280,900],['mobile',320,800]]) {
    await control('advance',61);
    const context=await browser.newContext({viewport:{width,height}});const page=await context.newPage();
    let allowedStatus=null;const errors=[];const requests=[];const refusalResponses=[];
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());if(url.origin===origin)return route.continue();
      if(route.request().resourceType()==='script'&&['https://meta-app.jordanhubbard.net/feedback-widget.js','https://meta-app.jordanhubbard.net/aviation-data.js'].includes(url.href)){
        substitutions.push({phase,url:url.href,kind:'inert-global-script'});
        return route.fulfill({status:200,contentType:'text/javascript',body:'/* Owned W&B fixture: unrelated global script intentionally inert. */'});
      }
      unexpected.push({phase,url:url.href});return route.abort('blockedbyclient');
    });
    page.on('pageerror',error=>errors.push({phase,kind:'pageerror',message:String(error)}));
    page.on('requestfailed',request=>errors.push({phase,kind:'requestfailed',url:request.url(),message:request.failure()?.errorText}));
    page.on('console',message=>{if(message.type()==='error')errors.push({phase,kind:'console',message:message.text()})});
    page.on('request',request=>requests.push({phase,url:request.url(),method:request.method()}));
    page.on('response',response=>{if(response.status()>=400){const observation={phase,url:response.url(),status:response.status()};if(allowedStatus===response.status())refusalResponses.push(observation);else errors.push({...observation,kind:'http'})}});
    const editor=page.locator('.wb-editor .wb-form-body');
    const field=path=>editor.locator(`[data-wb-path="${path}"]`).first();
    const fill=async(path,value)=>{const element=field(path).locator('input,textarea').first();await element.fill(String(value))};
    const choose=async(path,value)=>{await field(path).locator('select').first().selectOption(value)};
    const reference=async(path,row,query)=>{
      const root=field(path);await root.locator('input').fill(query);
      await root.locator('input').press('Enter');await expect(root.locator('option[value="'+row.id+'"]')).toHaveCount(1);
      await root.locator('select').selectOption(row.id);
    };
    async function collection(kind){await page.getByLabel('Record collection').selectOption(kind);await expect(page.getByLabel('Record collection')).toBeEnabled();await expect(editor).toBeVisible()}
    async function save(method='POST'){
      const response=page.waitForResponse(r=>r.url().startsWith(origin+api+'/records')&&r.request().method()===method);
      await page.getByRole('button',{name:'Save record',exact:true}).click();const result=await response;assert.ok(result.ok(),await result.text());
      const body=await result.json();await expect(page.getByText('Saved.',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Save record',exact:true})).toBeEnabled();return body;
    }
    async function inspect(name){
      await expect(page.locator('main')).toBeVisible();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false,'document overflow '+name+' '+width);
      const text=await page.locator('main').innerText();assert.ok(!/\b(?:NaN|Infinity)\b/.test(text));
      await page.screenshot({path:join(owner,tag+'-'+name+'.png'),fullPage:true});
      await writeFile(join(owner,tag+'-'+name+'.aria.txt'),await page.locator('body').ariaSnapshot());
    }
    phase=tag+'-connection';await page.goto(origin+'/weight-balance');
    await expect(page.getByRole('heading',{name:'Weight & balance',exact:true})).toBeVisible();
    await expect(page.getByRole('tab',{name:'Weight & balance',exact:true})).toHaveAttribute('aria-selected','true');
    await inspect('disconnected');
    assert.equal(requests.filter(r=>r.url.includes(api)).length,0);
    await page.getByLabel('Library access key').fill(ready.token);await page.getByRole('button',{name:'Connect',exact:true}).click();
    await expect(page.getByText('Connected to your private aircraft library.')).toBeVisible();await page.getByRole('button',{name:'Manage W&B data',exact:true}).click();await expect(page.getByLabel('Record collection')).toBeEnabled();await inspect('connected');
    const stored={};
    for(const kind of ['type','source','configuration','tail','empty_record','observation','estimate','mission']) {
      phase=tag+'-CRUD-'+kind;await collection(kind);
      const label='Owned '+kind+' '+tag;
      if(kind==='type'){await fill('icao',tag==='desktop'?'U8A':'U8B');await fill('name',label);await fill('fuel_burn_gph',9)}
      if(kind==='source'){await fill('title',label);await choose('source_kind','manual-entry')}
      if(kind==='configuration'){
        await reference('type_id',stored.type,'Owned type '+tag);await fill('name',label);await fill('seat_count',2);await fill('minimum_crew',1);await fill('datum_id','owned-datum');await choose('empty_weight_convention','basic-empty-includes-unusable');await fill('fuel_burn_gph',10);
        await field('stations').getByRole('button',{name:'Add stations',exact:true}).click();await fill('stations.0.station_id','front');await fill('stations.0.name','Owned front seats');await choose('stations.0.kind','occupant');await fill('stations.0.arm_in',-2);
        await field('envelope').getByRole('button',{name:'Add cg envelope rows',exact:true}).click();await fill('envelope.0.weight_lb',1000);await fill('envelope.0.forward_in',-10);await fill('envelope.0.aft_in',20);
        await field('envelope').getByRole('button',{name:'Add cg envelope rows',exact:true}).click();await fill('envelope.1.weight_lb',2500);await fill('envelope.1.forward_in',-5);await fill('envelope.1.aft_in',25);
        await fill('weight_limits.takeoff_lb',2500);await fill('weight_limits.landing_lb',2400);
        const limits=field('weight_limits.not_applicable');await limits.locator('select').selectOption('zero_fuel_lb');await limits.getByRole('button',{name:'Add entry',exact:true}).click();await fill('weight_limits.not_applicable.zero_fuel_lb','Not applicable to this owned fixture');
        await field('fuel_tanks').getByRole('button',{name:'Add fuel tanks',exact:true}).click();await fill('fuel_tanks.0.tank_id','main');await fill('fuel_tanks.0.name','Owned main tank');await fill('fuel_tanks.0.usable_capacity_gal',40);await fill('fuel_tanks.0.density_lb_per_gal',6);await fill('fuel_tanks.0.arm_in',0);
      }
      if(['tail','empty_record','observation','estimate'].includes(kind))await reference('configuration_id',stored.configuration,'Owned configuration '+tag);
      if(kind==='tail'){await fill('registration','OWN-'+(tag==='desktop'?'801':'802'));await fill('name',label);await fill('fuel_burn_gph',11);await choose('fuel_burn_phase','cruise')}
      if(kind==='empty_record'){
        await reference('tail_id',stored.tail,'OWN-'+(tag==='desktop'?'801':'802'));await fill('empty_weight_lb',1000);
        await field('empty_position').getByRole('button',{name:'Add empty aircraft position',exact:true}).click();await fill('empty_position.arm_in',-2);
        const position=field('empty_position');await position.locator('select').first().selectOption('1');await fill('empty_position.moment_lb_in',-2000);await position.locator('select').first().selectOption('0');assert.equal(await field('empty_position.arm_in').locator('input').inputValue(),'-2');
        await fill('datum_id','owned-datum');await choose('empty_weight_convention','basic-empty-includes-unusable');await fill('measured_on','2026-01-01');
      }
      if(kind==='observation'){await reference('source_id',stored.source,'Owned source '+tag);await fill('independent_sample_id','Owned sample '+tag);await fill('fuel_burn_gph',12)}
      if(kind==='estimate'){await fill('name',label);await choose('basis','manual-assumption');await fill('fuel_burn_gph',13)}
      if(kind==='mission'){
        await fill('name',label);await fill('occupants',3);await fill('baggage_weight_lb',35);await fill('fuel_gallons',20);await fill('fuel_burn_gph',14);
        const baggage=field('baggage_station_weights_lb');
        await baggage.getByRole('textbox',{name:'New Baggage station weights (lb) key',exact:true}).fill('bags');
        await baggage.getByRole('button',{name:'Add entry',exact:true}).click();
        await fill('baggage_station_weights_lb.bags',35);
        await fill('planned_burn_gallons',10);await fill('takeoff_progress',0);
        for(const [index,gallons] of [20,10].entries()){
          await field('fuel_states').getByRole('button',{name:'Add fuel loading states',exact:true}).click();
          await fill('fuel_states.'+index+'.progress',index);
          const map=field('fuel_states.'+index+'.tank_gallons');
          await map.getByRole('textbox',{name:'New Usable fuel by tank (US gal) key',exact:true}).fill('main');
          await map.getByRole('button',{name:'Add entry',exact:true}).click();
          await fill('fuel_states.'+index+'.tank_gallons.main',gallons);
        }
      }
      let row=await save();assert.equal(row.kind,kind);assert.equal(row.revision,1);
      if(['tail','empty_record','observation','estimate'].includes(kind))assert.equal(row.data.configuration_revision,stored.configuration.revision);
      const editPath=['empty_record','observation'].includes(kind)?'notes':kind==='source'?'title':'name';
      await fill(editPath,label+' edited');if(kind==='type')await fill('fuel_burn_gph','');row=await save('PUT');if(kind==='type')assert.equal(row.data.fuel_burn_gph,null);assert.equal(row.revision,2);assert.equal(row.data[editPath],label+' edited');stored[kind]=row;
      if(kind==='configuration'){assert.equal(row.data.stations[0].arm_in,-2);assert.equal(row.data.fuel_tanks[0].arm_in,0);await inspect('configuration')}
      if(kind==='mission'){assert.equal(row.data.baggage_station_weights_lb.bags,35);assert.deepEqual(row.data.fuel_states,[{progress:0,tank_gallons:{main:20}},{progress:1,tank_gallons:{main:10}}]);assert.equal(row.data.takeoff_progress,0);assert.equal(row.data.occupants,3);assert.equal(row.data.assumed_occupant_weight_lb,180);assert.equal(row.data.fuel_gallons,20);await inspect('mission')}
      checks.push({viewport:tag,kind,create:true,read:true,update:true,revision:row.revision});
    }
    phase=tag+'-mission-fuel';
    const fuelPanel=page.getByRole('region',{name:'Mission fuel preview'});
    async function previewFuel(){
      const beforeWrites=requests.filter(r=>r.method==='POST'||r.method==='PUT'||r.method==='DELETE').length;
      const response=page.waitForResponse(r=>r.url().includes('/missions/')&&r.url().includes('/fuel?')&&r.request().method()==='GET');
      await fuelPanel.getByRole('button',{name:'Preview fuel',exact:true}).click();const actual=await response;assert.equal(actual.status(),200);
      const body=await actual.json();assert.equal(body.planning_only,true);
      assert.equal(requests.filter(r=>r.method==='POST'||r.method==='PUT'||r.method==='DELETE').length,beforeWrites,'preview must not save');return body;
    }
    const explicit=await previewFuel();assert.equal(explicit.status,'calculated');assert.equal(explicit.fuel.rampGallons,20);assert.equal(explicit.fuel.landingGallons,10);
    await expect(fuelPanel.getByRole('heading',{name:'Fuel calculated',exact:true})).toBeVisible();await inspect('mission-fuel-explicit');
    await page.getByRole('button',{name:'New mission',exact:true}).click();await fill('name','Owned fuel preview '+tag);await fill('occupants',2);
    await reference('tail_id',stored.tail,'OWN-'+(tag==='desktop'?'801':'802'));await choose('fuel_input_mode','duration');await fill('fuel_gallons','');
    await fill('duration_hours',2);await choose('fuel_burn_phase','cruise');await fill('taxi_fuel_gallons',1);await fill('climb_fuel_gallons',2);await fill('reserve_minutes',45);
    stored.fuel_preview=await save();
    await page.getByLabel('Cruise rate source',{exact:true}).selectOption(stored.tail.id);
    const incomplete=await previewFuel();assert.equal(incomplete.status,'insufficient-data');assert.equal(incomplete.fuel,null);assert.equal(incomplete.selected_rate.id,stored.tail.id);
    await expect(fuelPanel.getByText('Choose an explicit reserve GPH policy for the entered reserve time.')).toBeVisible();await inspect('mission-fuel-missing');
    await choose('reserve_rate_mode','explicit');await fill('reserve_fuel_burn_gph',8);await expect(fuelPanel.getByRole('button',{name:'Preview fuel',exact:true})).toBeDisabled();
    stored.fuel_preview=await save('PUT');await page.getByLabel('Cruise rate source',{exact:true}).selectOption(stored.tail.id);
    const fromTail=await previewFuel();assert.equal(fromTail.status,'calculated');assert.equal(fromTail.fuel.rampGallons,31);assert.equal(fromTail.fuel.takeoffGallons,30);assert.equal(fromTail.fuel.landingGallons,6);
    assert.equal(fromTail.catalog_revision,stored.fuel_preview.catalog_revision);assert.equal(fromTail.selected_rate.origin,'selected-catalog');assert.equal(fromTail.selected_rate.label,tag==='desktop'?'OWN-801':'OWN-802');
    await expect(fuelPanel.getByRole('heading',{name:'Fuel calculated',exact:true})).toBeVisible();await inspect('mission-fuel-tail');
    await fill('fuel_burn_gph',10);stored.fuel_preview=await save('PUT');
    const override=await previewFuel();assert.equal(override.status,'calculated');assert.equal(override.selected_rate.origin,'mission-override');assert.equal(override.fuel.rampGallons,29);assert.equal(override.fuel.takeoffGallons,28);assert.equal(override.fuel.landingGallons,6);
    await expect(fuelPanel.getByRole('heading',{name:'Fuel calculated',exact:true})).toBeVisible();await inspect('mission-fuel-override');
    phase=tag+'-mission-fuel-stale';
    const savedName=await field('name').locator('input').inputValue();
    stored.fuel_preview=await request('/records/'+stored.fuel_preview.id,'PUT',{kind:'mission',data:{...stored.fuel_preview.data,name:'Owned newer fuel preview '+tag},expected_revision:stored.fuel_preview.revision});
    const beforeFuelReads=requests.filter(r=>r.url.includes('/missions/')&&r.url.includes('/fuel?')).length;
    allowedStatus=409;const staleFuel=page.waitForResponse(r=>r.url().includes('/missions/')&&r.status()===409);
    await fuelPanel.getByRole('button',{name:'Preview fuel',exact:true}).click();await staleFuel;await expect(fuelPanel.getByRole('alert')).toBeVisible();
    assert.equal(await field('name').locator('input').inputValue(),savedName);assert.equal(requests.filter(r=>r.url.includes('/missions/')&&r.url.includes('/fuel?')).length,beforeFuelReads+1,'no stale preview retry');
    await inspect('mission-fuel-stale');allowedStatus=null;
    await page.getByRole('button',{name:'Read stored version',exact:true}).click();await expect(page.getByText('Stored revision 4 is available. Your draft is still shown.')).toBeVisible();
    assert.equal(await field('name').locator('input').inputValue(),savedName);
    await page.getByRole('button',{name:'Use stored version',exact:true}).click();assert.equal(await field('name').locator('input').inputValue(),'Owned newer fuel preview '+tag);
    checks.push({viewport:tag,phase:'mission-fuel',explicit:true,unknownLanding:true,missingReserve:true,tailRate:true,override:true,noHiddenSave:true,staleRead:true,noSilentRetry:true});
    phase=tag+'-review-reference';await collection('type');await fill('icao',tag==='desktop'?'R9A':'R9B');await fill('name','Owned review target '+tag);
    await field('source_ids').getByRole('button',{name:'Add supporting sources',exact:true}).click();await reference('source_ids.0',stored.source,'Owned source '+tag);
    stored.review_target=await save();
    const reviewPanel=page.getByRole('region',{name:'Saved values review'});
    const reviewButton=reviewPanel.getByRole('button',{name:'Record review of saved values',exact:true});
    await expect(reviewButton).toBeDisabled();await reviewPanel.getByLabel('Reviewer name',{exact:true}).fill('Owned synthetic browser reviewer');await reviewPanel.getByLabel('Review note',{exact:true}).fill('Synthetic fixture values only');
    await reviewPanel.getByRole('checkbox').check();await expect(reviewButton).toBeEnabled();
    stored.source=await request('/records/'+stored.source.id,'PUT',{kind:'source',expected_revision:stored.source.revision,data:{...stored.source.data,notes:'Owned changed reference '+tag}});
    allowedStatus=409;const reviewConflict=page.waitForResponse(r=>r.url().endsWith('/review')&&r.status()===409);
    await reviewButton.click();await reviewConflict;await expect(reviewPanel.getByRole('alert')).toBeVisible();assert.equal(await field('name').locator('input').inputValue(),'Owned review target '+tag);
    await inspect('review-reference-conflict');allowedStatus=null;
    await page.getByRole('button',{name:'Read stored version',exact:true}).click();await expect(page.getByText('Stored revision 1 is available. Your draft is still shown.')).toBeVisible();await page.getByRole('button',{name:'Use stored version',exact:true}).click();
    await expect(field('source_ids.0').locator('select option:checked')).toHaveText('Owned source '+tag+' edited · revision 3');
    await expect(reviewPanel.getByRole('checkbox')).not.toBeChecked();await reviewPanel.getByRole('checkbox').check();
    let reviewedResponse=page.waitForResponse(r=>r.url().endsWith('/review')&&r.request().method()==='POST');await reviewButton.click();let reviewed=await reviewedResponse;assert.equal(reviewed.status(),200);stored.review_target=await reviewed.json();assert.equal(stored.review_target.review_status,'current');assert.equal(stored.review_target.revision,2);
    await expect(reviewPanel.getByText('Review matches these saved values and direct reference values.')).toBeVisible();
    await reviewPanel.getByRole('button',{name:'Load review history',exact:true}).click();await expect(reviewPanel.locator('.wb-review-history li')).toHaveCount(1);await inspect('review-current');
    await fill('name','Owned changed reviewed values '+tag);stored.review_target=await save('PUT');assert.equal(stored.review_target.review_status,'stale');await expect(reviewPanel.getByText('Review is stale: saved values or their direct references changed.')).toBeVisible();await inspect('review-stale');
    await reviewPanel.getByRole('checkbox').check();await control('unconfirm-next-write');allowedStatus=503;
    const beforeReviewWrites=requests.filter(r=>r.url.endsWith('/review')&&r.method==='POST').length;
    reviewedResponse=page.waitForResponse(r=>r.url().endsWith('/review')&&r.status()===503);await reviewButton.click();reviewed=await reviewedResponse;assert.equal(reviewed.status(),503);await expect(page.getByText('Change unconfirmed',{exact:true})).toBeVisible();await expect(reviewButton).toBeDisabled();
    assert.equal(requests.filter(r=>r.url.endsWith('/review')&&r.method==='POST').length,beforeReviewWrites+1,'no implicit review retry');
    await inspect('review-uncertain');allowedStatus=null;
    await page.getByRole('button',{name:'Read stored version',exact:true}).click();await expect(page.getByText('Stored revision 4 is available. Your draft is still shown.')).toBeVisible();await page.getByRole('button',{name:'Use stored version',exact:true}).click();
    stored.review_target=await request('/records/'+stored.review_target.id);assert.equal(stored.review_target.review_status,'current');assert.equal(stored.review_target.revision,4);
    await reviewPanel.getByRole('button',{name:'Refresh review history',exact:true}).click();await expect(reviewPanel.locator('.wb-review-history li')).toHaveCount(2);await expect(reviewPanel.getByRole('checkbox')).not.toBeChecked();
    checks.push({viewport:tag,phase:'bound-reviews',referenceConflict:true,issued:true,staleEdit:true,uncertainCommit:true,noImplicitRetry:true});
    phase=tag+'-conflict';await collection('mission');await page.getByRole('button',{name:/Owned mission.*edited.*revision 2/}).click();await expect(page.getByRole('heading',{name:'Edit mission'})).toBeVisible();
    await fill('name','Owned local conflict '+tag);
    stored.mission=await request('/records/'+stored.mission.id,'PUT',{kind:'mission',data:{...stored.mission.data,name:'Owned other editor '+tag},expected_revision:2});
    allowedStatus=409;const conflict=page.waitForResponse(r=>r.status()===409&&r.request().method()==='PUT');await page.getByRole('button',{name:'Save record',exact:true}).click();await conflict;
    await expect(page.getByText('Record not saved',{exact:true})).toBeVisible();assert.equal(await field('name').locator('input').inputValue(),'Owned local conflict '+tag);
    await page.getByRole('button',{name:'Read stored version'}).click();await expect(page.getByText(/Stored revision 3 is available/)).toBeVisible();assert.equal(await field('name').locator('input').inputValue(),'Owned local conflict '+tag);
    await inspect('conflict');await page.getByRole('button',{name:'Keep draft with this revision'}).click();allowedStatus=null;stored.mission=await save('PUT');assert.equal(stored.mission.revision,4);
    phase=tag+'-uncertain';await page.getByRole('button',{name:'New mission',exact:true}).click();await fill('name','Owned uncertain '+tag);await fill('occupants',1);await control('unconfirm-next-write');
    allowedStatus=503;const uncertain=page.waitForResponse(r=>r.status()===503&&r.request().method()==='POST');await page.getByRole('button',{name:'Save record',exact:true}).click();await uncertain;
    await expect(page.getByText('Change unconfirmed',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Save after reviewing catalog'})).toBeDisabled();
    await page.getByRole('button',{name:'Refresh catalog before retry'}).click();await expect(page.getByRole('button',{name:/Owned uncertain.*revision 1/})).toBeVisible();
    await page.getByRole('button',{name:/Owned uncertain.*revision 1/}).click();await expect(page.getByRole('heading',{name:'Edit mission'})).toBeVisible();
    const uncertainRows=await request('/records?kind=mission&q='+encodeURIComponent('Owned uncertain '+tag));assert.equal(uncertainRows.items.length,1);stored.uncertain=uncertainRows.items[0];
    allowedStatus=null;
    for(const kind of ['uncertain','review_target','fuel_preview','mission','estimate','observation','empty_record','tail','configuration','source','type']){
      phase=tag+'-delete-'+kind;const row=stored[kind];await collection(row.kind);
      const actual=await request('/records/'+row.id);assert.equal(actual.id,row.id);
      const button=page.locator('[data-wb-record-id="'+row.id+'"]');
      await button.first().click();await expect(page.getByRole('button',{name:'Delete record',exact:true})).toBeEnabled();
      await page.getByRole('button',{name:'Delete record',exact:true}).click();await expect(page.getByRole('alertdialog')).toBeVisible();
      const deleted=page.waitForResponse(r=>r.url().includes(row.id)&&r.request().method()==='DELETE');await page.getByRole('button',{name:'Confirm delete',exact:true}).click();assert.equal((await deleted).status(),200);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      if(kind==='review_target'){
        const retained=page.getByRole('region',{name:'Saved values review'});await expect(retained.getByRole('heading',{name:'Retained review history'})).toBeVisible();
        await retained.getByRole('button',{name:/^(Load|Refresh) review history$/}).click();await expect(retained.getByText(/The record has been deleted; its receipts are retained/)).toBeVisible();await expect(retained.locator('.wb-review-history li')).toHaveCount(2);await inspect('review-deleted-history');
      }
      checks.push({viewport:tag,kind:row.kind,delete:true});
    }
    await inspect('after-crud');
    phase=tag+'-saved-calculator';await control('advance',61);
    const calcType=await request('/records','POST',{kind:'type',data:{icao:tag==='desktop'?'V8A':'V8B',name:'Owned calculator '+tag}});
    let calcConfig=await request('/records','POST',{kind:'configuration',data:{
      type_id:calcType.id,name:'Owned calculator configuration '+tag,state:'entered',
      seat_count:2,minimum_crew:1,datum_id:'owned-view',empty_weight_convention:'basic-empty-includes-unusable',
      stations:[{station_id:'front',name:'Front',kind:'occupant',arm_in:0,maximum_weight_lb:500},{station_id:'bags',name:'Bags',kind:'baggage',arm_in:30,maximum_weight_lb:100}],
      seats:[{seat_id:'pilot',station_id:'front',role:'pilot'},{seat_id:'pax',station_id:'front'}],required_crew_seat_ids:['pilot'],
      envelope:[{weight_lb:1000,forward_in:0,aft_in:30},{weight_lb:3000,forward_in:0,aft_in:30}],
      weight_limits:{ramp_lb:3000,takeoff_lb:3000,landing_lb:3000,not_applicable:{zero_fuel_lb:'Not applicable to this synthetic fixture'}},
      fuel_type:'avgas',fuel_quantity_basis:'usable',fuel_tanks:[{tank_id:'main',name:'Main',usable_capacity_gal:40,density_lb_per_gal:6,arm_in:20}]
    }});
    async function reviewOwned(row){
      return await request('/records/'+row.id+'/review','POST',{expected_revision:row.revision,expected_subject_sha256:row.review_candidate.subject_sha256,
        expected_references:row.review_candidate.references,reviewer:'Owned synthetic planner qualification',method:'operator-entry',
        note:'Synthetic values only; no operational approval',attest_values_reviewed:true});
    }
    calcConfig=await reviewOwned(calcConfig);
    let calcTail=await request('/records','POST',{kind:'tail',data:{registration:tag==='desktop'?'OWN-V81':'OWN-V82',configuration_id:calcConfig.id,configuration_revision:calcConfig.revision,state:'entered',fuel_burn_gph:10,fuel_burn_phase:'cruise',fuel_burn_conditions:'Owned synthetic cruise'}});
    const calcEmpty=await request('/records','POST',{kind:'empty_record',data:{tail_id:calcTail.id,configuration_id:calcConfig.id,configuration_revision:calcConfig.revision,empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:10},datum_id:'owned-view',empty_weight_convention:'basic-empty-includes-unusable',state:'entered'}});
    calcTail=await request('/records/'+calcTail.id,'PUT',{kind:'tail',expected_revision:calcTail.revision,data:{...calcTail.data,current_empty_record_id:calcEmpty.id}});
    let calcMission=await request('/records','POST',{kind:'mission',data:{name:'Owned view mission '+tag,tail_id:calcTail.id,occupants:2,baggage_weight_lb:20,fuel_gallons:20,taxi_fuel_gallons:2,planned_burn_gallons:10}});
    await collection('mission');await page.locator('[data-wb-record-id="'+calcMission.id+'"]').click();
    const calculator=page.getByRole('region',{name:'Saved load calculator'});
    await expect(calculator.getByRole('button',{name:'Calculate saved context'})).toBeEnabled();
    const readBefore=requests.filter(r=>r.url.endsWith('/calculate')).length;
    let calculated=page.waitForResponse(r=>r.url().endsWith('/calculate'));
    await calculator.getByRole('button',{name:'Calculate saved context'}).click();
    let calculation=await calculated;assert.equal(calculation.status(),200);const numeric=await calculation.json();assert.equal(numeric.status,'within-supplied-limits');
    await expect(calculator.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();
    await expect(calculator.getByRole('img',{name:/Weight and center of gravity/})).toBeVisible();
    await expect(calculator.getByRole('table')).toContainText('Takeoff');
    assert.equal(await calculator.getByRole('table').locator('tbody td').first().evaluate(el=>getComputedStyle(el).whiteSpace),'nowrap');
    if(tag==='mobile'){
      assert.equal(await calculator.getByRole('region',{name:'Phase loading table'}).evaluate(el=>el.scrollWidth>el.clientWidth),true,'table must scroll without splitting numbers');
      assert.equal(await calculator.getByRole('region',{name:'Scrollable CG plot'}).evaluate(el=>el.scrollWidth>el.clientWidth),true,'plot must retain readable content width');
    }
    await expect(calculator.getByText('Source and flight qualification have not been completed. This result is not flight approval.')).toBeVisible();
    assert.equal((await request('/records/'+calcMission.id)).revision,calcMission.revision);
    await inspect('calculator-actual-path');
    await fill('baggage_weight_lb',21);await expect(calculator.getByRole('button',{name:'Calculate saved context'})).toBeDisabled();
    await expect(calculator.getByRole('region',{name:'Weight and balance result'})).toHaveCount(0);
    await page.getByRole('button',{name:'Reset draft',exact:true}).click();
    await expect(calculator.getByRole('button',{name:'Calculate saved context'})).toBeEnabled();
    await page.getByLabel('Fuel assessment',{exact:true}).selectOption('static-carried');
    await calculator.getByRole('button',{name:'Calculate saved context'}).click();
    await expect(calculator.getByRole('heading',{name:'More aircraft or load data needed'})).toBeVisible();
    await expect(calculator.getByText(/static carried requires unplaced explicit gallons zero taxi and no declared burn/)).toBeVisible();
    assert.equal((await request('/records/'+calcMission.id)).revision,calcMission.revision);
    await fill('taxi_fuel_gallons',0);await fill('planned_burn_gallons','');calcMission=await save('PUT');
    await page.getByLabel('Fuel assessment',{exact:true}).selectOption('static-carried');
    await calculator.getByRole('button',{name:'Calculate saved context'}).click();
    await expect(calculator.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();
    await expect(calculator.getByText('Static assessment assumes no taxi or trip burn; it does not calculate range or endurance.')).toBeVisible();
    await inspect('calculator-static-load');
    await control('unavailable-next-calculation');allowedStatus=503;calculated=page.waitForResponse(r=>r.url().endsWith('/calculate')&&r.status()===503);
    await calculator.getByRole('button',{name:'Calculate saved context'}).click();await calculated;
    await expect(calculator.getByRole('alert')).toBeVisible();await expect(calculator.getByRole('region',{name:'Weight and balance result'})).toHaveCount(0);
    assert.equal(requests.filter(r=>r.url.endsWith('/calculate')).length,readBefore+4,'no failed calculation retry');
    assert.equal(await field('baggage_weight_lb').locator('input').inputValue(),'20');
    await inspect('calculator-unavailable');allowedStatus=null;
    let searched=page.waitForResponse(r=>r.url().endsWith('/search'));
    await calculator.getByRole('button',{name:'Find matching aircraft'}).click();
    const matching=await searched;assert.equal(matching.status(),200);const searchPage=await matching.json();
    await expect(calculator.getByRole('region',{name:'Matching aircraft'})).toBeVisible();
    await calculator.getByRole('region',{name:'Matching aircraft'}).getByRole('button',{name:/OWN-V8/}).click();
    await expect(calculator.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();
    await expect(calculator.getByText('Inspect proposed allocation — not saved')).toBeVisible();
    assert.equal(searchPage.coverage.ranking_scope,'returned-page');
    assert.equal((await request('/records/'+calcMission.id)).revision,calcMission.revision);
    await inspect('calculator-reverse-page');

    phase=tag+'-planning-workspace';await control('advance',61);
    await page.getByRole('button',{name:'Plan a load',exact:true}).click();
    const planner=page.getByRole('region',{name:'Aircraft load planner'});
    await expect(planner.getByRole('heading',{name:'What would you like to carry?'})).toBeVisible();
    await planner.getByLabel('Load name',{exact:true}).fill('Owned workspace load '+tag);
    await planner.getByLabel('Total occupants — pilot and crew included',{exact:true}).fill('2');
    await planner.getByLabel('Total baggage (lb)',{exact:true}).fill('20');
    await planner.getByLabel('Fuel to carry (US gal)',{exact:true}).fill('20');
    await inspect('planner-enter-load');
    await page.getByRole('button',{name:'Manage W&B data',exact:true}).click();
    await page.getByRole('button',{name:'Plan a load',exact:true}).click();
    assert.equal(await planner.getByLabel('Fuel to carry (US gal)',{exact:true}).inputValue(),'20','planning draft survives manager navigation');
    let saveReply=page.waitForResponse(r=>r.url().endsWith(api+'/records')&&r.request().method()==='POST');
    await planner.getByRole('button',{name:'Save load',exact:true}).click();
    let workspaceMission=await (await saveReply).json();
    assert.equal(workspaceMission.kind,'mission');assert.equal(workspaceMission.data.tail_id,null);assert.equal(workspaceMission.data.occupants,2);
    await expect(planner.getByText('Saved revision 1 · ready to assess')).toBeVisible();
    searched=page.waitForResponse(r=>r.url().endsWith('/search'));await planner.getByRole('button',{name:'Find matching aircraft',exact:true}).click();
    const workspacePage=await (await searched).json();assert.equal(workspacePage.planning_only,true);
    const candidates=planner.getByRole('region',{name:'Aircraft candidates'});
    await expect(candidates.getByText('insufficient data',{exact:true})).toBeVisible();
    await candidates.getByRole('article').filter({hasText:tag==='desktop'?'OWN-V81':'OWN-V82'}).getByRole('button',{name:'Inspect loading'}).click();
    await expect(planner.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();
    assert.equal((await request('/records/'+workspaceMission.id)).revision,workspaceMission.revision);
    await inspect('planner-mission-matches');
    await planner.getByRole('button',{name:/^Type /}).click();
    await planner.getByLabel('ICAO type or aircraft name',{exact:true}).fill(tag==='desktop'?'V8A':'V8B');
    await planner.getByRole('button',{name:'Find aircraft',exact:true}).click();
    await planner.getByRole('button',{name:new RegExp('Owned calculator '+tag+'.*Configuration-specific estimates')}).click();
    searched=page.waitForResponse(r=>r.url().endsWith('/search'));await planner.getByRole('button',{name:'Find matching aircraft',exact:true}).click();
    let typePage=await (await searched).json();assert.equal(typePage.items.length,1);assert.equal(typePage.items[0].target.kind,'configuration');assert.equal(typePage.items[0].status,'insufficient-data');
    const plannerReference=await reviewOwned(await request('/records','POST',{kind:'estimate',data:{name:'Owned manual planner reference '+tag,configuration_id:calcConfig.id,configuration_revision:calcConfig.revision,
      basis:'manual-assumption',datum_id:'owned-view',empty_weight_convention:'basic-empty-includes-unusable',empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:10}}}));
    await planner.getByLabel('Estimate policy',{exact:true}).selectOption('include-manual-assumptions');
    searched=page.waitForResponse(r=>r.url().endsWith('/search'));await planner.getByRole('button',{name:'Find matching aircraft',exact:true}).click();
    typePage=await (await searched).json();assert.equal(typePage.items[0].report.data_basis,'manual-assumption');assert.equal(typePage.items[0].report.estimate_basis.empirical_sample_count,0);
    await planner.getByRole('button',{name:'Inspect loading',exact:true}).click();
    await expect(planner.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();
    await expect(planner.getByText('Explicit reference, not an empirical sample mean. Flight use is ineligible.')).toBeVisible();
    await inspect('planner-type-estimate');
    await planner.getByRole('button',{name:/^Tail /}).click();
    await planner.getByLabel('Tail number or aircraft name',{exact:true}).fill(tag==='desktop'?'OWN-V81':'OWN-V82');
    await planner.getByRole('button',{name:'Find aircraft',exact:true}).click();
    await planner.getByRole('button',{name:/OWN-V8.*Specific aircraft values/}).click();
    calculated=page.waitForResponse(r=>r.url().endsWith('/calculate'));await planner.getByRole('button',{name:'Calculate aircraft loading'}).click();
    let targetReply=await (await calculated).json();assert.equal(targetReply.data_basis,'tail-record');assert.equal(targetReply.context_origin,'proposed-target');assert.equal(targetReply.aircraft.tail_id,calcTail.id);
    await expect(planner.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();await inspect('planner-tail-result');
    await planner.getByLabel('Fuel input',{exact:true}).selectOption('duration');await planner.getByLabel('Cruise duration (hours)',{exact:true}).fill('1');
    await expect(planner.getByRole('button',{name:'Calculate aircraft loading'})).toBeDisabled();
    saveReply=page.waitForResponse(r=>r.url().includes(workspaceMission.id)&&r.request().method()==='PUT');await planner.getByRole('button',{name:'Save load changes'}).click();workspaceMission=await (await saveReply).json();
    await expect(planner.getByText('Saved revision 2 · ready to assess')).toBeVisible();
    await planner.getByRole('checkbox',{name:'Use linked aircraft cruise GPH instead of a mission override'}).check();
    calculated=page.waitForResponse(r=>r.url().endsWith('/calculate'));await planner.getByRole('button',{name:'Calculate aircraft loading'}).click();
    targetReply=await (await calculated).json();assert.equal(targetReply.status,'within-supplied-limits');assert.equal(targetReply.fuel.selected_rate.id,calcTail.id);assert.equal(targetReply.fuel.fuel.rampGallons,10);
    await expect(planner.getByRole('heading',{name:'Within supplied limits'})).toBeVisible();await inspect('planner-duration-linked-gph');
    const missionAfter=await request('/records/'+workspaceMission.id);assert.equal(missionAfter.revision,workspaceMission.revision);assert.equal(missionAfter.data.tail_id,null);
    await request('/records/'+workspaceMission.id+'?expected_revision='+workspaceMission.revision,'DELETE');
    await request('/records/'+plannerReference.id+'?expected_revision='+plannerReference.revision,'DELETE');
    checks.push({viewport:tag,phase:'planning-workspace',neutralSavedLoad:true,missionMatching:true,typeUnknown:true,explicitManualReference:true,tailTarget:true,durationLinkedGph:true,draftRetainedAcrossManager:true,noAssessmentWrites:true});
    calcTail=await request('/records/'+calcTail.id,'PUT',{kind:'tail',expected_revision:calcTail.revision,data:{...calcTail.data,current_empty_record_id:null}});
    for(const row of [calcMission,calcEmpty,calcTail,calcConfig,calcType])await request('/records/'+row.id+'?expected_revision='+row.revision,'DELETE');
    checks.push({viewport:tag,phase:'saved-calculator',actualPath:true,staticLoad:true,reversePage:true,dirtyInvalidation:true,availabilityNoRetry:true,noMissionWrite:true,plotAndPhaseTable:true});

    phase=tag+'-source-discovery';await control('advance',61);await control('disable-discovery');
    let discoveryType=await request('/records','POST',{kind:'type',data:{icao:tag==='desktop'?'D8A':'D8B',name:'Owned source browser '+tag}});
    const discoveryCalls=()=>requests.filter(r=>r.url.includes('/weight-balance/discovery/'));
    const beforeDiscovery=discoveryCalls().length;
    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    const discoveryPanel=page.getByRole('region',{name:'Weight and balance source discovery'});
    await expect(discoveryPanel.getByRole('heading',{name:'Find source data'})).toBeVisible();
    assert.equal(discoveryCalls().length,beforeDiscovery,'opening discovery must not fetch');
    await discoveryPanel.getByLabel('Find source aircraft by ICAO or name',{exact:true}).fill(discoveryType.data.icao);
    assert.equal(discoveryCalls().length,beforeDiscovery,'typing must not discover');
    await discoveryPanel.getByRole('button',{name:'Find source aircraft',exact:true}).click();
    await discoveryPanel.getByRole('button',{name:new RegExp('Owned source browser '+tag+'.*Aircraft type')}).click();
    const previewDiscovery=async()=>{
      const reply=page.waitForResponse(r=>r.url().endsWith('/discovery/plan')&&r.request().method()==='POST');
      await discoveryPanel.getByRole('button',{name:'Preview source search',exact:true}).click();
      const response=await reply;assert.equal(response.status(),200);return await response.json();
    };
    const unavailablePlan=await previewDiscovery();assert.equal(unavailablePlan.provider.configured,false);
    await expect(discoveryPanel.getByRole('button',{name:'Queue this source search'})).toBeDisabled();await inspect('source-unconfigured');
    await discoveryPanel.getByLabel('Variant or model detail (optional)',{exact:true}).fill('Owned native variant');
    await expect(discoveryPanel.getByRole('region',{name:'Source search preview'})).toHaveCount(0);
    await discoveryPanel.getByLabel('Maximum originals to retain',{exact:true}).fill('2');await control('configure-discovery');
    let sourcePlan=await previewDiscovery();
    assert.equal(sourcePlan.input.maximum,2);assert.equal(sourcePlan.input.variant,'Owned native variant');assert.equal(sourcePlan.source_plan.queries.length,4);
    for(const query of sourcePlan.source_plan.queries)await expect(discoveryPanel.getByText(query,{exact:true})).toBeVisible();
    await inspect('source-preview');
    const queueDiscovery=async(status=202)=>{
      const reply=page.waitForResponse(r=>r.url().endsWith('/discovery/jobs')&&r.request().method()==='POST');
      await discoveryPanel.getByRole('button',{name:'Queue this source search',exact:true}).click();
      const response=await reply;assert.equal(response.status(),status);
      assert.deepEqual(response.request().postDataJSON(),{...sourcePlan.input,expected_plan_sha256:sourcePlan.plan_sha256});
      return await response.json();
    };
    const refreshDiscovery=async()=>{
      const reply=page.waitForResponse(r=>/\/discovery\/jobs\/job_/.test(r.url())&&r.request().method()==='GET');
      await discoveryPanel.getByRole('button',{name:'Refresh source job',exact:true}).click();
      const response=await reply;assert.equal(response.status(),200);return await response.json();
    };
    let sourceJob=await queueDiscovery();assert.equal(sourceJob.state,'queued');
    await expect(discoveryPanel.getByRole('heading',{name:'queued source search'})).toBeVisible();
    await expect(discoveryPanel.getByRole('button',{name:'Queue this source search'})).toBeDisabled();
    const queuedCalls=discoveryCalls().length;
    await page.getByRole('button',{name:'Plan a load',exact:true}).click();
    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    assert.equal(discoveryCalls().length,queuedCalls,'workspace switch must not poll');
    assert.equal(await discoveryPanel.getByLabel('Variant or model detail (optional)').inputValue(),'Owned native variant');
    await control('run-next-discovery-job');sourceJob=await refreshDiscovery();assert.equal(sourceJob.state,'completed');
    assert.equal(sourceJob.result.numeric_records_created,0);assert.equal(sourceJob.result.unique_originals,1);assert.equal(sourceJob.result.indexing.length,1);
    await expect(discoveryPanel.getByText(/Numeric W&B records created: 0/)).toBeVisible();
    await expect(discoveryPanel.getByText(sourceJob.result.indexing[0].document_id,{exact:true}).first()).toBeVisible();await inspect('source-completed');

    phase=tag+'-numeric-import';await control('advance',61);
    // Preserve an existing ordinary draft while preparing separate import drafts.
    await page.getByRole('button',{name:'Manage W&B data',exact:true}).click();await collection('configuration');
    await page.getByRole('button',{name:'New configuration',exact:true}).click();await fill('name','Keep existing configuration draft '+tag);
    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    const numericReads=()=>requests.filter(r=>r.url.endsWith('/sources/candidates')).length;
    const recordWrites=()=>requests.filter(r=>r.url.includes(api+'/records')&&['POST','PUT','DELETE'].includes(r.method)).length;
    const beforeNumericOpen=numericReads();
    await discoveryPanel.getByRole('button',{name:'Review numeric data',exact:true}).first().click();
    const numericPanel=page.getByRole('region',{name:'Numeric source review'});
    await expect(numericPanel.getByRole('heading',{name:'Numeric source review'})).toBeVisible();
    assert.equal(numericReads(),beforeNumericOpen,'opening source review must not preview');
    await control('unavailable-next-candidates');allowedStatus=503;
    let numericReply=page.waitForResponse(r=>r.url().endsWith('/sources/candidates'));
    await numericPanel.getByRole('button',{name:'Preview numeric quantities',exact:true}).click();
    assert.equal((await numericReply).status(),503);await expect(numericPanel.getByRole('alert')).toBeVisible();
    assert.equal(numericReads(),beforeNumericOpen+1,'unavailable numeric preview must not retry');allowedStatus=null;
    numericReply=page.waitForResponse(r=>r.url().endsWith('/sources/candidates'));
    await numericPanel.getByRole('button',{name:'Preview numeric quantities',exact:true}).click();
    const numericBaseline=await (await numericReply).json();assert.equal(numericBaseline.facts.length,5);assert.equal(numericBaseline.numeric_records_created,0);
    await expect(numericPanel.getByRole('heading',{name:'Quantity 1: 1,000 lb'})).toBeVisible();
    await expect(numericPanel.getByRole('heading',{name:'Quantity 2: -2 in'})).toBeVisible();
    await inspect('numeric-source-quantities');
    let writesBeforeDraft=recordWrites();
    await numericPanel.getByRole('button',{name:'Prepare source record draft',exact:true}).click();
    await expect(page.getByRole('heading',{name:'New source',exact:true})).toBeVisible();
    assert.equal(recordWrites(),writesBeforeDraft,'source draft preparation must not save');
    await fill('title','Owned imported source '+tag);
    const importedSource=await save();assert.equal(importedSource.data.state,'candidate');
    assert.equal(importedSource.data.document_id,sourceJob.result.indexing[0].document_id);
    assert.equal(importedSource.data.document_sha256,sourceJob.result.indexing[0].sha256);
    assert.equal(importedSource.data.extraction_method,'native-text');assert.equal(importedSource.data.page,1);
    async function reviewImport(row){
      const panel=page.getByRole('region',{name:'Saved values review'});
      await panel.getByLabel('Reviewer name',{exact:true}).fill('Owned synthetic import reviewer');
      await panel.getByLabel('Review method',{exact:true}).selectOption('source-review');
      await panel.getByLabel('Review note',{exact:true}).fill('Owned synthetic values only; not real aircraft or flight source approval.');
      await panel.getByRole('checkbox',{name:'I reviewed these saved values and their referenced data.',exact:true}).check();
      const reply=page.waitForResponse(r=>r.url().endsWith('/records/'+row.id+'/review'));
      await panel.getByRole('button',{name:'Record review of saved values',exact:true}).click();
      const response=await reply;assert.equal(response.status(),200);const current=await response.json();
      await expect(panel.getByText('Review matches these saved values and direct reference values.')).toBeVisible();
      await expect(page.getByRole('button',{name:'Save record',exact:true})).toBeEnabled();return current;
    }
    const reviewedImportSource=await reviewImport(importedSource);
    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    await expect(numericPanel.getByRole('heading',{name:'Quantity 1: 1,000 lb'})).toBeVisible();
    await numericPanel.getByLabel('Saved source associations query',{exact:true}).fill('Owned imported source '+tag);
    await numericPanel.getByRole('button',{name:'Find saved source associations',exact:true}).click();
    await numericPanel.getByRole('region',{name:'Saved source associations'}).getByRole('button',{name:new RegExp('Owned imported source '+tag+'.*Revision')}).click();
    await expect(numericPanel.getByText(/Its saved values have a current review/)).toBeVisible();
    await numericPanel.getByLabel('Numeric destination',{exact:true}).selectOption('configuration');
    await numericPanel.getByLabel('Imported record name',{exact:true}).fill('Owned imported configuration '+tag);
    await numericPanel.getByLabel('Map quantity 4 to',{exact:true}).selectOption('seat_count');
    await numericPanel.getByLabel('Map quantity 5 to',{exact:true}).selectOption('weight_limits.takeoff_lb');
    writesBeforeDraft=recordWrites();
    await numericPanel.getByRole('button',{name:'Prepare numeric candidate draft',exact:true}).click();
    await expect(page.getByRole('heading',{name:'New configuration',exact:true})).toBeVisible();
    assert.equal(recordWrites(),writesBeforeDraft,'configuration draft preparation must not save');
    assert.equal(await field('seat_count').locator('input').inputValue(),'4');
    assert.equal(await field('weight_limits.takeoff_lb').locator('input').inputValue(),'2500');
    const importedConfig=await save();assert.equal(importedConfig.data.seat_count,4);assert.equal(importedConfig.data.state,'candidate');
    const reviewedImportConfig=await reviewImport(importedConfig);
    await page.getByRole('button',{name:'New configuration',exact:true}).click();
    assert.equal(await field('name').locator('input').inputValue(),'Keep existing configuration draft '+tag,'import/save preserves existing ordinary draft');
    await inspect('numeric-existing-draft-preserved');
    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    await numericPanel.getByLabel('Numeric destination',{exact:true}).selectOption('observation');
    await numericPanel.getByLabel('Aircraft configurations query',{exact:true}).fill('Owned imported configuration '+tag);
    await numericPanel.getByRole('button',{name:'Find aircraft configurations',exact:true}).click();
    await numericPanel.getByRole('region',{name:'Aircraft configurations'}).getByRole('button',{name:new RegExp('Owned imported configuration '+tag+'.*Revision')}).click();
    await numericPanel.getByLabel('Map quantity 1 to',{exact:true}).selectOption('empty_weight_lb');
    await numericPanel.getByLabel('Map quantity 2 to',{exact:true}).selectOption('empty_position.arm_in');
    writesBeforeDraft=recordWrites();
    await numericPanel.getByRole('button',{name:'Prepare numeric candidate draft',exact:true}).click();
    await expect(page.getByRole('heading',{name:'New observation',exact:true})).toBeVisible();
    assert.equal(recordWrites(),writesBeforeDraft,'observation draft preparation must not save');
    assert.equal(await field('empty_weight_lb').locator('input').inputValue(),'1000');
    assert.equal(await field('empty_position.arm_in').locator('input').inputValue(),'-2');
    await fill('empty_weight_lb',1001);let importedObservation=await save();assert.equal(importedObservation.data.empty_weight_lb,1001);
    await fill('empty_weight_lb',1000);importedObservation=await save('PUT');
    assert.equal(importedObservation.data.empty_weight_lb,1000);assert.equal(importedObservation.revision,2);
    assert.equal(importedObservation.data.sample_class,'candidate');assert.equal(importedObservation.data.independent_sample_id,null);
    assert.equal(importedObservation.data.observed_on,null);assert.equal(importedObservation.data.datum_id,null);
    assert.equal(importedObservation.data.empty_weight_convention,'unknown');
    assert.equal(importedObservation.data.source_id,importedSource.id);
    assert.equal(importedObservation.data.configuration_revision,reviewedImportConfig.revision);
    importedObservation=await reviewImport(importedObservation);
    assert.equal(importedObservation.data.sample_class,'candidate','saved-value review does not infer a measured sample');
    const noMean=await request('/configurations/'+reviewedImportConfig.id+'/cohort?expected_revision='+reviewedImportConfig.revision);
    assert.equal(noMean.empirical_sample_count,0);assert.equal(noMean.representative,null);assert.equal(noMean.planning_only,true);
    await inspect('numeric-saved-candidate-review');

    await page.getByRole('button',{name:'Find source data',exact:true}).click();
    discoveryType=await request('/records/'+discoveryType.id,'PUT',{kind:'type',expected_revision:discoveryType.revision,data:{...discoveryType.data,name:discoveryType.data.name+' refreshed'}});
    phase=tag+'-numeric-stale-source';allowedStatus=409;writesBeforeDraft=recordWrites();
    numericReply=page.waitForResponse(r=>r.url().endsWith('/sources/candidates'));
    await numericPanel.getByRole('button',{name:'Prepare source record draft',exact:true}).click();
    assert.equal((await numericReply).status(),409);await expect(numericPanel.getByRole('alert')).toBeVisible();
    assert.equal(recordWrites(),writesBeforeDraft,'stale preview never creates a record');
    await inspect('numeric-stale-source');allowedStatus=null;
    await numericPanel.getByRole('button',{name:'Reload source aircraft type',exact:true}).click();
    await expect(numericPanel.getByText('Type revision reloaded. Preview the source again before mapping values.')).toBeVisible();
    await control('exhaust-next-candidates');
    numericReply=page.waitForResponse(r=>r.url().endsWith('/sources/candidates'));
    await numericPanel.getByRole('button',{name:'Preview numeric quantities',exact:true}).click();
    assert.equal((await numericReply).status(),200);
    await expect(numericPanel.getByText('Source verification was exhausted. No quantities can be used.')).toBeVisible();
    await expect(numericPanel.getByRole('button',{name:'Prepare numeric candidate draft',exact:true})).toHaveCount(0);
    await inspect('numeric-indeterminate');
    await discoveryPanel.getByRole('button',{name:'Reload selected type',exact:true}).click();
    await expect(discoveryPanel.getByText(new RegExp('Selected type: .*revision '+discoveryType.revision))).toBeVisible();
    for(const row of [importedObservation,reviewedImportConfig,reviewedImportSource])await request('/records/'+row.id+'?expected_revision='+row.revision,'DELETE');
    checks.push({viewport:tag,phase:'numeric-source-import',nativeOriginal:true,explicitPreview:true,noAutoMutation:true,
      pinnedSourceDraftSaveReview:true,newConfigurationDraftSaveReview:true,existingDraftPreserved:true,
      explicitQuantityMapping:true,correctedNumericSave:true,candidateReviewNotMeasuredSample:true,noEmpiricalMean:true,
      staleTypeRefusal:true,readUnavailableNoRetry:true,indeterminateNoFacts:true});
    await control('advance',61);

    phase=tag+'-source-uncertainty'; // Type reload already invalidated the prior query plan.
    sourcePlan=await previewDiscovery();await control('unconfirm-next-discovery-job');allowedStatus=503;
    const unknown=await queueDiscovery(503);assert.equal(unknown.detail.code,'write-unconfirmed');
    await expect(discoveryPanel.getByRole('region',{name:'Unconfirmed source search'})).toBeVisible();
    await expect(discoveryPanel.getByLabel('Variant or model detail (optional)')).toBeDisabled();
    await expect(discoveryPanel.getByRole('button',{name:'Queue this source search'})).toBeDisabled();
    const uncertainPosts=discoveryCalls().filter(r=>r.method==='POST'&&r.url.endsWith('/jobs')).length;
    const historyReply=page.waitForResponse(r=>r.url().includes('/discovery/jobs?'));
    await discoveryPanel.getByRole('button',{name:'Read jobs for submitted plan',exact:true}).click();
    const historyResponse=await historyReply;assert.equal(historyResponse.status(),200);
    const historyURL=new URL(historyResponse.url());assert.equal(historyURL.searchParams.get('plan_sha256'),sourcePlan.plan_sha256);assert.equal(historyURL.searchParams.get('type_id'),discoveryType.id);
    const sourceHistory=await historyResponse.json();const queuedSource=sourceHistory.items.find(row=>row.state==='queued');assert.ok(queuedSource);
    await discoveryPanel.getByRole('region',{name:'Stored discovery jobs'}).getByRole('button').filter({hasText:queuedSource.id}).click();
    await expect(discoveryPanel.getByRole('heading',{name:'queued source search'})).toBeVisible();await control('run-next-discovery-job');
    sourceJob=await refreshDiscovery();assert.equal(sourceJob.state,'completed');
    assert.equal(discoveryCalls().filter(r=>r.method==='POST'&&r.url.endsWith('/jobs')).length,uncertainPosts,'uncertainty readback must not requeue');
    await inspect('source-uncertainty-readback');allowedStatus=null;
    await discoveryPanel.getByRole('button',{name:'I reviewed stored jobs; prepare another search',exact:true}).click();

    phase=tag+'-source-refusals';sourcePlan=await previewDiscovery();await control('disable-discovery');allowedStatus=503;
    const refused=await queueDiscovery(503);assert.equal(refused.detail.code,'discovery-unavailable');
    await expect(discoveryPanel.getByRole('region',{name:'Unconfirmed source search'})).toHaveCount(0);
    await expect(discoveryPanel.getByLabel('Variant or model detail (optional)')).toBeEnabled();await inspect('source-known-unavailable');allowedStatus=null;
    await control('configure-discovery');sourcePlan=await previewDiscovery();sourceJob=await queueDiscovery();
    await control('disable-discovery');await control('run-next-discovery-job');sourceJob=await refreshDiscovery();assert.equal(sourceJob.state,'failed');assert.equal(sourceJob.result,null);
    await expect(discoveryPanel.getByRole('heading',{name:'failed source search'})).toBeVisible();await inspect('source-failed');
    assert.equal(discoveryCalls().filter(r=>r.method==='POST'&&r.url.endsWith('/jobs')).length,4,'exactly three queued jobs and one known prequeue refusal');
    await request('/records/'+discoveryType.id+'?expected_revision='+discoveryType.revision,'DELETE');
    checks.push({viewport:tag,phase:'source-discovery',explicitLookupAndPreview:true,unconfiguredNoQueue:true,queryAndBudgetPreview:true,oneShotQueue:true,manualRefresh:true,
      completedNativeIndexing:true,noNumericPromotion:true,uncertainExactPlanReadback:true,noAutomaticRetryOrPolling:true,knownPrequeueRefusal:true,failedProviderChange:true,draftRetainedAcrossNavigation:true});

    phase=tag+'-actual-flight-data';await control('advance',61);
    if(!flightDocuments){
      const seeded=await fetch(ready.origin+'/__wb_fixture/control',{method:'POST',headers:{'x-wb-fixture':ready.capability,'content-type':'application/json'},body:JSON.stringify({action:'seed-flight-documents'})});
      assert.equal(seeded.status,200);flightDocuments=(await seeded.json()).documents;assert.equal(flightDocuments.length,2);
      flightType=await request('/records','POST',{kind:'type',data:{icao:'Z8GW',name:'Owned synthetic flight type'}});
    }
    const pins=flightDocuments[tag==='desktop'?0:1];
    let flightSource=await request('/records','POST',{kind:'source',data:{title:'Owned flight source '+tag,source_kind:'aircraft-document',
      icao:'Z8GW',document_revision:'F1',page:1,extraction_method:'native-text',document_id:pins.document_id,
      document_sha256:pins.document_sha256,document_index_identity:pins.document_index_identity}});
    flightSource=await reviewOwned(flightSource);
    let flightConfig=await request('/records','POST',{kind:'configuration',data:{...calcConfig.data,
      type_id:flightType.id,name:'Owned flight configuration '+tag,variant:'Owned wire',datum_id:'owned-flight',source_ids:[flightSource.id]}});
    flightConfig=await reviewOwned(flightConfig);
    let flightTail=await request('/records','POST',{kind:'tail',data:{registration:pins.registration,serial_number:pins.serial_number,
      configuration_id:flightConfig.id,configuration_revision:flightConfig.revision,state:'entered'}});
    let flightEmpty=await request('/records','POST',{kind:'empty_record',data:{tail_id:flightTail.id,
      configuration_id:flightConfig.id,configuration_revision:flightConfig.revision,state:'entered',datum_id:'owned-flight',
      empty_weight_convention:'basic-empty-includes-unusable',empty_weight_lb:1000,empty_position:{kind:'arm',arm_in:10},
      source_ids:[flightSource.id],measured_on:'2026-01-01',equipment_revision:'Owned F1'}});
    flightTail=await request('/records/'+flightTail.id,'PUT',{kind:'tail',expected_revision:flightTail.revision,
      data:{...flightTail.data,current_empty_record_id:flightEmpty.id}});
    flightEmpty=await reviewOwned(await request('/records/'+flightEmpty.id));flightTail=await reviewOwned(flightTail);
    const flightMission=await request('/records','POST',{kind:'mission',data:{
      name:'Owned flight mission '+tag,tail_id:flightTail.id,calculation_mode:'flight',
      occupants:2,occupant_weight_mode:'individual',assumed_occupant_weight_lb:null,occupant_weights_lb:[160,200],
      occupant_seat_ids:['pilot','pax'],baggage_weight_lb:20,baggage_station_weights_lb:{bags:20},
      fuel_gallons:20,taxi_fuel_gallons:2,planned_burn_gallons:10,takeoff_progress:.25,
      fuel_states:[{progress:0,tank_gallons:{main:20}},{progress:.25,tank_gallons:{main:18}},{progress:1,tank_gallons:{main:10}}]}});
    await page.getByRole('button',{name:'Manage W&B data',exact:true}).click();
    await collection('mission');await page.getByLabel('Find a record',{exact:true}).fill(flightMission.data.name);
    await page.getByRole('button',{name:'Search',exact:true}).click();
    await page.locator('[data-wb-record-id="'+flightMission.id+'"]').click();
    const flightCalculator=page.getByRole('region',{name:'Saved load calculator'});
    const flightBefore=requests.filter(r=>r.url.endsWith('/calculate')).length;
    let flightResponse=page.waitForResponse(r=>r.url().endsWith('/calculate'));
    await flightCalculator.getByRole('button',{name:'Calculate saved context',exact:true}).click();
    let flightReply=await flightResponse;assert.equal(flightReply.status(),200);let flightReport=await flightReply.json();
    assert.equal(flightReport.flight_eligibility,'eligible-tail-data');assert.equal(flightReport.source_admission,'admitted');
    assert.equal(flightReport.tail_source_qualification.flight_approval,false);
    await expect(flightCalculator.getByText('Reviewed tail data and entered loading checked. This result is not flight approval.')).toBeVisible();
    await expect(flightCalculator.getByRole('region',{name:'Actual aircraft source checks'})).toBeVisible();
    await expect(flightCalculator.getByRole('table')).toContainText('Takeoff');
    await expect(flightCalculator.getByRole('option',{name:/Static carried load/})).toHaveCount(0);
    await inspect('flight-data-checked');
    await writeFile(join(owner,tag+'-flight-admitted.json'),JSON.stringify(flightReport,null,2)+'\n');
    checks.push({viewport:tag,phase:'actual-flight-admitted',twoOccupantsIncludingCrew:true,sourceAndNumericChecked:true,noFlightApproval:true});
    flightEmpty=await request('/records/'+flightEmpty.id,'PUT',{kind:'empty_record',expected_revision:flightEmpty.revision,
      data:{...flightEmpty.data,equipment_revision:'Owned unreviewed F2'}});
    flightResponse=page.waitForResponse(r=>r.url().endsWith('/calculate'));
    await flightCalculator.getByRole('button',{name:'Calculate saved context',exact:true}).click();
    flightReply=await flightResponse;assert.equal(flightReply.status(),200);flightReport=await flightReply.json();
    assert.equal(flightReport.flight_eligibility,'ineligible-source-data');assert.equal(flightReport.result,null);
    await expect(flightCalculator.getByText('Aircraft source checks are incomplete. This result is not flight approval.')).toBeVisible();
    await expect(flightCalculator.getByRole('table')).toHaveCount(0);
    await expect(flightCalculator.getByRole('heading',{name:'More aircraft or load data needed'})).toBeVisible();
    assert.equal(requests.filter(r=>r.url.endsWith('/calculate')).length,flightBefore+2,'two explicit reads, no polling or retry');
    assert.equal((await request('/records/'+flightMission.id)).revision,flightMission.revision,'source calculation never saves mission');
    await inspect('flight-source-refused');
    await writeFile(join(owner,tag+'-flight-refused.json'),JSON.stringify(flightReport,null,2)+'\n');
    checks.push({viewport:tag,phase:'actual-flight-source-refused',noNumericOrEstimateFallback:true,explicitReadOnly:true});
    await request('/records/'+flightMission.id+'?expected_revision='+flightMission.revision,'DELETE');
    flightTail=await request('/records/'+flightTail.id,'PUT',{kind:'tail',expected_revision:flightTail.revision,
      data:{...flightTail.data,current_empty_record_id:null}});
    await request('/records/'+flightEmpty.id+'?expected_revision='+flightEmpty.revision,'DELETE');
    await request('/records/'+flightTail.id+'?expected_revision='+flightTail.revision,'DELETE');
    await request('/records/'+flightConfig.id+'?expected_revision='+flightConfig.revision,'DELETE');
    await request('/records/'+flightSource.id+'?expected_revision='+flightSource.revision,'DELETE');


    assert.equal(await page.evaluate(token=>JSON.stringify(Object.entries(localStorage)).includes(token)||JSON.stringify(Object.entries(sessionStorage)).includes(token),ready.token),false,'key must not persist');
    assert.equal(refusalResponses.filter(r=>r.status===409).length,4);assert.equal(refusalResponses.filter(r=>r.status===503).length,6);
    const unexplained=errors.filter(error=>!(error.kind==='console'&&/^Failed to load resource: the server responded with a status of (409|503)/.test(error.message)&&refusalResponses.some(r=>r.phase===error.phase)));
    observations.push({viewport:tag,requests,expectedRefusals:refusalResponses,errors,unexplained});assert.deepEqual(unexplained,[]);
    await context.close();
  }
  assert.deepEqual(unexpected,[]);
}catch(error){failure=error}
for(const [name,close] of [['browser',()=>browser?.close()],['HTTP',()=>server?new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve())):undefined],['upstream',async()=>{if(child.exitCode===null){const ended=once(child,'exit');if(ready)await control('stop');else child.kill('SIGTERM');await timeout(ended,'upstream stop')}assert.equal(child.exitCode,0)}]]){
  try{await timeout(Promise.resolve().then(close),name+' cleanup',20000);cleanup.push({name,normal:true})}catch(error){failure ||= error;cleanup.push({name,normal:false,error:String(error)})}
}
if(child.exitCode===null){child.kill('SIGKILL');failure ||= new Error('Forced upstream termination')}
if(!failure && lifecycle.some(event=>event.phase==='server.kill'||event.status==='recovered'))failure=new Error('Recovered or forced browser shutdown is not normal completion');
if(!failure){try{const end=JSON.parse(await readFile(join(directory,'terminal.json'),'utf8'));assert.equal(end.forbidden_effects,0);assert.equal(end.models_initialized,false);assert.equal(end.worker_started,false);assert.equal(end.discovery_worker_steps,6);assert.equal(end.discovery_queries,16);assert.equal(end.candidate_availability_refusals,2);assert.equal(end.candidate_verification_exhaustions,2);assert.equal(end.committed_discovery_uncertainties,2)}catch(error){failure=error}}
await writeFile(join(owner,'browser-result.json'),JSON.stringify({passed:!failure,checks,observations,substitutions,unexpected,cleanup,lifecycle,error:failure?String(failure):null},null,2)+'\n');await writeFile(join(owner,'upstream-stderr.log'),stderr);
if(failure)throw failure;
console.log(JSON.stringify({passed:true,checks:checks.length,viewports:2,normalShutdown:true}));
