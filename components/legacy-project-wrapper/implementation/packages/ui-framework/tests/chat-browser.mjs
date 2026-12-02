// Controlled emitted-entry qualification; no real provider or account traffic.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { launchOwnedBrowser } from '../../../deploy/browser-runner.mjs';
assert.equal(process.platform, 'linux', 'This fixture does not admit the separate native Mac owner/custody gates');
const ui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const impl = path.resolve(ui, '../..'), root = path.resolve(impl, '../../..');
const uiRequire = createRequire(ui + '/package.json'), rootRequire = createRequire(impl + '/package.json');
const { chromium, expect } = rootRequire('@playwright/test');
const viteRequire = createRequire(uiRequire.resolve('vitest/package.json'));
const { build } = await import(pathToFileURL(viteRequire.resolve('vite')).href);
fs.mkdirSync(root + '/_build/chat-panel-browser', { recursive: true });
const q = process.env.AVIATION_CHAT_BROWSER_OUTPUT || fs.mkdtempSync(root + '/_build/chat-panel-browser/attempt-');
if (process.env.AVIATION_CHAT_BROWSER_OUTPUT) fs.mkdirSync(q, { recursive: false });
const output = (name, value) => fs.writeFileSync(path.join(q, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
const fields = s => Object.fromEntries(['dev', 'ino', 'mode', 'uid', 'gid', 'nlink', 'size', 'mtimeNs', 'ctimeNs'].map(k => [k, String(s[k])]));
function snapshot(file) {
  const absolute = path.resolve(file), real = fs.realpathSync(absolute), links = [];
  let prefix = path.parse(absolute).root;
  for (const part of absolute.slice(prefix.length).split(path.sep)) {
    prefix = path.join(prefix, part); const s = fs.lstatSync(prefix, { bigint: true });
    if (s.isSymbolicLink()) links.push({ path: prefix, target: fs.readlinkSync(prefix), ...fields(s) });
  }
  const fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  try {
    const before = fs.fstatSync(fd, { bigint: true }); assert(before.isFile());
    const hash = createHash('sha256'), buffer = Buffer.alloc(128 * 1024); let n;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) hash.update(buffer.subarray(0, n));
    assert.deepEqual(fields(fs.fstatSync(fd, { bigint: true })), fields(before), 'File drifted while hashing');
    const names = JSON.parse(execFileSync('python3', ['-I', '-S', '-c', 'import os,sys,json;print(json.dumps(sorted(os.listxattr(sys.argv[1]))))', real], { encoding: 'utf8', timeout: 5000 }));
    return { path: absolute, real, links, ...fields(before), sha256: hash.digest('hex'), xattrNames: names };
  } finally { fs.closeSync(fd); }
}
function unchanged(before, after) { assert.deepEqual(after, before, 'Selected input or executable custody changed'); }
// Refuse content, metadata-only and link drift without touching a browser executable.
const fake = q + '/synthetic-executable'; fs.writeFileSync(fake, 'fixture');
let beforeFake = snapshot(fake); fs.writeFileSync(fake, 'fixturE'); assert.throws(() => unchanged(beforeFake, snapshot(fake)));
beforeFake = snapshot(fake); fs.chmodSync(fake, 0o700); const metadataChanged = snapshot(fake);
assert.equal(metadataChanged.sha256, beforeFake.sha256); assert.throws(() => unchanged(beforeFake, metadataChanged));
fs.writeFileSync(q + '/synthetic-other', 'fixturE'); fs.symlinkSync(fake, q + '/synthetic-link');
beforeFake = snapshot(q + '/synthetic-link'); fs.unlinkSync(q + '/synthetic-link'); fs.symlinkSync(q + '/synthetic-other', q + '/synthetic-link');
assert.throws(() => unchanged(beforeFake, snapshot(q + '/synthetic-link')));
const launcher = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || chromium.executablePath();
const binary = process.env.PLAYWRIGHT_CHROMIUM_BINARY_PATH || launcher;
const selectedBefore = { launcher: snapshot(launcher), binary: snapshot(binary) }; output('carrier-before.json', selectedBefore);
const entry = q + '/fixture.mjs';
fs.writeFileSync(entry, `import React from 'react';import{createRoot}from'react-dom/client';import{ChatPanel}from'@aviation/ui-framework/chat';
const which=new URL(location.href).searchParams.get('case');if(!['desktop','mobile'].includes(which))throw Error('Invalid fixture');
const nativeFetch=window.fetch.bind(window);window.__fixtureIgnoreAbort=false;window.fetch=(url,init)=>nativeFetch(url,window.__fixtureIgnoreAbort&&String(url).endsWith('/chat')?{...init,signal:undefined}:init);
const h=React.createElement;function Fixture(){const[c,setC]=React.useState('one'),[other,setOther]=React.useState(false),[mounted,setMounted]=React.useState(true);return h('main',null,h('h1',null,'Isolated ChatPanel qualification'),h('nav',{'aria-label':'Fixture navigation'},...[
['Conversation one',()=>setC('one')],['Conversation two',()=>setC('two-'+ '雪'.repeat(100))],['Alternate user',()=>setOther(true)],['Fixture user',()=>setOther(false)],['Unmount panel',()=>setMounted(false)],['Mount panel',()=>setMounted(true)]].map(([name,action])=>h('button',{key:name,onClick:action},name))),mounted?h(ChatPanel,{userId:(other?'alternate-':'fixture-')+which,appId:'fixture-app',apiBaseUrl:location.origin,conversationId:c,title:'Advice'}):null)}
createRoot(document.getElementById('app')).render(h(Fixture));`);
await build({ configFile: false, root: ui, logLevel: 'silent', define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: { alias: [{ find: /^react$/, replacement: uiRequire.resolve('react') }, { find: /^react-dom\/client$/, replacement: uiRequire.resolve('react-dom/client') },
    { find: '@aviation/ui-framework/chat', replacement: ui + '/dist/chat/index.js' }] },
  build: { target: 'es2020', outDir: q + '/assets', emptyOutDir: false, minify: false, sourcemap: false,
    lib: { entry, name: 'AviationChatFixture', formats: ['iife'], fileName: () => 'bundle.js' } } });
const selectedFiles = [ui + '/src/chat/ChatPanel.tsx', ui + '/src/chat/state.ts', ui + '/src/chat/index.ts', ui + '/dist/chat/ChatPanel.js', ui + '/dist/chat/state.js', ui + '/dist/chat/index.js', ui + '/package.json', ui + '/tsconfig.json', fileURLToPath(import.meta.url), impl + '/deploy/browser-runner.mjs', impl + '/pnpm-lock.yaml', entry, q + '/assets/bundle.js'];
const inputsBefore = Object.fromEntries(selectedFiles.map(file => [file, snapshot(file)])); output('inputs-before.json', inputsBefore);
let mode = 'refused', held, requestCount = 0, peerError = false, browser, rootProcess, childClosed;
const lifecycle = [], records = [], violations = [], qualificationFailures = [];
function rememberFailure(phase, error) { const message = error && Object.getOwnPropertyDescriptor(error, 'message')?.value; qualificationFailures.push({ phase, message: typeof message === 'string' ? message.slice(0, 8192) : 'Unknown fixture failure' }); }
const replyText = 'SYNTHETIC_REPLY <img src=x onerror="NEVER_EXECUTE"> ' + 'wrapping'.repeat(100);
const wireReply = () => ({ content: replyText, model: 'fixture-browser', finishReason: 'stop' });
const server = createServer(async (req, res) => {
  try {
    const pathname = new URL(req.url, 'http://fixture').pathname;
    if (req.method === 'GET' && pathname === '/') { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,"><style>body{margin:0;font-family:Arial,sans-serif}main{max-width:760px;margin:auto;padding:16px;box-sizing:border-box}button{margin:3px}nav{margin-bottom:16px}</style></head><body><div id="app"></div><script src="/bundle.js"></script></body></html>'); return; }
    if (req.method === 'GET' && pathname === '/bundle.js') { res.setHeader('content-type', 'text/javascript; charset=utf-8'); res.end(fs.readFileSync(q + '/assets/bundle.js')); return; }
    assert.equal(req.method, 'POST'); assert.equal(pathname, '/chat'); assert.equal(req.headers.authorization, undefined);
    let raw = ''; for await (const chunk of req) { raw += chunk; assert(Buffer.byteLength(raw) <= 102400); }
    const body = JSON.parse(raw); assert.deepEqual(Object.keys(body).sort(), ['appId', 'conversationId', 'message', 'userId']);
    assert.equal(body.appId, 'fixture-app'); assert.equal(typeof body.message, 'string'); requestCount++;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (mode === 'refused') { res.writeHead(503); res.end(JSON.stringify({ error: 'SYNTHETIC_PRIVATE_ERROR' })); return; }
    if (mode === 'held') { assert.equal(held, undefined); held = { res, body }; return; }
    res.setHeader('x-aviation-history-policy', 'ephemeral; idle-seconds=1800'); res.setHeader('x-aviation-history-state', 'empty');
    res.end(JSON.stringify(wireReply()));
  } catch { peerError = true; if (!res.headersSent) res.writeHead(500); res.end(); }
});
async function bounded(action, milliseconds = 5000) {
  let timer; try { return await Promise.race([Promise.resolve(action), new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Owned fixture phase deadline')), milliseconds); })]); }
  finally { clearTimeout(timer); }
}
// Keep a just-acquired server owned even if observation fails before manager handoff.
async function acquireForHandoff(type, options, observe, timeout = 5000) {
  const acquired = await type.launchServer(options);
  try { observe(acquired); return acquired; }
  catch (error) {
    try { await bounded(acquired.close(), timeout); }
    catch { await bounded(acquired.kill(), timeout); }
    throw error;
  }
}
for (const closeFails of [false, true]) {
  let closes = 0, kills = 0;
  const refusal = Error('Synthetic pre-handoff refusal');
  const fakeServer = { close: async () => { closes++; if (closeFails) throw Error('Synthetic close failure'); }, kill: async () => { kills++; } };
  await assert.rejects(acquireForHandoff({ launchServer: async () => fakeServer }, {}, () => { throw refusal; }), error => error === refusal);
  assert.equal(closes, 1); assert.equal(kills, Number(closeFails));
}
async function capture(page, name) {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Document overflow');
  assert(!/\b(?:NaN|Infinity)\b/.test(await page.locator('body').innerText()));
  for (const box of await page.locator('textarea').all()) { const b = await box.boundingBox(); if (b) assert(b.x >= 0 && b.x + b.width <= page.viewportSize().width, 'Recovery copy outside viewport'); }
  for (const control of await page.getByRole('region', { name: 'Advice', exact: true }).locator('button,summary,textarea').all()) { const box = await control.boundingBox(); if (box) assert(box.height >= 44, 'Panel target too small for touch'); }
  await page.screenshot({ path: q + '/' + name + '.png', fullPage: true }); output(name + '.aria.yml', await page.locator('body').ariaSnapshot());
}
let failure, normalClosed = false;
try {
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); const base = `http://127.0.0.1:${server.address().port}`;
  const ownedType = { name: () => chromium.name(), connect: chromium.connect.bind(chromium), launchServer: options => acquireForHandoff(chromium, options, owned => {
    rootProcess = owned.process();
    // Observe child close immediately; PID/executable checks happen after manager handoff.
    childClosed = new Promise(resolve => rootProcess.once('close', (code, signal) => resolve({ code, signal })));
  }) };
  browser = await launchOwnedBrowser(ownedType, { headless: true, executablePath: launcher }, { report: event => lifecycle.push(event) });
  assert(Number.isSafeInteger(rootProcess?.pid));
  assert.equal(fs.realpathSync('/proc/' + rootProcess.pid + '/exe'), selectedBefore.binary.real, 'Unexpected actual browser executable');
  output('owned-root.json', { pid: rootProcess.pid, actualExecutable: fs.realpathSync('/proc/' + rootProcess.pid + '/exe') });
  for (const [name, viewport] of [['desktop', { width: 1280, height: 1000 }], ['mobile', { width: 320, height: 740 }]]) {
    mode = 'refused'; const startCount = requestCount, errors = [], failedRequests = [], refusedRequests = new WeakSet(), expected = { http503: 0, console503: 0, cancelled: 0, refusedAbort: 0 };
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    let page;
    try {
      page = await context.newPage();
      await page.route('**/*', async route => { try { const u = new URL(route.request().url()); if (u.origin !== base || !['/', '/bundle.js', '/chat'].includes(u.pathname)) { violations.push('Unexpected request'); await route.abort(); return; } await route.continue(); } catch { violations.push('Route continuation failed'); } });
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') { if (message.location().url === base + '/chat' && message.text().includes('status of 503') && expected.console503++ === 0) return; errors.push(message.text()); } });
      page.on('response', response => { if (response.status() < 400) return; if (response.url() === base + '/chat' && response.status() === 503 && expected.http503++ === 0) { refusedRequests.add(response.request()); return; } errors.push('Unexpected HTTP failure'); });
      page.on('requestfailed', request => {
        let message; try { message = request.postDataJSON()?.message; } catch { /* malformed request remains unexpected */ }
        const detail = { url: request.url(), method: request.method(), error: request.failure()?.errorText, observed503: refusedRequests.has(request), messageKind: message === 'PROTECTED_DRAFT_' + name ? 'initial-refusal' : message === 'LATE_ORIGIN_' + name ? 'late-origin' : 'other' };
        failedRequests.push(detail);
        if (detail.url === base + '/chat' && detail.method === 'POST' && detail.error === 'net::ERR_ABORTED') {
          if (detail.messageKind === 'late-origin' && expected.cancelled++ === 0) return;
          if (detail.messageKind === 'initial-refusal' && detail.observed503 && expected.refusedAbort++ === 0) return;
        }
        errors.push('Unexpected failed request');
      });
      await page.goto(base + '/?case=' + name); assert.equal(await page.evaluate(() => document.characterSet), 'UTF-8'); await expect(page.getByRole('region', { name: 'Advice', exact: true })).toBeVisible();
      const input = page.getByRole('textbox', { name: 'Message', exact: true });
      const click = label => page.getByRole('button', { name: label, exact: true }).click();
      const draft = 'PROTECTED_DRAFT_' + name; await input.fill(draft); await click('Send');
      await expect(page.getByRole('textbox', { name: 'Uncertain message', exact: true })).toHaveValue(draft); await expect(input).toHaveValue(draft);
      assert(!(await page.locator('body').innerText()).includes('SYNTHETIC_PRIVATE_ERROR')); await capture(page, name + '-refused');
      await click('Restore uncertain message'); mode = 'valid'; await click('Send');
      await expect(page.getByRole('log', { name: 'Conversation messages', exact: true })).toContainText(replyText); await expect(input).toHaveValue(''); assert.equal(await page.locator('img').count(), 0);
      await expect(page.getByText('For the last completed reply, the server had no earlier context;', { exact: false })).toBeVisible();
      const prior = 'ONE_DRAFT_' + name, other = 'TWO_DRAFT_' + name; await input.fill(prior); const noReplayCount = requestCount;
      await click('Conversation two'); await expect(input).toHaveValue(''); await input.fill(other); await click('Conversation one'); await expect(input).toHaveValue(prior);
      const saved = page.getByText(/^Saved conversations in this app/); await saved.click();
      const savedOther = page.getByRole('textbox', { name: 'Saved draft: two-' + '雪'.repeat(100), exact: true }); await expect(savedOther).toHaveValue(other); await savedOther.selectText();
      assert.equal(await savedOther.evaluate(el => el.selectionStart === 0 && el.selectionEnd === el.value.length), true);
      await click('Alternate user'); await expect(input).toHaveValue(''); assert(!(await page.locator('textarea').evaluateAll(nodes => nodes.map(n => n.value))).some(value => value.includes(prior) || value.includes(other)));
      await click('Fixture user'); await expect(input).toHaveValue(prior); await click('Unmount panel'); await click('Mount panel'); await expect(input).toHaveValue(prior); assert.equal(requestCount, noReplayCount);
      for (const size of [32769, 33000]) { await input.focus(); await input.press('ControlOrMeta+A'); await page.keyboard.insertText('x'.repeat(size)); await expect(input).toHaveValue(prior); await expect(page.getByRole('alert').filter({ hasText: 'Message limit reached' })).toBeVisible(); }
      assert.equal(requestCount, noReplayCount); await click('Clear local conversation'); await input.fill('NEWER_DRAFT_' + name); await click('Confirm clear local conversation');
      await expect(input).toHaveValue('NEWER_DRAFT_' + name); await expect(page.getByRole('alert').filter({ hasText: 'Conversation changed' })).toBeVisible();
      await click('Clear local conversation'); await click('Confirm clear local conversation'); await expect(input).toHaveValue(''); assert.equal(requestCount, noReplayCount);
      await capture(page, name + '-recovered');
      mode = 'held'; await page.evaluate(() => { window.__fixtureIgnoreAbort = true; }); await input.fill('LATE_ORIGIN_' + name); await click('Send');
      await expect.poll(() => Boolean(held), { timeout: 5000 }).toBe(true); await expect(input).toBeDisabled(); await click('Conversation two'); await expect(input).toHaveValue(other);
      held.res.end(JSON.stringify(wireReply())); held = undefined;
      const summaries = page.getByText(/^Saved conversations in this app/); await summaries.click();
      await expect(page.getByRole('textbox', { name: 'Saved uncertain message: one', exact: true })).toHaveValue('LATE_ORIGIN_' + name);
      assert(!(await page.getByRole('log', { name: 'Conversation messages', exact: true }).innerText()).includes(replyText)); await click('Conversation one');
      await expect(page.getByRole('textbox', { name: 'Uncertain message', exact: true })).toHaveValue('LATE_ORIGIN_' + name); await expect(input).toHaveValue('LATE_ORIGIN_' + name);
      await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled(); assert.equal(requestCount, startCount + 3);
      await capture(page, name + '-late-origin'); assert.equal(expected.http503, 1); assert.equal(peerError, false); assert.deepEqual(errors, []); assert.deepEqual(violations, []);
      records.push({ name, viewport, requests: requestCount - startCount, expected, nativeInputRefusal: true, protectedCopies: true, sameGroupRecovery: true, staleClearRefused: true, faultInjectedAbortIgnoringCarrier: true, pageErrors: errors, failedRequests });
    } catch (error) {
      output(name + '-failure-observations.json', { errors, expected, failedRequests, requests: requestCount - startCount });
      if (page) { try { await page.screenshot({ path: q + '/' + name + '-failure.png', fullPage: true }); output(name + '-failure.aria.yml', await page.locator('body').ariaSnapshot()); } catch { /* Keep the original failure and always close owned resources. */ } }
      throw error;
    } finally { if (held) { held.res.end(); held = undefined; } await bounded(context.close()); }
  }
} catch (error) { failure = error; rememberFailure('case-or-fixture', error); }
finally {
  try {
    if (held) { held.res.end(); held = undefined; }
    if (browser) { await browser.close(); assert.deepEqual(await bounded(childClosed), { code: 0, signal: null }); }
    assert(lifecycle.some(e => e.phase === 'process.exit' && e.code === 0 && e.signal === null));
    assert(!lifecycle.some(e => e.phase === 'server.kill' || e.status === 'recovered'));
    normalClosed = true;
    assert.deepEqual(violations, []); assert.equal(peerError, false); for (const row of records) assert.deepEqual(row.pageErrors, []);
    unchanged(selectedBefore, { launcher: snapshot(launcher), binary: snapshot(binary) });
    const inputsAfter = Object.fromEntries(selectedFiles.map(file => [file, snapshot(file)])); output('inputs-after.json', inputsAfter); unchanged(inputsBefore, inputsAfter);
    if (rootProcess?.pid) assert(!fs.existsSync('/proc/' + rootProcess.pid), 'Owned root still exists');
  } catch (error) { rememberFailure('cleanup-or-custody', error); failure ||= error; }
  finally { server.closeAllConnections(); await bounded(new Promise(resolve => server.close(() => resolve()))); output('lifecycle.json', lifecycle); output('records.json', records); output('failures.json', qualificationFailures); output('carrier-after.json', { launcher: snapshot(launcher), binary: snapshot(binary) }); }
}
output('result.json', { ok: !failure, controlledLinuxBrowser: true, views: records.length, negativeCustodyControls: 3, negativeOwnerControls: 2, normalOwnedShutdown: normalClosed, externalProviderOperations: 0, realConsumerProviderAcceptance: false, nativeMacAcceptance: false });
if (failure) throw failure;
console.log(JSON.stringify({ controlledLinuxBrowser: true, desktopMobile: records.length, normalRootAndChildExit: true, unchangedSelectedCustody: true, externalProviderOperations: 0, output: q }));
