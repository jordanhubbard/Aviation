import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { launchOwnedBrowser } from '../../../deploy/browser-runner.mjs';
import { assertUtilityPlacement } from '../../../deploy/utility-layout.mjs';

// This uses the real built HTTP adapter and Leaflet, with a synthetic service.
// It never invokes application main, service startup, credentials or providers.
const require = createRequire(import.meta.url);
const build = resolve(process.env.FLIGHT_TRACK_BROWSER_BUILD_ROOT || fileURLToPath(new URL('../dist', import.meta.url)));
if (process.env.FLIGHT_TRACK_BROWSER_BUILD_ROOT) {
  assert.deepEqual(readFileSync(join(build, 'package.json')),
    readFileSync(new URL('../package.json', import.meta.url)),
    'Isolated browser build requires the exact application package context');
}
const { createFlightTrackerServer } = require(join(build, 'index.js'));
const assets = process.env.AVIATION_LEAFLET_ASSET_ROOT;
assert.ok(assets, 'Browser check requires locally pinned Leaflet 1.9.4 assets');
function asset(name, integrity) {
  const raw = readFileSync(join(assets, name));
  assert.ok(raw.length <= 1024 * 1024, 'Leaflet fixture asset exceeds bound');
  assert.equal(createHash('sha256').update(raw).digest('base64'), integrity);
  return raw;
}
const script = asset('leaflet.js', '20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=');
const style = asset('leaflet.css', 'p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=');
const artifacts = mkdtempSync(join(process.env.AVIATION_BROWSER_ARTIFACT_ROOT || tmpdir(), 'flight-tracker-tooltip-'));
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64');
const hostile = '<img src=x onerror="providerExecuted=true">';
let flight, tracked, server, browser, base;
const point = () => ({ latitude: 0, longitude: 0, altitude: flight.geoAltitude ?? flight.baroAltitude,
  velocity: flight.velocity, heading: 0, observedAt: flight.positionObservedAt, timestamp: '2026-11-25T00:00:00.000Z' });
before(async () => {
  const service = {
    getLiveFlights: () => flight ? [flight] : [],
    getLiveSnapshotReceipt: () => null,
    getTrackedAircraft: () => tracked ? [{ ...flight, position: point(), history: [point()] }] : [],
    trackAircraft: id => { tracked = id === flight.icao24; return tracked; },
    untrackAircraft: () => { tracked = false; },
  };
  server = createFlightTrackerServer(service, {});
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
  browser = await launchOwnedBrowser(chromium, { headless: true });
});
after(async () => {
  try { await browser?.close(); }
  finally {
    server?.closeAllConnections();
    if (server) await new Promise(resolve => server.close(resolve));
  }
});

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['mobile', { width: 320, height: 740 }]]) {
  test(name + ': real Leaflet tooltip preserves provider text through tracking and updates', async () => {
    flight = { icao24: 'abc123', callsign: hostile, originCountry: 'Synthetic fixture', latitude: 0,
      longitude: 0, baroAltitude: 1000, geoAltitude: 1000, velocity: 100, heading: 0,
      onGround: false, lastContact: null, verticalRate: null };
    tracked = false;
    const context = await browser.newContext({ viewport, locale: 'en-US', isMobile: name === 'mobile', hasTouch: name === 'mobile' });
    const page = await context.newPage();
    const errors = [], unexpected = [];
    const sharedAssets = { localFeedback: 0, localExplanation: 0 };
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('requestfailed', r => errors.push('failed request: ' + new URL(r.url()).pathname));
    page.on('response', r => { if (r.status() >= 400) errors.push('HTTP ' + r.status()); });
    await context.route('**/*', async route => {
      const url = route.request().url();
      if (url === 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js') {
        await route.fulfill({ body: script, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' } });
      } else if (url === 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css') {
        await route.fulfill({ body: style, contentType: 'text/css', headers: { 'access-control-allow-origin': '*' } });
      } else if (/^https:\/\/[abc]\.tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(url)) {
        await route.fulfill({ body: png, contentType: 'image/png' });
      } else if (url === base + '/favicon.ico') {
        await route.fulfill({ status: 204 });
      } else if (url === 'https://meta-app.jordanhubbard.net/feedback-widget.js') {
        sharedAssets.localFeedback++;
        await route.fulfill({ body: readFileSync(new URL('../../meta-app/public/feedback-widget.js', import.meta.url)), contentType: 'application/javascript' });
      } else if (url === base + '/api/explain/widget.js') {
        sharedAssets.localExplanation++;
        await route.continue();
      } else if (url.startsWith(base + '/')) {
        const path = new URL(url).pathname;
        if (['/', '/api/flights', '/api/tracked', '/api/tracked/abc123'].includes(path)) await route.continue();
        else { unexpected.push(path); await route.fulfill({ status: 418, body: '' }); }
      } else {
        unexpected.push(new URL(url).origin); await route.fulfill({ status: 418, body: '' });
      }
    });
    try {
      await page.goto(base, { waitUntil: 'networkidle' });
      assert.equal(await page.getByRole('heading', { name: '✈️ Flight Tracker', exact: true }).isVisible(), true);
      assert.equal(await page.getByRole('heading', { name: 'Tracked Flights', exact: true }).isVisible(), true);
      await page.locator('.leaflet-marker-icon').waitFor();
      await page.locator('.leaflet-marker-icon').hover();
      await page.locator('.leaflet-tooltip').waitFor({ state: 'visible' });
      assert.equal(await page.locator('.leaflet-tooltip').innerText(), hostile + ' • 3,281 ft • Position time unknown');
      assert.equal(await page.locator('.leaflet-tooltip img, .leaflet-tooltip svg').count(), 0);
      if (name === 'mobile') await page.locator('.leaflet-marker-icon').tap();
      else await page.locator('.leaflet-marker-icon').click();
      await page.getByRole('button', { name: 'Remove', exact: true }).waitFor();
      assert.equal(await page.locator('#tracked-body tr').count(), 1);
      assert.equal(await page.locator('#tracked-body td').nth(1).innerText(), '3,281 ft');
      assert.equal(await page.locator('#tracked-body td').nth(2).innerText(), '194 kt');
      assert.equal(await page.locator('#tracked-body img, #tracked-body svg').count(), 0);
      assert.equal(await page.evaluate(() => globalThis.providerExecuted), undefined);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.locator('.leaflet-marker-icon').hover();
      await page.screenshot({ path: join(artifacts, name + '-hostile.png'), fullPage: true });
      writeFileSync(join(artifacts, name + '-hostile-aria.txt'), await page.locator('body').ariaSnapshot());

      flight.callsign = 'A'.repeat(64); flight.originCountry = 'B'.repeat(128);
      await page.evaluate(() => refreshFlights());
      await page.evaluate(() => refreshTracked());
      await page.locator('.leaflet-marker-icon').hover();
      assert.equal(await page.locator('.leaflet-tooltip').innerText(), flight.callsign + ' • 3,281 ft • Position time unknown');
      assert.equal(await page.locator('#tracked-body .flight-tag span').first().innerText(), flight.callsign);
      assert.equal(await page.locator('#tracked-body .flight-tag span').nth(1).innerText(), flight.originCountry);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      const tooltipBox = await page.locator('.leaflet-tooltip').boundingBox();
      assert.ok(tooltipBox && tooltipBox.x >= 0 && tooltipBox.x + tooltipBox.width <= viewport.width);
      const mapBox = await page.locator('#map').boundingBox();
      assert.ok(mapBox && tooltipBox.width >= 120 && tooltipBox.width <= mapBox.width);
      assert.ok(tooltipBox.y >= mapBox.y && tooltipBox.y + tooltipBox.height <= mapBox.y + mapBox.height);
      await page.screenshot({ path: join(artifacts, name + '-maximum-labels.png'), fullPage: true });
      writeFileSync(join(artifacts, name + '-maximum-labels-aria.txt'), await page.locator('body').ariaSnapshot());

      flight.callsign = '<svg onload="providerExecuted=true">';
      flight.geoAltitude = 0; flight.velocity = 0;
      flight.positionObservedAt = new Date().toISOString();
      await page.evaluate(() => refreshFlights());
      await page.evaluate(() => refreshTracked());
      await page.locator('.leaflet-marker-icon').hover();
      assert.equal(await page.locator('.leaflet-tooltip').innerText(), flight.callsign + ' • 0 ft • Recent position');
      assert.equal(await page.locator('.leaflet-tooltip img, .leaflet-tooltip svg').count(), 0);
      assert.equal(await page.locator('#tracked-body td').nth(1).innerText(), '0 ft');
      assert.equal(await page.locator('#tracked-body td').nth(2).innerText(), '0 kt');
      assert.equal(await page.locator('#tracked-body .flight-tag span').last().innerText(), 'Recent position');

      flight.callsign = ''; flight.geoAltitude = null; flight.baroAltitude = null;
      flight.positionObservedAt = '2026-11-25T00:00:00.000Z';
      await page.evaluate(() => refreshFlights());
      await page.locator('.leaflet-marker-icon').hover();
      assert.equal(await page.locator('.leaflet-tooltip').innerText(), 'abc123 • — • Last reported position');
      if (name === 'mobile') await page.getByRole('button', { name: 'Remove', exact: true }).tap();
      else { await page.getByRole('button', { name: 'Remove', exact: true }).focus(); await page.keyboard.press('Enter'); }
      await page.locator('#empty-state').waitFor({ state: 'visible' });
      assert.equal(tracked, false);
      assert.equal(await page.evaluate(() => globalThis.providerExecuted), undefined);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      assert.equal(await page.locator('body').innerText().then(text => /NaN|Infinity/.test(text)), false);
      writeFileSync(join(artifacts, name + '-utilities.json'), JSON.stringify(await assertUtilityPlacement(page, '.app :is(h1,h2,h3,p,input,button,th,td)'), null, 2));
      await page.screenshot({ path: join(artifacts, name + '.png'), fullPage: true });
      writeFileSync(join(artifacts, name + '-aria.txt'), await page.locator('body').ariaSnapshot());
      assert.deepEqual(sharedAssets, { localFeedback: 1, localExplanation: 1 });
      assert.deepEqual(unexpected, []); assert.deepEqual(errors, []);
    } catch (error) {
      await page.screenshot({ path: join(artifacts, name + '-failure.png'), fullPage: true });
      writeFileSync(join(artifacts, name + '-layout.json'), JSON.stringify(await page.evaluate(() => ({
        viewport: innerWidth, documentWidth: document.documentElement.scrollWidth,
        elements: [...document.querySelectorAll('body *')].map(el => {
          const box = el.getBoundingClientRect();
          return { tag: el.tagName, id: el.id, className: String(el.className),
            left: box.left, right: box.right, width: box.width, scrollWidth: el.scrollWidth };
        }).filter(el => el.right > innerWidth + 1 || el.left < -1).slice(0, 64),
      })), null, 2));
      throw error;
    } finally { await context.close(); }
  });
}
