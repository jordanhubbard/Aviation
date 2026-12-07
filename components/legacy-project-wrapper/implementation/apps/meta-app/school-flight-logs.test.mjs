import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {createGateway,contract,sendJson} from './gateway.mjs';
const schema=JSON.parse(readFileSync(new URL('../flightschool/audit-openapi.json',import.meta.url),'utf8'));
async function listen(t,handler){const server=createServer(handler);server.listen(0,'127.0.0.1');await once(server,'listening');t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});return 'http://127.0.0.1:'+server.address().port;}
test('school flight-log discovery and v1 attachment/error parity preserve downstream authority',async t=>{
 const paths=['/auth/flight-logs','/auth/flight-logs/{log_id}','/auth/flight-logs/export','/admin/flight-logs','/admin/flight-logs/{log_id}'];
 for(const path of paths)assert(schema.paths[path]?.get,'Missing published operation '+path);
 assert(schema.paths['/auth/flight-logs/export'].get['x-csv-policy'].includes('Unicode whitespace'));
 const values=[
  {id:'owner-list',path:'/auth/flight-logs?before=12',body:'<html>Owned record page</html>'},
  {id:'owner-detail',path:'/auth/flight-logs/9223372036854775807',body:'<html>Stored PIC hours</html>'},
  {id:'csv',path:'/auth/flight-logs/export?format=csv&id_from=1&id_to=2',type:'text/csv; charset=utf-8',body:'id,remarks\r\n2,"Café 飛行"\r\n1,"literal <script>"\r\n',attachment:'attachment; filename="flight-logs.csv"'},
  {id:'csv-unicode-guard',path:'/auth/flight-logs/export?format=csv',type:'text/csv; charset=utf-8',body:'id,guarded_fields,remarks\r\n1,"[""remarks""]",\'\u00a0Synthetic\r\n2,"[""remarks""]",\'\u2003Synthetic\r\n',attachment:'attachment; filename="flight-logs.csv"'},
  {id:'pdf',path:'/auth/flight-logs/export?format=pdf',type:'application/pdf',body:Buffer.from('%PDF-1.4\n%'+String.fromCharCode(0xff,0xfe)+'\nowned-binary'),attachment:'attachment; filename="flight-logs.pdf"'},
  {id:'guest',path:'/auth/flight-logs',status:302,actor:null,body:'Login required',location:'/auth/login?next=/auth/flight-logs'},
  {id:'foreign',path:'/auth/flight-logs/1',status:404,body:'Flight log not found.'},
  {id:'cursor',path:'/auth/flight-logs?before=01',status:400,body:'Invalid flight-log filters or cursor.'},
  {id:'limit',path:'/auth/flight-logs/export',status:413,body:'Flight-log export exceeds supported limits.'},
  {id:'glyph',path:'/auth/flight-logs/export?format=pdf',status:422,body:'Flight-log export contains unsupported stored text or values.'},
  {id:'unavailable',path:'/auth/flight-logs/export',status:503,body:'Flight-log export is unavailable.'},
  {id:'rate',path:'/auth/flight-logs/export',status:429,body:'Upstream limit',retry:'9'},
  {id:'admin',path:'/admin/flight-logs',actor:'admin',body:'<html>Admin stored records</html>'},
  {id:'role',path:'/admin/flight-logs/1',status:302,body:'Admin role required',location:'/'},
  {id:'head',path:'/auth/flight-logs/export',method:'HEAD',body:''},
  {id:'options',path:'/auth/flight-logs/export',method:'OPTIONS',actor:null,body:''},
  {id:'method',path:'/auth/flight-logs/export',method:'POST',status:405,body:'Method not allowed'},
 ];
 const cases=new Map(values.map(v=>[v.id,v]));let received=0;
 const origin=await listen(t,(req,res)=>{
  if(req.url==='/admin/audit-openapi.json'){sendJson(res,200,schema);return;}
  const item=cases.get(req.headers['x-owned-case']);assert(item);const actor=item.actor===undefined?'owner':item.actor;
  assert.equal(req.headers.cookie,actor?'session=school-'+actor:undefined);assert.equal(req.headers.authorization,undefined);assert.equal(req.method,item.method||'GET');assert.equal(req.url,item.path);received++;
  res.writeHead(item.status||200,{'content-type':item.type||'text/html; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...(item.attachment?{'content-disposition':item.attachment,'x-flight-log-count':'2'}:{}),...(item.location?{location:item.location}:{}),...(item.retry?{'retry-after':item.retry}:{} )});res.end(item.body);
 });
 const gateway=createGateway({bindings:{school:{origin}}});t.after(()=>gateway.close());const edge=await listen(t,(req,res)=>gateway.handle(req,res));
 const service=(await(await fetch(edge+'/api/v1/services')).json()).services.find(v=>v.namespace==='school');assert.equal(service.mcpTool,'v1.school.request');assert.equal(service.openapi.resource,'aviation://v1/school/openapi');
 assert.deepEqual(await(await fetch(edge+service.openapi.http)).json(),schema);
 const client=new Client({name:'flight-log-registration',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp'),{requestInit:{headers:{authorization:'Bearer transport-only',cookie:'session=transport-only'}}}));t.after(()=>client.close());
 assert((await client.listResources()).resources.some(v=>v.uri===service.openapi.resource));assert((await client.listTools()).tools.some(v=>v.name===service.mcpTool));
 assert.deepEqual(JSON.parse((await client.readResource({uri:service.openapi.resource})).contents[0].text),schema);assert.deepEqual(JSON.parse((await client.callTool({name:service.openapi.describeTool,arguments:{}})).content[0].text),schema);
 for(const item of values){
  const actor=item.actor===undefined?'owner':item.actor,method=item.method||'GET',headers={'x-owned-case':item.id};
  const direct=await fetch(origin+item.path,{method,redirect:'manual',headers:{...headers,...(actor?{cookie:'session=school-'+actor}:{})}}),body=Buffer.from(await direct.arrayBuffer());
  const http=await fetch(edge+service.http+item.path,{method,redirect:'manual',headers:{...headers,cookie:'aviation_tracking_session=other; '+(actor?'aviation_school_session=school-'+actor:'session=unscoped-must-not-pass')}});assert.equal(http.status,direct.status,item.id);assert.deepEqual(Buffer.from(await http.arrayBuffer()),body,item.id);
  const mcp=(await client.callTool({name:service.mcpTool,arguments:{method,path:item.path,headers:{...headers,...(actor?{cookie:'session=school-'+actor}:{})}}})).structuredContent;
  assert.equal(mcp.status,direct.status,item.id);assert.deepEqual(Buffer.from(mcp.body,mcp.bodyEncoding==='base64'?'base64':'utf8'),body,item.id);if(item.id==='pdf')assert.equal(mcp.bodyEncoding,'base64');
  for(const name of ['content-type','content-disposition','cache-control','x-content-type-options','x-flight-log-count','retry-after']){assert.equal(http.headers.get(name),direct.headers.get(name),item.id+':'+name);assert.equal(mcp.headers[name]||null,direct.headers.get(name),item.id+':'+name);}
  if(item.location){assert.equal(http.headers.get('location'),service.http+item.location);assert.equal(mcp.headers.location,service.http+item.location);}
 }
 assert.equal(received,values.length*3);
});
