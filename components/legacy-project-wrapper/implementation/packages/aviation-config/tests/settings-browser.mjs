// Built SDK consumer smoke: real browser and HTTP failure/success fixtures, no production secrets.
import { createServer } from 'node:http';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { getServicesByApp } from '../dist/registry.js';
const serviceCount = getServicesByApp('g1000-simulator').length;
const impl=fileURLToPath(new URL('../../..',import.meta.url));
const root=resolve(impl,'../../..');
const require=createRequire(impl+'/package.json');
const {chromium}=require('@playwright/test');
const {traceE2EBrowser}=require(impl+'/packages/shared-sdk/dist/e2e/index.js');
const dist=resolve(impl+'/apps/g1000-simulator/frontend/dist');
const frontendRequire=createRequire(resolve(dist,'../package.json'));
const {build}=await import(frontendRequire.resolve('vite'));
const boundaryBuild=await build({configFile:false,root:impl,logLevel:'error',
 define:{'process.env.NODE_ENV':JSON.stringify('production')},build:{write:false,
 lib:{entry:fileURLToPath(new URL('./settings-boundary.tsx',import.meta.url)),name:'SettingsBoundary',formats:['iife']}}});
const boundaryScript=(Array.isArray(boundaryBuild)?boundaryBuild:[boundaryBuild])
 .flatMap(result=>result.output).find(entry=>entry.type==='chunk').code;
const secret='synthetic-sensitive-settings-fixture';
let successful=false,configured=false,requiresToken=false,writeEnabled=true;
let delayWrite=false,releaseWrite;
let requestCount=0,writeCount=0;
const accessToken='synthetic-settings-access-token-32-characters';
const server=createServer(async(req,res)=>{
 if(++requestCount>150){res.writeHead(429);res.end();return;}
 const path=new URL(req.url,'http://fixture').pathname;
 if(path==='/__config-boundary'){
  res.setHeader('content-type','text/html; charset=utf-8');res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="/__config-boundary.js"></script></body></html>');return;
 }
 if(path==='/__config-boundary.js'){
  res.setHeader('content-type','text/javascript; charset=utf-8');res.end(boundaryScript);return;
 }
 if(path==='/api/settings'){
  res.setHeader('content-type','application/json');res.end(JSON.stringify({write_access:{enabled:writeEnabled,requires_token:requiresToken},services:[{id:'openweather',configured,fields:[{key:'api_key',configured}]},{id:'sentry',configured:true,fields:[{key:'dsn',configured:false}]},{id:'g1000-stream',configured:true,fields:[{key:'api_key',configured:false}]}]}));return;
 }
 if(path==='/api/settings/secrets'){
  writeCount++;
  if(requiresToken&&req.headers.authorization!==`Bearer ${accessToken}`){res.writeHead(401);res.end('{}');return;}
  let raw='';for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);
  if(body.service!=='openweather'||body.key!=='api_key'||body.value!==secret){res.writeHead(400);res.end('{}');return;}
  if(delayWrite)await new Promise(resolve=>{const timer=setTimeout(resolve,5000);releaseWrite=()=>{clearTimeout(timer);resolve();};});
  if(successful)configured=true;
  res.setHeader('content-type','application/json');res.end(JSON.stringify(successful?{success:true,service:body.service,key:body.key}:{success:false,error:secret}));return;
 }
 let file=resolve(dist,'.'+decodeURIComponent(path));
 if(!file.startsWith(dist+sep)||!existsSync(file)||path==='/settings'||path==='/')file=dist+'/index.html';
 const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml'};
 res.setHeader('content-type',types[extname(file)]||'application/octet-stream');res.end(readFileSync(file));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}`;
const executable=process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
const browser=traceE2EBrowser(await chromium.launch({headless:true,...(executable?{executablePath:executable}:{})}), 'g1000-simulator', root+'/_build/settings-client-traces');
const output=root+'/_build/settings-client-captures';mkdirSync(output,{recursive:true});
const forbiddenRequests=[];
async function restrictRequests(context){
 await context.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(base+'/'))return route.continue();
  if(url==='https://meta-app.jordanhubbard.net/feedback-widget.js')return route.fulfill({status:200,contentType:'text/javascript',body:readFileSync(impl+'/apps/meta-app/public/feedback-widget.js','utf8')});
  forbiddenRequests.push(url);return route.abort('blockedbyclient');
 });
}
async function assertReadable(page, phase) {
 const geometry=await page.evaluate(()=>{
  const failures=[];
  function check(rect, element, text) {
   if(rect.width<0.1||rect.height<0.1)return;
   if(rect.left < -1 || rect.right > innerWidth+1)failures.push({kind:'viewport',text,rect:rect.toJSON()});
   for(let parent=element;parent;parent=parent.parentElement){
    const style=getComputedStyle(parent);
    if(!/(hidden|clip|auto|scroll)/.test(style.overflowX))continue;
    const box=parent.getBoundingClientRect();
    if(rect.left<box.left+parent.clientLeft-1||rect.right>box.left+parent.clientLeft+parent.clientWidth+1)failures.push({kind:'clipped',text,rect:rect.toJSON(),ancestor:parent.tagName,box:box.toJSON()});
   }
  }
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(walker.nextNode()){
   const node=walker.currentNode,element=node.parentElement;
   if(!node.textContent.trim()||['SCRIPT','STYLE'].includes(element.tagName))continue;
   const range=document.createRange();range.selectNodeContents(node);
   for(const rect of range.getClientRects())check(rect,element,node.textContent.trim());
  }
  for(const element of document.querySelectorAll('input,button,a'))check(element.getBoundingClientRect(),element.parentElement,element.tagName);
  return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,failures};
 });
 writeFileSync(output+'/'+phase+'-geometry.json',JSON.stringify(geometry,null,2)+'\n');
 if(geometry.failures.length||geometry.documentWidth>geometry.width)throw Error(phase+': unreadable settings '+JSON.stringify(geometry));
}
try{
 for(const [name,viewport] of [['desktop',{width:1280,height:720}],['mobile',{width:390,height:844}],['narrow',{width:320,height:740}]]){
  successful=false;configured=false;requiresToken=false;writeEnabled=true;
  const context=await browser.newContext({viewport});
  await restrictRequests(context);
  const page=await context.newPage();const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERROR',e.message);});page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto(base+'/settings');
  await page.getByText(`0 of ${serviceCount} services configured — ${serviceCount} need setup`,{exact:true}).waitFor();
  await page.getByText('Decision explanations',{exact:true}).waitFor();
  await page.screenshot({path:output+'/'+name+'-initial.png',fullPage:true});
  await assertReadable(page,name+'-initial');
  await page.getByText('OpenWeatherMap',{exact:true}).click();
  await page.getByPlaceholder('Enter API Key',{exact:true}).first().fill(secret);
  await page.getByRole('button',{name:'Save',exact:true}).first().click();
  await page.getByText('Secret save was not confirmed',{exact:true}).waitFor();
  if(await page.getByText('Saved successfully.',{exact:true}).count()||configured)throw Error('False save displayed success');
  if((await page.locator('body').innerText()).includes(secret))throw Error('Secret leaked into error text');
  await page.screenshot({path:output+'/'+name+'-rejected.png',fullPage:true});
  await assertReadable(page,name+'-rejected');
  successful=true;
  await page.getByRole('button',{name:'Save',exact:true}).first().click();
  await page.getByText('Saved successfully.',{exact:true}).waitFor();
  await page.getByText('Configured ✓',{exact:true}).waitFor();
  await page.getByText(`1 of ${serviceCount} services configured — ${serviceCount - 1} need setup`,{exact:true}).waitFor();
  if(!configured)throw Error('Confirmed write was not observed');
  if(errors.length)throw Error('Browser errors: '+errors.join('; '));
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Document overflows');
  await page.screenshot({path:output+'/'+name+'-confirmed.png',fullPage:true});
  await assertReadable(page,name+'-confirmed');
  await context.close();
  requiresToken=true;configured=false;
  const authorized=await browser.newContext({viewport});
  await restrictRequests(authorized);
  const securedPage=await authorized.newPage();
  securedPage.on('pageerror',e=>errors.push(e.message));
  await securedPage.goto(base+'/settings');
  await securedPage.getByText('OpenWeatherMap',{exact:true}).click();
  if(!await securedPage.getByPlaceholder('Enter API Key',{exact:true}).first().isDisabled())throw Error('Secret field enabled before access token');
  if(!await securedPage.getByRole('button',{name:'Save',exact:true}).first().isDisabled())throw Error('Save enabled before access token');
  await securedPage.getByLabel('Settings access token').fill(accessToken);
  await securedPage.getByPlaceholder('Enter API Key',{exact:true}).first().fill(secret);
  await securedPage.getByRole('button',{name:'Save',exact:true}).first().click();
  await securedPage.getByText('Saved successfully.',{exact:true}).waitFor();
  if((await securedPage.locator('body').innerText()).includes(accessToken))throw Error('Access token leaked');
  if(await securedPage.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Authorized panel overflows');
  await securedPage.screenshot({path:output+'/'+name+'-authorized.png',fullPage:true});
  await assertReadable(securedPage,name+'-authorized');
  writeEnabled=false;
  await securedPage.reload();
  await securedPage.getByText('Settings changes are disabled on this server.',{exact:true}).waitFor();
  await securedPage.getByText('OpenWeatherMap',{exact:true}).click();
  if(!await securedPage.getByPlaceholder('Enter new value to update',{exact:true}).first().isDisabled())throw Error('Read-only field enabled');
  if(await securedPage.getByRole('button',{name:'Save',exact:true}).count())throw Error('Read-only configured field exposes save');
  await assertReadable(securedPage,name+'-read-only');
  await securedPage.screenshot({path:output+'/'+name+'-read-only.png',fullPage:true});
  if(errors.length)throw Error('Browser errors: '+errors.join('; '));
  await authorized.close();
  console.log(name+': false success rejected, confirmed save accepted, operator token required, read-only state enforced');
 }
 for(const [name,viewport] of [['long-desktop',{width:1280,height:720}],['long-narrow',{width:320,height:740}]]){
  successful=true;configured=true;requiresToken=false;writeEnabled=true;delayWrite=false;
  const context=await browser.newContext({viewport});await restrictRequests(context);
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text());});
  await page.goto(base+'/__config-boundary');
  const header=page.getByRole('button',{name:/WeatherProviderWithAnUnbrokenLiteralServiceNameForNarrowSettings/});
  await header.waitFor();
  await page.getByText('All configured ✓',{exact:true}).waitFor();
  await assertReadable(page,name+'-initial');
  await page.screenshot({path:output+'/'+name+'-initial.png',fullPage:true});
  await header.focus();await page.keyboard.press('Enter');
  if(await header.getAttribute('aria-expanded')!=='true')throw Error('Enter did not expand service');
  await assertReadable(page,name+'-configured');
  await page.screenshot({path:output+'/'+name+'-configured.png',fullPage:true});
  const input=page.getByLabel('WeatherCredentialWithAnUnbrokenLiteralFieldName',{exact:false});
  if(await input.inputValue()!=='••••••••')throw Error('Configured value not masked');
  await input.focus();await page.keyboard.type(secret);
  if(await input.inputValue()!==secret)throw Error('Keyboard edit lost draft');
  await page.setViewportSize({width:viewport.width===320?1280:320,height:viewport.height});
  if(!await input.evaluate(element=>document.activeElement===element)||await input.inputValue()!==secret)throw Error('Reflow lost focus or draft');
  await assertReadable(page,name+'-reflow');
  await page.setViewportSize(viewport);
  await assertReadable(page,name+'-editing');
  await page.screenshot({path:output+'/'+name+'-editing.png',fullPage:true});
  await header.focus();await page.keyboard.press('Space');
  if(await header.getAttribute('aria-expanded')!=='false')throw Error('Space did not collapse service');
  await page.keyboard.press('Space');
  // Existing collapse semantics unmount fields; start a fresh explicit draft.
  await input.focus();await page.keyboard.type(secret);
  delayWrite=true;
  await page.getByRole('button',{name:'Save',exact:true}).focus();await page.keyboard.press('Enter');
  const pending=page.getByRole('button',{name:'Saving…',exact:true});await pending.waitFor();
  if(!await pending.isDisabled()||!await input.isDisabled()||await input.inputValue()!==secret)throw Error('Pending state lost draft/disablement');
  await assertReadable(page,name+'-pending');
  await page.screenshot({path:output+'/'+name+'-pending.png',fullPage:true});
  releaseWrite();delayWrite=false;
  await page.getByText('Saved successfully.',{exact:true}).waitFor();
  if(await input.inputValue()!=='••••••••')throw Error('Saved value not masked');
  await assertReadable(page,name+'-confirmed');
  await page.screenshot({path:output+'/'+name+'-confirmed.png',fullPage:true});
  if(errors.length)throw Error('Boundary browser errors: '+errors.join('; '));
  await context.close();
  console.log(name+': complete literal content, keyboard expansion/editing, bounded pending save and masked confirmation');
 }
 if(forbiddenRequests.length)throw Error('Unexpected browser requests: '+forbiddenRequests.join('; '));
 if(writeCount!==11)throw Error('Unexpected synthetic write count '+writeCount);
 console.log(JSON.stringify({schema:'aviation/settings-layout@1',cases:5,syntheticWrites:writeCount,requests:requestCount,forbiddenRequests}));
}finally{releaseWrite?.();await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));}
