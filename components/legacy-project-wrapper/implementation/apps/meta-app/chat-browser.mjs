// Actual maintained frontend + gateway; all chat replies are owned loopback fixtures.
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { launchOwnedBrowser } from '../../deploy/browser-runner.mjs';
import { createGateway } from './gateway.mjs';
import { exerciseMetaChatLocal } from '../../deploy/meta-chat-local.mjs';
import { assertUtilityPlacement } from '../../deploy/utility-layout.mjs';

assert.equal(process.platform, 'linux', 'Separate native Mac owner/custody gates remain required');
const app = path.dirname(fileURLToPath(import.meta.url)), impl = path.resolve(app, '../..'), root = path.resolve(impl, '../../..');
const appRequire = createRequire(app + '/package.json'), rootRequire = createRequire(impl + '/package.json');
const { chromium, expect } = rootRequire('@playwright/test');
const { build } = await import(pathToFileURL(appRequire.resolve('vite')).href);
const ts = appRequire('typescript');
fs.mkdirSync(root + '/_build/meta-chat-browser', { recursive: true });
const q = process.env.AVIATION_META_CHAT_BROWSER_OUTPUT || fs.mkdtempSync(root + '/_build/meta-chat-browser/attempt-');
if (process.env.AVIATION_META_CHAT_BROWSER_OUTPUT) fs.mkdirSync(q, { recursive: false });
const output = (name, value) => fs.writeFileSync(path.join(q, name), typeof value === 'string' ? value : JSON.stringify(value, null, 2) + '\n');
const sha = value => createHash('sha256').update(value).digest('hex');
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
    const bytes = fs.readFileSync(fd);
    assert.deepEqual(fields(fs.fstatSync(fd, { bigint: true })), fields(before));
    const names = JSON.parse(execFileSync('python3', ['-I', '-S', '-c', 'import os,sys,json;print(json.dumps(sorted(os.listxattr(sys.argv[1]))))', real], { encoding: 'utf8', timeout: 5000 }));
    return { path: absolute, real, links, ...fields(before), sha256: sha(bytes), xattrNames: names };
  } finally { fs.closeSync(fd); }
}
function members(directory) {
  const result = [];
  function visit(dir, depth) {
    assert(depth < 16);
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name), s = fs.lstatSync(full); assert(!s.isSymbolicLink());
      if (s.isDirectory()) visit(full, depth + 1);
      else { assert(s.isFile()); result.push(full); assert(result.length < 512); }
    }
  }
  visit(directory, 0); return result;
}
const sourceFiles = [...members(app + '/src'), app + '/index.html', app + '/AI_CONTEXT.md', app + '/vite.config.ts', app + '/tsconfig.json', app + '/package.json', app + '/gateway.mjs', app + '/gateway-contract.json', app + '/public/feedback-widget.js',
  impl + '/packages/ui-framework/src/chat/ChatPanel.tsx', impl + '/packages/ui-framework/src/chat/state.ts', impl + '/packages/ui-framework/dist/chat/ChatPanel.js', impl + '/packages/ui-framework/dist/chat/state.js',
  impl + '/packages/ui-framework/dist/chat/index.js', impl + '/packages/ui-framework/package.json', impl + '/apps/aviation-chat/src/openapi.ts', impl + '/apps/aviation-chat/src/context-reader.py', impl + '/deploy/browser-runner.mjs', impl + '/deploy/meta-chat-local.mjs', impl + '/deploy/utility-layout.mjs', impl + '/packages/ai-explainer/browser/widget.js', impl + '/packages/ai-explainer/browser/index.mjs', impl + '/pnpm-lock.yaml',
  appRequire.resolve('typescript'), appRequire.resolve('vite'), fileURLToPath(import.meta.url)];
const sourceBefore = Object.fromEntries(sourceFiles.map(file => [file, snapshot(file)])); output('source-before.json', sourceBefore);
const profiles = process.env.AVIATION_META_CHAT_PREDECESSOR_DIST ? ['tabs'] : ['launcher', 'tabs'];
const distributions = {};
const previousMode = process.env.VITE_META_APP_MODE;
try {
  for (const profile of profiles) {
    if (process.env.AVIATION_META_CHAT_PREDECESSOR_DIST) distributions[profile] = path.resolve(process.env.AVIATION_META_CHAT_PREDECESSOR_DIST);
    else {
      process.env.VITE_META_APP_MODE = profile;
      distributions[profile] = q + '/' + profile;
      await build({ root: app, configFile: app + '/vite.config.ts', logLevel: 'silent', build: { outDir: distributions[profile], emptyOutDir: false } });
    }
  }
} finally { if (previousMode === undefined) delete process.env.VITE_META_APP_MODE; else process.env.VITE_META_APP_MODE = previousMode; }
// The original bounded reader selects only this checked-in application context.
const contextDocument = JSON.parse(execFileSync('python3', ['-I', '-S', impl + '/apps/aviation-chat/src/context-reader.py', impl + '/apps', 'meta-app'], {
  encoding: 'utf8', timeout: 5000, maxBuffer: 512 * 1024, env: { PATH: process.env.PATH || '/usr/bin:/bin' },
}));
assert.equal(contextDocument.status, 'loaded'); assert.equal(contextDocument.source, 'AI_CONTEXT.md');
assert.equal(contextDocument.content, fs.readFileSync(app + '/AI_CONTEXT.md', 'utf8'));
output('app-context.json', { source: contextDocument.source, sha256: sha(Buffer.from(contextDocument.content)), bytes: Buffer.byteLength(contextDocument.content), providerRequests: 0 });
const schemaSource = fs.readFileSync(impl + '/apps/aviation-chat/src/openapi.ts', 'utf8');
const compiled = ts.transpileModule(schemaSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 }, reportDiagnostics: true });
assert(!(compiled.diagnostics || []).some(d => d.category === ts.DiagnosticCategory.Error));
fs.writeFileSync(q + '/chat-openapi.mjs', compiled.outputText);
const { chatOpenAPI } = await import(pathToFileURL(q + '/chat-openapi.mjs').href);
const artifactFiles = [...new Set(Object.values(distributions))].flatMap(members).concat(q + '/chat-openapi.mjs');
const artifactBefore = Object.fromEntries(artifactFiles.map(file => [file, snapshot(file)])); output('artifact-before.json', artifactBefore);
const launcher = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || chromium.executablePath();
const carrierBefore = snapshot(launcher); output('carrier-before.json', carrierBefore);
const fake = q + '/drift-control'; fs.writeFileSync(fake, 'fixture'); const oldFake = snapshot(fake); fs.chmodSync(fake, 0o700);
assert.equal(snapshot(fake).sha256, oldFake.sha256); assert.notDeepEqual(snapshot(fake), oldFake);

let profile = profiles[0], replyMode = 'success', held;
const traffic = [], committed = new Set(), violations = [], lifecycle = [], results = [], unavailableResults = [], blockedControls = [], qualificationFailures = [], servers = [];
const reply = 'SYNTHETIC_LITERAL <img src=x onerror="window.injected=true"> ' + 'wrapping'.repeat(80);
const send = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...headers }); res.end(JSON.stringify(body)); };
async function listen(server) { servers.push(server); server.listen(0, '127.0.0.1'); await once(server, 'listening'); return `http://127.0.0.1:${server.address().port}`; }
const upstream = createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/chat/openapi.json') { send(res, 200, chatOpenAPI); return; }
  if (req.method !== 'POST' || req.url !== '/chat') { violations.push('Unexpected upstream route'); send(res, 404, {}); return; }
  const chunks = []; let bytes = 0;
  req.on('data', chunk => { bytes += chunk.length; if (bytes <= 102400) chunks.push(chunk); else req.destroy(); });
  req.on('end', () => {
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    const record = { path: req.url, method: req.method, body, authorization: req.headers.authorization || null, cookie: req.headers.cookie || null, mode: replyMode };
    traffic.push(record);
    if (replyMode === 'held') { held = { res, body }; return; }
    if (replyMode === 'refused') { send(res, 503, { error: 'SYNTHETIC_PRIVATE_ERROR_DO_NOT_RENDER' }); return; }
    const key = JSON.stringify([body.userId, body.appId, body.conversationId]);
    send(res, 200, { content: reply, model: 'synthetic-loopback', finishReason: 'stop' }, {
      'X-Aviation-History-Policy': 'ephemeral; idle-seconds=1800', 'X-Aviation-History-State': committed.has(key) ? 'retained' : 'empty',
    }); committed.add(key);
  });
});
let gateway, browser, processHandle, processClosed, failure;
function rememberFailure(phase, error) {
  const record = { phase, message: error?.message || 'Fixture failed', stack: error?.stack };
  qualificationFailures.push(record); failure ||= record;
}
try {
  const origin = await listen(upstream);
  gateway = createGateway({ bindings: { chat: { origin } } });
  const base = await listen(createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/api/')) {
        if (!['/api/v1/services', '/api/v1/openapi.json'].includes(url.pathname) && !url.pathname.startsWith('/api/v1/chat/')) { violations.push('Unexpected API'); send(res, 404, {}); return; }
        if (await gateway.handle(req, res)) return;
        send(res, 404, {}); return;
      }
      const directory = distributions[profile];
      const relative = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname);
      const file = path.resolve(directory, '.' + relative);
      assert(file.startsWith(directory + path.sep));
      const selected = fs.existsSync(file) ? file : path.join(directory, 'index.html');
      assert(fs.statSync(selected).isFile());
      const type = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.map': 'application/json' }[path.extname(selected)] || 'application/octet-stream';
      res.writeHead(200, { 'content-type': type + '; charset=utf-8', 'x-content-type-options': 'nosniff' }); res.end(fs.readFileSync(selected));
    } catch { violations.push('Fixture handler failure'); if (!res.headersSent) send(res, 500, {}); else res.destroy(); }
  }));
  const catalog = await (await fetch(base + '/api/v1/services')).json();
  const entry = catalog.services.find(value => value.namespace === 'chat');
  assert.equal(entry.app, 'aviation-chat'); assert.equal(entry.http, '/api/v1/chat');
  assert.equal(entry.mcpTool, 'v1.chat.request'); assert.equal(entry.openapi.resource, 'aviation://v1/chat/openapi');
  assert.deepEqual(await (await fetch(base + entry.openapi.http)).json(), chatOpenAPI);
  assert.deepEqual(chatOpenAPI.paths['/chat'].post.security, []);
  const ownedType = { name: () => chromium.name(), connect: chromium.connect.bind(chromium), launchServer: async options => {
    const server = await chromium.launchServer(options); processHandle = server.process();
    processClosed = new Promise(resolve => processHandle.once('close', (code, signal) => resolve({ code, signal })));
    return server;
  } };
  browser = await launchOwnedBrowser(ownedType, { headless: true, executablePath: launcher }, { report: event => lifecycle.push(event) });
  assert.equal(fs.realpathSync('/proc/' + processHandle.pid + '/exe'), carrierBefore.real);
  async function contextFor(viewport, unavailable = false, negativePath = null) {
    const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
    if (unavailable) await context.addInitScript(() => Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined, configurable: true }));
    const page = await context.newPage(); const errors = [], failures = [], blockedConsole = [], intentional = { http503: 0, console503: 0, refusedAbort: 0, lateAbort: 0, guardConsole: 0, guardBlocked: 0 }, refused = new WeakSet();
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.href === 'https://meta-app.jordanhubbard.net/feedback-widget.js') {
        await route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: fs.readFileSync(app + '/public/feedback-widget.js') }); return;
      }
      if (url.origin !== base) { violations.push('Unexpected browser origin'); await route.abort(); return; }
      await route.continue();
    });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() !== 'error') return;
      if (negativePath && message.location().url === base + negativePath && ['Failed to load resource: net::ERR_BLOCKED_BY_CLIENT', 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT.Inspector'].includes(message.text()) && intentional.guardConsole++ === 0) {
        blockedConsole.push({ url: message.location().url, text: message.text() }); return;
      }
      if (message.location().url === base + '/api/v1/chat/chat' && message.text().includes('status of 503') && intentional.console503++ === 0) return;
      errors.push(message.text());
    });
    page.on('response', response => {
      if (response.status() < 400) return;
      if (response.url() === base + '/api/v1/chat/chat' && response.status() === 503 && intentional.http503++ === 0) { refused.add(response.request()); return; }
      errors.push('Unexpected HTTP failure');
    });
    page.on('requestfailed', request => {
      let message; try { message = request.postDataJSON()?.message; } catch { /* Still unexpected below. */ }
      const detail = { url: request.url(), method: request.method(), error: request.failure()?.errorText, message };
      failures.push(detail);
      if (negativePath && detail.url === base + negativePath && detail.method === 'POST' && detail.message === 'QUALIFIER_MUST_BLOCK' && ['net::ERR_BLOCKED_BY_CLIENT', 'net::ERR_BLOCKED_BY_CLIENT.Inspector'].includes(detail.error) && intentional.guardBlocked++ === 0) return;
      if (detail.url === base + '/api/v1/chat/chat' && detail.method === 'POST' && detail.error === 'net::ERR_ABORTED') {
        if (typeof message === 'string' && message.startsWith('LATE_') && intentional.lateAbort++ === 0) return;
        if (refused.has(request) && intentional.refusedAbort++ === 0) return;
      }
      errors.push('Unexpected failed request');
    });
    return { context, page, errors, failures, intentional, blockedConsole };
  }
  async function capture(page, name) {
    output(name + '-utilities.json', await assertUtilityPlacement(page, '.meta-chat :is(p,textarea,button,summary,h1,h2,h3,[role="log"])'));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'Document overflow');
    assert(!/\b(?:NaN|Infinity)\b/.test(await page.locator('body').innerText()));
    const panel = page.getByRole('complementary', { name: 'Aviation Suite chat', exact: true });
    const geometry = [];
    for (const control of await panel.locator('button,textarea,summary').all()) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      if (box) {
        const detail = await control.evaluate(element => ({ tag: element.tagName, label: element.getAttribute('aria-label') || element.textContent.slice(0, 160), height: getComputedStyle(element).height, minHeight: getComputedStyle(element).minHeight, transform: getComputedStyle(element).transform, rect: element.getBoundingClientRect().toJSON() }));
        geometry.push({ ...detail, box }); output(name + '-geometry.json', geometry);
        assert(box.height >= 44, JSON.stringify({ requirement: '44px minimum target height', ...detail, box }));
        assert(box.x >= 0 && box.x + box.width <= page.viewportSize().width, JSON.stringify({ requirement: 'control containment', ...detail, box }));
      }
    }
    await page.screenshot({ path: q + '/' + name + '-full.png', fullPage: true });
    await panel.screenshot({ path: q + '/' + name + '-chat.png' });
    output(name + '.aria.yml', await page.locator('body').ariaSnapshot());
  }
  for (profile of profiles) for (const [size, viewport] of [['desktop', { width: 1280, height: 1000 }], ['mobile', { width: 320, height: 740 }]]) {
    const name = profile + '-' + size, start = traffic.length; replyMode = 'success';
    const state = await contextFor(viewport); const { page, context } = state;
    const caseResult = { profile, viewport: size, completed: false, errors: state.errors, failedRequests: state.failures, intentional: state.intentional }; results.push(caseResult);
    try {
      await page.goto(base); await expect(page.getByRole('heading', { name: '🛩️ Aviation Suite', exact: true })).toBeVisible();
      const open = () => page.getByRole('button', { name: 'Open chat', exact: true }).click();
      const close = () => page.getByRole('button', { name: 'Close chat', exact: true }).click();
      await expect(page.getByRole('button', { name: 'Open chat', exact: true })).toHaveAttribute('aria-expanded', 'false');
      caseResult.localDraft = await exerciseMetaChatLocal(page, 'LOCAL_ONLY_' + name);
      assert.equal(traffic.length, start); await open(); assert.equal(traffic.length, start);
      const input = page.getByRole('textbox', { name: 'Message', exact: true });
      const draft = 'PROTECTED_' + name; await input.fill(draft); await close(); await open(); await expect(input).toHaveValue(draft);
      if (profile === 'launcher') await page.getByRole('heading', { name: 'Settings', exact: true }).click();
      else await page.getByRole('button', { name: /Settings/ }).click();
      await expect(page.getByRole('heading', { name: 'Service Registry', exact: true })).toBeVisible(); await expect(input).toHaveValue(draft); assert.equal(traffic.length, start);
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.getByRole('log', { name: 'Conversation messages', exact: true })).toContainText(reply); await expect(input).toHaveValue('');
      await expect(page.getByText('For the last completed reply, the server had no earlier context;', { exact: false })).toBeVisible();
      const firstId = traffic[start].body.userId; assert.match(firstId, /^suite-page-[0-9a-f-]{36}$/i);
      const uncertain = 'UNCERTAIN_' + name; replyMode = 'refused'; await input.fill(uncertain); await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.getByRole('textbox', { name: 'Uncertain message', exact: true })).toHaveValue(uncertain); await expect(input).toHaveValue(uncertain);
      assert(!(await page.locator('body').innerText()).includes('SYNTHETIC_PRIVATE_ERROR')); await close(); await open();
      await expect(page.getByRole('textbox', { name: 'Uncertain message', exact: true })).toHaveValue(uncertain); assert.equal(traffic.length, start + 2);
      // Closed details descendants are not interactive targets. Explicitly
      // expose and exercise saved recovery copies before their geometry check.
      const savedDetails = page.locator('.meta-chat details').filter({ has: page.locator('summary').filter({ hasText: /^Saved conversations in this app/ }) });
      await savedDetails.locator('summary').click();
      const savedCopy = page.getByRole('textbox', { name: 'Saved uncertain message: default', exact: true });
      await expect(savedCopy).toBeVisible(); await expect(savedCopy).toHaveValue(uncertain);
      await savedCopy.selectText(); assert(await savedCopy.evaluate(element => element.selectionStart === 0 && element.selectionEnd === element.value.length));
      await capture(page, name + '-recovery');
      await savedDetails.locator('summary').click();
      await page.getByRole('button', { name: 'Restore uncertain message', exact: true }).click(); replyMode = 'success'; await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(input).toHaveValue(''); await expect(page.getByText('For the last completed reply, the server retained earlier context.', { exact: false })).toBeVisible();
      assert.equal(await page.locator('.meta-chat img').count(), 0); assert.equal(await page.evaluate(() => globalThis.injected), undefined);
      const late = 'LATE_' + name; replyMode = 'held'; held = undefined; await input.fill(late); await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect.poll(() => Boolean(held)).toBe(true); await expect(input).toBeDisabled(); await close();
      held.res.end(JSON.stringify({ content: 'LATE_RESPONSE_MUST_NOT_RENDER' })); held = undefined; replyMode = 'success'; await open();
      await expect(page.getByRole('textbox', { name: 'Uncertain message', exact: true })).toHaveValue(late);
      assert(!(await page.getByRole('log').innerText()).includes('LATE_RESPONSE_MUST_NOT_RENDER')); assert.equal(traffic.length, start + 4);
      await page.reload(); await open(); await expect(input).toHaveValue('');
      await input.fill('NEW_PAGE_' + name); await page.getByRole('button', { name: 'Send', exact: true }).click(); await expect(input).toHaveValue('');
      assert.notEqual(traffic[start + 4].body.userId, firstId); await expect(page.getByText('For the last completed reply, the server had no earlier context;', { exact: false })).toBeVisible();
      assert.equal(traffic.length, start + 5);
      for (const record of traffic.slice(start)) {
        assert.equal(record.path, '/chat'); assert.equal(record.method, 'POST'); assert.equal(record.authorization, null); assert.equal(record.cookie, null);
        assert.equal(record.body.appId, 'meta-app'); assert.equal(record.body.conversationId, 'default'); assert.deepEqual(Object.keys(record.body).sort(), ['appId', 'conversationId', 'message', 'userId']);
      }
      assert(state.intentional.http503 === 1 && state.intentional.console503 === 1 && state.intentional.lateAbort === 1); assert.deepEqual(state.errors, []);
      Object.assign(caseResult, { completed: true, requests: 5, temporaryScopeChangedOnReload: true });
    } finally { await context.close(); }
    if (size === 'mobile') {
      const unavailable = await contextFor(viewport, true);
      const unavailableResult = { profile, completed: false, errors: unavailable.errors, failedRequests: unavailable.failures }; unavailableResults.push(unavailableResult);
      try {
        const before = traffic.length; await unavailable.page.goto(base); await unavailable.page.getByRole('button', { name: 'Open chat', exact: true }).click();
        await expect(unavailable.page.getByRole('alert').filter({ hasText: 'Chat is unavailable in this browser session.' })).toBeVisible();
        assert.equal(await unavailable.page.getByRole('textbox', { name: 'Message', exact: true }).count(), 0); assert.equal(traffic.length, before);
        await capture(unavailable.page, profile + '-secure-session-unavailable'); assert.deepEqual(unavailable.errors, []); unavailableResult.completed = true;
      } finally { await unavailable.context.close(); }
    }
  }
  // Actual browser sends deliberately injected at the opening boundary. Each
  // must be blocked by the shared qualifier, with no synthetic upstream request.
  profile = profiles[0];
  for (const operation of ['/api/v1/chat/chat', '/api/v1/chat/chat?qualification=blocked', '/api/v1/chat/chat/']) {
    const state = await contextFor({ width: 320, height: 740 }, false, operation);
    const record = { operation, completed: false, failedRequests: state.failures, console: state.blockedConsole, errors: state.errors, intentional: state.intentional }; blockedControls.push(record);
    try {
      await state.page.goto(base); const before = traffic.length;
      await state.page.evaluate(operation => {
        document.addEventListener('click', event => {
          if (event.target.closest('button')?.textContent !== 'Open chat') return;
          globalThis.qualifierInjectedSend = fetch(operation, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message: 'QUALIFIER_MUST_BLOCK' }) }).then(() => 'unexpected response', () => 'blocked');
        }, { once: true, capture: true });
      }, operation);
      let refusal;
      try { await exerciseMetaChatLocal(state.page, 'LOCAL_NEGATIVE_CONTROL'); }
      catch (error) { refusal = error; }
      assert.equal(await state.page.evaluate(() => globalThis.qualifierInjectedSend), 'blocked');
      assert.equal(refusal?.message, 'Local Meta App chat qualification attempted a blocked chat request');
      assert.deepEqual(refusal.chatAttempts, [{ method: 'POST', path: operation, aborted: true }]);
      await expect.poll(() => state.intentional.guardBlocked).toBe(1);
      await expect.poll(() => state.intentional.guardConsole).toBe(1);
      assert.equal(traffic.length, before); assert.deepEqual(state.errors, []);
      assert.equal(state.failures.length, 1);
      Object.assign(record, { completed: true, upstreamRequests: 0, attempts: refusal.chatAttempts, refusal: refusal.message });
    } finally { await state.context.close(); }
  }
} catch (error) { rememberFailure('interactions', error); }
finally {
  if (held) { held.res.end(); held = undefined; }
  try {
    if (browser) await browser.close();
    if (processClosed) assert.deepEqual(await processClosed, { code: 0, signal: null });
  } catch (error) { rememberFailure('browser-close', error); }
  try { if (gateway) await gateway.close(); for (const server of servers.reverse()) { server.closeIdleConnections(); await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); } }
  catch (error) { rememberFailure('fixture-close', error); }
}
const carrierAfter = snapshot(launcher), sourceAfter = Object.fromEntries(sourceFiles.map(file => [file, snapshot(file)])), artifactAfter = Object.fromEntries(artifactFiles.map(file => [file, snapshot(file)]));
try {
  assert.deepEqual(carrierAfter, carrierBefore); assert.deepEqual(sourceAfter, sourceBefore); assert.deepEqual(artifactAfter, artifactBefore);
  assert(!lifecycle.some(event => event.status === 'failed' || event.status === 'recovered' || event.phase === 'server.kill' || event.phase === 'process.terminate'));
  assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
  assert.deepEqual(violations, []);
  if (process.env.AVIATION_META_CHAT_PREDECESSOR_DIST) assert.fail('A preceding artifact must never become current consumer acceptance');
} catch (error) { rememberFailure('closing-custody', error); }
output('carrier-after.json', carrierAfter); output('source-after.json', sourceAfter); output('artifact-after.json', artifactAfter);
output('result.json', { ok: !failure, failure, predecessorDiagnostic: Boolean(process.env.AVIATION_META_CHAT_PREDECESSOR_DIST), profiles, results, unavailableResults, blockedControls, qualificationFailures, traffic, lifecycle, violations, externalFeedbackAssetServedFromPinnedLocalBytes: true, realProviderRequests: 0, normalDeploymentChanged: false, nativeMacAcceptance: false, continuousOrTransitiveCustody: false });
console.log(JSON.stringify({ ok: !failure, output: q, passedCases: results.filter(value => value.completed).length, attemptedCases: results.length, requests: traffic.length, failure: failure?.message }));
if (failure) process.exitCode = 1;
