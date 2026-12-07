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
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),out=mkdtempSync(join(tmpdir(),'aviation-fleet-wire-'));
const py=process.env.AVIATION_FLIGHTSCHOOL_TEST_PYTHON;assert(py,'Select isolated School Python');
const require=createRequire(root+'/apps/meta-app/package.json');
const {Client,StreamableHTTPClientTransport}=await import('file://'+require.resolve('@modelcontextprotocol/client'));
const {createGateway,contract,sendJson}=await import('file://'+root+'/apps/meta-app/gateway.mjs');
const service=contract.services.find(s=>s.namespace==='school-forms-v2'),pagesService=contract.services.find(s=>s.namespace==='school'),results=[],fixtures=[],bodies=new Map();let failure;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function bounded(p){let timer;try{return await Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error('Owned fleet fixture deadline')),20000))]);}finally{clearTimeout(timer);}}
function multipart(values,photo){
 const boundary='owned-fleet-wire-boundary',chunks=[];
 for(const[key,value]of Object.entries(values))chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`));
 if(photo)chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="image"; filename="../../photo.png"\r\nContent-Type: image/png\r\n\r\n`),photo,Buffer.from('\r\n'));
 chunks.push(Buffer.from(`--${boundary}--\r\n`));return {body:Buffer.concat(chunks),headers:{'content-type':'multipart/form-data; boundary='+boundary}};
}
try{
for(const transport of ['direct','http','mcp','hostname']){
 const log=createWriteStream(out+'/'+transport+'.log',{flags:'wx'}),child=spawn(py,['-I','-B',fileURLToPath(new URL('./aircraft_admin_wire_fixture.py',import.meta.url))],{env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'},stdio:['pipe','pipe','pipe']});child.stderr.pipe(log);
 const exit=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal}))),lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
 const next=async()=>{const row=await bounded(lines.next());assert(!row.done,'fixture exited before response');return JSON.parse(row.value);},command=async(action,values={})=>{child.stdin.write(JSON.stringify({action,...values})+'\n');return next();};
 let ready,server,gateway,client,session,csrf;const fixture={transport,pid:child.pid};fixtures.push(fixture);
 try{
  ready=await next();assert.equal(ready.syntheticOnly,true);assert.equal(ready.database,'sqlite:///:memory:');assert.equal(new URL(ready.origin).hostname,'127.0.0.1');assert.equal(ready.rows.aircraft.length,2);assert.deepEqual(ready.photos,[]);({session,csrf}=ready);let edge=ready.origin;
  for(const path of ['/fixture-token','//fixture-token','/%2ffixture-token','/%2Ffixture-token']){const control=await fetch(ready.origin+path);assert.equal(control.status,404);await control.arrayBuffer();assert.deepEqual((await command('observe')).rows,ready.rows);results.push({transport,name:'private-http-control-refused',path,status:404});}
  if(transport!=='direct'){
   const bindings=Object.fromEntries(contract.services.map(s=>[s.namespace,{origin:ready.origin}]));gateway=createGateway({bindings,appHosts:transport==='hostname'});server=createServer(async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'owned fleet gateway miss'});});server.listen(0,'127.0.0.1');await once(server,'listening');edge='http://127.0.0.1:'+server.address().port;
   const catalog=await(await fetch(edge+'/api/v1/services')).json();assert.deepEqual(catalog.services.find(s=>s.namespace===service.namespace),service);assert((await(await fetch(edge+'/api/v1/openapi.json')).json()).paths[service.http+'/{path}']);
   if(transport==='mcp'){client=new Client({name:'owned-fleet-qualification',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));}
  }
  async function request(path,{method='GET',auth=true,token=true,body,headers:extra={},page=false}={}){
   const selected=page?pagesService:service,prefix=page?'':'/api/v2/forms';
   const headers={accept:page?'text/html':'application/json',...(auth?{cookie:(transport==='http'?'aviation_'+selected.namespace+'_session=':'session=')+session}:{}),...(method==='POST'&&token?{'x-csrftoken':token===true?csrf:token}:{}),...extra};
   if(client){const result=await client.callTool({name:selected.mcpTool,arguments:{method,path,headers,...(body===undefined?{}:Buffer.isBuffer(body)?{body_base64:body.toString('base64')}:{body})}});const value=result.structuredContent;assert(value,JSON.stringify(result));return {status:value.status,body:Buffer.from(value.body,value.bodyEncoding==='base64'?'base64':'utf8'),headers:value.headers,bodyEncoding:value.bodyEncoding};}
   if(transport==='hostname')return bounded(new Promise((resolve,reject)=>{
    const req=httpRequest(new URL(edge+prefix+path),{method,headers:{...headers,host:new URL(pagesService.direct).host}},res=>{const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.on('end',()=>resolve({status:res.statusCode,body:Buffer.concat(chunks),headers:res.headers}));});req.on('error',reject);req.end(body);
   }));
   const response=await fetch(edge+(transport==='http'?selected.http:prefix)+path,{method,redirect:'manual',headers,body});return {status:response.status,body:Buffer.from(await response.arrayBuffer()),headers:Object.fromEntries(response.headers)};
  }
  const schema=JSON.parse((await request('/openapi.json',{auth:false})).body);
  for(const path of ['/admin/aircraft','/admin/aircraft/{aircraft_id}/edit','/admin/aircraft/{aircraft_id}/delete']){const op=schema.paths[path];assert(op.post&&op.options&&!op.get);assert.equal(op.post['x-csrf-required'],true);assert.deepEqual(op.post.security,[{schoolSession:[]}]);for(const status of ['400','401','403','404','409','411','413','415','422','429','503'])assert(op.post.responses[status]);}
  const publicOp=schema.paths['/aircraft-images/{name}'];assert(publicOp.get&&publicOp.head&&publicOp.options);assert.deepEqual(publicOp.get.security,[]);
  if(client){assert((await client.listResources()).resources.some(r=>r.uri===service.openapi.resource));assert((await client.listTools()).tools.some(r=>r.name===service.mcpTool));assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);}
  results.push({transport,name:'catalog-schema-resource-tools-public-asset-security',qualified:true});
  const pageSchema=JSON.parse((await request('/admin/audit-openapi.json',{page:true,auth:false})).body);assert.equal(pageSchema.info.version,'1.11.0');
  const pagePairs=[['/admin/aircraft','/admin/aircraft'],['/admin/aircraft/create','/admin/aircraft/create'],['/admin/aircraft/{id}/edit','/admin/aircraft/1/edit']];
  for(const[pattern]of pagePairs){const op=pageSchema.paths[pattern];assert(op.get&&op.head&&op.options);assert.equal(op.get['x-read-only'],true);assert.deepEqual(op.get.security,[{schoolSession:[]}]);}
  if(client){assert.deepEqual(JSON.parse((await client.readResource({uri:pagesService.openapi.resource})).contents[0].text),pageSchema);assert.deepEqual(JSON.parse((await client.callTool({name:pagesService.openapi.describeTool,arguments:{}})).content[0].text),pageSchema);}
  results.push({transport,name:'legacy-read-pages-discovery',qualified:true});
  for(const[actor,status]of [[3,200],[1,302],[2,302],[0,302]]){
   ({session,csrf}=await command('identity',{actor}));
   for(const[index,[,path]]of pagePairs.entries()){
    const before=await command('observe'),response=await request(path,{page:true});assert.equal(response.status,status,'page actor '+actor+' '+path);assert.deepEqual(await command('observe'),before);
    if(status===200){const normalized=response.body.toString().replace(/(<input\b[^>]*\bname="csrf_token"[^>]*\bvalue=")[^"]*(")/g,'$1__CSRF__$2'),digest=sha(normalized),key='page-'+index;if(transport==='direct')bodies.set(key,digest);else assert.equal(digest,bodies.get(key),key+' HTML equivalence apart from CSRF');assert(normalized.includes('/api/v2/forms/admin/aircraft'));}
    else assert(response.headers.location);
    results.push({transport,name:'page-'+index+'-actor-'+actor,status,allSelectedTablesAndPhotosChecked:true});
   }
  }
  ({session,csrf}=await command('identity',{actor:3}));
  for(const[,path]of pagePairs)for(const method of ['HEAD','OPTIONS']){const before=await command('observe'),response=await request(path,{page:true,method,auth:method!=='OPTIONS'});assert.equal(response.status,200);if(method==='HEAD')assert.equal(response.body.length,0);else assert(response.headers.allow.includes('GET'));assert.deepEqual(await command('observe'),before);results.push({transport,name:'page-'+path+'-'+method,status:200});}
  const values=(changes={})=>({registration:'G-WIRE',make:'Owned',model:'Wire',status:'available',rate_per_hour:'125.5',image_action:'preserve',...changes});
  const post=(changes={})=>({method:'POST',body:new URLSearchParams(values(changes)).toString(),headers:{'content-type':'application/x-www-form-urlencoded'}});
  const upload=(photo,changes={})=>({method:'POST',...multipart(values({image_action:'upload',...changes}),photo)});
  const del=()=>({method:'POST',body:'confirm=delete',headers:{'content-type':'application/x-www-form-urlencoded'}});
  async function check(name,path,status,options={},effect){
   const before=await command('observe'),response=await request(path,options),after=await command('observe');assert.equal(response.status,status,name+':'+transport+' '+response.body.toString().slice(0,180));
   if(!effect)assert.deepEqual(after,before,name);
   else{
    const unrelated=structuredClone(after.rows);unrelated.aircraft=before.rows.aircraft;assert.deepEqual(unrelated,before.rows,name+' unrelated selected tables');
    if(effect.kind==='create'){const ids=new Set(before.rows.aircraft.map(r=>r.id)),added=after.rows.aircraft.filter(r=>!ids.has(r.id));assert.equal(added.length,1);assert.deepEqual(after.rows.aircraft.filter(r=>ids.has(r.id)),before.rows.aircraft);for(const[key,value]of Object.entries(effect.fields||{}))assert.equal(added[0][key],value,name);}
    else if(effect.kind==='edit'){const expected=structuredClone(before.rows.aircraft);Object.assign(expected.find(r=>r.id===effect.id),effect.fields);assert.deepEqual(after.rows.aircraft,expected,name);}
    else if(effect.kind==='delete')assert.deepEqual(after.rows.aircraft,before.rows.aircraft.filter(r=>r.id!==effect.id));
    if(effect.photo==='added'){assert.equal(after.photos.length,before.photos.length+1);for(const p of before.photos)assert.deepEqual(after.photos.find(q=>q.name===p.name),p);assert.equal(after.photoRootMode,448);const fresh=after.photos.find(p=>!before.photos.some(q=>q.name===p.name));assert.equal(fresh.mode,384);assert.equal(fresh.links,1);}
    else assert.deepEqual(after.photos,before.photos);
   }
   assert(!response.body.includes(Buffer.from('Owned fleet flush fault')));assert(!response.body.includes(Buffer.from('Owned failure after fleet commit')));
   const digest=sha(response.body);if(transport==='direct')bodies.set(name,digest);else assert.equal(digest,bodies.get(name),name+' body equivalence');
   if([201,401,403,404,409,422,503].includes(status)){const value=JSON.parse(response.body);assert.equal(value.outcome,status===201?'saved':status===503?'unconfirmed':'refused');assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.headers['x-content-type-options'],'nosniff');assert.equal(value.next,status===201?'/admin/aircraft':undefined);}
   results.push({transport,name,status,allSelectedTablesAndPhotosChecked:true,expectedEffect:effect?.kind||'none',responseSHA256:digest});return {response,before,after};
  }
  const operations=[['create','/admin/aircraft',()=>post()],['edit','/admin/aircraft/1/edit',()=>post()],['delete','/admin/aircraft/1/delete',()=>del()]];
  for(const[kind,path,make]of operations){await check('get-refuses-'+kind,path,405);await check('head-refuses-'+kind,path,405,{method:'HEAD'});const {response}=await check('public-options-'+kind,path,200,{method:'OPTIONS',auth:false});assert(response.headers.allow.includes('POST'));await check('missing-csrf-'+kind,path,400,{...make(),token:false});await check('bad-csrf-'+kind,path,400,{...make(),token:'owned-bad'});}
  for(const[actor,status,label]of [[0,401,'guest'],[1,403,'student'],[2,403,'instructor']]){({session,csrf}=await command('identity',{actor}));for(const[kind,path,make]of operations)await check(label+'-'+kind,path,status,make());}
  ({session,csrf}=await command('identity',{actor:3}));
  await check('transport-auth-is-not-school-session','/admin/aircraft',400,{...post(),auth:false});
  await check('invalid-registration','/admin/aircraft',422,post({registration:'../cache'}));await check('numeric-underflow','/admin/aircraft',422,post({rate_per_hour:'1e-9999'}));await check('unknown-field','/admin/aircraft',400,post({unknown:'x'}));await check('duplicate-field','/admin/aircraft',400,{...post(),body:post().body+'&make=duplicate'});await check('urlencoded-cap','/admin/aircraft',413,{...post(),body:'x='+'x'.repeat(65537)});await check('unsupported-json','/admin/aircraft',415,{...post(),body:'{}',headers:{'content-type':'application/json'}});
  const photo=Buffer.from((await command('image')).body_base64,'base64');
  await check('malformed-image','/admin/aircraft',422,upload(Buffer.from('owned invalid image')));
  for(const kind of ['area','wide']){const vector=await command('image',{kind});await check('photo-'+kind+'-cap','/admin/aircraft',413,upload(Buffer.from(vector.body_base64,'base64')));}
  const created=await check('create-upload-zero-negative-historical','/admin/aircraft',201,upload(photo,{year:'1900',hobbs_time:'0',tach_time:'12.5',time_to_next_oil_change:'0',time_to_next_100hr:'-2.5',last_maintenance:'2024-02-29',date_of_next_annual:'2027-03-01',ifr_equipped:'on',gps:'on',autopilot:'on'}),{kind:'create',photo:'added',fields:{registration:'G-WIRE',year:1900,hobbs_time:0,tach_time:12.5,time_to_next_oil_change:0,time_to_next_100hr:-2.5,ifr_equipped:true,gps:true,autopilot:true}});
  const saved=created.after.rows.aircraft.find(r=>r.registration==='G-WIRE'),id=saved.id,name=saved.image_filename.slice(3),stored=created.after.photos.find(p=>p.name===name);assert.match(name,/^[a-f0-9]{32}\.png$/);
  for(const method of ['GET','HEAD','OPTIONS']){const before=await command('observe'),response=await request('/aircraft-images/'+name,{method,auth:false});assert.equal(response.status,200);if(method==='GET'){assert.equal(sha(response.body),stored.sha256);assert.equal(response.headers['content-type'],'image/png');assert.equal(response.headers['x-content-type-options'],'nosniff');assert(response.headers['cache-control'].includes('immutable'));if(client)assert.equal(response.bodyEncoding,'base64');if(transport==='direct')bodies.set('canonical-photo',sha(response.body));else assert.equal(sha(response.body),bodies.get('canonical-photo'));}else if(method==='HEAD')assert.equal(response.body.length,0);assert.deepEqual(await command('observe'),before);results.push({transport,name:'public-photo-'+method,status:200,storedBytesChecked:method==='GET'});}
  for(const bad of ['not-a-name.png','a'.repeat(32)+'.png'])for(const method of ['GET','HEAD']){const before=await command('observe'),response=await request('/aircraft-images/'+bad,{auth:false,method});assert.equal(response.status,404);if(method==='HEAD')assert.equal(response.body.length,0);assert.equal(response.headers['cache-control'],'no-store');assert.equal(response.headers['x-content-type-options'],'nosniff');const errorKey='photo404-'+method+'-'+bad,digest=sha(response.body);if(transport==='direct')bodies.set(errorKey,digest);else assert.equal(digest,bodies.get(errorKey));assert.deepEqual(await command('observe'),before);results.push({transport,name:'missing-or-invalid-photo-'+method,status:404,bodyless:method==='HEAD',responseSHA256:digest});}
  await check('duplicate-registration','/admin/aircraft',409,upload(photo));
  await check('edit-clear-photo-and-nullables','/admin/aircraft/'+id+'/edit',201,post({image_action:'remove',year:'',hobbs_time:'',tach_time:'',time_to_next_oil_change:'',time_to_next_100hr:'',last_maintenance:'',date_of_next_annual:''}),{kind:'edit',id,fields:{image_filename:'v2:none',year:null,hobbs_time:null,tach_time:null,time_to_next_oil_change:null,time_to_next_100hr:null,last_maintenance:null,date_of_next_annual:null,ifr_equipped:false,gps:false,autopilot:false}});
  await check('mapped-cancelled-booking-reference','/admin/aircraft/1/delete',409,del());
  await check('missing-aircraft','/admin/aircraft/999/edit',404,post());await check('delete-needs-confirmation','/admin/aircraft/'+id+'/delete',422,{...del(),body:'confirm=no'});
  await command('fault',{enabled:true});await check('known-precommit-fault','/admin/aircraft',503,post({registration:'G-FAULT'}));await command('fault',{enabled:false});
  await command('postcommit',{enabled:true});await check('postcommit-unconfirmed','/admin/aircraft',503,post({registration:'G-LOST'}),{kind:'create',fields:{registration:'G-LOST'}});await command('postcommit',{enabled:false});
  await command('rate',{enabled:true});const rate=await check('controlled-upstream429','/admin/aircraft',429,post());assert.equal(rate.response.headers['retry-after'],'9');await command('rate',{enabled:false});
  await command('secure',{enabled:true});await check('secure-missing-referer','/admin/aircraft',400,post({registration:'G-TLS'}));await check('secure-foreign-referer','/admin/aircraft',400,{...post({registration:'G-TLS'}),headers:{...post().headers,referer:'https://foreign.invalid/admin/aircraft'}});await check('secure-canonical-referer','/admin/aircraft',201,{...post({registration:'G-TLS'}),headers:{...post().headers,referer:(transport==='direct'?ready.origin.replace('http:','https:'):new URL(service.direct).origin)+'/admin/aircraft'}},{kind:'create',fields:{registration:'G-TLS'}});await command('secure',{enabled:false});
  await check('delete-unreferenced-retains-photo','/admin/aircraft/'+id+'/delete',201,del(),{kind:'delete',id});
  // Base64 and JSON overhead meet the MCP transport's 4 MiB envelope limit
  // before the separate gateway decoded-body limit. HTTP still accepts this
  // otherwise valid PNG and canonicalizes it to the small public PNG.
  const large=Buffer.concat([photo,Buffer.alloc(4*1024*1024+1-photo.length)]),before=await command('observe');
  let largeStatus;
  if(client){await assert.rejects(()=>request('/admin/aircraft',upload(large,{registration:'G-LARGE'})),error=>error.data?.status===413&&error.data.text.includes('4194304'));largeStatus=413;assert.deepEqual(await command('observe'),before);}
  else{const response=await request('/admin/aircraft',upload(large,{registration:'G-LARGE'})),after=await command('observe');largeStatus=response.status;assert.equal(response.status,201);assert.equal(after.rows.aircraft.length,before.rows.aircraft.length+1);assert.equal(after.photos.length,before.photos.length+1);const fresh=after.photos.find(p=>!before.photos.some(q=>q.name===p.name));assert.equal(fresh.mode,384);assert.equal(fresh.sha256,stored.sha256);}
  results.push({transport,name:'separate-mcp-envelope4MiB-http5MiB-photo-bounds',status:largeStatus,bodyBytes:large.length,scope:'MCP JSON envelope413 precedes decoded-body cap; base64 and metadata consume envelope capacity. HTTP photo acceptance remains separately bounded.'});
  // Set up the same larger canonical photo through owned direct HTTP because
  // MCP's envelope cannot carry its upload. Read it through each target path.
  const responseVector=Buffer.from((await command('image',{kind:'response'})).body_base64,'base64'),setup=upload(responseVector,{registration:'G-READ'}),setupBefore=await command('observe');
  const setupResponse=await fetch(ready.origin+'/api/v2/forms/admin/aircraft',{method:'POST',headers:{...setup.headers,cookie:'session='+session,'x-csrftoken':csrf,accept:'application/json'},body:setup.body,redirect:'manual'});assert.equal(setupResponse.status,201);await setupResponse.arrayBuffer();
  const setupAfter=await command('observe'),record=setupAfter.rows.aircraft.find(r=>r.registration==='G-READ'),asset=setupAfter.photos.find(p=>p.name===record.image_filename.slice(3));assert(asset.bytes>4*1024*1024&&asset.bytes<=5*1024*1024);assert.equal(setupAfter.rows.aircraft.length,setupBefore.rows.aircraft.length+1);assert.equal(setupAfter.photos.length,setupBefore.photos.length+1);
  const largeRead=await request('/aircraft-images/'+asset.name,{auth:false});
  if(client){assert.equal(largeRead.status,502);assert.equal(JSON.parse(largeRead.body).error.code,'response_too_large');}else{assert.equal(largeRead.status,200);assert.equal(largeRead.body.length,asset.bytes);assert.equal(sha(largeRead.body),asset.sha256);if(transport==='direct')bodies.set('large-photo',asset.sha256);else assert.equal(asset.sha256,bodies.get('large-photo'));}
  const largeHead=await request('/aircraft-images/'+asset.name,{auth:false,method:'HEAD'});assert.equal(largeHead.status,200);assert.equal(largeHead.body.length,0);assert.equal(Number(largeHead.headers['content-length']),asset.bytes);assert(largeHead.headers['cache-control'].includes('immutable'));results.push({transport,name:'large-public-photo-HEAD-bodyless-including-mcp',status:200,canonicalBytes:asset.bytes,responseBytes:0});
  assert.deepEqual(await command('observe'),setupAfter);results.push({transport,name:'public-photo-http5MiB-vs-mcp-response4MiB',status:largeRead.status,canonicalBytes:asset.bytes,canonicalSHA256:asset.sha256,setupViaOwnedDirectHTTP:true,readDoesNotChangeSelectedTablesOrPhotos:true});

 }finally{
  try{if(client)await client.close();}finally{
   try{if(server)await new Promise(resolve=>server.close(resolve));if(gateway)await gateway.close();}finally{
    if(ready){child.stdin.write(JSON.stringify({action:'stop'})+'\n');child.stdin.end();fixture.closed=await next();assert.equal(fixture.closed.listenerClosed,true);assert.equal(fixture.closed.ownedPhotoRootRemoved,true);assert.equal(fixture.closed.normalShutdown,true);}else child.stdin.end();fixture.exit=await bounded(exit);assert.deepEqual(fixture.exit,{code:0,signal:null});log.end();
   }
  }
 }
}
}catch(error){failure={name:error.name,message:error.message};throw error;}
finally{writeFileSync(out+'/result.json',JSON.stringify({results,fixtures,failure,scope:'Actual selected fleet/admission/session/CSRF/models with owned SQLite/photos through direct/gateway/real MCP and native School hostname routing. Controlled upstream429 and secure WSGI scheme do not qualify a real limiter, TLS, native platform, browser or deployed persistence.'},null,2),{flag:'wx'});console.log(JSON.stringify({cases:results.length,failure,output:out}));}
