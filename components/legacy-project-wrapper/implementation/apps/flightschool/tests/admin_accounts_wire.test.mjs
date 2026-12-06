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
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),out=mkdtempSync(join(tmpdir(),'aviation-account-wire-'));
const py=process.env.AVIATION_FLIGHTSCHOOL_TEST_PYTHON;assert(py,'Select isolated School Python');
const require=createRequire(root+'/apps/meta-app/package.json');
const {Client,StreamableHTTPClientTransport}=await import('file://'+require.resolve('@modelcontextprotocol/client'));
const {createGateway,contract,sendJson}=await import('file://'+root+'/apps/meta-app/gateway.mjs');
const service=contract.services.find(s=>s.namespace==='school-forms-v2'),results=[],fixtures=[],bodies=new Map();let failure;
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Owned account fixture deadline')),20000))]);}finally{clearTimeout(timer);}}
try{
for(const transport of ['direct','http','mcp','hostname']){
 const log=createWriteStream(out+'/'+transport+'.log',{flags:'wx'}),child=spawn(py,['-I','-B',fileURLToPath(new URL('./admin_accounts_wire_fixture.py',import.meta.url))],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});child.stderr.pipe(log);
 const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal}))),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const next=async()=>{const row=await bounded(lines.next());assert(!row.done);return JSON.parse(row.value);},command=async(action,values={})=>{child.stdin.write(JSON.stringify({action,...values})+'\n');return next();};
 let ready,server,gateway,client,session,csrf;const fixture={transport,pid:child.pid};fixtures.push(fixture);
 try{
  ready=await next();assert.equal(ready.syntheticOnly,true);assert.equal(ready.database,'sqlite:///:memory:');assert.equal(new URL(ready.origin).hostname,'127.0.0.1');assert.equal(ready.rows.users.length,3);({session,csrf}=ready);let edge=ready.origin;
  for(const path of ['/fixture-token','//fixture-token','/%2ffixture-token','/%2Ffixture-token']){const control=await fetch(ready.origin+path);assert.equal(control.status,404);await control.arrayBuffer();assert.deepEqual((await command('observe')).rows,ready.rows);results.push({transport,name:'private-http-control-refused',path,status:404,allStoredColumnsChecked:true});}
  if(transport!=='direct'){
   const bindings=Object.fromEntries(contract.services.map(s=>[s.namespace,{origin:ready.origin}]));gateway=createGateway({bindings,appHosts:transport==='hostname'});server=createServer(async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'owned account gateway miss'});});server.listen(0,'127.0.0.1');await once(server,'listening');edge='http://127.0.0.1:'+server.address().port;
   const catalog=await(await fetch(edge+'/api/v1/services')).json();assert.deepEqual(catalog.services.find(s=>s.namespace===service.namespace),service);assert((await(await fetch(edge+'/api/v1/openapi.json')).json()).paths[service.http+'/{path}']);
   if(transport==='mcp'){client=new Client({name:'owned-account-qualification',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));}
  }
  async function request(path,{method='GET',auth=true,token=true,body,headers:extra={}}={}){
   const headers={accept:'application/json',...(auth?{cookie:(transport==='http'?'aviation_school-forms-v2_session=':'session=')+session}:{}),...(method==='POST'&&token?{'x-csrftoken':token===true?csrf:token}:{}),...extra};
   if(client){const result=await client.callTool({name:service.mcpTool,arguments:{method,path,headers,...(body!==undefined?{body}:{})}});const value=result.structuredContent;assert(value,JSON.stringify(result));return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers};}
   if(transport==='hostname')return bounded(new Promise((resolve,reject)=>{
    const url=new URL(edge+'/api/v2/forms'+path);const req=httpRequest(url,{method,headers:{...headers,host:new URL(service.direct).host}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));});req.on('error',reject);req.end(body);
   }));
   const response=await fetch(edge+(transport==='http'?service.http:'/api/v2/forms')+path,{method,redirect:'manual',headers,body});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const schema=JSON.parse((await request('/openapi.json',{auth:false})).body);
  for(const path of ['/admin/users','/admin/users/{account_id}/edit','/admin/users/{account_id}/delete']){const op=schema.paths[path];assert(op.post&&op.options&&!op.get);assert.equal(op.post['x-csrf-required'],true);assert.equal(op.post['x-application-maximum-request-body-bytes'],65536);assert.deepEqual(op.post.security,[{schoolSession:[]}]);for(const status of ['400','401','403','404','409','411','413','415','422','429','503'])assert(op.post.responses[status]);}
  if(client){assert((await client.listResources()).resources.some(r=>r.uri===service.openapi.resource));assert((await client.listTools()).tools.some(r=>r.name===service.mcpTool));assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);}
  results.push({transport,name:'catalog-schema-resource-tools',qualified:true});
  const pagesService=contract.services.find(s=>s.namespace==='school');
  async function requestPage(path,{method='GET',auth=true}={}){
   const headers={accept:'text/html',...(auth?{cookie:(transport==='http'?'aviation_school_session=':'session=')+session}:{})};
   if(client){const result=await client.callTool({name:pagesService.mcpTool,arguments:{method,path,headers}});const value=result.structuredContent;assert(value);return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers};}
   if(transport==='hostname')return bounded(new Promise((resolve,reject)=>{
    const req=httpRequest(new URL(edge+path),{method,headers:{...headers,host:new URL(pagesService.direct).host}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));});req.on('error',reject);req.end();
   }));
   const response=await fetch(edge+(transport==='http'?pagesService.http:'')+path,{method,headers,redirect:'manual'});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const pageSchema=JSON.parse((await requestPage('/admin/audit-openapi.json',{auth:false})).body);assert.equal(pageSchema.info.version,'1.10.0');
  const pagePairs=[['/admin/users','/admin/users'],['/admin/instructors','/admin/instructors'],['/admin/user/create','/admin/user/create?type=instructor'],['/admin/user/{id}/edit','/admin/user/1/edit']];
  for(const [pattern]of pagePairs){const op=pageSchema.paths[pattern];assert(op.get&&op.head&&op.options);assert.equal(op.get['x-read-only'],true);assert.equal(op.get['x-maximum-database-rows'],null);assert.deepEqual(op.get.security,[{schoolSession:[]}]);}
  if(client){assert((await client.listTools()).tools.some(t=>t.name===pagesService.mcpTool));assert((await client.listResources()).resources.some(r=>r.uri===pagesService.openapi.resource));assert.deepEqual(JSON.parse((await client.readResource({uri:pagesService.openapi.resource})).contents[0].text),pageSchema);assert.deepEqual(JSON.parse((await client.callTool({name:pagesService.openapi.describeTool,arguments:{}})).content[0].text),pageSchema);}
  results.push({transport,name:'legacy-page-schema-resource-tools',qualified:true});
  for(const [actor,status]of [[3,200],[1,302],[2,302],[0,302]]){
   ({session,csrf}=await command('identity',{actor}));
   for(const [index,[,path]]of pagePairs.entries()){
    const before=(await command('observe')).rows,response=await requestPage(path),after=(await command('observe')).rows;assert.equal(response.status,status,'page actor'+actor+':'+path);assert.deepEqual(after,before);
    const text=response.body.toString('utf8');
    if(status===200){
     const normalized=text.replace(/(<input\b[^>]*\bname="csrf_token"[^>]*\bvalue=")[^"]*(")/g,'$1__CSRF__$2');const digest=createHash('sha256').update(normalized).digest('hex');const key='legacy-page-'+index;
     if(transport==='direct')bodies.set(key,digest);else assert.equal(digest,bodies.get(key),key+' HTML equivalence apart from CSRF');assert(!text.includes('name="password" value="'));assert(text.includes('/api/v2/forms/admin/users'));
    }else{assert(response.headers.location);const location=response.headers.location.replace(/^\/api\/v1\/school/,'');assert(actor===0?location.startsWith('/auth/login'):location==='/');assert(!text.includes('1@example.invalid'));}
    results.push({transport,name:'legacy-page-'+index+'-actor-'+actor,status,allStoredColumnsChecked:true,ephemeralCsrfOnlyNormalization:status===200});
   }
  }
  ({session,csrf}=await command('identity',{actor:3}));
  for(const [index,[,path]]of pagePairs.entries())for(const method of ['HEAD','OPTIONS']){
   const before=(await command('observe')).rows,response=await requestPage(path,{method,auth:method!=='OPTIONS'});assert.equal(response.status,200);if(method==='HEAD')assert.equal(response.body.length,0);else assert(response.headers.allow.includes('GET'));assert.deepEqual((await command('observe')).rows,before);results.push({transport,name:'legacy-page-'+index+'-'+method,status:200,allStoredColumnsChecked:true});
  }
  const values=(changes={})=>new URLSearchParams({role:'instructor',email:'owned-wire@example.com',first_name:'Owned',last_name:'Wire',phone:'wire',status:'active',student_id:'',certificates:'CFI',password:'owned-wire-password-123',...changes}).toString();
  const post=(changes={})=>({method:'POST',body:values(changes),headers:{'content-type':'application/x-www-form-urlencoded'}});
  const del=()=>({method:'POST',body:'confirm=delete',headers:{'content-type':'application/x-www-form-urlencoded'}});
  async function identity(actor){({session,csrf}=await command('identity',{actor}));}
  async function check(name,path,status,options={},effect){
   const before=(await command('observe')).rows,response=await request(path,options),after=(await command('observe')).rows;assert.equal(response.status,status,name+':'+transport);assert.deepEqual(after.bookings,before.bookings,name);
   if(effect?.kind==='create'){
    const old=new Set(before.users.map(r=>r.id)),added=after.users.filter(r=>!old.has(r.id));assert.equal(added.length,1,name);assert.equal(after.users.length,before.users.length+1,name);assert.deepEqual(after.users.filter(r=>old.has(r.id)),before.users,name);assert(added[0].passwordHashSHA256);for(const [key,value]of Object.entries(effect.fields))assert.equal(added[0][key],value,name);
   }else if(effect?.kind==='edit'){
    const expected=structuredClone(before);Object.assign(expected.users.find(r=>r.id===effect.id),effect.fields);assert.deepEqual(after,expected,name);
   }else if(effect?.kind==='delete'){assert.deepEqual(after.users,before.users.filter(r=>r.id!==effect.id),name);}
   else assert.deepEqual(after,before,name);
   assert(!response.body.includes(Buffer.from('owned-wire-password-123')));assert(!response.body.includes(Buffer.from('Owned account flush fault')));assert(!response.body.includes(Buffer.from('Owned failure after account commit')));
   const digest=createHash('sha256').update(response.body).digest('hex');if(transport==='direct')bodies.set(name,digest);else assert.equal(digest,bodies.get(name),name+' body equivalence');
   if([201,401,403,404,409,422,503].includes(status)){const value=JSON.parse(response.body);assert.equal(value.outcome,status===201?'saved':status===503?'unconfirmed':'refused');assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.headers['x-content-type-options'],'nosniff');if(status===201)assert.equal(value.next,'/admin/users');else assert.equal(value.next,undefined);}
   results.push({transport,name,status,allStoredColumnsChecked:true,expectedEffect:effect?.kind||'none',responseSHA256:digest});return response;
  }
  const operations=[['create','/admin/users',()=>post()],['edit','/admin/users/1/edit',()=>post()],['delete','/admin/users/1/delete',()=>del()]];
  for(const [kind,path,make]of operations){
   await check('get-refuses-'+kind,path,405);await check('head-refuses-'+kind,path,405,{method:'HEAD'});const options=await check('public-options-'+kind,path,200,{method:'OPTIONS',auth:false});assert(options.headers.allow.includes('POST'));
   await check('missing-csrf-'+kind,path,400,{...make(),token:false});await check('bad-csrf-'+kind,path,400,{...make(),token:'owned-bad'});
  }
  for(const [actor,status,label]of [[0,401,'guest-valid-csrf'],[1,403,'student-not-admin'],[2,403,'instructor-not-admin']]){
   await identity(actor);for(const [kind,path,make]of operations)await check(label+'-'+kind,path,status,make());
  }
  await identity(3);await check('transport-identity-is-not-school-session','/admin/users',400,{...post(),auth:false});
  await check('missing-password','/admin/users',422,post({password:''}));await check('admin-role-refusal','/admin/users',422,post({role:'admin'}));await check('unknown-privilege-field','/admin/users',400,post({is_admin:'true'}));await check('oversize-body','/admin/users',413,{...post(),body:'x='+('x'.repeat(65537))});await check('unsupported-json','/admin/users',415,{...post(),body:'{}',headers:{'content-type':'application/json'}});
  await check('create-instructor','/admin/users',201,post(),{kind:'create',fields:{email:'owned-wire@example.com',role:'instructor',is_instructor:true,is_admin:false,certificates:'CFI',student_id:null,status:'active'}});
  await check('duplicate-email','/admin/users',409,post());
  await check('edit-instructor','/admin/users/4/edit',201,post({email:'owned-edited@example.com',first_name:'Updated',status:'inactive',certificates:'CFII',password:''}),{kind:'edit',id:'4',fields:{email:'owned-edited@example.com',first_name:'Updated',status:'inactive',certificates:'CFII'}});
  await check('role-change-refused','/admin/users/4/edit',422,post({role:'student',certificates:'',password:''}));
  const adminBefore=(await command('observe')).rows.users.find(r=>r.id==='3');
  await check('edit-admin-profile','/admin/users/3/edit',201,post({role:adminBefore.role,email:'owned-admin-profile@example.com',first_name:adminBefore.first_name,last_name:adminBefore.last_name,phone:'Admin profile',student_id:'',certificates:'',password:''}),{kind:'edit',id:'3',fields:{phone:'Admin profile',email:'owned-admin-profile@example.com'}});
  await check('admin-role-change-refused','/admin/users/3/edit',422,post({role:adminBefore.role==='admin'?'student':'admin',student_id:'',certificates:'',password:''}));
  await check('admin-owned-field-refused','/admin/users/3/edit',422,post({role:adminBefore.role,student_id:'NEW',certificates:'',password:''}));
  await check('admin-privilege-input-refused','/admin/users/3/edit',400,post({role:adminBefore.role,student_id:'',certificates:'',password:'',is_admin:'false'}));
  await check('referenced-student','/admin/users/1/delete',409,del());await check('referenced-instructor','/admin/users/2/delete',409,del());await check('admin-target','/admin/users/3/delete',403,del());await check('missing-target','/admin/users/999/delete',404,del());await check('noncanonical-target','/admin/users/04/delete',404,del());
  await command('fault',{enabled:true});await check('precommit-fault','/admin/users',503,post({email:'owned-precommit@example.com'}));await command('fault',{enabled:false});
  await command('postcommit',{enabled:true});await check('postcommit-fault','/admin/users',503,post({email:'owned-unconfirmed@example.com'}),{kind:'create',fields:{email:'owned-unconfirmed@example.com'}});await command('postcommit',{enabled:false});
  await check('delete-unreferenced','/admin/users/4/delete',201,del(),{kind:'delete',id:'4'});await check('delete-repeat-refused','/admin/users/4/delete',404,del());
  await command('rate',{enabled:true});const rate=await check('synthetic-upstream-rate','/admin/users',429,post({email:'owned-rate@example.com'}));assert.equal(rate.headers['retry-after'],'9');await command('rate',{enabled:false});
  await command('secure',{enabled:true});await check('secure-missing-referer','/admin/users',400,post({email:'owned-secure@example.com'}));await check('secure-foreign-referer','/admin/users',400,{...post({email:'owned-secure@example.com'}),headers:{...post().headers,referer:'https://foreign.invalid/admin/users'}});
  await check('secure-canonical-referer','/admin/users',201,{...post({email:'owned-secure@example.com'}),headers:{...post().headers,referer:(transport==='direct'?ready.origin.replace('http:','https:'):new URL(service.direct).origin)+'/admin/users'}},{kind:'create',fields:{email:'owned-secure@example.com'}});await command('secure',{enabled:false});
 }finally{
  try{if(client)await client.close();}finally{
   try{if(server)await new Promise(resolve=>server.close(resolve));if(gateway)await gateway.close();}finally{
    if(ready){child.stdin.write(JSON.stringify({action:'stop'})+'\n');child.stdin.end();fixture.closed=await next();assert.equal(fixture.closed.listenerClosed,true);assert.equal(fixture.closed.normalShutdown,true);}else child.stdin.end();fixture.exit=await bounded(exit);assert.deepEqual(fixture.exit,{code:0,signal:null});log.end();
   }
  }
 }
}
}catch(error){failure={name:error.name,message:error.message};throw error;}
finally{writeFileSync(out+'/result.json',JSON.stringify({results,fixtures,failure,scope:'Actual selected account/admission/session/CSRF/models with owned SQLite through actual direct/gateway/real MCP and native School hostname routing. Synthetic upstream429 and secure WSGI scheme are controlled observations, not a real limiter or TLS/native/deployed proof.'},null,2),{flag:'wx'});console.log(JSON.stringify({cases:results.length,failure,output:out}));}
