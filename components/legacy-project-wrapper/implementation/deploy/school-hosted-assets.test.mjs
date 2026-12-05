import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, cpSync, rmSync, unlinkSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
import * as hosted from './hosted-assets.mjs';
const root = new URL('./fixtures/school-assets/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', root), 'utf8'));
const assets = new Map(manifest.assets.map(x => [x.url, x]));
const body = asset => readFileSync(new URL(asset.file, root));
const base = 'http://127.0.0.1:47193/';
const css = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css';
const solid = 'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/webfonts/fa-solid-900.woff2';
const fallback = solid.replace('.woff2', '.ttf');
const output = process.env.AVIATION_SCHOOL_ASSET_OUTPUT;
const preimageOnly = process.env.AVIATION_SCHOOL_ASSET_PREIMAGE_ONLY === '1';
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
const lifecycle = [], results = [], controls = [], failures = [];
const browser = await launchOwnedBrowser(chromium, { headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) }, { report: event => lifecycle.push(event) });
let primary;
async function pageFor(viewport, html) {
  const page = await browser.newPage({ viewport });
  const errors = [], failed = [], unfulfilled = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => failed.push({ url: request.url(), error: request.failure()?.errorText }));
  await page.route('**/*', async route => { unfulfilled.push(route.request().url()); await route.abort('blockedbyclient'); });
  await page.route(base, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="icon" href="data:,">' + html.head + '</head><body>' + html.body + '</body></html>' }));
  return { page, errors, failed, unfulfilled };
}
async function capture(page, name) {
  if (!output) return;
  const png = await page.screenshot(), aria = await page.locator('body').ariaSnapshot();
  assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
  writeFileSync(join(output, name + '.png'), png, { flag: 'wx', mode: 0o600 });
  writeFileSync(join(output, name + '.aria.yml'), aria, { flag: 'wx', mode: 0o600 });
}
try {
  // Original owner has only Meta scripts. Real CSS and a real TTF fallback do
  // not erase the required WOFF2 connection failure from browser admission.
  const old = await pageFor({ width: 320, height: 740 }, { head: `<link rel="stylesheet" href="${css}">`, body: '<i class="fa-solid fa-plane"></i><p>Original font failure control</p>' });
  try {
    await hosted.installHostedAssetFixtures(old.page, { candidateBaseUrl: base });
    for (const url of [css, fallback]) await old.page.route(url, route => route.fulfill({ body: body(assets.get(url)), contentType: assets.get(url).contentType, headers: { 'access-control-allow-origin': '*' } }));
    await old.page.route(solid, route => route.abort('connectionclosed'));
    await old.page.goto(base);
    const loaded = await old.page.evaluate(async () => (await document.fonts.load('900 16px "Font Awesome 6 Free"', '\uf072')).length);
    await expect.poll(() => old.errors.some(x => x.includes('ERR_CONNECTION_CLOSED'))).toBe(true);
    assert(loaded > 0 && old.failed.some(x => x.url === solid && x.error.includes('ERR_CONNECTION_CLOSED')));
    await capture(old.page, 'font-preimage-320');
    controls.push({ name: 'font-failure-retained', passed: true, fallbackLoaded: true, failedResource: solid, errors: old.errors });
  } finally { await old.page.close(); }
  if (preimageOnly) throw new Error('Controlled original font-error preimage remains unqualified');
  assert.equal(typeof hosted.installSchoolAssetFixtures, 'function');
  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 740 }]) {
    const link = url => `<link rel="stylesheet" href="${url}">`;
    const html = { head: [css, 'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css', 'https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css', 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap'].map(link).join('') + '<script defer src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js"></script><script defer src="https://cdn.jsdelivr.net/npm/flatpickr"></script><style>body{font-family:Inter,system-ui,sans-serif}i{font-size:32px}.fixture{max-width:100%;overflow-wrap:anywhere}</style>',
      body: '<main class="container py-3 fixture"><h1>School asset review</h1><p>Literal &amp; Ω source text</p><div class="d-flex gap-3 flex-wrap"><i id="solid" class="fa-solid fa-plane" aria-label="Solid plane"></i><i id="regular" class="fa-regular fa-clock" aria-label="Regular clock"></i><i id="brands" class="fa-brands fa-google" aria-label="Brand icon"></i></div><button class="btn btn-primary my-3" data-bs-toggle="modal" data-bs-target="#dialog">Open dialog</button><label for="day">Synthetic booking date</label><input id="day" class="form-control"><div class="modal" id="dialog" tabindex="-1"><div class="modal-dialog"><div class="modal-content"><div class="modal-body">Pinned Bootstrap dialog</div><div class="modal-footer"><button class="btn btn-secondary" data-bs-dismiss="modal">Close dialog</button></div></div></div></div></main>' };
    const current = await pageFor(viewport, html);
    try {
      await hosted.installHostedAssetFixtures(current.page, { candidateBaseUrl: base });
      const registered = await hosted.installSchoolAssetFixtures(current.page, { candidateBaseUrl: base });
      assert.equal(registered.length, manifest.assets.length);
      const responses = [], responseErrors = [];
      current.page.on('response', response => {
        const asset = assets.get(response.url());
        if (asset) responses.push(response.body().then(bytes => {
          assert.equal(response.status(), 200); assert.equal(createHash('sha256').update(bytes).digest('hex'), asset.sha256);
        }).catch(error => responseErrors.push(error.message)));
      });
      await current.page.goto(base);
      const fonts = await current.page.evaluate(async () => {
        const requests = [['solid', '900 32px "Font Awesome 6 Free"', '\uf072'], ['regular', '400 32px "Font Awesome 6 Free"', '\uf017'], ['brands', '400 32px "Font Awesome 6 Brands"', '\uf1a0'], ['inter', '600 16px Inter', 'Literal Ω text']];
        return Promise.all(requests.map(async ([name, font, text]) => { const faces = await document.fonts.load(font, text); return { name, faces: faces.length, loaded: faces.every(face => face.status === 'loaded'), checked: document.fonts.check(font, text) }; }));
      });
      assert(fonts.every(x => x.faces > 0 && x.loaded && x.checked));
      await current.page.getByRole('button', { name: 'Open dialog' }).click();
      await expect(current.page.locator('#dialog')).toBeVisible();
      await current.page.getByRole('button', { name: 'Close dialog' }).click();
      await expect(current.page.locator('#dialog')).not.toBeVisible();
      await current.page.evaluate(() => { window.fixtureDate = flatpickr('#day', { defaultDate: '2026-12-04', dateFormat: 'Y-m-d', disableMobile: true }); });
      await current.page.locator('#day').click();
      await current.page.locator('.flatpickr-day:not(.prevMonthDay):not(.nextMonthDay)').filter({ hasText: /^8$/ }).click();
      await expect(current.page.locator('#day')).toHaveValue('2026-12-08');
      await Promise.all(responses); assert.deepEqual(responseErrors, []);
      assert.deepEqual(current.errors, []); assert.deepEqual(current.failed, []); assert.deepEqual(current.unfulfilled, []);
      await capture(current.page, 'school-assets-' + viewport.width);
      results.push({ viewport, fonts, registeredAssets: registered.length, verifiedResponses: responses.length, errors: [], unfulfilledRequests: [], dependencyInteractionsVerified: true });
    } finally { await current.page.close(); }
  }
  const fakePage = { route() { throw new Error('Handler registration preceded complete validation'); } };
  await assert.rejects(() => hosted.installSchoolAssetFixtures(fakePage, { candidateBaseUrl: 'https://school.example/' }), /School asset.*refused/);
  controls.push({ name: 'candidate', passed: true });
  const mutations = {
    missing: dir => unlinkSync(join(dir, assets.get(solid).file)),
    changed: dir => { const p = join(dir, assets.get(solid).file), bytes = readFileSync(p); bytes[bytes.length - 1] ^= 1; writeFileSync(p, bytes); },
    oversized: dir => writeFileSync(join(dir, assets.get(solid).file), Buffer.alloc(1024 * 1024 + 1)),
    symlink: dir => { const p = join(dir, assets.get(solid).file); unlinkSync(p); symlinkSync(join(fileURLToPath(root), assets.get(solid).file), p); },
    path: (dir, m) => { m.assets[0].file = '../outside.css'; },
    mime: (dir, m) => { m.assets[0].contentType = 'font/woff2'; },
    url: (dir, m) => { m.assets[0].url = 'https://unowned.example/file.css'; },
    'manifest-bound': dir => writeFileSync(join(dir, 'manifest.json'), ' '.repeat(65537)),
    'manifest-count': (dir, m) => {
      const bytes = body(assets.get(solid));
      for (let i = 0; i < 12; i++) {
        const file = `count-${i}.woff2`; writeFileSync(join(dir, file), bytes);
        m.assets.push({ ...assets.get(solid), file, url: solid.replace('fa-solid-900.woff2', file) });
      }
    },
    'aggregate-bound': (dir, m) => {
      const bytes = Buffer.alloc(1024 * 1024); bytes.write('wOF2');
      for (let i = 0; i < 9; i++) {
        const file = `aggregate-${i}.woff2`; writeFileSync(join(dir, file), bytes);
        m.assets.push({ ...assets.get(solid), file, url: solid.replace('fa-solid-900.woff2', file), bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
      }
    },
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const dir = mkdtempSync(join(tmpdir(), 'school-asset-control-'));
    try {
      cpSync(fileURLToPath(root), dir, { recursive: true }); const m = structuredClone(manifest); mutate(dir, m);
      if (name !== 'manifest-bound') writeFileSync(join(dir, 'manifest.json'), JSON.stringify(m));
      await assert.rejects(() => hosted.installSchoolAssetFixtures(fakePage, { candidateBaseUrl: base, assetRoot: pathToFileURL(dir + '/') }), /School asset.*refused/);
      controls.push({ name, passed: true });
    } finally { rmSync(dir, { recursive: true }); }
  }
  const unknown = await pageFor({ width: 320, height: 740 }, { head: '', body: 'Unknown CDN refusal' });
  try {
    await hosted.installSchoolAssetFixtures(unknown.page, { candidateBaseUrl: base });
    await unknown.page.goto(base);
    assert.equal(await unknown.page.evaluate(() => fetch('https://cdnjs.cloudflare.com/unregistered-school.css').then(() => 'unexpected', () => 'refused')), 'refused');
    assert(unknown.failed.some(x => x.url.endsWith('/unregistered-school.css')));
    controls.push({ name: 'unknown-cdn', passed: true });
  } finally { await unknown.page.close(); }
  assert.equal(results.length, 2); assert.equal(controls.length, 13); assert(controls.every(x => x.passed));
} catch (error) { primary = error; failures.push({ phase: 'fixture', name: error.name, message: error.message }); }
finally {
  try {
    await browser.close();
    assert(!lifecycle.some(x => ['failed', 'recovered'].includes(x.status) || ['server.kill', 'process.terminate'].includes(x.phase)));
    assert.equal(lifecycle.filter(x => x.phase === 'process.exit' && x.code === 0 && x.signal === null).length, 1);
  } catch (error) { primary ??= error; failures.push({ phase: 'lifecycle', name: error.name, message: error.message }); }
  const ok = !primary && !preimageOnly && results.length === 2 && controls.length === 13 && controls.every(x => x.passed);
  if (output) {
    writeFileSync(join(output, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2));
    writeFileSync(join(output, 'result.json'), JSON.stringify({ ok, preimageOnly, results, controls, failures }, null, 2));
  }
}
if (primary) throw primary;
console.log(JSON.stringify({ ok: true, viewports: results.length, controls: controls.length, actualFontFamilies: 4, normalDeliveryChanged: false }));
