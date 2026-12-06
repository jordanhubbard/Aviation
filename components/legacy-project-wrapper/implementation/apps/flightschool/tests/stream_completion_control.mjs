import http from 'node:http';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {writeFileSync,mkdirSync,mkdtempSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join,isAbsolute} from 'node:path';
// Private browser-carrier regression: no School factory, data or credentials.
const root=fileURLToPath(new URL('../../../',import.meta.url)).replace(/\/$/,''),directory=process.env.AVIATION_STREAM_COMPLETION_CONTROL_ROOT||mkdtempSync(join(tmpdir(),'aviation-stream-completion-'));
assert(isAbsolute(directory));if(process.env.AVIATION_STREAM_COMPLETION_CONTROL_ROOT)mkdirSync(directory,{mode:0o700});const q=join(directory,'result.json');const require=createRequire(root+'/package.json'),{chromium}=require('@playwright/test');
const {launchOwnedBrowser}=await import('file://'+root+'/deploy/browser-runner.mjs');
const records=[],lifecycle=[];let active,origin,browser,server,failure,serverNormal=false,browserNormal=false,forcedServerCleanup=false;
async function limit(p,label){let timer;try{return await Promise.race([p,new Promise((_,no)=>timer=setTimeout(()=>no(Error(label+' timeout')),15000))]);}finally{clearTimeout(timer);}}
try{
 server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),path=url.pathname;
  res.setHeader('Content-Security-Policy',"default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'");
  if(url.search||!((req.method==='GET')&&['/','/favicon.ico','/data'].includes(path))){res.writeHead(404);res.end();return;}
  if(req.method==='GET'&&path==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>Private stream completion control</title>');return;}
  if(req.method==='GET'&&path==='/favicon.ico'){res.writeHead(204);res.end();return;}
  assert.equal(path,'/data');assert.equal(req.method,'GET');assert(active&&!active.requestSeen);active.requestSeen=true;
  const item=active,body=item.kind==='oversize'?'x'.repeat(8193):'{"ok":true}';
  res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store, private','Content-Length':item.kind==='truncated'?12:Buffer.byteLength(body)});
  res.on('finish',()=>{item.serverFinished=true;});res.on('close',()=>{item.serverClosed=true;});
  res.write(body.slice(0,6));item.serverFirstBytes=6;
  item.gate.then(()=>{assert(item.released);if(item.kind==='abort')return;item.serverRemainderBytes=Buffer.byteLength(body)-6;if(item.kind==='truncated')res.write(body.slice(6),()=>res.socket.end());else res.end(body.slice(6));}).catch(()=>res.destroy());
 });await limit(new Promise(resolve=>server.listen(0,'127.0.0.1',resolve)),'listen');origin='http://127.0.0.1:'+server.address().port;
 browser=await launchOwnedBrowser(chromium,{headless:true,executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH},{report:e=>lifecycle.push(e)});
 for(const kind of ['stream','json','truncated','oversize','abort'])for(let repeat=0;repeat<2;repeat++){
  let release;const row={kind,repeat,released:false,serverFinished:false,serverClosed:false};row.gate=new Promise(resolve=>release=resolve);active=row;
  const ctx=await browser.newContext(),page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);let pwResolve,cdpResolve,id;
  const pw=new Promise(resolve=>pwResolve=resolve),native=new Promise(resolve=>cdpResolve=resolve);
  page.on('requestfinished',r=>{if(new URL(r.url()).pathname==='/data')pwResolve({event:'finished'});});
  page.on('requestfailed',r=>{if(new URL(r.url()).pathname==='/data')pwResolve({event:'failed',error:r.failure()?.errorText});});
  cdp.on('Network.requestWillBeSent',e=>{if(new URL(e.request.url).pathname==='/data')id=e.requestId;});
  cdp.on('Network.loadingFinished',e=>{if(e.requestId===id)cdpResolve({event:'finished'});});
  cdp.on('Network.loadingFailed',e=>{if(e.requestId===id)cdpResolve({event:'failed',error:e.errorText,canceled:e.canceled===true});});await cdp.send('Network.enable');
  await page.exposeBinding('releaseRemainder',(_,meta)=>{assert.equal(meta.firstBytes,6);assert(!row.released);row.released=true;release();});
  try{
   await page.goto(origin,{waitUntil:'load'});
   const headers=page.waitForResponse(r=>new URL(r.url()).pathname==='/data');
   row.page=await limit(page.evaluate(async kind=>{
    let bytes=0,stored=0,eof=false,releasePromise;const controller=new AbortController();
    try{
     const response=await fetch('/data',{signal:controller.signal});
     if(kind==='json'){const pending=response.json();releasePromise=window.releaseRemainder({firstBytes:6});const value=await pending;return {ok:value.ok===true,unboundedControl:true};}
     const reader=response.body.getReader();const chunks=[];let complete=false;
     try{for(;;){const piece=await reader.read();if(piece.done){eof=complete=true;break;}bytes+=piece.value.byteLength;if(bytes>8192)throw Error('byte ceiling');chunks.push(piece.value);stored+=piece.value.byteLength;if(chunks.length===1){if(piece.value.byteLength!==6)throw Error('first chunk mismatch');releasePromise=window.releaseRemainder({firstBytes:6});if(kind==='abort')controller.abort();}}}
     finally{if(!complete)await reader.cancel().catch(()=>{});reader.releaseLock();}
     const data=new Uint8Array(stored);let offset=0;for(const part of chunks){data.set(part,offset);offset+=part.byteLength;}return {ok:JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data)).ok===true,bytes,stored,eof};
    }catch(e){return {ok:false,error:e.message,errorName:e.name,bytes,stored,eof};}
    finally{if(releasePromise)await releasePromise;}
   },kind),'page consumer');
   const response=await headers;row.playwright=await limit(pw,'Playwright terminal');row.cdp=await limit(native,'CDP terminal');
   if(row.playwright.event==='finished')row.hostBytes=(await limit(response.body(),'host body')).length;
   if(kind==='stream'||kind==='json'){assert(row.page.ok&&row.playwright.event==='finished'&&row.cdp.event==='finished');assert.equal(row.hostBytes,11);}
   if(kind==='abort')assert(!row.page.ok&&!row.page.eof&&row.page.errorName==='AbortError'&&row.cdp.error==='net::ERR_ABORTED'&&row.cdp.canceled===true);
   if(kind==='truncated')assert(!row.page.ok&&!row.page.eof&&row.cdp.error==='net::ERR_CONTENT_LENGTH_MISMATCH');
   if(kind==='oversize')assert(!row.page.ok&&row.page.stored<=8192&&row.page.error==='byte ceiling');
  }finally{await ctx.close();delete row.gate;records.push(row);}
 }
 const refusals=[];for(const [method,path]of [['GET','/release'],['POST','/data']]){const r=await limit(fetch(origin+path,{method}),'isolation refusal');assert.equal(r.status,404);await limit(r.arrayBuffer(),'isolation refusal body');refusals.push({method,path,status:r.status});}assert.equal(refusals.length,2);
}catch(e){failure={message:e.message,stack:e.stack};}
finally{const browserVersion=browser?.version();if(browser)try{await browser.close();browserNormal=true;}catch(e){failure??={message:e.message};}if(server)try{await limit(new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve())),'server close');const open=await limit(new Promise((resolve,reject)=>server.getConnections((e,n)=>e?reject(e):resolve(n))),'connection count');assert.equal(open,0,'Graceful shutdown must close every connection');serverNormal=true;}catch(e){failure??={message:e.message};forcedServerCleanup=true;server.closeAllConnections();await limit(new Promise(resolve=>server.close(()=>resolve())),'failed server cleanup').catch(()=>{});}writeFileSync(q,JSON.stringify({diagnosticOnly:true,applicationQualification:false,runtime:{browserVersion,node:process.version,arch:process.arch,playwright:require('@playwright/test/package.json').version},records,lifecycle,serverNormal,browserNormal,forcedServerCleanup,failure,scope:'Private owned loopback browser-carrier regression only; no School handler, database, account, credential, provider or native/deployed application qualification.'},null,2));console.log(JSON.stringify({out:q,browserVersion,records:records.map(r=>({kind:r.kind,repeat:r.repeat,page:r.page,playwright:r.playwright,cdp:r.cdp})),failure}));}
if(failure)process.exitCode=1;
