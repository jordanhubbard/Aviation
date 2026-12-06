import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtempSync,writeFileSync,createWriteStream} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),out=mkdtempSync(join(tmpdir(),'aviation-cancel-wire-'));const py=process.env.AVIATION_FLIGHTSCHOOL_TEST_PYTHON;assert(py,'Select the isolated FlightSchool test Python');
const require=createRequire(root+'/apps/meta-app/package.json');
const {Client,StreamableHTTPClientTransport}=await import('file://'+require.resolve('@modelcontextprotocol/client'));
const {createGateway,contract,sendJson}=await import('file://'+root+'/apps/meta-app/gateway.mjs');
const service=contract.services.find(s=>s.namespace==='school'),results=[],fixtures=[];let failure;
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Owned fixture deadline')),20000))]);}finally{clearTimeout(timer);}}
try{
for(const transport of ['direct','http','mcp']){
 const log=createWriteStream(out+'/'+transport+'.log',{flags:'wx'}),child=spawn(py,['-I','-B',fileURLToPath(new URL('./cancellation_wire_fixture.py',import.meta.url)),'UTC'],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});child.stderr.pipe(log);
 const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal}))),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const next=async()=>{const row=await bounded(lines.next());assert(!row.done);return JSON.parse(row.value);},command=async(action,values={})=>{child.stdin.write(JSON.stringify({action,...values})+'\n');return next();};
 let ready,server,gateway,client,session,csrf;const fixture={transport,pid:child.pid};fixtures.push(fixture);
 try{
  ready=await next();assert.equal(ready.syntheticOnly,true);assert.equal(ready.database,'sqlite:///:memory:');assert.equal(new URL(ready.origin).hostname,'127.0.0.1');assert.equal(ready.rows.booking.length,7);({session,csrf}=ready);let edge=ready.origin;
  if(transport!=='direct'){
   gateway=createGateway({bindings:{school:{origin:ready.origin}}});server=createServer(async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'owned gateway miss'});});server.listen(0,'127.0.0.1');await once(server,'listening');edge='http://127.0.0.1:'+server.address().port;
   const catalog=await (await fetch(edge+'/api/v1/services')).json();assert(JSON.stringify(catalog).includes(service.openapi.resource));const schema=await (await fetch(edge+'/api/v1/openapi.json')).json();assert(schema.paths[service.http+'/{path}']);
   if(transport==='mcp'){client=new Client({name:'owned-cancellation-qualification',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));}
  }
  async function request(path,{method='GET',auth=true,token=true,body,headers:extra={}}={}){
   const headers={accept:'*/*',...(auth?{cookie:(transport==='http'?'aviation_school_session=':'session=')+session}:{}),...(method==='POST'&&token?{'x-csrftoken':token===true?csrf:token}:{}),...extra};
   if(client){const result=await client.callTool({name:service.mcpTool,arguments:{method,path,headers,...(body!==undefined?{body}:{})}});const value=result.structuredContent;assert(value,JSON.stringify(result));return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers};}
   const response=await fetch(edge+(transport==='http'?service.http:'')+path,{method,redirect:'manual',headers,body});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const schema=JSON.parse((await request('/admin/audit-openapi.json',{auth:false})).body);assert.equal(schema.info.version,'1.11.0');const operation=schema.paths['/{booking_id}/cancel'];assert(operation.post&&operation.options&&!operation.get&&!operation.head);assert.equal(operation.post['x-csrf-required'],true);assert.equal(operation.post['x-application-rate-limit'],null);assert.equal(operation.post['x-application-urlencoded-body-limit-bytes'],null);assert.deepEqual(operation.post.security,[{schoolSession:[]}]);
  if(client){assert((await client.listResources()).resources.some(v=>v.uri===service.openapi.resource));assert((await client.listTools()).tools.some(v=>v.name===service.mcpTool));assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);}
  results.push({transport,name:'catalog-schema-resource-tools',qualified:true});
  async function identity(actor){({session,csrf}=await command('identity',{actor}));}
  async function check(name,path,status,options={},cancelId){
   const before=(await command('observe')).rows,response=await request(path,options),after=(await command('observe')).rows;assert.equal(response.status,status,name+':'+transport);
   if(cancelId!==undefined){const expected=structuredClone(before),old=expected.booking.find(v=>v.id===cancelId),current=after.booking.find(v=>v.id===cancelId);assert(old&&current);assert(current.updated_at>=old.updated_at);old.status='cancelled';old.updated_at=current.updated_at;assert.deepEqual(after,expected,name);}else assert.deepEqual(after,before,name);
   if(status===302){const location=response.headers.location;assert(location);const local=location.replace(/^\/api\/v1\/school/,'');assert.equal(local.split('?')[0],options.location||'/dashboard',name);}
   results.push({transport,name,status,responseBytes:response.body.length,expectedTargetOnlyChange:cancelId!==undefined,allStoredFieldsChecked:true});return response;
  }
  await check('get-refuses','/1/cancel',405);await check('head-refuses','/1/cancel',405,{method:'HEAD'});const opts=await check('public-options','/1/cancel',200,{method:'OPTIONS',auth:false});assert(opts.headers.allow.includes('POST'));
  await check('missing-csrf','/1/cancel',400,{method:'POST',token:false});await check('bad-csrf','/1/cancel',400,{method:'POST',token:'owned-invalid'});await check('missing-record','/999/cancel',404,{method:'POST'});
  if(client)await check('transport-auth-does-not-grant-school','/1/cancel',400,{method:'POST',auth:false});
  await identity(2);await check('foreign-owner','/1/cancel',302,{method:'POST',location:'/list'});
  await identity(0);await check('guest-valid-csrf','/1/cancel',302,{method:'POST',location:'/auth/login'});
  await identity(1);await check('owner-cancel','/1/cancel',302,{method:'POST'},1);await check('owner-repeat-same-state','/1/cancel',302,{method:'POST'});
  await identity(2);await check('assigned-instructor','/2/cancel',302,{method:'POST'},2);
  await identity(3);await check('admin-other-owner','/6/cancel',302,{method:'POST'},6);await check('admin-confirmed-native-policy','/7/cancel',302,{method:'POST'},7);
  await identity(1);await command('fault',{enabled:true});const broken=await check('precommit-storage-failure','/4/cancel',500,{method:'POST'});assert(!broken.body.includes(Buffer.from('Owned cancellation storage failure')));await command('fault',{enabled:false});
  await check('legacy-json-extra-fields-header-csrf','/4/cancel',302,{method:'POST',body:JSON.stringify({student_id:2,status:'completed',unused:'legacy'}),headers:{'content-type':'application/json'}},4);
  await check('native-urlencoded-form-csrf','/5/cancel',302,{method:'POST',token:false,body:new URLSearchParams({csrf_token:csrf}).toString(),headers:{'content-type':'application/x-www-form-urlencoded'}},5);
  await check('legacy-ignored-extra-form-fields','/5/cancel',302,{method:'POST',token:false,body:new URLSearchParams({csrf_token:csrf,student_id:'2',status:'completed'}).toString(),headers:{'content-type':'application/x-www-form-urlencoded'}});
  await command('secure',{enabled:true});await check('secure-missing-referrer','/3/cancel',400,{method:'POST'});await check('secure-foreign-referrer','/3/cancel',400,{method:'POST',headers:{referer:'https://foreign.invalid/dashboard'}});await check('secure-matching-referrer','/3/cancel',302,{method:'POST',headers:{referer:(transport==='direct'?ready.origin.replace('http:','https:'):service.direct)+'/dashboard'}},3);await command('secure',{enabled:false});

 }finally{
  if(client)await client.close();if(server)await new Promise(resolve=>server.close(resolve));if(gateway)await gateway.close();
  if(ready){child.stdin.write(JSON.stringify({action:'stop'})+'\n');child.stdin.end();fixture.closed=await next();assert.equal(fixture.closed.listenerClosed,true);}else child.stdin.end();fixture.exit=await bounded(exit);assert.deepEqual(fixture.exit,{code:0,signal:null});log.end();
 }
}
}catch(error){failure={name:error.name,message:error.message};throw error;}
finally{writeFileSync(out+'/result.json',JSON.stringify({results,fixtures,failure,scope:'Actual selected cancellation/controller/decorator/models/CSRF/session/full base/schema in owned SQLite via actual direct/gateway/MCP. Controlled WSGI scheme tests strict-referrer behavior, not a TLS handshake. No normal factory/native/deployed proof.'},null,2),{flag:'wx'});console.log(JSON.stringify({cases:results.length,failure}));}
