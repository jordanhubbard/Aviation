import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, expect } from '@playwright/test';
import {launchOwnedBrowser} from '../../deploy/browser-runner.mjs';
import { asset, installAviationDataFixtures, exerciseAviationDataPanel } from '../../deploy/aviation-data-qualification.mjs';

const predecessorAsset = process.env.AVIATION_DATA_ASSET_PREDECESSOR_PATH;
const browserAsset = predecessorAsset ? readFileSync(predecessorAsset, 'utf8') : asset;
const explicitOutput = process.env.AVIATION_DATA_BROWSER_OUTPUT;
const output = explicitOutput || '/tmp';
if (explicitOutput) mkdirSync(output, { recursive: false });

test('application aviation data browser acceptance', async t => {
  const lifecycle = [];
  const browser = await launchOwnedBrowser(chromium,{ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) }, { report:event => lifecycle.push(event) });
  t.after(async () => {
    try { await browser.close(); }
    finally { writeFileSync(join(output, 'aviation-data-browser-lifecycle.json'), JSON.stringify(lifecycle,null,2)+'\n', {flag:explicitOutput?'wx':'w'}); }
    assert(!lifecycle.some(event => ['failed','recovered'].includes(event.status) || ['server.kill','process.terminate'].includes(event.phase)));
    assert.equal(lifecycle.filter(event => event.phase==='process.exit' && event.code===0 && event.signal===null).length,1);
  });
  async function setup(t, options = {}, viewport = { width: 1280, height: 900 }, runId = 'widget-test', host = null) {
    const page = await browser.newPage({ viewport }); t.after(() => page.close());
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    t.after(() => assert.deepEqual(errors, []));
    const fixture = await installAviationDataFixtures(page, runId, options);
    const element = '<meta name="viewport" content="width=device-width, initial-scale=1"><aviation-data-panel airports="KOAK KSFO"></aviation-data-panel>';
    const weather = host?.theme === 'weather'
      ? readFileSync(new URL('../weather-briefing/src/index.ts', import.meta.url), 'utf8').match(/<style>([\s\S]*?)<\/style>/)[1]
      : 'body{background:#fff;color:#172033}';
    await page.setContent(host ? `${host.mode === 'standards' ? '<!doctype html>' : ''}<html><head><meta charset="utf-8"><style>${weather}</style></head><body>${element}</body></html>` : element);
    await page.addScriptTag({ content: browserAsset });
    return { page, panel: page.locator('aviation-data-panel'), ...fixture };
  }
  // The real dark host lacks a doctype. Quirks-mode table defaults must not
  // defeat the widget's own light palette inside its open ShadowRoot.
  const contrast = (foreground, background) => {
    const luminance = color => {
      const channels = color.match(/[\d.]+/g).map(Number);
      assert(channels.length >= 3 && (channels.length === 3 || channels[3] === 1));
      const linear = channels.slice(0, 3).map(value => {
        const normalized = value / 255;
        return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
      });
      return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
    };
    const a = luminance(foreground), b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  };
  for (const width of [1280, 320]) for (const mode of ['standards', 'quirks']) for (const theme of ['light', 'weather']) {
    await t.test(`readable modeled-wind table: ${width}px ${mode} ${theme}`, async t => {
      const runId = `palette-${width}-${mode}-${theme}`;
      const { page, panel } = await setup(t, {}, { width, height: width === 320 ? 740 : 720 }, runId, { mode, theme });
      await exerciseAviationDataPanel(page, runId, 'KOAK KSFO');
      assert.equal(await page.evaluate(() => document.compatMode), mode === 'standards' ? 'CSS1Compat' : 'BackCompat');
      const table = panel.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'Geopotential height', exact: true }) });
      assert.equal(await table.count(), 1);
      assert.deepEqual(await table.getByRole('columnheader').allTextContents(), ['Time', 'Pressure', 'Speed', 'Direction', 'Temperature', 'Geopotential height']);
      assert.equal(await table.getByRole('row').count(), 2);
      const text = await table.innerText();
      for (const value of ['850 hPa', 'Unknown kn', '180 °', '4 °C', '1500 m']) assert(text.includes(value), value);
      const cells = await table.locator('th,td').evaluateAll(elements => elements.map(element => {
        let parent = element;
        while (parent) {
          const background = getComputedStyle(parent).backgroundColor;
          if (background !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(background)) {
            return { foreground: getComputedStyle(element).color, background, text: element.textContent };
          }
          parent = parent.parentElement || parent.getRootNode().host;
        }
        throw new Error('Table has no observed painted background');
      }));
      const measured = cells.map(cell => ({ ...cell, contrast: contrast(cell.foreground, cell.background) }));
      const geometry = await page.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
      assert(geometry.documentWidth <= width);
      if (width === 320) {
        const scroll = table.locator('..'); await scroll.focus(); await scroll.press('ArrowRight');
        await expect.poll(() => scroll.evaluate(element => element.scrollLeft)).toBeGreaterThan(0);
        await scroll.evaluate(element => { element.scrollLeft = 0; });
      }
      const stem = `aviation-data-palette-${width}-${mode}-${theme}`;
      if (explicitOutput) {
        const png = await page.screenshot({ fullPage: true }), aria = await page.locator('body').ariaSnapshot();
        assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
        writeFileSync(join(output, stem + '.png'), png, { flag: 'wx', mode: 0o600 });
        writeFileSync(join(output, stem + '.aria.yml'), aria, { flag: 'wx', mode: 0o600 });
        writeFileSync(join(output, stem + '.json'), JSON.stringify({ mode, theme, geometry, tableText: text, cells: measured }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      }
      assert(measured.every(cell => cell.contrast >= 4.5), 'Table foreground/background contrast below 4.5: ' + JSON.stringify(measured));
    });
  }
  await t.test('context, multiline TAF, UTC, units/nulls, safe text and all six paginated reference collections', async t => {
    const { page, panel, calls, raw } = await setup(t);
    assert.equal(calls.length, 0);
    await exerciseAviationDataPanel(page, 'widget-test', 'KOAK KSFO');
    assert.equal(await panel.getByRole('article', { name: 'KOAK route weather' }).locator('pre').textContent(), raw('KOAK'));
    assert.match(await panel.locator('section').innerText(), /2026-11-14 11:30:00 UTC/);
    assert.deepEqual(calls[0].body.airports, ['KOAK', 'KSFO']);
    assert.equal(calls[0].body.include_metars, true);
    await panel.locator('summary').filter({ hasText: 'FAA NAS airport events' }).click();
    await panel.getByText('Synthetic airport closure', { exact: true }).waitFor();
    await panel.locator('summary').filter({ hasText: 'NWS surface forecast' }).click();
    await panel.getByText('<img src=x onerror="window.injected=true"> Synthetic forecast text', { exact: true }).waitFor();
    assert.equal(await panel.locator('img').count(), 0);
    assert.equal(await page.evaluate(() => window.injected), undefined);
    for (const resource of ['airspaces', 'navaids', 'reporting-points', 'hotspots', 'obstacles']) {
      await panel.getByLabel('Collection').selectOption(resource);
      await panel.getByRole('button', { name: 'Find reference data' }).click();
      await panel.getByRole('heading', { name: 'Synthetic ' + resource, exact: true }).waitFor();
    }
    await panel.getByRole('button', { name: 'Next page' }).click();
    await panel.getByRole('heading', { name: /Page 2/ }).waitFor();
    await panel.getByRole('button', { name: 'Previous page' }).click();
    await panel.getByRole('heading', { name: /Page 1/ }).waitFor();
  });
  await t.test('assessment handoff retains intermediate airports and follows changing context without fetching', async t => {
    const { panel, calls } = await setup(t);
    const link = panel.getByRole('link', { name: 'Open route hazard assessment' });
    assert.equal(new URL(await link.getAttribute('href')).searchParams.get('airports'), 'KOAK KSFO');
    await panel.evaluate(node => node.setAttribute('airports', 'KOAK KSFO KSJC'));
    assert.equal(new URL(await link.getAttribute('href')).searchParams.get('airports'), 'KOAK KSFO KSJC');
    for (const value of ['KJFK', 'KOAK https://evil.example']) {
      await panel.getByLabel('Route airports, in order').fill(value);
      assert.equal(await link.getAttribute('href'), 'https://flight-planner.jordanhubbard.net/route-assessment');
    }
    await panel.evaluate(node => node.setAttribute('airports', Array(51).fill('KOAK').join(' ')));
    assert.equal(await link.getAttribute('href'), 'https://flight-planner.jordanhubbard.net/route-assessment');
    await panel.getByLabel('Route airports, in order').fill('ksfo,koak;ksjc');
    assert.equal(new URL(await link.getAttribute('href')).searchParams.get('airports'), 'KSFO KOAK KSJC');
    assert.equal(calls.length, 0);
  });
  await t.test('single airport, UTC validity selection and mobile layout', async t => {
    const runId = 'provenance_' + '0123456789abcdef'.repeat(6);
    const { page, panel, calls } = await setup(t, {}, { width: 320, height: 740 }, runId);
    await panel.evaluate(node => { node.setAttribute('airports', 'SFO'); node.setAttribute('valid-at', '2026-11-14T13:00:00+01:00'); });
    await exerciseAviationDataPanel(page, runId, 'SFO');
    assert.deepEqual(calls[0].body.airports, ['SFO', 'SFO']);
    assert.equal(calls[0].body.valid_at, '2026-11-14T12:00:00.000Z');
    assert((await panel.locator('.references').innerText()).includes(runId), 'Literal reference provenance must remain complete');
    const geometry = await page.evaluate(() => ({ viewportWidth:innerWidth, documentWidth:document.documentElement.scrollWidth,
      panelWidth:document.querySelector('aviation-data-panel').getBoundingClientRect().width }));
    await page.screenshot({ path: join(output, 'aviation-data-mobile.png'), fullPage: true });
    await page.screenshot({ path: join(output, 'aviation-data-mobile-viewport.png') });
    writeFileSync(join(output, 'aviation-data-mobile-geometry.json'), JSON.stringify(geometry, null, 2)+'\n', { flag:explicitOutput?'wx':'w' });
    writeFileSync(join(output, 'aviation-data-mobile.aria.yml'), await page.locator('body').ariaSnapshot(), { flag:explicitOutput?'wx':'w' });
    assert(geometry.documentWidth <= geometry.viewportWidth, 'Source provenance overflows narrow viewport: '+JSON.stringify(geometry));
  });
  await t.test('partial, missing reports and catalog omissions stay explicit', async t => {
    const { page, panel } = await setup(t, { route: data => ({ ...data, partial: true, truncated: true, discovery_limited: true,
      source: { ...data.source, unlocated_taf_station_ids: ['XXXX'] }, stations: [{ ...data.stations[0], taf: { status: 'unavailable', reports: [], source: data.source } }] }) });
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByText('Partial briefing:', { exact: false }).waitFor();
    await panel.getByText(/Results are truncated/).waitFor();
    await panel.getByText(/Unlocated TAF stations: XXXX/).waitFor();
    await panel.getByText('Provider unavailable. Reports could not be retrieved.').waitFor();
    await panel.getByText('No reports available.', { exact: true }).waitFor();
    await page.screenshot({ path: join(output, 'aviation-data-desktop.png'), fullPage: true });
  });
  await t.test('one source failure leaves successful route reports usable', async t => {
    const { panel } = await setup(t, { failPath: '/aviation-data/nws/alerts' });
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByRole('article', { name: 'KOAK route weather' }).waitFor();
    await panel.locator('summary').filter({ hasText: 'NWS active alerts' }).click();
    await panel.getByText(/Provider request unavailable \(HTTP 503\)/).waitFor();
  });
  await t.test('route failure differs from an empty successful briefing', async t => {
    const { panel } = await setup(t, { failPath: '/aviation-weather/route' });
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByText(/Route reports could not be loaded/).waitFor();
    assert.equal(await panel.locator('article').count(), 0);
  });
  await t.test('context changes abort stale responses and clear results', async t => {
    const { page, panel } = await setup(t, { delay: 250 });
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.evaluate(node => node.setAttribute('airports', 'KJFK'));
    await page.waitForTimeout(400);
    assert.equal(await panel.locator('article').count(), 0);
    assert.match(await panel.locator('.status').textContent(), /Context changed/);
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByRole('article', { name: 'KJFK route weather' }).waitFor();
    await panel.getByLabel('Route airports, in order').fill('KDEN');
    assert.equal(await panel.locator('article').count(), 0);
  });
  await t.test('data review inside a booking form does not submit or change its dispatch decision', async t => {
    const { page, panel } = await setup(t);
    await panel.evaluate(node => {
      const form = document.createElement('form');
      form.innerHTML = '<label><input type="checkbox" name="dispatch" checked>Dispatch approved by pilot</label>';
      node.replaceWith(form); form.append(node);
      form.addEventListener('submit', event => { event.preventDefault(); window.bookingSubmitted = true; });
    });
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByRole('article', { name: 'KOAK route weather' }).waitFor();
    assert.equal(await page.getByLabel('Dispatch approved by pilot').isChecked(), true);
    assert.equal(await page.evaluate(() => window.bookingSubmitted), undefined);
  });
  await t.test('invalid route and unbounded reference queries make no provider calls', async t => {
    const { panel, calls } = await setup(t);
    await panel.getByLabel('Route airports, in order').fill('INVALID');
    await panel.getByRole('button', { name: 'Load aviation data' }).click();
    await panel.getByText(/Enter 1–50 ICAO/).waitFor();
    await panel.locator('.references > summary').click();
    await panel.getByRole('button', { name: 'Find reference data' }).click();
    await panel.getByText(/Enter a two-letter country/).waitFor();
    assert.equal(calls.length, 0);
  });
  await t.test('a held data asset does not block the real Missions application startup', async () => {
    const page = await browser.newPage();
    const base = 'https://aviation-missions-app.jordanhubbard.net';
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await page.route('https://meta-app.jordanhubbard.net/aviation-data.js', async route => {
      await held;
      await route.fulfill({ contentType: 'text/javascript', body: asset });
    });
    await page.route('https://meta-app.jordanhubbard.net/feedback-widget.js', route => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.route('https://fonts.googleapis.com/**', route => route.fulfill({ contentType: 'text/css', body: '' }));
    await page.route(base + '/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/missions') return route.fulfill({ json: { missions: [] } });
      if (path === '/api/explain/widget.js') return route.fulfill({ contentType: 'text/javascript', body: 'window.AviationExplain={registerContext(){}};' });
      const files = { '/': 'index.html', '/js/app.js': 'js/app.js', '/css/styles.css': 'css/styles.css', '/css/admin-styles.css': 'css/admin-styles.css' };
      assert.ok(files[path], 'Unexpected startup request ' + path);
      await route.fulfill({ contentType: path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html',
        body: readFileSync(new URL('../aviation-missions-app/frontend/resources/public/' + files[path], import.meta.url), 'utf8') });
    });
    try {
      await page.goto(base, { waitUntil: 'commit' });
      await page.getByRole('heading', { name: /Aviation Mission Management/ }).waitFor({ timeout: 5000 });
      assert.equal(await page.evaluate(() => !!customElements.get('aviation-data-panel')), false);
      await page.evaluate(() => {
        const panel = document.createElement('aviation-data-panel');
        panel.textContent = 'Loading aviation data review…';
        panel.setAttribute('airports', 'KOAK KSFO'); document.body.append(panel);
      });
      release();
      await page.locator('aviation-data-panel').getByRole('button', { name: 'Load aviation data' }).waitFor();
      assert.equal(await page.locator('aviation-data-panel').getByLabel('Route airports, in order').inputValue(), 'KOAK KSFO');
    } finally {
      release();
      await page.waitForFunction(() => !!customElements.get('aviation-data-panel'), null, { timeout: 5000 }).catch(() => {});
      await page.close();
    }
  });
  if (predecessorAsset) assert.fail('Predecessor diagnostic cannot qualify current aviation-data asset');
});
