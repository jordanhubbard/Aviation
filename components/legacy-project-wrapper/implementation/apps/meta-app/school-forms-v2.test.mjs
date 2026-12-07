import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer,request as httpRequest} from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {createGateway,contract,sendJson} from './gateway.mjs';
const namespace='school-forms-v2';
const service=contract.services.find(value=>value.namespace===namespace);
const schema=JSON.parse(readFileSync(new URL('../flightschool/form-openapi-v2.json',import.meta.url),'utf8'));
async function listen(t,handler){
  const server=createServer(handler);
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  return `http://127.0.0.1:${server.address().port}`;
}
async function clientFor(t,edge){
  const client=new Client({name:'owned-v2-form-transport',version:'1'});
  await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));
  t.after(()=>client.close());return client;
}
test('v2 form discovery preserves the original native School owner and registers exact limits',async t=>{
  assert.equal(service.http,'/api/v2/school-forms');
  assert.equal(service.upstreamBasePath,'/api/v2/forms');assert.equal(service.nativeHost,false);
  assert.equal(service.mcpTool,'v2.school-forms.request');assert.equal(service.pageNamespace,'school');
  assert.equal(contract.services.filter(value=>value.nativeHost!==false).length,11);
  assert.equal(schema.info.version,'2.3.0');
  assert.equal(schema.paths['/health'].get.responses['200'].content['application/json'].schema.properties.version.const,schema.info.version);
  assert.deepEqual(Object.keys(schema.paths).sort(),["/admin/bookings","/admin/bookings/{booking_id}/delete","/admin/bookings/{booking_id}/edit","/admin/aircraft","/admin/aircraft/{aircraft_id}/delete","/admin/aircraft/{aircraft_id}/edit","/admin/maintenance-records","/admin/maintenance-records/{record_id}/delete","/admin/maintenance-records/{record_id}/edit","/admin/users","/admin/users/{account_id}/delete","/admin/users/{account_id}/edit","/aircraft-images/{name}","/booking","/health","/openapi.json","/recurring","/recurring-schedules","/waitlist"].sort());
  for(const path of ['/booking','/recurring','/recurring-schedules','/waitlist']){
    const post=schema.paths[path].post;
    assert.deepEqual(post.security,[{schoolSession:[]}]);assert.equal(post['x-csrf-required'],true);
    assert.equal(post['x-application-maximum-request-body-bytes'],65536);
    assert.equal(post['x-application-maximum-form-pairs'],16);
    assert.equal(post['x-application-maximum-decoded-key-utf8-bytes'],64);
    assert.equal(post['x-application-maximum-decoded-value-utf8-bytes'],16384);
    assert.equal(post['x-file-parts-accepted'],0);
    assert.deepEqual(Object.keys(post.requestBody.content),['application/x-www-form-urlencoded']);
    assert.equal(post.requestBody.content['application/x-www-form-urlencoded'].schema.additionalProperties,false);
    for(const status of ['400','411','413','415'])assert(post.responses[status]);
  }
  const dateFields=schema.paths['/recurring-schedules'].post.requestBody.content['application/x-www-form-urlencoded'].schema.properties;
  assert.equal(dateFields.start_date.format,'date');assert.equal(dateFields.start_date.maxLength,10);
  assert.equal(dateFields.end_date.maxLength,10);assert.equal(dateFields.start_time.maxLength,5);
  const dateRefusal=schema.paths['/recurring-schedules'].post.responses['422'].content;
  assert.deepEqual(dateRefusal['application/json'].schema.oneOf,[{$ref:'#/components/schemas/FormAdmissionError'},{$ref:'#/components/schemas/FormOutcome'}]);
  assert.equal(dateRefusal['text/html'].schema.type,'string');
  assert.equal(schema.paths['/recurring'].post.requestBody.content['application/x-www-form-urlencoded'].schema.properties.start_date.maxLength,16384);
  for(const path of ['/admin/aircraft','/admin/aircraft/{aircraft_id}/edit','/admin/aircraft/{aircraft_id}/delete']){
    const operations=schema.paths[path],post=operations.post,deletion=path.endsWith('/delete');
    assert.deepEqual(Object.keys(operations).sort(),['options','post']);
    assert.deepEqual(post.security,[{schoolSession:[]}]);assert.equal(post['x-csrf-required'],true);assert.deepEqual(operations.options.security,[]);
    assert.equal(post['x-application-maximum-request-body-bytes'],deletion?65536:6291456);
    assert.equal(post['x-application-maximum-form-pairs'],deletion?16:32);
    assert.equal(post['x-file-parts-accepted'],deletion?0:1);
    assert.equal(post['x-application-maximum-decoded-key-utf8-bytes'],64);assert.equal(post['x-application-maximum-decoded-value-utf8-bytes'],16384);
    assert.deepEqual(Object.keys(post.requestBody.content),deletion?['application/x-www-form-urlencoded']:['application/x-www-form-urlencoded','multipart/form-data']);
    if(!deletion){assert.equal(post['x-image-maximum-bytes'],5242880);assert.equal(post['x-multipart-header-buffer-maximum-bytes'],65536);}
    for(const content of Object.values(post.requestBody.content))assert.equal(content.schema.additionalProperties,false);
    for(const status of ['201','400','401','403','404','409','411','413','415','422','429','503'])assert(post.responses[status]);
  }
  for(const path of ['/admin/maintenance-records','/admin/maintenance-records/{record_id}/edit','/admin/maintenance-records/{record_id}/delete']){
    const {post,options}=schema.paths[path],deletion=path.endsWith('/delete');
    assert.deepEqual(post.security,[{schoolSession:[]}]);assert.deepEqual(options.security,[]);assert.equal(post['x-csrf-required'],true);
    assert.equal(post['x-application-maximum-request-body-bytes'],65536);assert.equal(post['x-application-maximum-form-pairs'],16);
    assert.equal(post['x-application-maximum-decoded-key-utf8-bytes'],64);assert.equal(post['x-application-maximum-decoded-value-utf8-bytes'],16384);assert.equal(post['x-file-parts-accepted'],0);assert.equal(post['x-application-maximum-json-response-utf8-bytes'],8192);
    assert.deepEqual(Object.keys(post.requestBody.content),['application/x-www-form-urlencoded']);const fields=post.requestBody.content['application/x-www-form-urlencoded'].schema;
    assert.equal(fields.additionalProperties,false);assert.deepEqual(fields.required,deletion?['confirm']:['aircraft_id','maintenance_type_id','performed_at']);
    assert.deepEqual(Object.keys(fields.properties).sort(),deletion?['confirm','csrf_token']:['aircraft_id','csrf_token','hobbs_hours','maintenance_type_id','notes','performed_at','status']);
    for(const status of ['201','400','401','403','404','409','411','413','415','422','429','503'])assert(post.responses[status]);
    if(!deletion)assert.deepEqual(fields.properties.status['x-known-values'],['pending','in_progress','completed','due']);
    else assert.deepEqual(fields.properties.confirm.enum,['delete']);
  }
  for(const path of ['/admin/bookings','/admin/bookings/{booking_id}/edit','/admin/bookings/{booking_id}/delete']){
    const {post,options}=schema.paths[path],deletion=path.endsWith('/delete'),editing=path.endsWith('/edit');
    assert.deepEqual(post.security,[{schoolSession:[]}]);assert.deepEqual(options.security,[]);assert.equal(post['x-csrf-required'],true);
    assert.equal(post['x-application-maximum-request-body-bytes'],65536);assert.equal(post['x-application-maximum-form-pairs'],16);assert.equal(post['x-file-parts-accepted'],0);assert.equal(post['x-application-maximum-json-response-utf8-bytes'],8192);
    const fields=post.requestBody.content['application/x-www-form-urlencoded'].schema;
    assert.equal(fields.additionalProperties,false);assert.deepEqual(fields.required,deletion?['confirm']:editing?[]:['student_id','aircraft_id','schedule_action','start_time','duration']);
    if(!deletion){assert.equal(fields.properties.student_id.anyOf[0].$ref,'#/components/schemas/BookingRecordId');assert.deepEqual(fields.properties.schedule_action.enum,editing?['keep','replace']:['replace']);assert.deepEqual(fields.properties.notes_action.enum,editing?['keep','replace']:['replace']);if(editing){assert.equal(fields.allOf.length,2);assert.deepEqual(fields.allOf[0].then.required,['start_time','duration']);}else assert.deepEqual(fields.properties.status.enum,['confirmed']);}
    for(const status of ['201','400','401','403','404','409','411','413','415','422','429','503'])assert(post.responses[status]);
  }
  const photos=schema.paths['/aircraft-images/{name}'];assert.deepEqual(Object.keys(photos).sort(),['get','head','options']);
  for(const method of ['get','head']){assert.deepEqual(photos[method].security,[]);assert.equal(photos[method]['x-maximum-response-bytes'],method==='get'?5242880:0);for(const status of ['200','404','503']){assert(photos[method].responses[status]);if(method==='head')assert.equal(photos.head.responses[status].content,undefined);}}
  assert.equal(photos.head['x-image-maximum-bytes'],5242880);
  assert.deepEqual(photos.options.security,[]);
  const calls=[];
  const origin=await listen(t,(req,res)=>{
    calls.push({path:req.url,cookie:req.headers.cookie});
    if(req.url==='/api/v2/forms/openapi.json')return sendJson(res,200,schema);
    if(req.url==='/account'){res.writeHead(302,{location:'/auth/login','set-cookie':'session=native; Path=/; HttpOnly'});return res.end('Native School');}
    sendJson(res,404,{error:'owned fixture miss'});
  });
  const bindings=Object.fromEntries(contract.services.map(value=>[value.namespace,{origin}]));
  const gateway=createGateway({bindings,appHosts:true});t.after(()=>gateway.close());
  const edge=await listen(t,async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'gateway miss'});});
  const catalog=await(await fetch(edge+'/api/v1/services')).json();
  assert.deepEqual(catalog.services.find(value=>value.namespace===namespace),service);
  assert.deepEqual(await(await fetch(edge+service.openapi.http)).json(),schema);
  assert((await(await fetch(edge+'/api/v1/openapi.json')).json()).paths[service.http+'/{path}']);
  const client=await clientFor(t,edge);
  assert((await client.listTools()).tools.some(value=>value.name===service.mcpTool));
  assert((await client.listResources()).resources.some(value=>value.uri===service.openapi.resource));
  assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);
  assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);
  const native=await new Promise((resolve,reject)=>{
    const url=new URL(edge);const req=httpRequest({hostname:url.hostname,port:url.port,path:'/account',headers:{host:'flightschool.jordanhubbard.net',cookie:'session=native-owner'}},res=>{res.resume();res.on('end',()=>resolve({status:res.statusCode,headers:res.headers}));});req.on('error',reject);req.end();
  });
  assert.equal(native.status,302);assert.equal(native.headers['x-aviation-namespace'],'school');
  assert.equal(native.headers['x-aviation-gateway'],'v1');assert.equal(native.headers.location,'/auth/login');
  assert.deepEqual(native.headers['set-cookie'],['session=native; Path=/; HttpOnly']);
  assert.equal(calls.at(-1).path,'/account');assert.equal(calls.at(-1).cookie,'session=native-owner');
});
test('v2 forwarding confines paths, rewrites application pages, isolates cookies and preserves 40 synthetic vectors',async t=>{
  let selected,expectedHost;const observed=[];
  const origin=await listen(t,async(req,res)=>{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    assert.equal(req.url,'/api/v2/forms'+selected.path);
    assert.equal(req.method,'POST');assert.equal(Buffer.concat(chunks).toString('utf8'),selected.body);
    assert.equal(req.headers.cookie,selected.cookie);assert.equal(req.headers['x-csrftoken'],selected.csrf);
    assert.equal(req.headers.authorization,undefined);assert.equal(req.headers.host,expectedHost);
    observed.push(selected.id);
    res.writeHead(selected.status,{'content-type':selected.contentType,'cache-control':'no-store','x-content-type-options':'nosniff','set-cookie':'session=owned; Path=/api/v2/forms; Secure; HttpOnly',...selected.headers});res.end(selected.reply);
  });
  const gateway=createGateway({bindings:{school:{origin},[namespace]:{origin}}});t.after(()=>gateway.close());
  const edge=await listen(t,async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'gateway miss'});});
  const client=await clientFor(t,edge);
  for(const path of ['/api/v1/school-forms-v2/booking','/api/v2/school-formsevil/booking']){
    assert.equal((await fetch(edge+path,{method:'POST',body:'owned',redirect:'manual'})).status,404);
  }
  assert.equal(observed.length,0);
  const modes=[['success',302],['csrf',400],['guest',302],['fields',400],['body',413],['type',415],['length',411],['conflict',409],['write',500],['rate',429]];
  for(const path of ['/booking','/recurring','/recurring-schedules','/waitlist'])for(const [mode,status]of modes){
    selected={id:path+':'+mode,path,status,body:'aircraft_id=1&notes=Caf%C3%A9',cookie:mode==='guest'?undefined:'session=owned',csrf:mode==='csrf'?undefined:'owned-csrf',contentType:mode==='csrf'?'text/html; charset=utf-8':'application/json; charset=utf-8',headers:status===302?{location:mode==='guest'?'/auth/login':'/dashboard?kind='+path.slice(1)}:status===429?{'retry-after':'9'}:{},reply:mode==='csrf'?'<p>Invalid CSRF token.</p>':JSON.stringify({status:status<400?'success':'error',mode})};
    const headers={'content-type':'application/x-www-form-urlencoded',...(selected.csrf?{'x-csrftoken':selected.csrf}:{})};
    expectedHost=new URL(origin).host;
    const direct=await fetch(origin+'/api/v2/forms'+path,{method:'POST',body:selected.body,redirect:'manual',headers:{...headers,...(selected.cookie?{cookie:selected.cookie}:{})}});
    const directBody=await direct.text();expectedHost='flightschool.jordanhubbard.net';
    const http=await fetch(edge+service.http+path,{method:'POST',body:selected.body,redirect:'manual',headers:{...headers,cookie:'aviation_school_session=foreign; '+(selected.cookie?'aviation_school-forms-v2_'+selected.cookie:'session=unscoped')}});
    const mcp=(await client.callTool({name:service.mcpTool,arguments:{method:'POST',path,body:selected.body,headers:{...headers,...(selected.cookie?{cookie:selected.cookie}:{})}}})).structuredContent;
    assert.equal(direct.status,status,selected.id);assert.equal(http.status,status,selected.id);assert.equal(mcp.status,status,selected.id);
    assert.equal(await http.text(),directBody,selected.id);assert.equal(mcp.body,directBody,selected.id);
    assert.equal(http.headers.get('x-aviation-gateway'),'v2');assert.equal(http.headers.get('x-aviation-namespace'),namespace);
    for(const name of ['content-type','cache-control','x-content-type-options','retry-after']){assert.equal(http.headers.get(name),direct.headers.get(name),selected.id);assert.equal(mcp.headers[name]||null,direct.headers.get(name),selected.id);}
    assert.equal(http.headers.get('set-cookie'),'aviation_school-forms-v2_session=owned; Secure; HttpOnly; Path=/api/v2/school-forms/');
    assert.equal(mcp.headers['set-cookie'],direct.headers.get('set-cookie'));
    if(status===302){assert.equal(http.headers.get('location'),'/api/v1/school'+selected.headers.location);assert.equal(mcp.headers.location,'/api/v1/school'+selected.headers.location);}
  }
  assert.equal(observed.length,120);
});
test('versioned provider prefixes and page ownership fail closed on invalid operator metadata',()=>{
  const origin='http://127.0.0.1:1';
  assert.throws(()=>createGateway({bindings:{[namespace]:{origin,basePath:''}}}),/prefix must remain confined/);
  const mutated=change=>contract.services.map(value=>value.namespace===namespace?{...value,...change}:value);
  assert.throws(()=>createGateway({services:mutated({nativeHost:true})}),/native host/);
  assert.throws(()=>createGateway({services:mutated({pageNamespace:'planning'})}),/same application origin/);
  assert.throws(()=>createGateway({services:mutated({http:'/api/v1/school-forms'})}),/versioned service HTTP prefix/);
  assert.throws(()=>createGateway({services:mutated({direct:'https://flightschool.jordanhubbard.net'})}),/direct service URL/);
});
