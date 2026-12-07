// Qualification-only loopback routes exercise actual initialization and loading.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
import { waitForMissionsLayout } from './missions-readiness.mjs';
import { assertModalAction } from './modal-action.mjs';

const root = new URL('../apps/aviation-missions-app/frontend/resources/public/', import.meta.url);
const output = process.env.AVIATION_MISSIONS_READINESS_OUTPUT;
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
const lifecycle = [], results = [], failures = [];
const browser = await launchOwnedBrowser(chromium, { headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) },
  { report: event => lifecycle.push(event) });
const mission = { id: 17, title: 'Seeded mission ' + 'W'.repeat(64), category: 'Training', difficulty: 2,
  pilot_experience: 'Beginner (< 100 hours)', objective: 'Inspect local UI',
  mission_description: 'Synthetic loading fixture', route: 'KOAK KSFO', times_flown: 0,
  created_at: '2026-12-04T12:00:00Z' };
const origin = 'http://127.0.0.1:47192';
async function capture(page, name) {
  if (!output) return;
  const png = await page.screenshot({ fullPage: true }), aria = await page.locator('body').ariaSnapshot();
  assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
  writeFileSync(join(output, `${name}.png`), png, { flag: 'wx', mode: 0o600 });
  writeFileSync(join(output, `${name}.aria.yml`), aria, { flag: 'wx', mode: 0o600 });
}
try {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 740 }]) {
    for (const mode of ['release', 'http-error', 'permanent-hold', 'missing-loading', 'missing-error']) {
      const page = await browser.newPage({ viewport });
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const unexpected = [], writes = [], errors = [], requests = [];
      const record = { viewport, mode, unexpected, writes, errors, requests, authenticationQualified: false };
      results.push(record);
      try {
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(() => {
          localStorage.setItem('admin_token', 'synthetic-context-only');
          localStorage.setItem('admin_name', 'Synthetic Admin ' + 'W'.repeat(64) + ' <&> Ω');
        });
        await page.route('**/*', async route => {
          const request = route.request(), url = new URL(request.url());
          if (url.origin !== origin) { unexpected.push(request.url()); return route.abort(); }
          if (request.method() !== 'GET') { writes.push(url.pathname); return route.abort(); }
          requests.push(url.pathname);
          const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
          if (url.pathname === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body:
            '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/admin-styles.css"><script defer src="/js/app.js"></script></head><body><div id="app"></div></body></html>' });
          if (['/js/app.js', '/css/styles.css', '/css/admin-styles.css'].includes(url.pathname)) return route.fulfill({
            contentType: url.pathname.endsWith('.js') ? 'text/javascript' : 'text/css',
            body: readFileSync(new URL(url.pathname.slice(1), root), 'utf8') });
          if (url.pathname === '/admin/status') return json({ is_admin: true, admin_name: 'Synthetic Admin' });
          if (url.pathname === '/submissions') return json({ submissions: [{ ...mission, id: 18, status: 'pending', submitter_name: 'Synthetic Pilot' }] });
          if (url.pathname === '/updates') return json({ updates: [] });
          if (url.pathname === '/missions') {
            await gate;
            return mode === 'http-error' ? json({ error: 'Synthetic failure' }, 503) : json({ missions: [mission] });
          }
          unexpected.push(url.pathname); return route.abort();
        });
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        await page.locator('#adminDashboard .submission-card').waitFor();
        await page.locator('#adminDashboard .empty-message').filter({ hasText: 'No pending edit suggestions.' }).waitFor();
        await page.waitForFunction(() => window.app?.isLoading === true);
        if (mode.startsWith('missing-')) {
          release();
          await page.locator('.mission-card[data-mission-id="17"]').waitFor();
          await page.locator(mode === 'missing-loading' ? '#loadingIndicator' : '#errorDisplay').evaluate(element => element.remove());
        }
        let firstSample;
        const sampled = new Promise(resolve => { firstSample = resolve; });
        let settled = false;
        const ready = waitForMissionsLayout({ evaluate: async (...args) => {
          const value = await page.evaluate(...args); firstSample(value); return value;
        } }, mission.id).then(() => { settled = true; return null; }, error => { settled = true; return error; });
        const loading = await sampled;
        assert.deepEqual(loading, mode.startsWith('missing-')
          ? { structure: false, mission: true, filters: true, loading: false, error: false }
          : { structure: true, mission: false, filters: false, loading: true, error: false });
        assert.equal(settled, false, 'Dashboard cards alone or missing status DOM must not establish readiness');
        record.initialReadiness = loading;
        record.dashboardBeforeReadiness = !mode.startsWith('missing-');
        await capture(page, `${viewport.width}-${mode}-before-check`);
        if (mode !== 'permanent-hold') release();
        const failure = await ready;
        record.readinessFailure = failure ? { name: failure.name, message: failure.message } : null;
        if (mode === 'release') {
          assert.equal(failure, null, failure?.message);
          const shortcut = page.getByRole('button', { name: 'Create Mission from filters', exact: true });
          const box = await assertModalAction(shortcut, viewport);
          const geometry = await shortcut.evaluate(element => {
            const box = element.getBoundingClientRect();
            const overlaps = [...document.querySelectorAll('#filtersPanel input, #filtersPanel select, .mission-title, .header-actions button, #adminDashboard button')]
              .filter(target => target.getClientRects().length).some(target => {
                const other = target.getBoundingClientRect();
                return Math.min(box.right, other.right) > Math.max(box.left, other.left)
                  && Math.min(box.bottom, other.bottom) > Math.max(box.top, other.top);
              });
            return { overlaps, position: getComputedStyle(element).position,
              labelVisible: getComputedStyle(element.querySelector('.fab-label')).opacity === '1',
              documentWidth: document.documentElement.scrollWidth };
          });
          assert.equal(geometry.overlaps, false); assert.equal(geometry.position, 'static');
          assert.equal(geometry.labelVisible, true); assert(geometry.documentWidth <= viewport.width);
          const before = await page.evaluate(() => JSON.stringify({ filters: app.filters, missions: app.filteredMissions }));
          await shortcut.focus(); await shortcut.press('Enter');
          await page.locator('#newMissionForm').waitFor();
          await page.locator('#missionFormModal .modal-close').click();
          await page.locator('#missionFormModal').waitFor({ state: 'detached' });
          assert.equal(await page.evaluate(() => JSON.stringify({ filters: app.filters, missions: app.filteredMissions })), before);
          record.geometry = geometry; record.button = box; record.keyboardOpenClose = true;
          await capture(page, `${viewport.width}-${mode}-loaded`);
        } else {
          assert(failure && failure.message.includes('expect(received).toEqual(expected)'),
            'Expected readiness assertion failure, not infrastructure failure');
          assert(failure.message.includes('Timeout 5000ms exceeded'), 'Preserve the existing default assertion bound');
          if (mode === 'http-error') {
            await page.locator('#errorDisplay').waitFor();
            assert.match(await page.locator('#errorMessage').textContent(), /HTTP 503/);
          }
          record.boundedRejection = true;
        }
        assert.deepEqual(unexpected, []); assert.deepEqual(writes, []); assert.deepEqual(errors, []);
        assert.equal(requests.filter(path => path === '/missions').length, 1, 'No mission retry');
        record.ok = true;
      } finally { release(); await page.close(); }
    }
  }
} catch (error) {
  failures.push({ name: error.name, message: error.message }); throw error;
} finally {
  try {
    await browser.close();
    assert(!lifecycle.some(event => ['failed', 'recovered'].includes(event.status) || ['server.kill', 'process.terminate'].includes(event.phase)));
    assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
    assert.equal(results.length, 10); assert(results.every(record => record.ok));
  } catch (error) { failures.push({ phase: 'closure', message: error.message }); throw error; }
  finally {
    if (output) writeFileSync(join(output, 'result.json'), JSON.stringify({ results, lifecycle, failures }, null, 2), { flag: 'wx', mode: 0o600 });
    console.log(JSON.stringify({ schema: 'aviation/missions-readiness-fixture@1', cases: results.length,
      passed: results.filter(record => record.ok).length, failures, lifecycle }));
  }
}
