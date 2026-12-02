
/** Compiled HTTP + actual browser SDK + registration adapter, synthetic provider only. */
const { chromium } = require('@playwright/test');
const { once } = require('node:events');
const { createServer } = require('node:http');
const { RegistrationTrackingClient } = require('@aviation/shared-sdk/aviation/tracking');
const { mkdirSync, existsSync } = require('node:fs');
const assert = require('node:assert/strict');
const { createFlightTrackerServer } = require('../dist/index.js');
const { FlightTrackerService } = require('../dist/service.js');
let calls = [], mode = 'reported';
const nativeFetch = global.fetch;
global.fetch = async (url) => {
  url = new URL(String(url)); assert.equal(url.origin, 'https://aeroapi.flightaware.com');
  calls.push(url.pathname);
  let body;
  if (url.pathname.endsWith('/blocked')) body = { blocked: mode === 'restricted' };
  else if (url.pathname.endsWith('/position')) body = { fa_flight_id: 'fixture-selected', last_position: {
    fa_flight_id: null, latitude: 37.62, longitude: -122.38,
    timestamp: new Date(Date.now() - (mode === 'old' ? 600000 : 50000)).toISOString(), update_type: 'A' } };
  else body = { flights: mode === 'empty' ? [] : [{ registration: 'N123ZZ', blocked: false,
    fa_flight_id: 'fixture-selected', actual_off: new Date(Date.now() - 3600000).toISOString() }] };
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
};
(async () => {
  const server = createFlightTrackerServer(new FlightTrackerService(), {
    AVIATION_TRACKING_ENABLED: '1', AVIATION_TRACKING_PUBLIC_READS: '1', PORT: '0'
  }, 'synthetic-provider-key');
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const providerOrigin = 'http://127.0.0.1:' + server.address().port;
  let browser, edge, gateway;
  try {
    const { createGateway, contract } = await import('../../meta-app/gateway.mjs');
    edge = createServer(async (request, response) => {
      if (!(await gateway.handle(request, response))) { response.writeHead(404); response.end(); }
    });
    edge.listen(0, '127.0.0.1'); await once(edge, 'listening');
    const origin = 'http://localhost:' + edge.address().port;
    const trackingService = { ...contract.services.find(service => service.namespace === 'tracking'), direct: origin };
    gateway = createGateway({ services: [trackingService], bindings: { tracking: { origin: providerOrigin } }, appHosts: true });
    browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || (existsSync('/snap/bin/chromium') ? '/snap/bin/chromium' : undefined), args: ['--no-sandbox'] });
    mkdirSync('test-results/tail-map', { recursive: true });
    for (const [name, viewport] of [['desktop', {width:1440,height:1000}], ['mobile', {width:390,height:844}]]) {
      const context = await browser.newContext({ viewport });
      const page = await context.newPage(); const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push({text:message.text(),url:message.location().url}); });
      // Intercept all tiles locally, including the real browser-generated headers.
      // Never use volunteer OSM servers as an automated qualification dependency.
      const tileRequests = [];
      await page.route('https://tile.openstreetmap.org/**', async route => {
        tileRequests.push(await route.request().allHeaders());
        await route.fulfill({contentType:'image/png', body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==','base64')});
      });
      const mapResponse = await page.goto(origin + '/track?private=fixture-do-not-share');
      assert.equal(mapResponse.headers()['referrer-policy'], 'strict-origin');
      await page.locator('#map .leaflet-tile-loaded').first().waitFor();
      assert.equal(await page.locator('h1').innerText(), 'Find an aircraft.');
      assert.equal(await page.locator('#map-status').isVisible(), false);
      assert.equal(await page.locator('#private-access').isVisible(), false);
      assert.equal(await page.locator('#access').inputValue(), '');
      const lookupHeaders = [];
      page.on('request', request => { if (/\/api\/registration\/.*\/position/.test(request.url())) lookupHeaders.push(request.headers()); });
      await page.locator('#registration').fill('n123zz');
      await page.locator('#search').click();
      await page.locator('#report:not([hidden])').waitFor();
      assert.match(await page.locator('#coordinates').innerText(), /37.62000, -122.38000/);
      assert.equal(lookupHeaders.length, 1);
      assert.equal(lookupHeaders[0].authorization, undefined);
      assert.equal(await page.locator('.aircraft-pin').count(), 1);
      assert.match(await page.locator('#source').innerText(), /FlightAware AeroAPI/);
      assert.equal(await page.locator('#freshness').innerText(), 'Recent report');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.waitForFunction(() => [...document.querySelectorAll('.leaflet-tile-pane img')].every(image => image.complete));
      await page.waitForTimeout(350); // Leaflet tile fade-in must finish before visual inspection.
      assert.equal(await page.evaluate(() => {
        const box = document.getElementById('map').getBoundingClientRect();
        const tiles = [...document.querySelectorAll('.leaflet-tile-loaded')].map(tile => tile.getBoundingClientRect());
        return [box.top + 10, box.bottom - 10].every(y => tiles.some(tile =>
          tile.left <= box.left + box.width / 2 && tile.right >= box.left + box.width / 2 && tile.top <= y && tile.bottom >= y));
      }), true, 'map tiles cover the resized panel');
      await page.screenshot({path:'test-results/tail-map/' + name + '.png',fullPage:true});
      await page.locator('#registration').fill('N999ZZ');
      assert.equal(await page.locator('.aircraft-pin').count(), 0);
      assert.equal(await page.locator('#report').isVisible(), false);
      // Exercise empty, restricted and last-seen UI using HTTP transport fixtures,
      // leaving the real three-stage provider path above independently checked.
      for (const [status, reason, http] of [['no_report','no_flight',200], ['unavailable','restricted',503], ['unavailable','rate_limited',429]]) {
        await page.route('**/api/registration/*/position', route => route.fulfill({status:http,contentType:'application/json',
          body: JSON.stringify({ registration:'N999ZZ',status,reason,source:'FlightAware AeroAPI',coverage:'Fixture coverage',
            checkedAt:new Date().toISOString(),observation:null })}));
        await page.locator('#search').click();
        await page.waitForFunction(() => !document.getElementById('lookup').hasAttribute('aria-busy'));
        assert.equal(await page.locator('.aircraft-pin').count(), 0);
        assert.equal(await page.locator('#report').isVisible(), false);
        assert.doesNotMatch(await page.locator('#status').innerText(), /Unable to complete/);
        await page.unroute('**/api/registration/*/position');
      }
      await page.route('**/api/registration/*/position', route => route.fulfill({status:200,contentType:'application/json',
        body: JSON.stringify({ registration:'N999ZZ',status:'reported',reason:null,source:'FlightAware AeroAPI',coverage:'Fixture',
          checkedAt:new Date().toISOString(),observation:{observedAt:new Date(Date.now()-600000).toISOString(),
          ageSeconds:600,freshness:'last_seen',positionSource:'ADS-B',latitude:0,longitude:0} })}));
      await page.locator('#search').click();
      await page.locator('#report:not([hidden])').waitFor();
      assert.equal(await page.locator('#freshness').innerText(), 'Last seen');
      assert.equal(await page.locator('.aircraft-pin.old').count(), 1);
      assert.match(await page.locator('#coordinates').innerText(), /0.00000, 0.00000/);
      await page.unroute('**/api/registration/*/position');
      // Delayed response for an abandoned selection cannot repopulate its marker.
      let release;
      const gate = new Promise(resolve => release = resolve);
      await page.route('**/api/registration/*/position', async route => {
        await gate;
        await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({
          registration:'N999ZZ',status:'reported',reason:null,source:'FlightAware AeroAPI',
          coverage:'Fixture',checkedAt:new Date().toISOString(),observation:{observedAt:new Date(Date.now()-50000).toISOString(),ageSeconds:50,freshness:'recent',positionSource:'ADS-B',latitude:10,longitude:10} })}).catch(() => {});
      });
      await page.locator('#search').click();
      await page.waitForFunction(() => document.getElementById('lookup').hasAttribute('aria-busy'));
      await page.locator('#registration').fill('N111ZZ'); release();
      await page.waitForTimeout(100);
      assert.match(await page.locator('#status').innerText(), /Inputs changed/);
      assert.equal(await page.locator('.aircraft-pin').count(), 0);
      await page.unroute('**/api/registration/*/position');
      await page.locator('#clear').click();
      assert.equal(await page.locator('#access').inputValue(), '');
      assert.equal(await page.locator('#registration').inputValue(), '');
      assert.deepEqual(errors.map(error => ({text:error.text,url:error.url.replace(origin, '')})), [
        {text:'Failed to load resource: the server responded with a status of 503 (Service Unavailable)',url:'/api/registration/N999ZZ/position'},
        {text:'Failed to load resource: the server responded with a status of 429 (Too Many Requests)',url:'/api/registration/N999ZZ/position'},
      ]);
      assert.ok(tileRequests.length > 0);
      for (const headers of tileRequests) {
        assert.equal(headers.referer, origin + '/', 'OSM identification contains only the application origin');
        assert.equal(headers.authorization, undefined, 'caller credential never accompanies tiles');
      }
      assert.equal(await page.locator('.leaflet-tile-pane img').first().getAttribute('referrerpolicy'), 'strict-origin');
      await context.close();
      const deniedContext = await browser.newContext({viewport});
      const deniedPage = await deniedContext.newPage();
      await deniedPage.route('https://tile.openstreetmap.org/**', route => route.fulfill({status:403,contentType:'text/plain',body:'Tile access denied'}));
      await deniedPage.goto(origin + '/track');
      await deniedPage.locator('#map-status').waitFor({state:'visible'});
      assert.match(await deniedPage.locator('#map-status').innerText(), /Map tiles could not load/);
      assert.equal(await deniedPage.locator('#search').isEnabled(), true, 'tile failure does not disable aircraft lookup');
      assert.equal(await deniedPage.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await deniedPage.screenshot({path:'test-results/tail-map/' + name + '-tiles-denied.png',fullPage:true});
      await deniedContext.close();
    }
    const gatewayClient = new RegistrationTrackingClient({
      baseUrl: 'http://127.0.0.1:' + edge.address().port + '/api/v1/tracking',
      fetchFn: nativeFetch,
    });
    const viaVersionedApi = await gatewayClient.getPosition('N123ZZ');
    assert.equal(viaVersionedApi.status, 'reported');
    assert.equal(viaVersionedApi.observation.latitude, 37.62);
    const unauthenticatedClient = new RegistrationTrackingClient({
      baseUrl: 'http://127.0.0.1:' + edge.address().port + '/api/v1/tracking', fetchFn: nativeFetch,
    });
    const limited = await unauthenticatedClient.getPosition('N123ZZ');
    assert.equal(limited.status, 'unavailable');
    assert.equal(limited.reason, 'rate_limited');
    assert.equal(calls.length, 9, 'public gateway rate limit makes no additional provider request');
    console.log('PASS desktop/mobile: hostname ingress + versioned gateway + real SDK + HTTP + provider fixtures, map marker, origin-only tile identification, tile denial state, no-report/restriction/rate-limit, input cancellation and clear; 9 synthetic provider calls, zero external aircraft reads.');
  } finally {
    await browser?.close(); gateway?.close();
    if (edge) { edge.closeAllConnections(); await new Promise(resolve => edge.close(resolve)); }
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    global.fetch = nativeFetch;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
