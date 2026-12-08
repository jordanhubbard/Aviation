// Private generic gateway regression: every exercised upstream is an owned loopback fixture.
// Preserved from the former School transport cohort; no retired app/schema is loaded.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {createGateway,sendJson} from './gateway.mjs';
const namespace='fixture-forms-v2';
const pages={namespace:'fixture-pages',app:'fixture-app',http:'/api/v1/fixture-pages',
  mcpTool:'v1.fixture-pages.request',direct:'https://fixture.example.test',
  description:'Synthetic page owner',healthPath:'/health'};
const service={namespace,app:'fixture-app',apiVersion:'v2',version:'2.0.0',nativeHost:false,
  http:'/api/v2/fixture-forms',mcpTool:'v2.fixture-forms.request',
  direct:'https://fixture.example.test/api/v2/forms',upstreamBasePath:'/api/v2/forms',
  pageNamespace:pages.namespace,description:'Synthetic versioned transport',healthPath:'/health'};
const services=[pages,service];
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
  const gateway=createGateway({services,bindings:{[pages.namespace]:{origin},[namespace]:{origin}}});t.after(()=>gateway.close());
  const edge=await listen(t,async(req,res)=>{if(!await gateway.handle(req,res))sendJson(res,404,{error:'gateway miss'});});
  const client=await clientFor(t,edge);
  for(const path of ['/api/v1/fixture-forms-v2/booking','/api/v2/fixture-formsevil/booking']){
    assert.equal((await fetch(edge+path,{method:'POST',body:'owned',redirect:'manual'})).status,404);
  }
  assert.equal(observed.length,0);
  const modes=[['success',302],['csrf',400],['guest',302],['fields',400],['body',413],['type',415],['length',411],['conflict',409],['write',500],['rate',429]];
  for(const path of ['/booking','/recurring','/recurring-schedules','/waitlist'])for(const [mode,status]of modes){
    selected={id:path+':'+mode,path,status,body:'aircraft_id=1&notes=Caf%C3%A9',cookie:mode==='guest'?undefined:'session=owned',csrf:mode==='csrf'?undefined:'owned-csrf',contentType:mode==='csrf'?'text/html; charset=utf-8':'application/json; charset=utf-8',headers:status===302?{location:mode==='guest'?'/auth/login':'/dashboard?kind='+path.slice(1)}:status===429?{'retry-after':'9'}:{},reply:mode==='csrf'?'<p>Invalid CSRF token.</p>':JSON.stringify({status:status<400?'success':'error',mode})};
    const headers={'content-type':'application/x-www-form-urlencoded',...(selected.csrf?{'x-csrftoken':selected.csrf}:{})};
    expectedHost=new URL(origin).host;
    const direct=await fetch(origin+'/api/v2/forms'+path,{method:'POST',body:selected.body,redirect:'manual',headers:{...headers,...(selected.cookie?{cookie:selected.cookie}:{})}});
    const directBody=await direct.text();expectedHost='fixture.example.test';
    const http=await fetch(edge+service.http+path,{method:'POST',body:selected.body,redirect:'manual',headers:{...headers,cookie:'aviation_fixture-pages_session=foreign; '+(selected.cookie?'aviation_fixture-forms-v2_'+selected.cookie:'session=unscoped')}});
    const mcp=(await client.callTool({name:service.mcpTool,arguments:{method:'POST',path,body:selected.body,headers:{...headers,...(selected.cookie?{cookie:selected.cookie}:{})}}})).structuredContent;
    assert.equal(direct.status,status,selected.id);assert.equal(http.status,status,selected.id);assert.equal(mcp.status,status,selected.id);
    assert.equal(await http.text(),directBody,selected.id);assert.equal(mcp.body,directBody,selected.id);
    assert.equal(http.headers.get('x-aviation-gateway'),'v2');assert.equal(http.headers.get('x-aviation-namespace'),namespace);
    for(const name of ['content-type','cache-control','x-content-type-options','retry-after']){assert.equal(http.headers.get(name),direct.headers.get(name),selected.id);assert.equal(mcp.headers[name]||null,direct.headers.get(name),selected.id);}
    assert.equal(http.headers.get('set-cookie'),'aviation_fixture-forms-v2_session=owned; Secure; HttpOnly; Path=/api/v2/fixture-forms/');
    assert.equal(mcp.headers['set-cookie'],direct.headers.get('set-cookie'));
    if(status===302){assert.equal(http.headers.get('location'),'/api/v1/fixture-pages'+selected.headers.location);assert.equal(mcp.headers.location,'/api/v1/fixture-pages'+selected.headers.location);}
  }
  assert.equal(observed.length,120);
});
test('versioned provider prefixes and page ownership fail closed on invalid operator metadata',()=>{
  const origin='http://127.0.0.1:1';
  assert.throws(()=>createGateway({services,bindings:{[namespace]:{origin,basePath:''}}}),/prefix must remain confined/);
  const mutated=change=>services.map(value=>value.namespace===namespace?{...value,...change}:value);
  assert.throws(()=>createGateway({services:mutated({nativeHost:true})}),/native host/);
  assert.throws(()=>createGateway({services:mutated({pageNamespace:'planning'})}),/same application origin/);
  assert.throws(()=>createGateway({services:mutated({http:'/api/v1/fixture-forms'})}),/versioned service HTTP prefix/);
  assert.throws(()=>createGateway({services:mutated({direct:'https://fixture.example.test'})}),/direct service URL/);
});
