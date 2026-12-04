// App-owned layout/interaction fixture; this does not qualify server auth.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
const appRoot = new URL('../apps/aviation-missions-app/frontend/resources/public/', import.meta.url);
const output = process.env.AVIATION_CREATION_BROWSER_OUTPUT;
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
const lifecycle = [], results = [], failures = [];
const browser = await launchOwnedBrowser(chromium, { headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) }, { report: event => lifecycle.push(event) });
try {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 320, height: 740 }]) {
    for (const state of ['unsigned', 'signed-in', 'pending-review', 'logged-out']) {
      const page = await browser.newPage({ viewport });
      try {
        const errors = [], egress = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.route('**/*', async route => { egress.push(route.request().url()); await route.abort(); });
        await page.route('http://127.0.0.1:47191/', route => route.fulfill({ contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html><head><link rel="icon" href="data:,"></head><body><div id="app"></div></body></html>' }));
        await page.goto('http://127.0.0.1:47191/');
        for (const file of ['css/styles.css', 'css/admin-styles.css']) await page.addStyleTag({ content: readFileSync(new URL(file, appRoot), 'utf8') });
        // Real shared assets preserve the native host's separate toolbar space.
        await page.addScriptTag({ content: readFileSync(new URL('../packages/ai-explainer/browser/widget.js', import.meta.url), 'utf8') });
        await page.addScriptTag({ content: readFileSync(new URL('../apps/meta-app/public/feedback-widget.js', import.meta.url), 'utf8') });
        await page.addScriptTag({ content: readFileSync(new URL('js/app.js', appRoot), 'utf8') });
        await page.evaluate(state => {
          const mission = { id: 1, title: 'Synthetic mission ' + 'W'.repeat(64) + ' literal-fixture-identifier',
            category: 'Training', difficulty: 2, pilot_experience: 'Beginner (< 100 hours)',
            mission_description: 'Synthetic local fixture, no flight required.', objective: 'Inspect UI',
            route: 'KOAK KSFO', times_flown: 0, created_at: '2026-12-04T12:00:00Z' };
          const app = Object.assign(Object.create(AviationMissionApp.prototype), {
            apiBaseUrl: '', missions: [mission], filteredMissions: [mission], submissions: [], missionUpdates: [],
            submissionsError: null, missionUpdatesError: null, isAdmin: false, isLoading: false, error: null,
            filters: { search: '', category: 'all', difficulty: 'all', pilot_experience: 'all' } });
          // Only data-loading boundaries are fixture-owned. Rendering/form methods remain real.
          app.loadSubmissions = () => {}; app.loadMissionUpdates = () => {};
          if (state === 'pending-review') app.submissions = [{ ...mission, id: 2, status: 'pending', submitter_name: 'Synthetic user' }];
          window.app = app; window.creationOpens = 0; window.submissionsObserved = 0;
          document.addEventListener('submit', () => window.submissionsObserved++);
          const original = app.showNewMissionForm;
          app.showNewMissionForm = function (...args) { window.creationOpens++; return original.apply(this, args); };
          app.createAppStructure(); app.bindEventListeners(); app.render();
          app.updateAdminUI(state === 'signed-in' || state === 'pending-review', 'Synthetic Admin ' + 'W'.repeat(64) + ' <&> Ω');
          app.renderAdminDashboard();
        }, state);
        await page.locator('.mission-title').first().evaluate(element => {
          window.scrollBy(0, element.getBoundingClientRect().top - (innerHeight - 110));
        });
        const geometry = await page.locator('.fab').evaluate(element => {
          const box = element.getBoundingClientRect(), overlaps = [];
          const intersect = other => Math.min(box.right, other.right) > Math.max(box.left, other.left)
            && Math.min(box.bottom, other.bottom) > Math.max(box.top, other.top);
          for (const target of document.querySelectorAll('#app input, #app select, #app textarea, #app button, #app .mission-title')) {
            if (target === element || element.contains(target) || !target.getClientRects().length) continue;
            const range = document.createRange(); range.selectNodeContents(target);
            const rectangles = target.matches('.mission-title') ? [...range.getClientRects()] : [target.getBoundingClientRect()];
            if (rectangles.some(intersect)) overlaps.push(target.matches('.mission-title') ? 'mission-title' : target.id || target.tagName);
          }
          return { position: getComputedStyle(element).position, tag: element.tagName,
            labelVisible: getComputedStyle(element.querySelector('.fab-label')).opacity === '1',
            box: box.toJSON(), overlaps, documentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth };
        });
        const record = { viewport, state, geometry, egress, errors, serverAuthenticationQualified: false, interactionVerified: false };
        results.push(record);
        if (output) {
          const png = await page.screenshot(), aria = await page.locator('body').ariaSnapshot();
          assert(png.length <= 2 * 1024 * 1024 && Buffer.byteLength(aria) <= 65536);
          writeFileSync(join(output, `creation-${viewport.width}-${state}.png`), png, { flag: 'wx', mode: 0o600 });
          writeFileSync(join(output, `creation-${viewport.width}-${state}.aria.yml`), aria, { flag: 'wx', mode: 0o600 });
        }
        assert.deepEqual(egress, []); assert.deepEqual(errors, []);
        if (!['static', 'relative'].includes(geometry.position) || geometry.tag !== 'BUTTON' || !geometry.labelVisible
          || geometry.box.width < 44 || geometry.box.height < 44 || geometry.documentWidth > viewport.width || geometry.overlaps.length) {
          failures.push({ viewport, state, geometry }); continue;
        }
        const before = await page.evaluate(() => JSON.stringify({ filters: app.filters, missions: app.filteredMissions }));
        const shortcut = page.getByRole('button', { name: 'Create Mission from filters', exact: true });
        await shortcut.focus(); await shortcut.press('Enter');
        await page.locator('#missionFormModal').waitFor();
        assert.equal(await page.locator('#newMissionForm').count(), 1);
        await page.locator('#missionFormModal .modal-close').click();
        await page.locator('.header-actions').getByRole('button', { name: 'Create Mission', exact: true }).click();
        await page.locator('#missionFormModal').waitFor();
        await page.locator('#missionFormModal .modal-close').click();
        assert.equal(await page.evaluate(() => window.creationOpens), 2);
        assert.equal(await page.evaluate(() => window.submissionsObserved), 0);
        assert.equal(await page.evaluate(() => JSON.stringify({ filters: app.filters, missions: app.filteredMissions })), before);
        assert.deepEqual(egress, []); assert.deepEqual(errors, []);
        record.interactionVerified = true; record.explicitCreationOpens = 2;
      } finally { await page.close(); }
    }
  }
} catch (error) {
  failures.push({ phase: 'interaction', name: error.name, message: error.message });
  throw error;
} finally {
  let ok = false;
  try {
    await browser.close();
    assert(!lifecycle.some(event => ['failed', 'recovered'].includes(event.status) || ['server.kill', 'process.terminate'].includes(event.phase)));
    assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
    assert.equal(results.length, 12, 'Every viewport/state must complete');
    assert(results.every(record => record.interactionVerified && record.explicitCreationOpens === 2), 'Every creation interaction must complete');
    assert.deepEqual(failures, [], 'App-owned creation shortcut qualification failed');
    ok = true;
  } catch (error) {
    failures.push({ phase: 'completion', name: error.name, message: error.message });
    throw error;
  } finally {
    if (output) {
      writeFileSync(join(output, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2));
      writeFileSync(join(output, 'result.json'), JSON.stringify({ ok, results, failures }, null, 2));
    }
  }
}
console.log(JSON.stringify({ ok: true, cases: results.length, explicitCreationOpens: results.reduce((n, x) => n + x.explicitCreationOpens, 0), providerRequests: 0, serverAuthenticationQualified: false }));
