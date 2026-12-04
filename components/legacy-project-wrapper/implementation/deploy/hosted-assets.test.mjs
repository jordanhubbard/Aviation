import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, mkdtempSync, writeFileSync, copyFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { chromium } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
import { installHostedAssetFixtures } from './hosted-assets.mjs';

const root = new URL('../apps/meta-app/public/', import.meta.url);
const names = ['feedback-widget.js', 'performance-reference.js'];
const sources = new Map(names.map(name => [name, readFileSync(new URL(name, root))]));
const output = process.env.AVIATION_HOSTED_ASSET_OUTPUT;
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
let drift = false;
const server = createServer((request, response) => {
  const name = request.url.slice(1);
  if (sources.has(name)) {
    response.writeHead(200, { 'content-type': 'text/javascript' });
    response.end(drift === 'oversized' && name === 'performance-reference.js' ? Buffer.alloc(1024 * 1024 + 1)
      : drift && name === 'performance-reference.js'
        ? Buffer.concat([sources.get(name), Buffer.from('/* changed packaged bytes */')]) : sources.get(name));
  } else if (request.url === '/') {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end('<!doctype html><main><h1>Isolated hosted assets</h1><aviation-performance-reference></aviation-performance-reference></main>'
      + names.map(name => `<script defer src="https://meta-app.jordanhubbard.net/${name}"></script>`).join(''));
  } else { response.writeHead(404); response.end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;
const lifecycle = [], results = [];
const browser = await launchOwnedBrowser(chromium, { headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) },
  { report: event => lifecycle.push(event) });
try {
  // Controlled predecessor: a deferred normal-host request prevents completion.
  const preceding = await browser.newPage();
  let pending;
  await preceding.route('https://meta-app.jordanhubbard.net/**', async route => {
    if (route.request().url().endsWith('/performance-reference.js')) pending = route;
    else await route.abort();
  });
  await assert.rejects(preceding.goto(base, { waitUntil: 'domcontentloaded', timeout: 600 }), /Timeout/);
  assert(pending);
  await pending.abort();
  await preceding.close();

  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 740 }]) {
    const page = await browser.newPage({ viewport });
    try {
      const errors = [], denied = [], responses = new Map();
      page.on('response', response => {
        if (names.some(name => response.url() === `https://meta-app.jordanhubbard.net/${name}`))
          responses.set(response.url(), response);
      });
      page.on('pageerror', error => errors.push(error.message));
      await page.route('https://meta-app.jordanhubbard.net/**', async route => {
        denied.push(route.request().url()); await route.abort();
      });
      const assets = await installHostedAssetFixtures(page, { candidateBaseUrl: base, verifyPackaged: true });
      await page.goto(base, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => Boolean(customElements.get('aviation-performance-reference')));
      for (const asset of assets) {
        const expected = sources.get(new URL(asset.url).pathname.slice(1));
        assert.equal(asset.sha256, createHash('sha256').update(expected).digest('hex'));
        assert.equal(asset.packagedVerified, true);
        const response = responses.get(asset.url);
        assert(response, `Browser did not load ${asset.url}`);
        assert.equal(response.status(), 200);
        assert((await response.body()).equals(expected), `Browser bytes differ for ${asset.url}`);
      }
      assert.deepEqual(denied, []);
      assert.deepEqual(errors, []);
      if (output) {
        const png = await page.screenshot(), aria = await page.locator('body').ariaSnapshot();
        assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
        writeFileSync(join(output, `hosted-${viewport.width}.png`), png);
        writeFileSync(join(output, `hosted-${viewport.width}.aria.yml`), aria);
      }
      await page.evaluate(() => fetch('https://meta-app.jordanhubbard.net/not-owned.js').catch(() => null));
      assert.deepEqual(denied, ['https://meta-app.jordanhubbard.net/not-owned.js']);
      results.push({ viewport, assets, realReferenceComponent: true, unrelatedPathRefused: true });
    } finally { await page.close(); }
  }
  const page = await browser.newPage();
  try {
    drift = true;
    await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: base, verifyPackaged: true }), /differs/);
    drift = 'oversized';
    await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: base, verifyPackaged: true }), /differs/);
    drift = false;
    await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: 'https://meta-app.jordanhubbard.net/' }), /loopback/);
    const folder = mkdtempSync(join(tmpdir(), 'aviation-hosted-assets-'));
    try {
      const assetRoot = pathToFileURL(folder + '/');
      await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: base, assetRoot }), /ENOENT/);
      for (const name of names) copyFileSync(new URL(name, root), join(folder, name));
      writeFileSync(join(folder, 'performance-reference.js'), Buffer.alloc(1024 * 1024 + 1));
      await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: base, assetRoot }), /bound refused/);
      rmSync(join(folder, 'performance-reference.js'));
      mkdirSync(join(folder, 'performance-reference.js'));
      await assert.rejects(installHostedAssetFixtures(page, { candidateBaseUrl: base, assetRoot }), /bound refused/);
    } finally { rmSync(folder, { recursive: true }); }
  } finally { await page.close(); }
} finally {
  await browser.close();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (output) writeFileSync(join(output, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2));
  assert(!lifecycle.some(event => ['failed', 'recovered'].includes(event.status) || ['server.kill', 'process.terminate'].includes(event.phase)));
  assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
}
const result = { ok: true, predecessorBlocked: true, results, negativeControls: ['packaged-drift', 'packaged-oversized', 'nonloopback', 'missing', 'oversized', 'nonregular'] };
if (output) writeFileSync(join(output, 'result.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ok: true, viewports: results.length, predecessorBlocked: true, negativeControls: result.negativeControls }));
