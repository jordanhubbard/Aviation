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
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),out=mkdtempSync(join(tmpdir(),'aviation-maintenance-wire-'));
const py=process.env.AVIATION_FLIGHTSCHOOL_TEST_PYTHON;assert(py,'Select isolated School Python');
const require=createRequire(root+'/apps/meta-app/package.json');
const {Client,StreamableHTTPClientTransport}=await import('file://'+require.resolve('@modelcontextprotocol/client'));
const {createGateway,contract,sendJson}=await import('file://'+root+'/apps/meta-app/gateway.mjs');
const service=contract.services.find(s=>s.namespace==='school-forms-v2'),pagesService=contract.services.find(s=>s.namespace==='school'),results=[],fixtures=[],bodies=new Map();let failure;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Owned maintenance fixture deadline')),20000))]);}finally{clearTimeout(timer);}}
try{
for(const transport of ['direct','http','mcp','hostname']){
 const log=createWriteStream(out+'/'+transport+'.log',{flags:'wx'}),child=spawn(py,['-I','-B',fileURLToPath(new URL('./maintenance_records_wire_fixture.py',import.meta.url))],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});child.stderr.pipe(log);
 const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal}))),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const next=async()=>{const row=await bounded(lines.next());assert(!row.done,'fixture exited before response');return JSON.parse(row.value);},command=async(action,values={})=>{child.stdin.write(JSON.stringify({action,...values})+'\n');return next();};
 let ready,server,gateway,client,session,csrf;const fixture={transport,pid:child.pid};fixtures.push(fixture);
 try{
  ready=await next();assert.equal(ready.syntheticOnly,true);assert.equal(ready.database,'sqlite:///:memory:');assert.equal(new URL(ready.origin).hostname,'127.0.0.1');assert.equal(ready.rows.maintenance_record.length,3);assert(ready.rows.maintenance_record.some(r=>r.id==='9007199254740993'));({session,csrf}=ready);let edge=ready.origin;
  for(const path of ['/fixture-token','//fixture-token','/%2ffixture-token','/%2Ffixture-token']){const control=await fetch(ready.origin+path);assert.equal(control.status,404);await control.arrayBuffer();assert.deepEqual((await command('observe')).rows,ready.rows);results.push({transport,name:'private-http-control-refused',path,status:404});}
  if(transport!=='direct'){
   const bindings=Object.fromEntries(contract.services.map(s=>[s.namespace,{origin:ready.origin}]));gateway=createGateway({bindings,appHosts:transport==='hostname'});server=createServer(async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'owned maintenance gateway miss'});});server.listen(0,'127.0.0.1');await once(server,'listening');edge='http://127.0.0.1:'+server.address().port;
   const catalog=await(await fetch(edge+'/api/v1/services')).json();assert.deepEqual(catalog.services.find(s=>s.namespace===service.namespace),service);assert.equal(service.version,'2.3.0');assert((await(await fetch(edge+'/api/v1/openapi.json')).json()).paths[service.http+'/{path}']);
   if(transport==='mcp'){client=new Client({name:'owned-maintenance-qualification',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));}
  }
  async function request(path,{method='GET',auth=true,token=true,body,headers:extra={},page=false}={}){
   const selected=page?pagesService:service,prefix=page?'':'/api/v2/forms';
   const headers={accept:page?'text/html':'application/json',...(auth?{cookie:(transport==='http'?'aviation_'+selected.namespace+'_session=':'session=')+session}:{}),...(method==='POST'&&token?{'x-csrftoken':token===true?csrf:token}:{}),...extra};
   if(client){const result=await client.callTool({name:selected.mcpTool,arguments:{method,path,headers,...(body===undefined?{}:{body})}});const value=result.structuredContent;assert(value,JSON.stringify(result));return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers};}
   if(transport==='hostname')return bounded(new Promise((resolve,reject)=>{const req=httpRequest(new URL(edge+prefix+path),{method,headers:{...headers,host:new URL(pagesService.direct).host}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));});req.on('error',reject);req.end(body);}));
   const response=await fetch(edge+(transport==='http'?selected.http:prefix)+path,{method,redirect:'manual',headers,body});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const paths=['/admin/maintenance-records','/admin/maintenance-records/{record_id}/edit','/admin/maintenance-records/{record_id}/delete'];
  const schema=JSON.parse((await request('/openapi.json',{auth:false})).body);assert.equal(schema.info.version,'2.3.0');
  for(const path of paths){const op=schema.paths[path];assert.deepEqual(Object.keys(op).sort(),['options','post']);assert.deepEqual(op.post.security,[{schoolSession:[]}]);assert.deepEqual(op.options.security,[]);assert.equal(op.post['x-csrf-required'],true);assert.equal(op.post['x-application-maximum-request-body-bytes'],65536);assert.equal(op.post['x-application-maximum-form-pairs'],16);assert.equal(op.post['x-file-parts-accepted'],0);for(const status of ['201','400','401','403','404','409','411','413','415','422','429','503'])assert(op.post.responses[status]);}
  if(client){assert((await client.listResources()).resources.some(r=>r.uri===service.openapi.resource));assert((await client.listTools()).tools.some(r=>r.name===service.mcpTool));assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);}
  results.push({transport,name:'catalog-schema-resource-tools-maintenance-security',qualified:true});
  const pageSchema=JSON.parse((await request('/admin/audit-openapi.json',{page:true,auth:false})).body);assert.equal(pageSchema.info.version,'1.11.0');
  const pagePairs=[['/admin/maintenance/records','/admin/maintenance/records'],['/admin/maintenance/add','/admin/maintenance/add'],['/admin/maintenance/edit/{id}','/admin/maintenance/edit/2']];
  for(const[pattern]of pagePairs){const op=pageSchema.paths[pattern];assert(op.get&&op.head&&op.options);assert.equal(op.get['x-read-only'],true);assert.deepEqual(op.get.security,[{schoolSession:[]}]);assert.equal(op.head['x-maximum-response-utf8-bytes'],0);}
  if(client){assert.deepEqual(JSON.parse((await client.readResource({uri:pagesService.openapi.resource})).contents[0].text),pageSchema);assert.deepEqual(JSON.parse((await client.callTool({name:pagesService.openapi.describeTool,arguments:{}})).content[0].text),pageSchema);}
  results.push({transport,name:'legacy-maintenance-pages-discovery',qualified:true});
  for(const[actor,status]of [[3,200],[1,302],[2,302],[0,302],[4,302]]){
   ({session,csrf}=await command('identity',{actor}));
   for(const[index,[,path]]of pagePairs.entries()){
    const before=await command('observe'),response=await request(path,{page:true});assert.equal(response.status,status,'page actor '+actor+' '+path);assert.deepEqual(await command('observe'),before);
    if(status===200){const normalized=response.body.toString().replace(/(<input\b[^>]*\bname="csrf_token"[^>]*\bvalue=")[^"]*(")/g,'$1__CSRF__$2'),digest=sha(normalized),key='page-'+index;if(transport==='direct')bodies.set(key,digest);else assert.equal(digest,bodies.get(key),key+' HTML equivalence apart from CSRF');assert(normalized.includes('/api/v2/forms/admin/maintenance-records'));}else assert(response.headers.location);
    results.push({transport,name:'page-'+index+'-actor-'+actor,status,allSelectedTablesChecked:true});
   }
  }
  ({session,csrf}=await command('identity',{actor:3}));
  for(const[,path]of pagePairs)for(const method of ['HEAD','OPTIONS']){const before=await command('observe'),response=await request(path,{page:true,method,auth:method!=='OPTIONS'});assert.equal(response.status,200);if(method==='HEAD')assert.equal(response.body.length,0);else assert(response.headers.allow.includes('GET'));assert.deepEqual(await command('observe'),before);results.push({transport,name:'page-'+path+'-'+method,status:200,allSelectedTablesChecked:true});}
  const values=(changes={})=>({aircraft_id:'1',maintenance_type_id:'1',performed_at:'2024-02-29',hobbs_hours:'12.5',notes:'Owned wire\r\nRecord',status:'completed',...changes});
  const form=fields=>({method:'POST',body:new URLSearchParams(fields).toString(),headers:{'content-type':'application/x-www-form-urlencoded'}}),post=(changes={})=>form(values(changes)),del=()=>form({confirm:'delete'});
  async function check(name,path,status,options={},effect){
   const before=await command('observe'),response=await request(path,options),after=await command('observe');assert.equal(response.status,status,name+':'+transport+' '+response.body.toString().slice(0,180));
   if(!effect)assert.deepEqual(after,before,name);
   else{
    const unrelated=structuredClone(after.rows);unrelated.maintenance_record=before.rows.maintenance_record;assert.deepEqual(unrelated,before.rows,name+' unrelated selected tables');
    if(effect.kind==='create'){
     const ids=new Set(before.rows.maintenance_record.map(r=>r.id)),added=after.rows.maintenance_record.filter(r=>!ids.has(r.id));assert.equal(added.length,1);assert.deepEqual(after.rows.maintenance_record.filter(r=>ids.has(r.id)),before.rows.maintenance_record);
     assert.equal(typeof added[0].id,'string');assert.match(added[0].created_at,/^[0-9]{4}-[0-9]{2}-[0-9]{2}T/);
     assert.deepEqual(added[0],{id:added[0].id,aircraft_id:'1',maintenance_type_id:'1',equipment_id:null,performed_at:'2024-02-29T00:00:00',performed_by_id:'3',notes:'Owned wire\r\nRecord',hobbs_hours:12.5,tach_hours:null,parts_replaced:null,labor_hours:null,cost:null,next_due_date:null,next_due_hours:null,status:'completed',created_at:added[0].created_at,...effect.fields});
    }else if(effect.kind==='edit'){const expected=structuredClone(before.rows.maintenance_record);assert(expected.some(r=>r.id===effect.id));Object.assign(expected.find(r=>r.id===effect.id),effect.fields);assert.deepEqual(after.rows.maintenance_record,expected,name);}
    else if(effect.kind==='delete')assert.deepEqual(after.rows.maintenance_record,before.rows.maintenance_record.filter(r=>r.id!==effect.id));
    else assert.fail('Unknown expected maintenance effect');
   }
   assert(!response.body.includes(Buffer.from('Owned maintenance flush fault')));assert(!response.body.includes(Buffer.from('Owned failure after maintenance commit')));
   const digest=sha(response.body);if(transport==='direct')bodies.set(name,digest);else assert.equal(digest,bodies.get(name),name+' body equivalence');
   if([201,401,403,404,409,422,503].includes(status)){const value=JSON.parse(response.body);assert.equal(value.outcome,status===201?'saved':status===503?'unconfirmed':'refused');assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.headers['x-content-type-options'],'nosniff');assert.equal(value.next,status===201?'/admin/maintenance/records':undefined);assert(response.body.length<=8192);}
   results.push({transport,name,status,allSelectedTablesChecked:true,expectedEffect:effect?.kind||'none',responseSHA256:digest});return {response,before,after};
  }
  const operations=[['create','/admin/maintenance-records',()=>post()],['edit','/admin/maintenance-records/2/edit',()=>post()],['delete','/admin/maintenance-records/2/delete',()=>del()]];
  for(const[kind,path,make]of operations){
   await check('get-refuses-'+kind,path,405);await check('head-refuses-'+kind,path,405,{method:'HEAD'});const {response}=await check('public-options-'+kind,path,200,{method:'OPTIONS',auth:false});assert(response.headers.allow.includes('POST'));
   await check('missing-csrf-'+kind,path,400,{...make(),token:false});await check('bad-csrf-'+kind,path,400,{...make(),token:'owned-bad'});
   await check('unsupported-mime-'+kind,path,415,{...make(),body:'{}',headers:{'content-type':'application/json'}});await check('body-cap-'+kind,path,413,{...make(),body:'x='+'x'.repeat(65537)});
   await check('pair-cap-'+kind,path,413,{...make(),body:Array(17).fill('csrf_token=x').join('&')});await check('unknown-field-'+kind,path,400,{...make(),body:make().body+'&unowned=1'});
  }
  for(const[actor,status,label]of [[0,401,'guest'],[1,403,'student'],[2,403,'instructor'],[4,401,'inactive-admin']]){({session,csrf}=await command('identity',{actor}));for(const[kind,path,make]of operations)await check(label+'-'+kind,path,status,make());}
  ({session,csrf}=await command('identity',{actor:3}));
  await check('transport-auth-is-not-school-session','/admin/maintenance-records',400,{...post(),auth:false});
  for(const[key,value]of [['aircraft_id','999'],['maintenance_type_id','999'],['aircraft_id','01'],['performed_at','2023-02-29'],['performed_at','2024-01-01T12:00'],['hobbs_hours','NaN'],['hobbs_hours','-1'],['hobbs_hours','1000000001'],['hobbs_hours','1e-9999'],['status','unlisted'],['notes','owned\x01control']])await check('field-'+key+'-'+value,'/admin/maintenance-records',422,post({[key]:value}));
  await check('duplicate-field','/admin/maintenance-records',400,{...post(),body:post().body+'&aircraft_id=2'});await check('invalid-utf8','/admin/maintenance-records',400,{...post(),body:'aircraft_id=%FF'});await check('decoded-notes-cap','/admin/maintenance-records',413,post({notes:'é'.repeat(8193)}));
  const created=await check('create-zero-padded-historical-date-zero-unicode','/admin/maintenance-records',201,post({performed_at:'0001-02-03',hobbs_hours:'0',notes:'Café\r\n<wire>',status:'due'}),{kind:'create',fields:{performed_at:'0001-02-03T00:00:00',hobbs_hours:0,notes:'Café\r\n<wire>',status:'due'}});
  const ids=new Set(created.before.rows.maintenance_record.map(r=>r.id)),id=created.after.rows.maintenance_record.find(r=>!ids.has(r.id)).id;
  await check('omitted-optionals-preserve','/admin/maintenance-records/'+id+'/edit',201,form({aircraft_id:'1',maintenance_type_id:'1',performed_at:'0001-02-03'}),{kind:'edit',id,fields:{}});
  await check('changed-date-clear-hours-notes','/admin/maintenance-records/'+id+'/edit',201,post({aircraft_id:'2',maintenance_type_id:'2',performed_at:'2023-01-02',hobbs_hours:'',notes:'',status:'pending'}),{kind:'edit',id,fields:{aircraft_id:'2',maintenance_type_id:'2',performed_at:'2023-01-02T00:00:00',hobbs_hours:null,notes:null,status:'pending'}});
  await check('imported-status-negative-hours-time-preserved','/admin/maintenance-records/2/edit',201,post({aircraft_id:'2',maintenance_type_id:'2',performed_at:'2020-02-29',hobbs_hours:'-12.5',notes:'Stored notes',status:'legacy-state'}),{kind:'edit',id:'2',fields:{}});
  await check('changed-negative-import-refused','/admin/maintenance-records/2/edit',422,post({aircraft_id:'2',maintenance_type_id:'2',performed_at:'2020-02-29',hobbs_hours:'-13.5',status:'legacy-state'}));
  await check('full-range-url-text-above-JS-safe-integer','/admin/maintenance-records/9007199254740993/edit',201,post({notes:'Large identity retained'}),{kind:'edit',id:'9007199254740993',fields:{performed_at:'2024-02-29T00:00:00',hobbs_hours:12.5,notes:'Large identity retained'}});
  await check('outgoing-equipment-must-match-aircraft','/admin/maintenance-records/1/edit',409,post({aircraft_id:'2'}));await check('incoming-mapped-reference','/admin/maintenance-records/1/delete',409,del());
  for(const target of ['0','-1','01','1.0','x','999','9223372036854775808'])await check('target-'+target,'/admin/maintenance-records/'+target+'/edit',404,post());
  await check('delete-needs-confirmation','/admin/maintenance-records/'+id+'/delete',422,form({confirm:'no'}));
  await check('create-omitted-optionals','/admin/maintenance-records',201,form({aircraft_id:'1',maintenance_type_id:'1',performed_at:'1900-01-01'}),{kind:'create',fields:{performed_at:'1900-01-01T00:00:00',hobbs_hours:null,notes:null}});
  await command('fault',{enabled:true});await check('known-precommit-fault','/admin/maintenance-records',503,post());await command('fault',{enabled:false});
  await command('postcommit',{enabled:true});await check('postcommit-unconfirmed','/admin/maintenance-records',503,post(),{kind:'create'});await command('postcommit',{enabled:false});
  await command('rate',{enabled:true});const rate=await check('controlled-upstream429','/admin/maintenance-records',429,post());assert.equal(rate.response.headers['retry-after'],'9');await command('rate',{enabled:false});
  await command('secure',{enabled:true});await check('secure-missing-referer','/admin/maintenance-records',400,post());await check('secure-foreign-referer','/admin/maintenance-records',400,{...post(),headers:{...post().headers,referer:'https://foreign.invalid/admin/maintenance/records'}});await check('secure-canonical-referer','/admin/maintenance-records',201,{...post(),headers:{...post().headers,referer:(transport==='direct'?ready.origin.replace('http:','https:'):new URL(service.direct).origin)+'/admin/maintenance/records'}},{kind:'create'});await command('secure',{enabled:false});
  await check('confirmed-delete-only-target','/admin/maintenance-records/'+id+'/delete',201,del(),{kind:'delete',id});await check('repeat-delete-is-not-an-idempotent-success','/admin/maintenance-records/'+id+'/delete',404,del());
 }finally{
  try{if(client)await client.close();}finally{
   try{if(server)await new Promise(resolve=>server.close(resolve));if(gateway)await gateway.close();}finally{
    if(ready?.ready){child.stdin.write(JSON.stringify({action:'stop'})+'\n');child.stdin.end();fixture.closed=await next();assert.equal(fixture.closed.listenerClosed,true);assert.equal(fixture.closed.normalShutdown,true);assert.deepEqual(fixture.closed.forbiddenEffects,[]);}else child.stdin.end();fixture.exit=await bounded(exit);assert.deepEqual(fixture.exit,{code:0,signal:null});log.end();
   }
  }
 }
}
}catch(error){failure={name:error.name,message:error.message};throw error;}
finally{writeFileSync(out+'/result.json',JSON.stringify({results,fixtures,failure,scope:'Actual selected maintenance/admission/session/CSRF/models with owned SQLite through direct/gateway/real MCP and native School hostname routing. Complete selected-table observations use textual IDs and digests for secret-shaped columns. Synthetic upstream429 and secure WSGI scheme do not qualify a real limiter, TLS, browser, normal factory, database concurrency/constraints, native platform or deployed persistence.'},null,2),{flag:'wx'});console.log(JSON.stringify({cases:results.length,failure,output:out}));}
