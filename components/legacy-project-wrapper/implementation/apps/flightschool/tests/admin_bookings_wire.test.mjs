import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createServer,request as httpRequest} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,createWriteStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),out=mkdtempSync(join(tmpdir(),'aviation-admin-booking-wire-'));
const py=process.env.AVIATION_FLIGHTSCHOOL_TEST_PYTHON;assert(py,'Select isolated School Python');
const require=createRequire(root+'/apps/meta-app/package.json');
const {Client,StreamableHTTPClientTransport}=await import('file://'+require.resolve('@modelcontextprotocol/client'));
const {createGateway,contract,sendJson}=await import('file://'+root+'/apps/meta-app/gateway.mjs');
const service=contract.services.find(s=>s.namespace==='school-forms-v2'),pagesService=contract.services.find(s=>s.namespace==='school'),results=[],fixtures=[],bodies=new Map();let failure;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Owned maintenance fixture deadline')),20000))]);}finally{clearTimeout(timer);}}
try{
for(const transport of ['direct','http','mcp','hostname']){
 const log=createWriteStream(out+'/'+transport+'.log',{flags:'wx'}),child=spawn(py,['-I','-B',fileURLToPath(new URL('./admin_bookings_wire_fixture.py',import.meta.url))],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});child.stderr.pipe(log);
 const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal}))),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const next=async()=>{const row=await bounded(lines.next());assert(!row.done,'fixture exited before response');return JSON.parse(row.value);},command=async(action,values={})=>{child.stdin.write(JSON.stringify({action,...values})+'\n');return next();};
 let ready,server,gateway,client,session,csrf;const fixture={transport,pid:child.pid};fixtures.push(fixture);
 try{
  ready=await next();assert.equal(ready.syntheticOnly,true);assert.equal(ready.database,'sqlite:///:memory:');assert.equal(new URL(ready.origin).hostname,'127.0.0.1');assert.equal(ready.rows.booking.length,5);assert(ready.rows.booking.some(r=>r.id==='9007199254740993'));({session,csrf}=ready);let edge=ready.origin;
  for(const path of ['/fixture-token','//fixture-token','/%2ffixture-token','/%2Ffixture-token']){const control=await fetch(ready.origin+path);assert.equal(control.status,404);await control.arrayBuffer();assert.deepEqual((await command('observe')).rows,ready.rows);results.push({transport,name:'private-http-control-refused',path,status:404});}
  if(transport!=='direct'){
   const bindings=Object.fromEntries(contract.services.map(s=>[s.namespace,{origin:ready.origin}]));gateway=createGateway({bindings,appHosts:transport==='hostname'});server=createServer(async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'owned maintenance gateway miss'});});server.listen(0,'127.0.0.1');await once(server,'listening');edge='http://127.0.0.1:'+server.address().port;
   const catalog=await(await fetch(edge+'/api/v1/services')).json();assert.deepEqual(catalog.services.find(s=>s.namespace===service.namespace),service);assert.equal(service.version,'2.2.0');assert((await(await fetch(edge+'/api/v1/openapi.json')).json()).paths[service.http+'/{path}']);
   if(transport==='mcp'){client=new Client({name:'owned-maintenance-qualification',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));}
  }
  async function request(path,{method='GET',auth=true,token=true,body,headers:extra={},page=false}={}){
   const selected=page?pagesService:service,prefix=page?'':'/api/v2/forms';
   const headers={accept:page?'text/html':'application/json',...(auth?{cookie:(transport==='http'?'aviation_'+selected.namespace+'_session=':'session=')+session}:{}),...(method==='POST'&&token?{'x-csrftoken':token===true?csrf:token}:{}),...extra};
   if(client){const result=await client.callTool({name:selected.mcpTool,arguments:{method,path,headers,...(body===undefined?{}:{body})}});const value=result.structuredContent;assert(value,JSON.stringify(result));return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers};}
   if(transport==='hostname')return bounded(new Promise((resolve,reject)=>{const req=httpRequest(new URL(edge+prefix+path),{method,headers:{...headers,host:new URL(pagesService.direct).host}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));});req.on('error',reject);req.end(body);}));
   const response=await fetch(edge+(transport==='http'?selected.http:prefix)+path,{method,redirect:'manual',headers,body});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const paths=['/admin/bookings','/admin/bookings/{booking_id}/edit','/admin/bookings/{booking_id}/delete'];
  const schema=JSON.parse((await request('/openapi.json',{auth:false})).body);assert.equal(schema.info.version,'2.2.0');
  for(const path of paths){const op=schema.paths[path];assert.deepEqual(Object.keys(op).sort(),['options','post']);assert.deepEqual(op.post.security,[{schoolSession:[]}]);assert.deepEqual(op.options.security,[]);assert.equal(op.post['x-csrf-required'],true);assert.equal(op.post['x-application-maximum-request-body-bytes'],65536);assert.equal(op.post['x-application-maximum-form-pairs'],16);assert.equal(op.post['x-file-parts-accepted'],0);for(const status of ['201','400','401','403','404','409','411','413','415','422','429','503'])assert(op.post.responses[status]);}
  if(client){assert((await client.listResources()).resources.some(r=>r.uri===service.openapi.resource));assert((await client.listTools()).tools.some(r=>r.name===service.mcpTool));assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);}
  results.push({transport,name:'catalog-schema-resource-tools-maintenance-security',qualified:true});
  const pageSchema=JSON.parse((await request('/admin/audit-openapi.json',{page:true,auth:false})).body);assert.equal(pageSchema.info.version,'1.11.0');
  const pagePairs=[['/admin/bookings','/admin/bookings'],['/admin/booking/create','/admin/booking/create'],['/admin/booking/{id}/edit','/admin/booking/2/edit'],['/admin/schedule','/admin/schedule']];
  for(const[pattern]of pagePairs){const op=pageSchema.paths[pattern];assert(op.get&&op.head&&op.options);assert.equal(op.get['x-read-only'],true);assert.deepEqual(op.get.security,[{schoolSession:[]}]);assert.equal(op.head['x-maximum-response-utf8-bytes'],0);}
  if(client){assert.deepEqual(JSON.parse((await client.readResource({uri:pagesService.openapi.resource})).contents[0].text),pageSchema);assert.deepEqual(JSON.parse((await client.callTool({name:pagesService.openapi.describeTool,arguments:{}})).content[0].text),pageSchema);}
  results.push({transport,name:'legacy-maintenance-pages-discovery',qualified:true});
  for(const[actor,status]of [[3,200],[1,302],[2,302],[0,302],[4,302]]){
   ({session,csrf}=await command('identity',{actor}));
   for(const[index,[,path]]of pagePairs.entries()){
    const before=await command('observe'),response=await request(path,{page:true});assert.equal(response.status,status,'page actor '+actor+' '+path);assert.deepEqual(await command('observe'),before);
    if(status===200){const html=response.body.toString();if(path==='/admin/schedule'){const bounds=[...html.matchAll(/<strong>([0-9T:.Z-]+)<\/strong>/g)].map(m=>Date.parse(m[1]));assert.equal(bounds.length,2);assert.equal(bounds[1]-bounds[0],30*86400000);}const normalized=html.replace(/(<input\b[^>]*\bname="csrf_token"[^>]*\bvalue=")[^"]*(")/g,'$1__CSRF__$2').replace(path==='/admin/schedule'?/(<strong>)[0-9T:.Z-]+(<\/strong>)/g:/$^/g,'$1__CURRENT_WINDOW__$2'),digest=sha(normalized),key='page-'+index;if(transport==='direct')bodies.set(key,digest);else assert.equal(digest,bodies.get(key),key+' HTML equivalence apart from CSRF');assert(normalized.includes('/api/v2/forms/admin/bookings') || path==='/admin/schedule');}else assert(response.headers.location);
    results.push({transport,name:'page-'+index+'-actor-'+actor,status,allSelectedTablesChecked:true});
   }
  }
  ({session,csrf}=await command('identity',{actor:3}));
  for(const[,path]of pagePairs)for(const method of ['HEAD','OPTIONS']){const before=await command('observe'),response=await request(path,{page:true,method,auth:method!=='OPTIONS'});assert.equal(response.status,200);if(method==='HEAD')assert.equal(response.body.length,0);else assert(response.headers.allow.includes('GET'));assert.deepEqual(await command('observe'),before);results.push({transport,name:'page-'+path+'-'+method,status:200,allSelectedTablesChecked:true});}
  const values=(changes={})=>({student_id:'1',instructor_id:'2',aircraft_id:'1',schedule_action:'replace',start_time:'2030-06-15T10:30',duration:'60',notes:'Owned wire\r\nBooking',...changes});
  const form=fields=>({method:'POST',body:new URLSearchParams(fields).toString(),headers:{'content-type':'application/x-www-form-urlencoded'}}),post=(changes={})=>form(values(changes)),del=()=>form({confirm:'delete'});
  async function check(name,path,status,options={},effect){
   const before=await command('observe'),response=await request(path,options),after=await command('observe');assert.equal(response.status,status,name+':'+transport+' '+response.body.toString().slice(0,180));
   if(!effect)assert.deepEqual(after,before,name);
   else{
    const unrelated=structuredClone(after.rows);unrelated.booking=before.rows.booking;assert.deepEqual(unrelated,before.rows,name+' unrelated selected tables');
    if(effect.kind==='create'){
     const ids=new Set(before.rows.booking.map(r=>r.id)),added=after.rows.booking.filter(r=>!ids.has(r.id));assert.equal(added.length,1);assert.deepEqual(after.rows.booking.filter(r=>ids.has(r.id)),before.rows.booking);
     assert.equal(typeof added[0].id,'string');assert.match(added[0].created_at,/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/);
     assert.match(added[0].updated_at,/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/);
     assert.deepEqual(added[0],{id:added[0].id,student_id:'1',instructor_id:'2',aircraft_id:'1',start_time:'2030-06-15T10:30:00',end_time:'2030-06-15T11:30:00',status:'confirmed',booking_type:'training',lesson_type:null,created_at:added[0].created_at,updated_at:added[0].updated_at,google_calendar_event_id:null,cancellation_reason:null,cancellation_notes:null,weather_briefing:null,weather_conditions:null,notification_sent:false,recurring_booking_id:null,notes:'Owned wire\r\nBooking',...effect.fields});
    }else if(effect.kind==='edit'){const expected=structuredClone(before.rows.booking);assert(expected.some(r=>r.id===effect.id));Object.assign(expected.find(r=>r.id===effect.id),effect.fields,{updated_at:after.rows.booking.find(r=>r.id===effect.id).updated_at});assert.deepEqual(after.rows.booking,expected,name);}
    else if(effect.kind==='delete')assert.deepEqual(after.rows.booking,before.rows.booking.filter(r=>r.id!==effect.id));
    else assert.fail('Unknown expected booking effect');
   }
   assert(!response.body.includes(Buffer.from('Owned admin_booking flush fault')));assert(!response.body.includes(Buffer.from('Owned failure after admin_booking commit')));
   const digest=sha(response.body);if(transport==='direct')bodies.set(name,digest);else assert.equal(digest,bodies.get(name),name+' body equivalence');
   if([201,401,403,404,409,422,503].includes(status)){const value=JSON.parse(response.body);assert.equal(value.outcome,status===201?'saved':status===503?'unconfirmed':'refused');assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.headers['x-content-type-options'],'nosniff');assert.equal(value.next,status===201?'/admin/bookings':undefined);assert(response.body.length<=8192);}
   results.push({transport,name,status,allSelectedTablesChecked:true,expectedEffect:effect?.kind||'none',responseSHA256:digest});return {response,before,after};
  }
  const operations=[['create','/admin/bookings',()=>post()],['edit','/admin/bookings/2/edit',()=>form({})],['delete','/admin/bookings/2/delete',()=>del()]];
  for(const[kind,path,make]of operations){
   await check('get-refuses-'+kind,path,405);await check('head-refuses-'+kind,path,405,{method:'HEAD'});const {response}=await check('public-options-'+kind,path,200,{method:'OPTIONS',auth:false});assert(response.headers.allow.includes('POST'));
   await check('missing-csrf-'+kind,path,400,{...make(),token:false});await check('bad-csrf-'+kind,path,400,{...make(),token:'owned-bad'});
   await check('unsupported-mime-'+kind,path,415,{...make(),body:'{}',headers:{'content-type':'application/json'}});await check('body-cap-'+kind,path,413,{...make(),body:'x='+'x'.repeat(65537)});
   await check('pair-cap-'+kind,path,413,{...make(),body:Array(17).fill('csrf_token=x').join('&')});await check('unknown-field-'+kind,path,400,{...make(),body:make().body+'&unowned=1'});
  }
  for(const[actor,status,label]of [[0,401,'guest'],[1,403,'student'],[2,403,'instructor'],[4,401,'inactive-admin']]){({session,csrf}=await command('identity',{actor}));for(const[kind,path,make]of operations)await check(label+'-'+kind,path,status,make());}
  ({session,csrf}=await command('identity',{actor:3}));
  await check('transport-auth-is-not-school-session','/admin/bookings',400,{...post(),auth:false});
  for(const[key,value]of [['aircraft_id','999'],['student_id','3'],['instructor_id','1'],['aircraft_id','01'],['start_time','2030-02-30T10:30'],['start_time','2030-06-15T10:30:00'],['duration','17'],['duration','481'],['duration','30.0'],['status','pending'],['notes','owned\x01control']])await check('field-'+key+'-'+value,'/admin/bookings',422,post({[key]:value}));
  await check('duplicate-field','/admin/bookings',400,{...post(),body:post().body+'&aircraft_id=2'});await check('invalid-utf8','/admin/bookings',400,{...post(),body:'aircraft_id=%FF'});await check('decoded-notes-cap','/admin/bookings',413,post({notes:'é'.repeat(8193)}));
  const created=await check('create-exact-UTC-year0001-unicode','/admin/bookings',201,post({start_time:'0001-02-03T00:00',notes:'Café\r\n<wire>'}),{kind:'create',fields:{start_time:'0001-02-03T00:00:00',end_time:'0001-02-03T01:00:00',notes:'Café\r\n<wire>'}});
  const ids=new Set(created.before.rows.booking.map(r=>r.id)),id=created.after.rows.booking.find(r=>!ids.has(r.id)).id;
  await check('omitted-every-field-exact-preservation','/admin/bookings/'+id+'/edit',201,form({}),{kind:'edit',id,fields:{}});
  await check('imported-time-status-notes-preserved','/admin/bookings/2/edit',201,form({}),{kind:'edit',id:'2',fields:{}});
  await check('explicit-notes-only-preserves-all-unowned','/admin/bookings/2/edit',201,form({notes_action:'replace',notes:'Corrected history'}),{kind:'edit',id:'2',fields:{notes:'Corrected history'}});
  await check('notes-keep-does-not-discard-draft','/admin/bookings/2/edit',422,form({notes_action:'keep',notes:'Forgot replace'}));
  await check('interval-keep-does-not-discard-draft','/admin/bookings/2/edit',422,form({start_time:'2030-06-15T10:30'}));
  await check('ineligible-kept-interval-cannot-reactivate','/admin/bookings/2/edit',422,form({status:'confirmed'}));
  await check('full-range-string-ID','/admin/bookings/9007199254740993/edit',201,form({notes:'Large identity retained'}),{kind:'edit',id:'9007199254740993',fields:{notes:'Large identity retained'}});
  await check('incoming-reference-delete-refused','/admin/bookings/1/delete',409,del());await check('incoming-reference-change-refused','/admin/bookings/1/edit',409,form({aircraft_id:'2'}));
  await check('completed-delete-refused','/admin/bookings/3/delete',409,del());await check('completed-reactivate-refused','/admin/bookings/3/edit',409,form({status:'confirmed'}));
  for(const target of ['0','-1','01','1.0','x','999','9223372036854775808'])await check('target-'+target,'/admin/bookings/'+target+'/edit',404,form({}));
  await check('delete-needs-confirmation','/admin/bookings/'+id+'/delete',422,form({confirm:'no'}));
  await check('replace-interval-clear-optional-fields','/admin/bookings/'+id+'/edit',201,form({schedule_action:'replace',start_time:'0001-02-04T00:00',duration:'30',instructor_id:'',notes_action:'replace',notes:''}),{kind:'edit',id,fields:{start_time:'0001-02-04T00:00:00',end_time:'0001-02-04T00:30:00',instructor_id:null,notes:''}});
  await command('fault',{enabled:true});await check('known-precommit-fault','/admin/bookings',503,post());await command('fault',{enabled:false});
  await command('postcommit',{enabled:true});await check('postcommit-unconfirmed','/admin/bookings',503,post(),{kind:'create'});await command('postcommit',{enabled:false});
  await check('person-or-aircraft-overlap','/admin/bookings',409,post());
  await command('rate',{enabled:true});const rate=await check('controlled-upstream429','/admin/bookings',429,post());assert.equal(rate.response.headers['retry-after'],'9');await command('rate',{enabled:false});
  await command('secure',{enabled:true});await check('secure-missing-referer','/admin/bookings',400,post());await check('secure-foreign-referer','/admin/bookings',400,{...post(),headers:{...post().headers,referer:'https://foreign.invalid/admin/bookings'}});await check('secure-canonical-referer','/admin/bookings',201,{...post({start_time:'2030-06-15T11:30'}),headers:{...post().headers,referer:(transport==='direct'?ready.origin.replace('http:','https:'):new URL(service.direct).origin)+'/admin/bookings'}},{kind:'create',fields:{start_time:'2030-06-15T11:30:00',end_time:'2030-06-15T12:30:00'}});await command('secure',{enabled:false});
  await check('confirmed-delete-only-target','/admin/bookings/'+id+'/delete',201,del(),{kind:'delete',id});await check('repeat-delete-not-idempotent-success','/admin/bookings/'+id+'/delete',404,del());
 }finally{
  try{if(client)await client.close();}finally{
   try{if(server)await new Promise(resolve=>server.close(resolve));if(gateway)await gateway.close();}finally{
    if(ready?.ready){child.stdin.write(JSON.stringify({action:'stop'})+'\n');child.stdin.end();fixture.closed=await next();assert.equal(fixture.closed.listenerClosed,true);assert.equal(fixture.closed.normalShutdown,true);assert.deepEqual(fixture.closed.forbiddenEffects,[]);}else child.stdin.end();fixture.exit=await bounded(exit);assert.deepEqual(fixture.exit,{code:0,signal:null});log.end();
   }
  }
 }
}
}catch(error){failure={name:error.name,message:error.message};throw error;}
finally{writeFileSync(out+'/result.json',JSON.stringify({results,fixtures,failure,scope:'Actual selected administrator-booking/admission/session/CSRF/models with owned SQLite through direct/gateway/real MCP and native School hostname routing. Complete selected-table observations use textual IDs and digests for secret-shaped columns. Synthetic upstream429 and secure WSGI scheme do not qualify a real limiter, TLS, browser, normal factory, database concurrency/constraints, native platform or deployed persistence.'},null,2),{flag:'wx'});console.log(JSON.stringify({cases:results.length,failure,output:out}));}
