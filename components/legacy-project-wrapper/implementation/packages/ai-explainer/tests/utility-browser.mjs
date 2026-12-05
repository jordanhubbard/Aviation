// Actual common assets; synthetic page/services, separate maintained-app gates.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { launchOwnedBrowser } from '../../../deploy/browser-runner.mjs';
import { assertUtilityPlacement } from '../../../deploy/utility-layout.mjs';
assert.equal(process.platform, 'linux', 'Native Mac holds remain separate');
const impl = fileURLToPath(new URL('../../..', import.meta.url));
const root = path.resolve(impl, '../../..'), require = createRequire(impl + '/package.json');
const { chromium, expect } = require('@playwright/test');
const previous = process.env.AVIATION_UTILITY_PREDECESSOR_DIR;
const widget = previous ? path.join(previous, 'packages/ai-explainer/browser/widget.js') : impl + '/packages/ai-explainer/browser/widget.js';
const feedback = previous ? path.join(previous, 'apps/meta-app/public/feedback-widget.js') : impl + '/apps/meta-app/public/feedback-widget.js';
fs.mkdirSync(root + '/_build/utility-browser', { recursive: true });
const q = process.env.AVIATION_UTILITY_BROWSER_OUTPUT || fs.mkdtempSync(root + '/_build/utility-browser/attempt-');
if (process.env.AVIATION_UTILITY_BROWSER_OUTPUT) fs.mkdirSync(q, { recursive: false });
const output = (name, value) => fs.writeFileSync(q + '/' + name, typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const metadata = s => Object.fromEntries(['dev','ino','mode','uid','gid','nlink','size','mtimeNs','ctimeNs'].map(k => [k, String(s[k])]));
function observe(file) {
  const real = fs.realpathSync(file), links = []; let prefix = path.parse(path.resolve(file)).root;
  for (const part of path.resolve(file).slice(prefix.length).split(path.sep)) {
    prefix = path.join(prefix, part); const s = fs.lstatSync(prefix, { bigint: true });
    if (s.isSymbolicLink()) links.push({ path: prefix, target: fs.readlinkSync(prefix), ...metadata(s) });
  }
  const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const first = fs.fstatSync(fd, { bigint: true }); assert(first.isFile()); const bytes = fs.readFileSync(fd);
    assert.deepEqual(metadata(fs.fstatSync(fd, { bigint: true })), metadata(first));
    const xattrNames = JSON.parse(execFileSync('python3', ['-I','-S','-c','import os,sys,json;print(json.dumps(sorted(os.listxattr(sys.argv[1]))))', real], { encoding: 'utf8', timeout: 5000 }));
    return { real, links, ...metadata(first), sha256: sha(bytes), xattrNames };
  } finally { fs.closeSync(fd); }
}
const launcher = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || chromium.executablePath();
const files = [widget, feedback, fileURLToPath(import.meta.url), impl + '/deploy/browser-runner.mjs', impl + '/deploy/utility-layout.mjs', launcher, process.execPath];
const observations = () => Object.fromEntries(files.map(p => [p, observe(p)]));
const before = observations(); output('observations-before.json', before);
const lifecycle = [], results = [], traffic = [], violations = [], errors = [], active = new Set();
let sequence = 0, holdExplanation = false, browser, processHandle, processClosed, failure;
const reply = (res, status, value, type = 'application/json') => {
  res.writeHead(status, { 'content-type': type + '; charset=utf-8' });
  res.end(type === 'application/json' ? JSON.stringify(value) : value);
};
const fixture = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (req.method === 'GET' && url.pathname === '/') {
    reply(res, 200, `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>Utility fixture</title><style>body{margin:0;font:16px/1.5 system-ui}main{padding:16px}input,textarea{display:block;box-sizing:border-box;width:100%;min-height:44px;font:inherit}textarea{height:100px}</style></head><body><main><h1>Owned utility consumer</h1><label>Unrelated app input<input id="unrelated"></label>${'<p>Readable application content remains outside utility controls.</p>'.repeat(40)}<label>Protected lower draft<textarea id="lower"></textarea></label></main></body></html>`, 'text/html'); return;
  }
  if (req.method === 'GET' && ['/client/widget.js','/feedback-widget.js'].includes(url.pathname)) {
    reply(res, 200, fs.readFileSync(url.pathname === '/client/widget.js' ? widget : feedback, 'utf8'), 'text/javascript'); return;
  }
  if (req.method === 'GET' && url.pathname === '/api/explain/config') { traffic.push({ method:'GET', path:url.pathname }); reply(res,200,{available:true}); return; }
  if (req.method === 'POST' && url.pathname === '/api/explain') {
    const chunks = []; let size = 0;
    req.on('data', b => { size += b.length; if (size <= 65536) chunks.push(b); else req.destroy(); });
    req.on('end', () => {
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8')); traffic.push({method:'POST',path:url.pathname,body});
      const id = 'exp_' + String(++sequence).padStart(32,'0'); active.add(id); reply(res,202,{requestId:id,accessToken:'a'.repeat(64)});
    }); return;
  }
  if (/^\/api\/explain\/requests\/exp_[0-9]{32}$/.test(url.pathname) && ['GET','DELETE'].includes(req.method)) {
    traffic.push({method:req.method,path:url.pathname}); const id = url.pathname.split('/').at(-1);
    if (req.method === 'DELETE') { active.delete(id); reply(res,200,{removed:true}); }
    else reply(res,200,holdExplanation?{status:'queued'}:{status:'completed',explanation:'Synthetic explanation for preserved selection.'}); return;
  }
  violations.push({method:req.method,path:url.pathname}); reply(res,404,{error:'Unexpected fixture operation'});
});
const effects = () => traffic.filter(x => x.method === 'POST').length;
try {
  fixture.listen(0,'127.0.0.1'); await once(fixture,'listening'); const base = 'http://127.0.0.1:' + fixture.address().port;
  const ownedType = {name:()=>chromium.name(),connect:chromium.connect.bind(chromium),launchServer:async options=>{
    const server=await chromium.launchServer(options);processHandle=server.process();processClosed=new Promise(resolve=>processHandle.once('close',(code,signal)=>resolve({code,signal})));return server;
  }};
  browser=await launchOwnedBrowser(ownedType,{headless:true,executablePath:launcher},{report:event=>lifecycle.push(event)});
  assert.equal(fs.realpathSync('/proc/'+processHandle.pid+'/exe'),before[launcher].real);
  for (const [size,viewport] of [['desktop',{width:1280,height:900}],['mobile',{width:320,height:740}]]) {
    for (const mode of ['feedback-first','explanation-first','feedback-absent','feedback-late-open','explanation-late-open','explanation-absent','feedback-late-pending','explanation-late-pending']) {
      const name=size+'-'+mode, context=await browser.newContext({viewport,serviceWorkers:'block'}), page=await context.newPage();
      const row={name,completed:false,errors:[],feedbackPosts:0};results.push(row);
      holdExplanation=mode==='feedback-late-pending';let heldFeedbackRoute;
      page.on('pageerror',e=>row.errors.push(e.message));page.on('console',m=>{if(m.type()==='error')row.errors.push(m.text());});
      page.on('requestfailed',r=>row.errors.push(r.failure()?.errorText));page.on('response',r=>{if(r.status()>=400)row.errors.push('HTTP '+r.status());});
      await page.route('**/*',async route=>{
        const request=route.request(),url=new URL(request.url());
        if(url.href==='https://meta-app.jordanhubbard.net/api/feedback'&&request.method()==='POST'){
          const body=request.postDataJSON();assert.equal(body.message,'Synthetic explicit feedback');row.feedbackPosts++;traffic.push({method:'POST',path:'synthetic-feedback',body});
          if(mode==='explanation-late-pending'){heldFeedbackRoute=route;return;}
          await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({number:42,url:'https://example.invalid/issues/42'})});return;
        }
        if(url.origin!==base){violations.push({method:request.method(),origin:url.origin});await route.abort();return;}
        await route.continue();
      });
      const explain=page.getByRole('button',{name:'Explain this decision',exact:true});
      const feedbackButton=page.getByRole('button',{name:'Submit feedback',exact:true});
      const dialog=page.getByRole('dialog',{name:'Decision explanation',exact:true});
      const loadFeedback=()=>page.addScriptTag({url:base+'/feedback-widget.js'});
      const loadExplanation=async()=>{
        await page.addScriptTag({url:base+'/client/widget.js'});
        await page.evaluate(()=>{
          window.disposeDecision=window.AviationExplain.registerContext(()=>({decision:'preserved selection'}));window.originalExplanationHost=document.getElementById('aviation-explanation');window.explanationHostRemoved=false;
          const host=window.originalExplanationHost;new MutationObserver(records=>{for(const record of records)for(const node of record.removedNodes)if(node===host)window.explanationHostRemoved=true;}).observe(host.parentNode,{childList:true});
        });
      };
      const capture=async suffix=>{await page.screenshot({path:q+'/'+name+'-'+suffix+'.png',fullPage:true});await page.screenshot({path:q+'/'+name+'-'+suffix+'-viewport.png'});output(name+'-'+suffix+'.aria.yml',await page.locator('body').ariaSnapshot());
        const modals=await page.locator('dialog[open]').evaluateAll(elements=>elements.map(el=>{const b=el.getBoundingClientRect();return{label:el.getAttribute('aria-label')||el.querySelector('h2')?.textContent,box:{x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height},clientWidth:el.clientWidth,scrollWidth:el.scrollWidth,viewport:{width:innerWidth,height:innerHeight}};}));
        output(name+'-'+suffix+'-modals.json',modals);
        for(const modal of modals){assert(modal.box.x>=0&&modal.box.y>=0&&modal.box.right<=modal.viewport.width&&modal.box.bottom<=modal.viewport.height,'Modal extends beyond viewport: '+JSON.stringify(modal));assert(modal.scrollWidth<=modal.clientWidth,'Modal content overflows horizontally');}
};
      const useFeedback=async()=>{
          await feedbackButton.focus();await feedbackButton.press('Enter');const feedbackDialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Submit feedback',exact:true})});
          await expect(feedbackDialog).toBeVisible();await feedbackDialog.getByLabel('Feedback',{exact:true}).fill('Synthetic explicit feedback');
          const submit=feedbackDialog.getByRole('button',{name:'Submit issue',exact:true});
          if(mode==='explanation-absent'){
            const field=feedbackDialog.getByLabel('Feedback',{exact:true});await field.evaluate(el=>{el.style.height='1200px';});
            await field.press('Tab');await expect(feedbackDialog.getByRole('button',{name:'Cancel',exact:true})).toBeFocused();await page.keyboard.press('Tab');await expect(submit).toBeFocused();
            assert(await feedbackDialog.evaluate(el=>el.scrollHeight>el.clientHeight));row.feedbackScrollVerified=true;await submit.press('Enter');
          }else await submit.click();
          await expect(feedbackDialog.getByRole('link',{name:'#42',exact:true})).toBeVisible();await expect(feedbackDialog.getByRole('button',{name:'Submit issue',exact:true})).not.toBeVisible();
          await capture('feedback');await feedbackDialog.getByRole('button',{name:'Close',exact:true}).click();await expect(feedbackButton).toBeFocused();
          await feedbackButton.press('Enter');await expect(feedbackDialog.getByLabel('Feedback',{exact:true})).toHaveValue('');await feedbackDialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(row.feedbackPosts,1);
          await loadFeedback();assert.equal(await page.locator('#aviation-utilities').count(),mode==='explanation-absent'?0:1);assert.equal(await page.locator('#aviation-feedback-button').count(),1);
      };
      try{
        const start=effects();await page.goto(base);const unrelated=page.locator('#unrelated');await unrelated.fill('PROTECTED_APP_STATE');
        await page.evaluate(()=>{
          const original={button:null,dialog:null,dialogRemoved:false};window.feedbackOriginal=original;
          new MutationObserver(records=>{
            for(const record of records){
              for(const node of record.addedNodes){
                if(node.id==='aviation-feedback-button'&&!original.button)original.button=node;
                if(node.id==='aviation-feedback-dialog'&&!original.dialog)original.dialog=node;
              }
              for(const node of record.removedNodes)if(node===original.dialog)original.dialogRemoved=true;
            }
          }).observe(document.body,{childList:true});
        });
        if(mode==='explanation-late-open'||mode==='explanation-absent'||mode==='explanation-late-pending'){
          await loadFeedback();await feedbackButton.click();
          const feedbackDialog=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Submit feedback',exact:true})});
          const comment=feedbackDialog.getByLabel('Feedback',{exact:true});await comment.fill('PRESERVED_FEEDBACK_DRAFT');
          if(mode==='explanation-late-pending'){
            await comment.fill('Synthetic explicit feedback');await feedbackDialog.getByRole('button',{name:'Submit issue',exact:true}).click();
            await expect.poll(()=>!!heldFeedbackRoute).toBe(true);await expect(comment).toBeDisabled();
            await feedbackDialog.getByRole('button',{name:'Close',exact:true}).focus();await page.evaluate(()=>{window.pendingFeedbackFocus=document.activeElement;});
          }
          await capture('feedback-before-sdk');
          if(mode==='explanation-late-open'||mode==='explanation-late-pending'){
            await loadExplanation();await expect(page.locator('#aviation-utilities > #aviation-feedback-button')).toHaveCount(1);
            await expect(feedbackDialog).toBeVisible();
            if(mode==='explanation-late-pending'){
              await expect(comment).toHaveValue('Synthetic explicit feedback');await expect(comment).toBeDisabled();await expect(feedbackDialog.getByRole('button',{name:'Submit issue',exact:true})).toBeDisabled();
              assert(await page.evaluate(()=>document.activeElement===window.pendingFeedbackFocus));assert.equal(row.feedbackPosts,1);assert.equal(effects(),start+1);row.pendingFeedbackPreserved=true;
            }else{await expect(comment).toHaveValue('PRESERVED_FEEDBACK_DRAFT');await expect(comment).toBeFocused();}
            assert(await page.evaluate(()=>document.getElementById('aviation-feedback-dialog')===window.feedbackOriginal.dialog&&!window.feedbackOriginal.dialogRemoved));
            await capture('feedback-after-sdk');
          }
          if(mode==='explanation-late-pending'){
            await heldFeedbackRoute.fulfill({status:200,contentType:'application/json',body:JSON.stringify({number:42,url:'https://example.invalid/issues/42'})});heldFeedbackRoute=null;
            await expect(feedbackDialog.getByRole('link',{name:'#42',exact:true})).toBeVisible();await feedbackDialog.getByRole('button',{name:'Close',exact:true}).click();assert.equal(effects(),start+1);
          }else{await feedbackDialog.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(effects(),start);}
          await expect(feedbackButton).toBeFocused();
          if(mode==='explanation-absent'){
            assert.equal(await page.locator('#aviation-explanation').count(),0);assert.equal(await page.locator('#aviation-utilities').count(),0);
            assert.equal(await feedbackButton.evaluate(el=>getComputedStyle(el).position),'static');
            await useFeedback();assert.equal(row.feedbackPosts,1);assert.equal(effects(),start+1);await expect(unrelated).toHaveValue('PROTECTED_APP_STATE');assert.deepEqual(row.errors,[]);row.completed=true;continue;
          }
        }else{
          if(mode==='feedback-first')await loadFeedback();await loadExplanation();
          if(mode==='explanation-first')await loadFeedback();
          await expect(unrelated).toBeFocused();assert.equal(effects(),start);
        }
        if(mode!=='feedback-late-open'){
          const lower=page.locator('#lower');await lower.fill('PROTECTED_LOWER_DRAFT');
          await lower.evaluate(el=>scrollBy(0,el.getBoundingClientRect().bottom-innerHeight+24));
          const geometry=await page.evaluate(()=>{
            const box=el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
            const draft=box(document.getElementById('lower'));const buttons=[document.getElementById('aviation-explanation')?.shadowRoot?.querySelector('.trigger'),document.getElementById('aviation-feedback-button')].filter(Boolean);
            const collisions=buttons.map(el=>({label:el.getAttribute('aria-label')||el.textContent,position:getComputedStyle(el).position,box:box(el)})).filter(x=>x.box.bottom>0&&x.box.y<innerHeight&&x.box.x<draft.right&&x.box.right>draft.x&&x.box.y<draft.bottom&&x.box.bottom>draft.y);
            return{draft,collisions,toolbar:document.getElementById('aviation-utilities')?.getBoundingClientRect().toJSON()||null};
          });output(name+'-geometry.json',geometry);await capture('reading');assert.deepEqual(geometry.collisions,[],'Shared tools obscure the actual readable draft');
        }
        await explain.focus();await expect(explain).toBeFocused();await explain.press('Enter');
        if(mode==='feedback-late-pending'){
          await expect(dialog.getByRole('status')).toContainText('Waiting for the explanation');await expect(dialog.getByLabel('Ask a question or follow-up')).toBeDisabled();const calls=effects();assert.equal(active.size,1);await dialog.getByRole('button',{name:'Close explanation',exact:true}).focus();
          await loadFeedback();await expect(page.locator('#aviation-utilities > #aviation-feedback-button')).toHaveCount(1);
          assert(await page.evaluate(()=>document.getElementById('aviation-explanation')===window.originalExplanationHost&&!window.explanationHostRemoved));await expect(dialog.getByLabel('Ask a question or follow-up')).toBeDisabled();assert.equal(active.size,1);assert.equal(effects(),calls);
          await expect(dialog.getByRole('button',{name:'Close explanation',exact:true})).toBeFocused();row.pendingExplanationPreserved=true;await capture('explanation-pending-after-feedback');holdExplanation=false;
        }
        await expect(dialog.getByRole('log')).toContainText('Synthetic explanation for preserved selection.');
        const question=dialog.getByLabel('Ask a question or follow-up');await expect(question).toBeEnabled();await question.fill('PRESERVED_FOLLOW_UP');
        const content=await dialog.innerText(),facts=await dialog.locator('pre').textContent(),stable=effects();
        if(mode==='feedback-late-open'){
          await loadFeedback();await expect(dialog).toBeVisible();await expect(question).toHaveValue('PRESERVED_FOLLOW_UP');await expect(question).toBeFocused();
          assert.equal(await dialog.innerText(),content);assert.equal(await dialog.locator('pre').textContent(),facts);
          assert(await page.evaluate(()=>document.getElementById('aviation-explanation')===window.originalExplanationHost&&window.originalExplanationHost.parentNode===document.getElementById('aviation-utilities')&&!window.explanationHostRemoved));assert.equal(effects(),stable);
        }
        for(const button of await dialog.getByRole('button').all()){const b=await button.boundingBox();assert(b&&b.height>=44);}
        await capture('explanation');await question.press('Escape');await expect(dialog).not.toBeVisible();await expect(explain).toBeFocused();
        assert(await page.evaluate(()=>document.getElementById('aviation-explanation')===window.originalExplanationHost));
        if(mode!=='feedback-absent'){
          await expect(page.getByRole('navigation',{name:'Aviation tools',exact:true})).toBeVisible();
          await expect(page.locator('#aviation-utilities > #aviation-explanation')).toHaveCount(1); await expect(explain).toBeFocused(); row.originalHostStayed=true;
          await page.evaluate(()=>scrollTo(0,40)); row.partialToolbar = await assertUtilityPlacement(page,'main'); assert(row.partialToolbar.tools.some(x=>x.box.y<0&&x.box.bottom>0),'Expected an actual partially visible tool');
          assert(await page.evaluate(()=>document.getElementById('aviation-explanation').parentNode===document.getElementById('aviation-utilities')));
          for(const button of [explain,feedbackButton]){await button.focus();const box=await button.boundingBox();assert(box&&box.height>=44&&box.x>=0&&box.x+box.width<=viewport.width);const position=await button.evaluate(el=>getComputedStyle(el).position);assert(!['fixed','absolute'].includes(position));}
          if(!row.pendingFeedbackPreserved)await useFeedback();
          else{await feedbackButton.focus();await feedbackButton.press('Enter');const fresh=page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'Submit feedback',exact:true})});await expect(fresh.getByLabel('Feedback',{exact:true})).toHaveValue('');await fresh.getByRole('button',{name:'Cancel',exact:true}).click();assert.equal(row.feedbackPosts,1);}        }else assert.equal(await page.locator('#aviation-utilities').count(),1);
        await page.addScriptTag({url:base+'/client/widget.js'});assert.equal(await page.locator('#aviation-explanation').count(),1);assert.equal(effects(),stable+(mode==='feedback-absent'||row.pendingFeedbackPreserved?0:1));
        assert(await page.evaluate(()=>!window.explanationHostRemoved&&!window.feedbackOriginal.dialogRemoved&&(!window.feedbackOriginal.button||window.feedbackOriginal.button===document.getElementById('aviation-feedback-button'))));
        if(mode==='feedback-first'){
          const posts=effects();
          await assert.rejects(()=>assertUtilityPlacement(page,'main',{explanationAvailable:false}),/Explanation context availability differs/);
          row.unavailableExpectationRejected=true;await page.evaluate(()=>window.disposeDecision());
          await expect(page.locator('#aviation-explanation .trigger')).toBeHidden();
          row.unavailableExplanationVerified=await assertUtilityPlacement(page,'main',{explanationAvailable:false});await capture('context-unavailable');
          assert.equal(effects(),posts);assert(await page.evaluate(()=>document.getElementById('aviation-explanation')===window.originalExplanationHost));
        }
        await expect(unrelated).toHaveValue('PROTECTED_APP_STATE');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(row.errors,[]);assert.equal(active.size,0);row.completed=true;
      }finally{holdExplanation=false;if(heldFeedbackRoute)await heldFeedbackRoute.abort('aborted');await context.close();}
    }
  }
  if(previous)assert.fail('Predecessor diagnostic cannot qualify current shared assets');
}catch(error){failure={message:error.message,stack:error.stack};}
finally{
  try{if(browser)await browser.close();if(processClosed)assert.deepEqual(await processClosed,{code:0,signal:null});}catch(error){errors.push(error.message);}
  fixture.closeIdleConnections();await new Promise(resolve=>fixture.close(resolve));
}
const after=observations();try{assert.deepEqual(after,before);assert.deepEqual(violations,[]);assert.deepEqual(errors,[]);assert.equal(active.size,0);assert(!lifecycle.some(x=>x.status==='failed'||x.status==='recovered'||x.phase==='server.kill'||x.phase==='process.terminate'));assert.equal(lifecycle.filter(x=>x.phase==='process.exit'&&x.code===0&&x.signal===null).length,1);}catch(error){failure||={message:error.message,stack:error.stack};}
output('observations-after.json',after);output('result.json',{ok:!failure,failure,predecessorDiagnostic:!!previous,results,traffic,violations,errors,lifecycle,realProviderRequests:0,realFeedbackIssuesCreated:0,maintainedApplicationAcceptance:false,nativeMacAcceptance:false});
console.log(JSON.stringify({ok:!failure,output:q,cases:results.filter(x=>x.completed).length,failure:failure?.message}));if(failure)process.exitCode=1;
