// Real Missions modal and CSS cascade, with negative qualification controls.
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { launchOwnedBrowser } from './browser-runner.mjs';
import { assertModalAction } from './modal-action.mjs';
const root = new URL('../apps/aviation-missions-app/frontend/resources/public/', import.meta.url);
const output = process.env.AVIATION_MODAL_BROWSER_OUTPUT;
if (output) mkdirSync(output, { recursive: false, mode: 0o700 });
const lifecycle = [];
const browser = await launchOwnedBrowser(chromium, { headless: true,
  ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : {}) }, { report: event => lifecycle.push(event) });
const results = [];
try {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 320, height: 740 }]) {
    const context = await browser.newContext({ viewport });
    try {
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.setContent('<main style="height:1800px">Underlying mission list</main>');
      for (const file of ['css/styles.css', 'css/admin-styles.css']) await page.addStyleTag({ content: readFileSync(new URL(file, root), 'utf8') });
      await page.addScriptTag({ content: readFileSync(new URL('js/app.js', root), 'utf8') });
      const title = 'E2E Pattern Mission ' + 'W'.repeat(64) + ' synthetic-isolated-long-run-identifier';
      await page.evaluate(title => {
        window.requests = [];
        window.AviationExplain = { open: (facts, question) => { window.requests.push({ facts, question }); } };
        const app = Object.create(AviationMissionApp.prototype);
        app.filters = {}; app.filteredMissions = [];
        app.showMissionDetailModal({ id: 'synthetic', title, category: 'Practice', difficulty: 2,
          mission_description: 'Complete original description. '.repeat(60), route: 'KOAK KSFO' });
      }, title);
      assert.equal(await page.evaluate(() => window.requests.length), 0);
      const action = page.getByRole('button', { name: 'Explain selected mission', exact: true });
      const box = await assertModalAction(action, viewport);
      const geometry = await page.locator('.mission-detail-modal').evaluate(el => ({
        width: el.clientWidth, contentWidth: el.scrollWidth, height: el.clientHeight,
        contentHeight: el.scrollHeight, scrollTop: el.scrollTop,
        bodyOverflow: getComputedStyle(el.querySelector('.modal-body')).overflowY,
      }));
      assert.equal(geometry.bodyOverflow, 'visible');
      assert(geometry.contentWidth <= geometry.width);
      assert.equal(await page.evaluate(() => window.requests.length), 0);
      if (output) {
        await page.screenshot({ path: join(output, `mission-${viewport.width}.png`), fullPage: true });
        writeFileSync(join(output, `mission-${viewport.width}.aria.yml`), await page.locator('body').ariaSnapshot());
      }
      // Retained native failure: the normal trial action leaves the button at
      // the modal's upper scroll edge; pointer entry must not move it outside.
      await page.mouse.move(0, 0);
      const beforeEdge = await action.evaluate(async element => {
        getComputedStyle(element).transform;
        await Promise.all(element.getAnimations().map(animation => animation.finished));
        const modal = element.closest('.mission-detail-modal');
        modal.scrollTop += Math.floor(element.getBoundingClientRect().top
          - modal.getBoundingClientRect().top - modal.clientTop);
        element.dataset.edgeEntries = '0';
        element.addEventListener('mouseenter', () => {
          element.dataset.edgeEntries = String(Number(element.dataset.edgeEntries) + 1);
        });
        const box = element.getBoundingClientRect(), port = modal.getBoundingClientRect();
        return { actionTop: box.top, portTop: port.top + modal.clientTop,
          transform: getComputedStyle(element).transform };
      });
      assert(beforeEdge.actionTop >= beforeEdge.portTop, JSON.stringify(beforeEdge));
      await action.hover();
      const edge = await action.evaluate(async element => {
        getComputedStyle(element).transform;
        await Promise.all(element.getAnimations().map(animation => animation.finished));
        const action = element.getBoundingClientRect();
        const modal = element.closest('.mission-detail-modal');
        const port = modal.getBoundingClientRect();
        const top = port.top + modal.clientTop;
        return { actionTop: action.top, actionBottom: action.bottom,
          portTop: top, portBottom: top + modal.clientHeight,
          scrollTop: modal.scrollTop, hovered: element.matches(':hover'),
          pointerEntries: Number(element.dataset.edgeEntries),
          transform: getComputedStyle(element).transform };
      });
      if (output) {
        writeFileSync(join(output, `edge-${viewport.width}.json`), JSON.stringify(edge, null, 2));
        await page.screenshot({ path: join(output, `edge-${viewport.width}.png`) });
      }
      assert(edge.pointerEntries > 0 && edge.scrollTop > 0, JSON.stringify(edge));
      assert(edge.actionTop >= edge.portTop && edge.actionBottom <= edge.portBottom,
        `Hovered explanation action escapes its scrollport: ${JSON.stringify(edge)}`);
      await assertModalAction(action, viewport);
      await action.focus();
      await assertModalAction(action, viewport);
      await action.click();
      assert.equal(await page.evaluate(() => window.requests.length), 1);
      assert.equal(await page.evaluate(() => window.requests[0].facts.mission.title), title);
      assert.equal(await page.locator('.modal-header h2').textContent(), title);
      await page.locator('.modal-close').click();
      assert.equal(await page.locator('.modal-overlay').count(), 0);
      assert.equal(await page.locator('main').textContent(), 'Underlying mission list');
      const controls = [];
      page.setDefaultTimeout(600);
      for (const [name, markup] of [
        ['undersized', '<button style="width:30px;height:30px;padding:0">Action</button>'],
        ['ancestor-clipped', '<div style="height:32px;overflow:auto"><button style="width:100px;height:96px">Action</button></div>'],
        ['hidden', '<button hidden>Action</button>'],
        ['disabled', '<button disabled style="width:100px;height:44px">Action</button>'],
        ['covered', '<button style="width:100px;height:44px">Action</button><div style="position:fixed;inset:0;z-index:99999"></div>'],
      ]) {
        await page.setContent(markup);
        await assert.rejects(() => assertModalAction(page.getByRole('button', { name: 'Action', includeHidden: true }), viewport));
        controls.push(name);
      }
      assert.deepEqual(errors, []);
      results.push({ viewport, box, geometry, beforeEdge, edge, controls, explicitRequests: 1 });
      if (output) writeFileSync(join(output, `controls-${viewport.width}.json`), JSON.stringify(results.at(-1), null, 2));
    } finally { await context.close(); }
  }
} finally {
  await browser.close();
  if (output) writeFileSync(join(output, 'lifecycle.json'), JSON.stringify(lifecycle, null, 2));
  assert(!lifecycle.some(event => ['failed', 'recovered'].includes(event.status) || event.phase === 'server.kill'));
  assert.equal(lifecycle.filter(event => event.phase === 'process.exit' && event.code === 0 && event.signal === null).length, 1);
}
if (output) writeFileSync(join(output, 'result.json'), JSON.stringify({ ok: true, results }, null, 2));
console.log(JSON.stringify({ ok: true, cases: results.length, negativeControls: 10 }));
