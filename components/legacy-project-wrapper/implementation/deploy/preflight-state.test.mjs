// Actual browser/application/static-server boundary; contexts contain synthetic records only.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, copyFileSync, existsSync, lstatSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
const impl = new URL('../', import.meta.url), require = createRequire(import.meta.url);
const { ExplainerClient } = require(new URL('../packages/ai-explainer/dist/ExplainerClient.js', import.meta.url).pathname);
const { startExplanationServer } = require(new URL('../packages/ai-explainer/dist/server.js', import.meta.url).pathname);
const output = process.env.AVIATION_PREFLIGHT_BROWSER_OUTPUT;
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
const source = resolve(process.env.AVIATION_PREFLIGHT_BROWSER_SOURCE_ROOT || new URL('../apps/preflight-check/public/', import.meta.url).pathname);
const directory = mkdtempSync(join(tmpdir(), 'aviation-preflight-state-'));
const sdkFiles = ['weight-balance.js', 'aircraft.js', 'weight-balance-path.js', 'weight-balance-seating.js',
  'weight-balance-payload.js', 'weight-balance-fuel-paths.js', 'weight-balance-exact.js'];
const sdkSource = existsSync(join(source, 'aviation-sdk')) ? join(source, 'aviation-sdk')
  : new URL('../packages/shared-sdk/dist-esm/aviation/', import.meta.url).pathname;
const sdkPaths = new Set(sdkFiles.map(name => '/aviation-sdk/' + name));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sources = {}, lifecycle = [], results = [], failures = [];
let browser, server, providerCalls = 0, serverClosed = false;
function copy(sourcePath, target) {
  const stat = lstatSync(sourcePath); assert(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 256 * 1024);
  const bytes = readFileSync(sourcePath); sources[sourcePath] = hash(bytes); copyFileSync(sourcePath, target);
}
const profile = { registration: 'SYNTHETIC', emptyWeight: 1500, emptyArm: 39, maxGross: 2300,
  fuelArm: 48, fuelDensity: 6, stations: [{ name: 'Front seats', arm: 37 }],
  envelope: [{ weight: 1500, forward: 35, aft: 47 }, { weight: 2300, forward: 41, aft: 47 }] };
const risk = { pilot: false, aircraft: true, environment: false, external: false, notes: 'Synthetic previous review' };
const profileKey = 'aviation-preflight-profile-v1', riskKey = 'aviation-preflight-risk-v1';
const assetFiles = ['performance-reference.js', 'feedback-widget.js', 'aviation-data.js'];
const assets = new Map(assetFiles.map(name => {
  const path = new URL('../apps/meta-app/public/' + name, import.meta.url).pathname, body = readFileSync(path);
  sources[path] = hash(body); return ['https://meta-app.jordanhubbard.net/' + name, body];
}));
async function capture(page, label) {
  if (!output) return;
  const png = await page.screenshot({ fullPage: true }), aria = await page.locator('body').ariaSnapshot();
  assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
  writeFileSync(join(output, label + '.png'), png, { flag: 'wx', mode: 0o600 });
  writeFileSync(join(output, label + '.aria.yml'), aria, { flag: 'wx', mode: 0o600 });
}
async function zeros(page) {
  await page.locator('.station-weight').fill('0'); await page.locator('#fuelGallons').fill('0');
  await page.locator('#fuelBurnGallons').fill('0');
}
try {
  for (const name of ['index.html', 'style.css', 'app.js', 'calculations.js', 'browser-state.mjs']) {
    if (name === 'browser-state.mjs' && !existsSync(join(source, name))) continue;
    copy(join(source, name), join(directory, name));
  }
  mkdirSync(join(directory, 'aviation-sdk'));
  for (const name of sdkFiles) copy(join(sdkSource, name), join(directory, 'aviation-sdk', name));
  const client = new ExplainerClient({ appId: 'preflight-check', brainUrl: 'http://127.0.0.1:1', publicBaseUrl: 'http://127.0.0.1',
    fetch: async () => { providerCalls++; throw new Error('Provider invocation is prohibited by this fixture'); } });
  server = await startExplanationServer(client, { host: '127.0.0.1', port: 0, staticRoot: directory });
  browser = await launchOwnedBrowser(chromium, { headless: true,
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) },
    { report: event => lifecycle.push(event) });
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
    for (const mode of ['legacy', 'invalid-json', 'invalid-risk', 'get-failure', 'accessor-failure', 'save-clear-failure', 'loading-publication', 'late-reference']) {
      const context = await browser.newContext({ viewport }), page = await context.newPage();
      const errors = [], unexpected = [], requests = [], mime = []; let navigations = 0;
      const record = { viewport, mode, errors, unexpected, requests, mime, actualProviderAcceptance: false };
      results.push(record);
      try {
        page.on('pageerror', error => errors.push(error.message));
        page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++; });
        page.on('response', response => {
          if (response.status() >= 400) errors.push('HTTP ' + response.status() + ' ' + response.url());
          if (response.url() === server.url + '/browser-state.mjs' || sdkPaths.has(new URL(response.url()).pathname)) mime.push(response.headers()['content-type']);
        });
        await page.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url());
          requests.push({ method: request.method(), url: request.url() });
          if (request.method() === 'GET' && assets.has(request.url())) return route.fulfill({ contentType: 'application/javascript', body: assets.get(request.url()) });
          if (url.origin === server.url && request.method() === 'GET' && (['/', '/app.js', '/calculations.js', '/browser-state.mjs', '/style.css', '/api/explain/widget.js', '/api/explain/status'].includes(url.pathname) || sdkPaths.has(url.pathname))) return route.continue();
          unexpected.push({ method: request.method(), url: request.url() }); return route.abort();
        });
        await page.addInitScript(({ profile, risk, profileKey, riskKey, mode }) => {
          const storage = window.localStorage, get = Storage.prototype.getItem, set = Storage.prototype.setItem, remove = Storage.prototype.removeItem;
          const keys = [profileKey, riskKey];
          if (!sessionStorage.getItem('preflight-synthetic-fixture-seeded')) {
            set.call(storage, profileKey, mode === 'invalid-json' ? '{invalid' : JSON.stringify(profile));
            set.call(storage, riskKey, mode === 'invalid-json' ? '{invalid' : JSON.stringify(mode === 'invalid-risk' ? { ...risk, pilot: 'false' } : risk));
            sessionStorage.setItem('preflight-synthetic-fixture-seeded', '1');
          }
          const state = window.__preflightFixture = { reads: [], writes: [], removals: [],
            peek: () => Object.fromEntries(keys.map(key => [key, get.call(storage, key)])) };
          Storage.prototype.getItem = function(key) {
            if (this === storage && keys.includes(key)) { state.reads.push(key); if (mode === 'get-failure') throw Error('PRIVATE_STORAGE_READ'); }
            return get.call(this, key);
          };
          Storage.prototype.setItem = function(key, value) {
            if (this === storage && keys.includes(key)) { state.writes.push(key); if (mode === 'save-clear-failure') throw Error('PRIVATE_STORAGE_WRITE'); }
            return set.call(this, key, value);
          };
          Storage.prototype.removeItem = function(key) {
            if (this === storage && keys.includes(key)) { state.removals.push(key); if (mode === 'save-clear-failure') throw Error('PRIVATE_STORAGE_REMOVE'); }
            return remove.call(this, key);
          };
          if (mode === 'accessor-failure') Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw Error('PRIVATE_STORAGE_ACCESSOR'); } });
          let api;
          Object.defineProperty(window, 'AviationExplain', { configurable: true, get() { return api; }, set(value) {
            // The actual API is frozen. Observe its port with a frozen forwarding
            // facade; never assign to or replace methods on the actual API object.
            api = Object.freeze({ ...value, registerContext(getter, ...rest) {
              if (rest[0] === 'Which supplied loading limits and review items need my attention?') window.__preflightContext = getter;
              return value.registerContext(getter, ...rest);
            } });
          } });
          if (mode === 'late-reference') {
            const define = customElements.define.bind(customElements); let pending;
            customElements.define = (name, constructor, options) => {
              if (name === 'aviation-performance-reference') { pending = [name, constructor, options]; return; }
              return define(name, constructor, options);
            };
            window.__releasePreflightReference = () => { if (!pending) throw Error('Expected real reference definition'); define(...pending); pending = null; };
          }
        }, { profile, risk, profileKey, riskKey, mode });
        await page.goto(server.url, { waitUntil: 'domcontentloaded' });
        await expect(page.locator('#riskStatus')).toContainText('of 4 review areas checked');
        const initial = await page.evaluate(() => ({ ...__preflightFixture, peek: undefined, saved: __preflightFixture.peek() }));
        record.initial = initial; assert.equal(initial.writes.length, 0, 'Startup must not write profile/risk');
        assert.equal(initial.removals.length, 0, 'Startup must not remove profile/risk');
        assert.equal(await page.locator('.station').count(), 1); assert.equal(await page.locator('.envelope-row').count(), 2);
        for (const selector of ['.station-weight', '#fuelGallons', '#fuelBurnGallons']) assert.equal(await page.locator(selector).inputValue(), '', 'Restored profile must leave flight loading unknown');
        if (['invalid-json', 'get-failure', 'accessor-failure'].includes(mode)) {
          await expect(page.locator('#profileStorageStatus')).toContainText('could not be loaded');
          await expect(page.locator('#riskStorageStatus')).toContainText('could not be loaded');
          assert.equal(await page.locator('.risk:checked').count(), 0);
          await page.locator('#registration').fill('EDITABLE'); assert.equal(await page.locator('#registration').inputValue(), 'EDITABLE');
        } else if (mode === 'invalid-risk') {
          await expect(page.locator('#riskStorageStatus')).toContainText('could not be loaded');
          assert.equal(await page.locator('.risk:checked').count(), 0, 'String false must never become a checked assertion');
        } else if (mode === 'save-clear-failure') {
          await page.locator('.risk[data-risk="pilot"]').check();
          await expect(page.locator('#riskStorageStatus')).toContainText('could not be saved');
          await expect(page.locator('#riskStatus')).toContainText('2 of 4');
          await page.locator('#registration').fill('EDITED'); await page.locator('#saveProfile').click();
          await expect(page.locator('#profileStorageStatus')).toContainText('could not be saved');
          const before = navigations; await page.locator('#clearProfile').click();
          await expect(page.locator('#profileStorageStatus')).toContainText('could not be cleared');
          assert.equal(navigations, before); assert.equal(await page.locator('#registration').inputValue(), 'EDITED');
          assert.deepEqual(await page.evaluate(() => __preflightFixture.peek()), initial.saved);
        } else if (mode === 'legacy') {
          assert.equal(await page.locator('#registration').inputValue(), profile.registration);
          assert.equal(await page.locator('.risk[data-risk="aircraft"]').isChecked(), true);
          await page.locator('#saveProfile').click(); await expect(page.locator('#profileStorageStatus')).toContainText('Flight loads are not saved');
          assert.equal(await page.locator('#results table').count(), 0);
          assert.deepEqual(JSON.parse((await page.evaluate(() => __preflightFixture.peek()))[profileKey]), profile);
        } else {
          if (mode === 'loading-publication') {
            await page.locator('#calculate').click(); await expect(page.locator('#results')).toContainText('Enter every station load');
            assert.equal(await page.locator('#results table').count(), 0);
          }
          await zeros(page); await page.locator('#calculate').click(); await expect(page.locator('#results table')).toHaveCount(1);
          if (mode === 'late-reference') {
            await page.locator('#fuelGallons').evaluate(element => { element.value = '2'; });
            await page.evaluate(async () => { __releasePreflightReference(); await customElements.whenDefined('aviation-performance-reference'); await Promise.resolve(); });
            await expect(page.locator('#results table')).toHaveCount(0);
            await zeros(page); await page.locator('#calculate').click(); await expect(page.locator('#results table')).toHaveCount(1);
            assert.equal(await page.locator('aviation-performance-reference').evaluate(element => element.context?.takeoff_weight_lb), 1500, 'Late real reference must receive fresh calculated context');
          } else {
            await page.locator('.risk[data-risk="pilot"]').check(); await page.locator('#riskNotes').fill('Synthetic <&> Ω');
            await page.locator('#chartAirport').fill('KOAK'); await page.locator('#saveProfile').click();
            await expect(page.locator('#results table')).toHaveCount(1);
            await page.locator('#fuelGallons').fill('1'); await expect(page.locator('#results table')).toHaveCount(0);
            assert.match((await page.evaluate(() => __preflightContext())).load.validation, /Calculate/);
            await zeros(page); await page.locator('#calculate').click();
            await page.locator('.station-arm').evaluate(element => { element.value = '40'; });
            assert.match((await page.evaluate(() => __preflightContext())).load.validation, /Calculate/);
            await expect(page.locator('#results table')).toHaveCount(0);
            await page.locator('#calculate').click(); await page.locator('#addStation').click(); await expect(page.locator('#results table')).toHaveCount(0);
            await page.locator('.station').last().getByRole('button', { name: 'Remove', exact: true }).click();
            await page.locator('#calculate').click(); await expect(page.locator('#results table')).toHaveCount(1);
            await page.locator('#addEnvelope').click(); await expect(page.locator('#results table')).toHaveCount(0);
            await page.locator('.envelope-row').last().getByRole('button', { name: 'Remove', exact: true }).click();
          }
        }
        assert.deepEqual(errors, []); assert.deepEqual(unexpected, []); assert.equal(providerCalls, 0);
        for (const path of sdkPaths) assert(requests.some(request => request.url === server.url + path), 'Browser must load SDK closure member ' + path);
        assert(mime.length >= sdkFiles.length + 1 && mime.every(value => /javascript/.test(value)), 'Real static server must serve application and SDK modules as JavaScript');
        assert(!/PRIVATE_STORAGE_/.test(await page.locator('body').innerText()));
        const geometry = await page.evaluate(() => ({ viewportWidth: innerWidth, documentWidth: document.documentElement.scrollWidth }));
        record.geometry = geometry; assert(geometry.documentWidth <= geometry.viewportWidth + 1, 'Unexpected document overflow');
        assert(!/\b(?:NaN|Infinity)\b/.test(await page.locator('body').innerText()));
        record.ok = true;
      } catch (error) { record.failure = { name: error.name, message: error.message.slice(0, 8192) }; failures.push({ viewport, mode, ...record.failure }); }
      finally {
        try { await capture(page, `${viewport.width}-${mode}`); } catch (error) { failures.push({ viewport, mode, phase: 'capture', message: error.message }); }
        await context.close();
      }
    }
  }
} catch (error) {
  failures.push({ phase: 'setup-or-run', name: error.name, message: error.message.slice(0, 8192) }); throw error;
} finally {
  try { if (browser) await browser.close(); } finally { if (server) { await server.close(); serverClosed = true; } rmSync(directory, { recursive: true }); }
  if (output) {
    writeFileSync(join(output, 'sources.json'), JSON.stringify(sources, null, 2), { flag: 'wx', mode: 0o600 });
    writeFileSync(join(output, 'result.json'), JSON.stringify({ results, failures, lifecycle, providerCalls, serverClosed, actualBrowserContexts: results.length, fixtureDirectoryRemoved: !existsSync(directory) }, null, 2), { flag: 'wx', mode: 0o600 });
  }
}
assert.equal(results.length, 24); assert.equal(providerCalls, 0); assert.equal(serverClosed, true);
for (const [path, expected] of Object.entries(sources)) assert.equal(hash(readFileSync(path)), expected, 'Selected source changed during qualification');
assert(!lifecycle.some(event => ['failed', 'recovered'].includes(event.status) || ['server.kill', 'process.terminate'].includes(event.phase)));
assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
assert.deepEqual(failures, [], 'Preflight browser state/publication qualification failed');
console.log(JSON.stringify({ schema: 'aviation/preflight-state-browser@1', cases: results.length, passed: results.filter(x => x.ok).length, providerCalls, normalBrowserExit: true, ownedFixtureRemoved: !existsSync(directory) }));
