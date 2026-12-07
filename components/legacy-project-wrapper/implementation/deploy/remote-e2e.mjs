#!/usr/bin/env node
// Run against a deployed app or a local production build. AVIATION_E2E_SECRET
// must match the server; no fixture is created in the production database.
import { ensureBrowserRuntime } from './browser-runtime.mjs';
import { existsSync } from 'node:fs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { exerciseMetaChatLocal } from './meta-chat-local.mjs';
import { assertUtilityPlacement } from './utility-layout.mjs';
import { assertModalAction } from './modal-action.mjs';
import { waitForMissionsLayout } from './missions-readiness.mjs';
import { installHostedAssetFixtures, installSchoolAssetFixtures } from './hosted-assets.mjs';
import { launchOwnedBrowser } from './browser-runner.mjs';
import { assertGatewayCatalog, assertGatewayTools } from './gateway-qualification.mjs';
import { installAviationDataFixtures, exerciseAviationDataPanel } from './aviation-data-qualification.mjs';
import {
  installE2EApiHeaders, runE2EScreens, seedRemoteFixture,
  installE2ENetworkMocks, standardE2EFixtures, standardE2EMocks,
  standardForeFlightCsv, withE2ERun, parseE2ERunId, traceE2EBrowser,
  createE2ERunId, exerciseE2EFeedback, assertTestDataForRun,
  seedE2EExplanation, exerciseE2EExplanation,
} from '@aviation/shared-sdk/e2e';

await ensureBrowserRuntime();

const appId = process.argv[2];
if (!['aviation-accident-tracker', 'aviation-chat', 'preflight-check', 'meta-app',
  'weather-briefing', 'flight-tracker', 'g1000-simulator', 'foreflight-dashboard',
  'flight-planner', 'flight-track-analyzer', 'aviation-missions-app', 'flightschool'].includes(appId)) {
  throw new Error(`No remote E2E screen adapter for ${appId || '(missing app)'}`);
}
const inventory = JSON.parse(readFileSync(new URL('../../../../verification/remote-e2e.json', import.meta.url), 'utf8'));
if (inventory.schema !== 'aviation/remote-e2e-inventory@1' || !inventory.apps[appId]) {
  throw new Error(`Missing remote E2E inventory for ${appId}`);
}
let latestPage;
const viewport = process.env.AVIATION_E2E_VIEWPORT || 'desktop';
if (!['desktop', 'mobile'].includes(viewport)) throw new Error('Invalid E2E viewport');
const browserContextOptions = { viewport: viewport === 'mobile'
  ? { width: 320, height: 740 } : { width: 1280, height: 720 } };
const utilityLayout = async (page, explanationAvailable = true) => {
  await page.locator('#aviation-utilities > #aviation-explanation').waitFor({ state: 'attached' });
  if (!explanationAvailable) await page.locator('#aviation-explanation .trigger').waitFor({ state: 'hidden' });
  const geometry = await assertUtilityPlacement(page, 'body > :not(#aviation-utilities):not(#aviation-feedback-dialog):not(#aviation-explanation):not(script):not(style):not(link)', { explanationAvailable });
  console.log(JSON.stringify({ schema: 'aviation/utility-layout@1', app: appId, viewport, geometry }));
};
const explanationScreen = (page, run, api, expectedFact, visit = async () => {}, modalAction = null) => ({
  id: 'explanation', dataMode: 'sdk-mock',
  visit: async () => { if (modalAction) await utilityLayout(page, modalAction.explanationAvailable); await visit(); },
  verify: async () => {
    if (!modalAction) await utilityLayout(page);
    let action, actionBox;
    if (modalAction) {
      action = page.getByRole('button', { name: modalAction.name, exact: true });
      actionBox = await assertModalAction(action, browserContextOptions.viewport);
    }
    // Adapt only the SDK helper's existing activation locator to the real app action.
    const invocationPage = modalAction ? { getByRole: (role, options) => page.getByRole(role,
      role === 'button' && options.name === 'Explain this decision' ? { ...options, name: modalAction.name } : options) } : page;
    await exerciseE2EExplanation(invocationPage, run, api,
    typeof expectedFact === 'function' ? expectedFact() : expectedFact, async () => {
    const dialog = page.getByRole('dialog', { name: 'Decision explanation', exact: true });
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      || await dialog.evaluate(element => element.scrollWidth > element.clientWidth)) {
      throw new Error('Explanation overflows the viewport');
    }
    if (await dialog.evaluate(element => {
      const button = element.querySelector('button[type="submit"]');
      return !button || button.getBoundingClientRect().bottom > element.getBoundingClientRect().bottom;
    })) throw new Error('Explanation follow-up control is clipped');
    const directory = process.env.AVIATION_E2E_CAPTURE_DIR;
    if (directory) {
      mkdirSync(directory, { recursive: true });
      await page.screenshot({ path: join(directory, `${appId}-explanation-open-${viewport}.png`), fullPage: true });
      writeFileSync(join(directory, `${appId}-explanation-open-${viewport}.txt`), await dialog.innerText());
    }
  });
    if (action) {
      if (!await action.evaluate(element => document.activeElement === element)) throw new Error('Explanation did not restore its in-modal invoker focus');
      console.log(JSON.stringify({ schema: 'aviation/utility-invocation@1', app: appId, viewport,
        action: modalAction.name, button: actionBox, activation: 'pointer', focusReturned: true }));
    }
  },
});
const feedbackRunId = process.env.AVIATION_E2E_RUN_ID || createE2ERunId();
const runDeclaredScreens = async (expectedIds, screens) => {
  const declared = inventory.apps[appId];
  if (declared.kind === 'dynamic-flask-routes') {
    if (appId !== 'flightschool' || expectedIds.length < declared.minimum
      || declared.sharedExplanation !== true || !expectedIds.includes('explanation')) {
      throw new Error(`Incomplete dynamic screen inventory for ${appId}`);
    }
  } else if (appId !== 'aviation-chat') {
    if (!latestPage) throw new Error(`Missing browser page for ${appId} feedback E2E`);
    expectedIds = [...expectedIds, 'feedback'];
    screens = [...screens, feedbackScreen(latestPage, feedbackRunId)];
  }
  if (declared.kind !== 'dynamic-flask-routes'
    && JSON.stringify([...expectedIds].sort()) !== JSON.stringify([...declared.ids].sort())) {
    throw new Error(`Remote E2E inventory differs from adapter for ${appId}`);
  }
  if (process.env.AVIATION_E2E_FAIL_AFTER_SCREEN
    && (!process.env.AVIATION_E2E_RUN_ID || !expectedIds.includes(process.env.AVIATION_E2E_FAIL_AFTER_SCREEN))) {
    throw new Error('Fault injection requires a declared screen in an isolated run');
  }
  await runE2EScreens(expectedIds, screens.map(screen => ({ ...screen,
    verify: async () => {
      await screen.verify();
      const responsivePage = screen.page || latestPage;
      const schoolResponsive = appId === 'flightschool' && (
        ['/admin/squawks', '/admin/maintenance/types', '/weather-minima', '/waitlist', '/profile'].includes(screen.id)
        || ['/<int:booking_id>', '/flight/check-in/<int:booking_id>', '/flight/status/<int:booking_id>'].includes(screen.id));
      if (responsivePage && (schoolResponsive
        || appId === 'flight-planner' && screen.id === 'airports'
        || appId === 'foreflight-dashboard' && screen.id === 'upload')) {
        const geometry = await responsivePage.evaluate(() => ({
          documentWidth: document.documentElement.scrollWidth, viewportWidth: innerWidth,
        }));
        console.log(JSON.stringify({ schema: 'aviation/responsive-layout@1', app: appId,
          screen: screen.id, viewport, ...geometry }));
        if (geometry.documentWidth > geometry.viewportWidth) throw new Error('Responsive content overflows viewport');
        for (const region of await responsivePage.locator('[role="region"][tabindex="0"]').all()) {
          const size = await region.evaluate(el => ({ width: el.clientWidth, content: el.scrollWidth }));
          if (size.content > size.width) {
            await region.focus();
            await region.press('ArrowRight');
            await expect.poll(() => region.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
            await region.evaluate(el => { el.scrollLeft = 0; });
          }
        }
      }
      if (process.env.AVIATION_E2E_FAIL_AFTER_SCREEN === screen.id) {
        throw new Error(`Injected E2E failure after ${screen.id}`);
      }
      const captureDirectory = process.env.AVIATION_E2E_CAPTURE_DIR;
      const capturePage = screen.page || latestPage;
      if (captureDirectory && capturePage && declared.kind !== 'endpoints') {
        mkdirSync(captureDirectory, { recursive: true });
        const screenName = screen.id.replace(/[^a-z0-9-]/gi, '_');
        const stem = join(captureDirectory, `${appId}-${screenName}-${viewport}`);
        await capturePage.screenshot({ path: `${stem}.png`, fullPage: true, animations: 'disabled' });
        if (await capturePage.locator('dialog[open], [role="dialog"], .modal-overlay').count()) {
          await capturePage.screenshot({ path: `${stem}-viewport.png`, animations: 'disabled' });
        }
        writeFileSync(`${stem}.txt`, await capturePage.locator('body').innerText());
      }
      console.log(JSON.stringify({ schema: 'aviation/e2e-screen-result@1', app: appId,
        screen: screen.id, viewport, dataMode: screen.dataMode, result: 'passed' }));
      if (screen.afterVerify) await screen.afterVerify();
    },
  })));
};
const baseUrl = process.env.AVIATION_E2E_BASE_URL || `https://${appId}.jordanhubbard.net`;
const isolatedHost = ['127.0.0.1', 'localhost'].includes(new URL(baseUrl).hostname);
let activeRun;
const installIsolatedPageAssets = async page => {
  const size = page.viewportSize();
  if (size?.width !== browserContextOptions.viewport.width
    || size?.height !== browserContextOptions.viewport.height) {
    throw new Error(`Browser viewport differs from requested ${viewport} dimensions`);
  }
  if (activeRun) await installE2EApiHeaders(page, baseUrl, appId, activeRun);
  latestPage = page;
  if (isolatedHost) {
    const expected = readFileSync(new URL('../packages/ai-explainer/browser/widget.js', import.meta.url));
    const response = await page.request.get(new URL('/api/explain/widget.js', baseUrl).href);
    if (!response.ok() || !(await response.body()).equals(expected)) throw new Error('Packaged shared utility SDK asset differs from the exact candidate');
    let feedbackSha256 = null, aviationDataSha256 = null;
    if (appId === 'meta-app') {
      const dataAsset = await page.request.get(new URL('/aviation-data.js', baseUrl).href);
      const dataSource = readFileSync(new URL('../apps/meta-app/public/aviation-data.js', import.meta.url));
      if (!dataAsset.ok() || !(await dataAsset.body()).equals(dataSource)) throw new Error('Packaged hosted aviation-data asset differs from the exact candidate');
      aviationDataSha256 = createHash('sha256').update(dataSource).digest('hex');
    }
    const hostedAssets = await installHostedAssetFixtures(page, {
      candidateBaseUrl: baseUrl, verifyPackaged: appId === 'meta-app',
    });
    if (appId === 'meta-app') feedbackSha256 = hostedAssets.find(asset =>
      asset.url.endsWith('/feedback-widget.js')).sha256;
    console.log(JSON.stringify({ schema: 'aviation/hosted-asset-fixtures@1', app: appId, assets: hostedAssets }));
    if (appId === 'flightschool') {
      const assets = await installSchoolAssetFixtures(page, { candidateBaseUrl: baseUrl });
      console.log(JSON.stringify({ schema: 'aviation/school-hosted-assets@1', app: appId, assets }));
    }
    console.log(JSON.stringify({ schema: 'aviation/utility-assets@1', app: appId,
      sdkSha256: createHash('sha256').update(expected).digest('hex'), feedbackSha256, aviationDataSha256 }));
  }
  if (isolatedHost && ['flight-planner', 'weather-briefing', 'preflight-check', 'aviation-missions-app', 'flightschool'].includes(appId)) {
    await installAviationDataFixtures(page, process.env.AVIATION_E2E_RUN_ID);
  }
};
const feedbackScreen = (page, runId) => ({
  id: 'feedback', dataMode: 'sdk-mock',
  visit: () => exerciseE2EFeedback(page, appId, runId),
  verify: async () => {},
});
if (appId === 'flightschool' && !process.env.AVIATION_E2E_BASE_URL) {
  throw new Error('Flight School E2E requires an isolated application instance URL');
}
const secret = process.env.AVIATION_E2E_SECRET || '';
if (secret.length < 32) throw new Error('AVIATION_E2E_SECRET must have at least 32 characters');
const explanationApi = () => ({ appId, baseUrl, fetch: async (...args) => {
  const response = await fetch(...args);
  if (response.ok && args[1]?.method === 'GET' && String(args[0]).includes('/api/explain/__e2e/runs/')) {
    console.log(JSON.stringify({ schema: 'aviation/e2e-residual@1', app: appId,
      scope: 'explanations', ...await response.clone().json() }));
  }
  return response;
} });
const withApplicationRun = async (secret, test, existingRunId) => {
  if (!isolatedHost || !process.env.AVIATION_E2E_RUN_ID) {
    throw new Error('Remote E2E requires a managed private application instance and run ID');
  }
  const bound = parseE2ERunId(process.env.AVIATION_E2E_RUN_ID);
  if (existingRunId && existingRunId !== bound) throw new Error('E2E run differs from the managed instance');
  return withE2ERun(secret, async run => {
    activeRun = run;
    try {
      await seedE2EExplanation(run, explanationApi());
      return await test(run);
    } finally { activeRun = undefined; }
  }, bound);
};
const executable = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
  || (existsSync(chromium.executablePath()) ? undefined
    : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

if (appId === 'flightschool') {
  const existingRunId = parseE2ERunId(process.env.AVIATION_E2E_RUN_ID);
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const headers = run.headersFor(appId);
      let status;
      for (let attempt = 0; attempt < 60; attempt++) {
        try { status = await fetch(new URL('/__e2e/status', baseUrl), { headers }); }
        catch { /* app may still be starting */ }
        if (status) break;
        await new Promise(resolve => setTimeout(resolve, 500));
      }
      if (!status) throw new Error('Flight School isolated instance never became ready');
      if (!status.ok) throw new Error(`Flight School isolated instance returned HTTP ${status.status}`);
      const state = await status.json();
      if (state.test_run_id !== run.id || state.is_test_data !== true || state.count < 3) {
        throw new Error('Flight School test database lacks tagged sample users');
      }
      const routesResponse = await fetch(new URL('/__e2e/routes', baseUrl), { headers });
      if (!routesResponse.ok) throw new Error('Flight School route inventory unavailable');
      const declared = (await routesResponse.json()).routes;
      const omit = new Set(['/__e2e/routes', '/__e2e/status', '/health', '/api/settings', '/auth/login',
        '/auth/logout', '/auth/google-auth', '/auth/google-callback',
        '/admin/calendar/oauth', '/admin/calendar/callback',
        '/settings/calendar/authorize', '/settings/calendar/callback', '/settings/calendar/disconnect']);
      const screens = declared.filter(path => !omit.has(path) && !path.startsWith('/api/explain'));
      if (screens.length < 50) throw new Error(`Flight School screen inventory unexpectedly small: ${screens.length}`);
      const origin = new URL(baseUrl).origin;
      const errors = [];
      const pages = {};
      for (const role of ['admin', 'instructor', 'student']) {
        const context = await browser.newContext(browserContextOptions);
        run.onCleanup(() => context.close());
        const page = await context.newPage();
        await installIsolatedPageAssets(page);
        pages[role] = page;
        await page.route(`${origin}/**`, route => route.continue({ headers: {
          ...route.request().headers(), ...run.headersFor(appId),
        } }));
        page.on('pageerror', error => errors.push(`${role}: ${error.message}`));
        page.on('console', message => {
          if (message.type() === 'error') errors.push(`${role}: ${message.text()}`);
        });
        page.on('response', response => {
          if (new URL(response.url()).origin === origin && response.status() >= 400) {
            errors.push(`${role}: HTTP ${response.status()} ${new URL(response.url()).pathname}`);
          }
        });
        const loginResponse = await page.goto(new URL('/auth/login', baseUrl).toString(), { waitUntil: 'domcontentloaded' });
        if (!loginResponse?.ok()) throw new Error(`Flight School ${role} login returned HTTP ${loginResponse?.status()}`);
        if (!await page.getByLabel('Email').count()) throw new Error(`Flight School ${role} login has no email field`);
        await page.getByLabel('Email').fill(`${role}-${run.id}@example.com`);
        await page.getByLabel('Password').fill(run.id);
        await page.getByRole('button', { name: 'Sign In' }).click();
        await page.waitForURL(role === 'admin' ? /\/admin\/dashboard/ : /\/dashboard/);
      }
      const roleFor = path => path.startsWith('/admin/') || path === '/debug' ? 'admin'
        : path.startsWith('/instructor/') ? 'instructor' : 'student';
      const pathFor = path => path.replaceAll('<int:booking_id>',
        path.startsWith('/flight/summary/') ? '3'
          : /^\/flight\/(status|check-out)\//.test(path) ? '2' : '1')
        .replaceAll('<int:aircraft_id>', '1').replaceAll('<int:id>', '1').replaceAll('<log_id>', '1')
        .replaceAll('<recurring_id>', '1').replaceAll('<name>', `${'7'.repeat(32)}.png`);
      const auditResponses = new Map();
      const fixtureResponses = new Map();
      const exports = [];
      await runDeclaredScreens([...screens, 'explanation'], [...screens.map(path => ({
        id: path, dataMode: 'tagged-database',
        page: pages[roleFor(path)],
        visit: async () => {
          const role = roleFor(path);
          const page = pages[role];
          if (path === '/auth/flight-logs/export') {
            const list = await page.goto(new URL('/auth/flight-logs', baseUrl).href, { waitUntil: 'domcontentloaded' });
            if (!list?.ok() || new URL(page.url()).pathname !== '/auth/flight-logs') throw Error('Owner flight-log list unavailable');
            for (const kind of ['csv', 'pdf']) {
              const [download, response] = await Promise.all([
                page.waitForEvent('download'),
                page.waitForResponse(response => {
                  const url = new URL(response.url());
                  return url.origin === origin && url.pathname === path && url.searchParams.get('format') === kind;
                }),
                page.getByRole('link', { name: `Export ${kind.toUpperCase()}`, exact: true }).click(),
              ]);
              if (await download.failure()) throw Error(`School ${kind} download failed`);
              const stream = await download.createReadStream();
              if (!stream) throw Error(`School ${kind} download has no byte stream`);
              const chunks = []; let length = 0;
              for await (const chunk of stream) {
                length += chunk.length;
                if (length > 524288) { stream.destroy(); throw Error(`School ${kind} download exceeds its bound`); }
                chunks.push(chunk);
              }
              exports.push({ kind, response, filename: download.suggestedFilename(), bytes: Buffer.concat(chunks) });
              await download.delete();
            }
            return;
          }
          if (path === '/api/v2/forms/aircraft-images/<name>') {
            const response = await page.request.get(new URL(pathFor(path), baseUrl).href, { headers });
            if (!response.ok()) throw Error(`School fixture image returned HTTP ${response.status()}`);
            fixtureResponses.set(path, response);
            return;
          }
          const response = await page.goto(new URL(pathFor(path), baseUrl).toString(), { waitUntil: 'domcontentloaded' });
          if (path === '/admin/audit-openapi.json' || path === '/admin/audit-logs/<log_id>/changes') auditResponses.set(path, response);
          if (path === '/api/v2/forms/health' || path === '/api/v2/forms/openapi.json' || path.endsWith('/recurring-bookings/<recurring_id>')) fixtureResponses.set(path, response);
          if (!response || response.status() >= 400) throw new Error(`${path} returned HTTP ${response?.status()}`);
          // This alias intentionally opens the same user form with an instructor type.
          const expected = path === '/admin/instructor/create' ? '/admin/user/create' : pathFor(path);
          if (new URL(page.url()).pathname !== expected) {
            throw new Error(`${path} redirected to ${new URL(page.url()).pathname}, expected ${expected}`);
          }
        },
        verify: async () => {
          const role = roleFor(path);
          const page = pages[role];
          if (path === '/auth/flight-logs/export') {
            if (exports.length !== 2) throw Error('School CSV/PDF downloads were not both exercised');
            for (const { kind, response, filename, bytes } of exports) {
              const metadata = response.headers();
              if (response.status() !== 200 || filename !== `flight-logs.${kind}`
                || metadata['content-disposition'] !== `attachment; filename="flight-logs.${kind}"`
                || metadata['x-flight-log-count'] !== '1' || metadata['cache-control'] !== 'no-store'
                || metadata['x-content-type-options'] !== 'nosniff' || !bytes.length || bytes.length > 524288
                || !(metadata['content-type'] || '').startsWith(kind === 'csv' ? 'text/csv' : 'application/pdf')
                || (kind === 'csv' ? !bytes.toString('utf8').includes(`Synthetic flight log ${run.id}`) : !bytes.subarray(0, 5).equals(Buffer.from('%PDF-')))) {
                throw Error(`School ${kind} download contract failed`);
              }
            }
          }
          const fixtureResponse = fixtureResponses.get(path);
          if (fixtureResponse) {
            const metadata = fixtureResponse.headers();
            if (path.includes('/aircraft-images/')) {
              const image = await fixtureResponse.body();
              if (metadata['content-type'] !== 'image/png' || metadata['x-content-type-options'] !== 'nosniff'
                || image.length !== 68 || !image.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) throw Error('School fixture PNG contract failed');
            } else {
              if (!(metadata['content-type'] || '').includes('application/json')) throw Error('School fixture API did not return JSON');
              const value = await fixtureResponse.json();
              const formSchema = JSON.parse(readFileSync(new URL('../apps/flightschool/form-openapi-v2.json', import.meta.url), 'utf8'));
              if (path === '/api/v2/forms/openapi.json') {
                if (JSON.stringify(value) !== JSON.stringify(formSchema)) throw Error('Packaged School v2 schema differs from source');
              } else if (path === '/api/v2/forms/health') {
                if (value.status !== 'ok' || value.version !== formSchema.info.version) throw Error('School v2 health contract failed');
              } else if (value.status !== 'success' || value.booking?.id !== '1' || value.booking?.student_id !== '3'
                || value.booking?.aircraft_id !== '1' || value.booking?.instructor_id !== '2'
                || !/^[a-f0-9]{64}$/.test(value.revision) || metadata.etag !== `"${value.revision}"`) throw Error('School recurring fixture identity/revision failed');
            }
          }
          const body = await page.locator('body').innerText();
          const auditResponse = auditResponses.get(path);
          if (auditResponse) {
            if (!(auditResponse.headers()['content-type'] || '').includes('application/json')) throw new Error('Audit API did not return JSON');
            const value = await auditResponse.json();
            if (path === '/admin/audit-openapi.json') {
              const expectedSchema = JSON.parse(readFileSync(new URL('../apps/flightschool/audit-openapi.json', import.meta.url), 'utf8'));
              if (JSON.stringify(value) !== JSON.stringify(expectedSchema)) throw new Error('Packaged school schema differs from the source document');
            } else if (Object.keys(value).length !== 1 || value.changes?.note !== `Synthetic audit ${run.id}`) throw new Error('Audit changes fixture identity differs');
          }
          if (!auditResponse && /Internal Server Error|Something went wrong|Application Error/i.test(body)) {
            throw new Error(`${path} rendered an error page`);
          }
          if (path.startsWith('/flight/check-in/')) {
            const checked = await page.locator('#weather_conditions_acceptable').isChecked();
            await exerciseAviationDataPanel(page, run.id);
            if (await page.locator('#weather_conditions_acceptable').isChecked() !== checked) throw new Error('Data review changed dispatch approval');
          }
          if (errors.length) throw new Error(`${path} browser errors: ${errors.join('; ')}`);
        },
      })), explanationScreen(pages.student, run, explanationApi(), '/dashboard', () => pages.student.goto(new URL('/dashboard', baseUrl).toString()))]);
      const missingLog = await pages.admin.request.get(new URL('/admin/flight-logs/9223372036854775807', baseUrl).href, { headers });
      if (missingLog.status() !== 404 || await missingLog.text() !== 'Flight log not found.'
        || missingLog.headers()['cache-control'] !== 'no-store') throw Error('School missing flight log must remain a bounded 404');
      const student = pages.student;
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      await student.goto(new URL('/waitlist', baseUrl).toString());
      await student.locator('#requested_date').fill(tomorrow);
      const [savedWaitlist, returnedWaitlist] = await Promise.all([
        student.waitForResponse(response => response.request().method() === 'POST'
          && new URL(response.url()).origin === origin
          && new URL(response.url()).pathname === '/api/v2/forms/waitlist'),
        student.waitForNavigation({ waitUntil: 'domcontentloaded' }),
        student.getByRole('button', { name: 'Join waitlist' }).click(),
      ]);
      if (savedWaitlist.status() !== 201 || !returnedWaitlist || returnedWaitlist.status() !== 200
        || new URL(student.url()).pathname !== '/waitlist'
        || !(savedWaitlist.headers()['content-type'] || '').includes('application/json')
        || savedWaitlist.headers()['cache-control'] !== 'no-store') throw Error('School waitlist save/navigation contract failed');
      const savedRow = student.getByRole('region', { name: 'Your waitlist requests' })
        .getByRole('row').filter({ hasText: tomorrow });
      await expect(savedRow).toHaveCount(1);
      for (const value of ['N123ET', 'Morning', '1.0 hours', 'Active']) await expect(savedRow).toContainText(value);
      const afterWrite = await fetch(new URL('/__e2e/status', baseUrl), { headers: run.headersFor(appId) });
      if (!afterWrite.ok || (await afterWrite.json()).waitlist_count !== 1) {
        throw new Error('Flight School tagged waitlist write was not isolated in the test database');
      }
      await exerciseE2EFeedback(student, appId, run.id);
      console.log(`Flight School visited ${screens.length} declared GET screens`);
    }, existingRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); isolated instance cleanup is external`);
} else if (appId === 'aviation-missions-app') {
  if (!isolatedHost || !process.env.AVIATION_E2E_RUN_ID) {
    throw new Error('Missions E2E requires a signed isolated application instance');
  }
  const isolatedRunId = parseE2ERunId(process.env.AVIATION_E2E_RUN_ID);
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      let adminToken;
      const api = async (path, method = 'GET', body, authenticated = false) => {
        const response = await fetch(new URL(path, baseUrl), { method,
          headers: { ...run.headersFor(appId), 'content-type': 'application/json',
            ...(authenticated ? { authorization: `Bearer ${adminToken}` } : {}) },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
        if (!response.ok) throw new Error(`Missions ${method} ${path}: HTTP ${response.status()}`);
        return response.json();
      };
      const initial = await api('/__e2e/status');
      if (initial.test_run_id !== run.id || initial.is_test_data !== true) {
        throw new Error('Missions isolated H2 store is not bound to this run');
      }
      // Remove bundled catalog examples inside this disposable instance only.
      await api(`/__e2e/runs/${run.id}`, 'DELETE');
      const fixtureFetch = async (...args) => {
        const response = await fetch(...args);
        if (response.ok && args[1]?.method === 'GET' && new URL(args[0]).pathname === `/__e2e/runs/${run.id}`) {
          const residual = await response.clone().json();
          console.log(JSON.stringify({ schema: 'aviation/e2e-residual@1', app: appId,
            run: run.id, count: residual.count, tables: residual.tables }));
        }
        return response;
      };
      const longWord = 'W'.repeat(64);
      const longAdminLabel = `E2E Admin ${longWord} <&> "' Ω`;
      // Labels remain synthetic data; the authenticated server-side identity stays E2E Admin.
      const assertMissionsLayout = async (state, signedIn) => {
        await waitForMissionsLayout(page, mission.id);
        const geometry = await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const visible = element => element.getClientRects().length > 0
            && getComputedStyle(element).visibility !== 'hidden';
          const measure = (selector, text = false) => [...document.querySelectorAll(selector)]
            .filter(visible).map(element => {
              const box = element.getBoundingClientRect();
              const range = document.createRange(); range.selectNodeContents(element);
              const label = range.getBoundingClientRect();
              return { selector, left: box.left, right: box.right, width: box.width, height: box.height,
                contained: box.left >= -1 && box.right <= width + 1 && box.width > 0,
                textFits: !text || label.width > 0 && label.left >= box.left - 1 && label.right <= box.right + 1 };
            });
          const shortcut = document.querySelector('.fab');
          const shortcutBox = shortcut?.getBoundingClientRect();
          const creationShortcut = shortcut && {
            position: getComputedStyle(shortcut).position, button: shortcut.tagName === 'BUTTON',
            hasExpectedLabel: shortcut.getAttribute('aria-label') === 'Create Mission from filters',
            visible: visible(shortcut), labelVisible: getComputedStyle(shortcut.querySelector(".fab-label")).opacity === "1", box: shortcutBox.toJSON(),
            overlap: [...document.querySelectorAll('#filtersPanel input, #filtersPanel select, .mission-title, .header-actions button, #adminDashboard button')]
              .filter(visible).some(target => {
                const range = document.createRange(); range.selectNodeContents(target);
                const boxes = target.matches('.mission-title') ? [...range.getClientRects()] : [target.getBoundingClientRect()];
                return boxes.some(box => Math.min(box.right, shortcutBox.right) > Math.max(box.left, shortcutBox.left)
                  && Math.min(box.bottom, shortcutBox.bottom) > Math.max(box.top, shortcutBox.top));
              }),
          };
          return { viewportWidth: innerWidth, contentWidth: width,
            documentWidth: document.documentElement.scrollWidth, creationShortcut,
            regions: measure('.app-header, .header-actions, .admin-dashboard, .admin-section, .submission-card, .admin-user-card'),
            labels: measure('.mission-title, .admin-status, .submission-card h4, .submission-card p, .admin-user-info', true),
            controls: measure('.header-actions button, #adminDashboard button', true),
            adminStatusCount: document.querySelectorAll('.header-actions .admin-status').length,
            headerButtons: [...document.querySelectorAll('.header-actions button')].map(x => x.textContent.trim()) };
        });
        console.log(JSON.stringify({ schema: 'aviation/missions-layout@1', state, ...geometry }));
        if (process.env.AVIATION_E2E_TRACE_DIR) {
          const directory = join(process.env.AVIATION_E2E_TRACE_DIR, `missions-layout-${viewport}-${run.id}`);
          mkdirSync(directory, { recursive: true, mode: 0o700 });
          const screenshot = await page.screenshot({ fullPage: false });
          const accessibility = await page.locator('body').ariaSnapshot();
          if (screenshot.length > 2 * 1024 * 1024 || Buffer.byteLength(accessibility) > 65536) {
            throw new Error('Missions layout artifact bound exceeded');
          }
          writeFileSync(join(directory, `${state}.png`), screenshot, { flag: 'wx', mode: 0o600 });
          writeFileSync(join(directory, `${state}.aria.yml`), accessibility, { flag: 'wx', mode: 0o600 });
          console.log(JSON.stringify({ schema: 'aviation/missions-layout-artifacts@1', state, viewport,
            test_run_id: run.id, screenshotBytes: screenshot.length,
            accessibilityBytes: Buffer.byteLength(accessibility) }));
        }
        const creation = geometry.creationShortcut;
        if (!creation || !creation.visible || !creation.labelVisible || !creation.button || !creation.hasExpectedLabel
          || !['static', 'relative'].includes(creation.position) || creation.overlap
          || creation.box.width < 44 || creation.box.height < 44
          || creation.box.left < -1 || creation.box.right > geometry.viewportWidth + 1) {
          throw new Error(`Missions ${state} app-owned creation shortcut covers content or lacks readable flow space`);
        }
        if (geometry.documentWidth > geometry.viewportWidth + 1 || !geometry.regions.length
            || !geometry.controls.length || geometry.regions.length + geometry.labels.length + geometry.controls.length > 128
            || [...geometry.regions, ...geometry.labels, ...geometry.controls].some(x => !x.contained || !x.textFits)
            || geometry.viewportWidth <= 768 && geometry.controls.some(x => x.height < 44)
            || geometry.adminStatusCount !== (signedIn ? 1 : 0)
            || !geometry.headerButtons.includes('Create Mission')
            || !geometry.headerButtons.includes(signedIn ? 'Logout' : 'Admin Login')) {
          throw new Error(`Missions ${state} readable layout refused`);
        }
        // Preserve original reading-state artifacts above; then exercise the real
        // app-owned shortcut with ordinary actionability and keyboard activation.
        const filtersBefore = await page.locator('#filtersPanel input, #filtersPanel select')
          .evaluateAll(elements => elements.map(element => element.value));
        const action = page.getByRole('button', { name: 'Create Mission from filters', exact: true });
        const box = await assertModalAction(action, browserContextOptions.viewport);
        await action.focus(); await action.press('Enter');
        await expect(page.locator('#missionFormModal')).toBeVisible();
        await expect(page.locator('#newMissionForm')).toHaveCount(1);
        await page.locator('#missionFormModal .modal-close').click();
        await expect(page.locator('#missionFormModal')).toHaveCount(0);
        const filtersAfter = await page.locator('#filtersPanel input, #filtersPanel select')
          .evaluateAll(elements => elements.map(element => element.value));
        if (JSON.stringify(filtersBefore) !== JSON.stringify(filtersAfter)) throw new Error('Creation shortcut changed filters');
        let artifact = null;
        if (process.env.AVIATION_E2E_TRACE_DIR) {
          const directory = join(process.env.AVIATION_E2E_TRACE_DIR, `missions-creation-${viewport}-${run.id}`);
          mkdirSync(directory, { recursive: true, mode: 0o700 });
          const screenshot = await page.screenshot(), accessibility = await page.locator('body').ariaSnapshot();
          if (screenshot.length > 2 * 1024 * 1024 || Buffer.byteLength(accessibility) > 65536) throw new Error('Creation artifact bound exceeded');
          writeFileSync(join(directory, `${state}.png`), screenshot, { flag: 'wx', mode: 0o600 });
          writeFileSync(join(directory, `${state}.aria.yml`), accessibility, { flag: 'wx', mode: 0o600 });
          artifact = { screenshotBytes: screenshot.length, accessibilityBytes: Buffer.byteLength(accessibility) };
        }
        console.log(JSON.stringify({ schema: 'aviation/missions-creation@1', state, viewport,
          action: 'Create Mission from filters', activation: 'keyboard', button: box,
          formOpened: true, formClosed: true, filtersPreserved: true, artifact }));
      };
      const mission = await seedRemoteFixture(run, { appId, baseUrl, fetch: fixtureFetch }, 'mission',
        { ...standardE2EFixtures(run.id).mission, title: `E2E Pattern Mission ${longWord} ${run.id}`,
          difficulty: 2, pilot_experience: 'Beginner (< 100 hours)',
          mission_description: 'Synthetic mission for remote E2E', why_description: 'Test mission navigation',
          route: 'KOAK KSFO', notes: `No flight required ${run.id}` });
      const context = await browser.newContext(browserContextOptions);
      run.onCleanup(async () => {
        await context.clearCookies();
        await context.close();
      });
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      const origin = new URL(baseUrl).origin;
      const errors = [];
      const wirePage = async target => {
        await target.route(`${origin}/**`, route => route.continue({ headers: {
          ...route.request().headers(), ...run.headersFor(appId),
        } }));
        target.on('pageerror', error => errors.push(error.message));
        target.on('console', message => {
          if (message.type() === 'error') errors.push(message.text());
        });
        target.on('response', response => {
          if (new URL(response.url()).origin === origin && response.status() >= 400) {
            errors.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`);
          }
        });
      };
      await wirePage(page);
      const dialogs = [];
      page.on('dialog', async dialog => {
        dialogs.push(dialog.message());
        await dialog.accept(dialog.type() === 'prompt' ? `E2E Pilot ${run.id}` : undefined);
      });
      const card = page.locator(`.mission-card[data-mission-id="${mission.id}"]`);
      const submittedTitle = `Submitted ${longWord} ${run.id}`;
      const suggestedTitle = `Suggested ${longWord} ${run.id}`;
      const submission = title => ({ title, category: 'Training', difficulty: 2,
        pilot_experience: 'Beginner (< 100 hours)', objective: 'Synthetic pattern',
        mission_description: 'Practice a synthetic approach', why_description: 'Exercise isolated persistence',
        route: 'KOAK KSFO', suggested_route: 'KOAK KSFO', submitter_name: `E2E Pilot ${longWord} ${run.id.slice(-12)}`,
        submitter_email: 'e2e@example.com', notes: `Synthetic mission ${run.id}` });
      const fillForm = async (form, title) => {
        for (const [name, value] of Object.entries(submission(title))) {
          const field = form.locator(`[name="${name}"]`);
          if (!await field.count()) continue;
          if (await field.evaluate(element => element.tagName) === 'SELECT') await field.selectOption(String(value));
          else await field.fill(String(value));
        }
      };
      const comment = await api(`/missions/${mission.id}/comments`, 'POST', {
        author_name: 'E2E Pilot', content: `Synthetic comment ${run.id}` });
      const completion = await api(`/missions/${mission.id}/completed`, 'POST', {
        pilot_name: 'E2E Pilot', completion_date: '2026-01-01', notes: `Synthetic completion ${run.id}` });
      const rating = await api(`/missions/${mission.id}/rating`, 'POST', {
        pilot_name: `E2E Pilot ${run.id}`, rating: 'up' });
      await api(`/missions/${mission.id}/reviews`, 'POST', {
        pilot_name: `E2E Pilot ${run.id}`, review_text: `Synthetic review ${run.id}`, flight_date: '2026-01-01' });
      const reviews = await api(`/missions/${mission.id}/reviews`);
      if (reviews.reviews.length !== 1) throw new Error('Isolated review was not persisted');
      // Ratings intentionally expose a public projection. Their database tags are
      // checked by test-store-state together with every other table.
      if (rating.rating?.rating !== 'up') throw new Error('Isolated rating was not persisted');
      for (const record of [mission, comment.comment, completion.completion, reviews.reviews[0]]) {
        if (record.test_run_id !== run.id || record.is_test_data !== true) throw new Error('Missions fixture lost its run tags');
      }
      let updateId;
      let rejectedUpdateId;
      let publishedId;
      const docsPage = await context.newPage();
      await wirePage(docsPage);
      const screenIds = ['mission-list', 'filters', 'brief', 'explanation', 'comments', 'completed-feedback',
        'completion-submit', 'suggest-edit', 'create-form', 'admin-login', 'admin-dashboard',
        'submission-review', 'edit-review', 'edit-status', 'submission-reject', 'edit-reject',
        'delete-mission', 'logout', 'api-docs'];
      await runDeclaredScreens(screenIds, [
        { id: 'mission-list', dataMode: 'tagged-database',
          visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await page.getByRole('heading', { name: mission.title, exact: true }).waitFor();
            if (await page.locator('.mission-card').count() !== 1) throw new Error('Missions catalog leaked into isolated fixtures');
            await assertMissionsLayout('unsigned', false);
          } },
        { id: 'filters', dataMode: 'tagged-database',
          visit: () => page.locator('#searchInput').fill('NO_MATCH_E2E'),
          verify: async () => {
            await page.getByText('No missions found matching your criteria.').waitFor();
            await page.locator('#searchInput').fill('Pattern Mission');
            await card.waitFor();
            await page.locator('#searchInput').fill('');
          } },
        { id: 'brief', dataMode: 'tagged-database',
          visit: () => card.getByRole('button', { name: 'BRIEF' }).click(),
          verify: async () => {
            await page.locator('.modal-overlay').getByRole('heading', { name: mission.title }).waitFor();
            await page.locator('.modal-overlay').getByText('Synthetic mission for remote E2E', { exact: false }).waitFor();
            await exerciseAviationDataPanel(page, run.id, mission.route.match(/\b[A-Z0-9]{4}\b/g)?.join(' '));
          }, afterVerify: () => page.locator('.modal-close').click() },
        { ...explanationScreen(page, run, explanationApi(), mission.title, async () => {
            await card.getByRole('button', { name: 'BRIEF' }).click();
            await page.locator('.modal-overlay').getByRole('heading', { name: mission.title }).waitFor();
          }, { name: 'Explain selected mission', explanationAvailable: true }), afterVerify: () => page.locator('.modal-close').click() },
        { id: 'comments', dataMode: 'tagged-database',
          visit: () => card.getByRole('button', { name: /Comments/ }).click(),
          verify: async () => {
            await page.getByText(`Synthetic comment ${run.id}`, { exact: true }).waitFor();
            await page.locator('#comment-author').fill('E2E Pilot');
            await page.locator('#comment-content').fill(`Browser comment ${run.id}`);
            const saved = page.waitForResponse(r => new URL(r.url()).pathname === `/missions/${mission.id}/comments`
              && r.request().method() === 'POST');
            await page.getByRole('button', { name: 'Post Comment', exact: true }).click();
            const response = await saved;
            if (response.status() !== 201) {
              throw new Error(`Browser comment failed: HTTP ${response.status()}`);
            }
            await page.locator('.modal-overlay').waitFor({ state: 'hidden' });
            await card.getByRole('button', { name: /Comments/ }).click();
            await page.getByText(`Browser comment ${run.id}`, { exact: true }).waitFor();
          }, afterVerify: () => page.locator('.modal-close').click() },
        { id: 'completed-feedback', dataMode: 'tagged-database',
          visit: () => card.getByRole('button', { name: /Completed/ }).click(),
          verify: async () => {
            const modal = page.locator('.modal-overlay');
            await modal.getByText(`Synthetic completion ${run.id}`).waitFor();
            await modal.locator('input[name="author_name"]').fill('E2E Reviewer');
            await modal.locator('textarea[name="content"]').fill(`Synthetic feedback ${run.id}`);
            await modal.getByRole('button', { name: 'Post feedback' }).click();
            await modal.getByText(`Synthetic feedback ${run.id}`).waitFor();
          }, afterVerify: () => page.locator('.modal-close').click() },
        { id: 'completion-submit', dataMode: 'tagged-database',
          visit: async () => {
            await card.getByRole('button', { name: /Completed/ }).click();
            await page.locator('.modal-overlay').getByRole('button', { name: 'Mark completed' }).click();
          },
          verify: async () => {
            await page.locator('.modal-overlay').getByText(`E2E Pilot ${run.id}`, { exact: false }).first().waitFor();
            const stored = await api(`/missions/${mission.id}/completed`);
            if (stored.completions.length !== 2 || stored.completions.some(c => c.test_run_id !== run.id)) {
              throw new Error('Browser completion did not reach isolated H2');
            }
          }, afterVerify: () => page.locator('.modal-close').click() },
        { id: 'suggest-edit', dataMode: 'tagged-database',
          visit: () => card.getByRole('button', { name: /EDIT/ }).click(),
          verify: async () => {
            const form = page.locator('#editSuggestionForm');
            await fillForm(form, suggestedTitle);
            const saved = page.waitForResponse(r => new URL(r.url()).pathname === `/missions/${mission.id}` && r.request().method() === 'PUT');
            await form.getByRole('button', { name: 'Submit Suggestion' }).click();
            const response = await saved;
            if (response.status() !== 201) throw new Error('Edit suggestion was not persisted');
            updateId = (await response.json()).update_id;
            await page.locator('.modal-overlay').waitFor({ state: 'hidden' });
          } },
        { id: 'create-form', dataMode: 'tagged-database',
          visit: () => page.getByRole('button', { name: 'Create Mission' }).first().click(),
          verify: async () => {
            const form = page.locator('#newMissionForm');
            await fillForm(form, submittedTitle);
            const saved = page.waitForResponse(r => new URL(r.url()).pathname === '/submissions' && r.request().method() === 'POST');
            await form.getByRole('button', { name: 'Create Mission', exact: true }).click();
            if ((await saved).status() !== 201) throw new Error('Submission was not persisted');
            await page.locator('#newMissionForm').waitFor({ state: 'hidden' });
          } },
        { id: 'admin-login', dataMode: 'tagged-database',
          visit: async () => {
            await page.getByRole('button', { name: 'Admin Login' }).click();
            await page.locator('#adminLoginForm input[name="admin_name"]').fill('E2E Admin');
            await page.locator('#adminLoginForm input[name="password"]').fill(run.id);
            await page.locator('#adminLoginForm').getByRole('button', { name: 'Login', exact: true }).click();
          },
          verify: async () => {
            await page.locator('.admin-status').filter({ hasText: 'Admin: E2E Admin' }).waitFor();
            adminToken = await page.evaluate(() => localStorage.getItem('admin_token'));
            if (!adminToken) throw new Error('Real admin session missing');
            // Settle the real login's two dashboard loads before navigation.
            await page.locator('#adminDashboard .submission-card').filter({ hasText: submittedTitle }).waitFor();
            await page.locator('#adminDashboard .update-card').filter({ hasText: suggestedTitle }).waitFor();
            await page.evaluate(name => localStorage.setItem('admin_name', name), longAdminLabel);
            // The ordinary reload path reads and renders the browser-local name once.
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('.admin-status').filter({ hasText: longAdminLabel }).waitFor();
            if (!(await page.locator('.admin-status').textContent()).includes(longAdminLabel)) {
              throw new Error('Long admin display label did not remain literal data');
            }
            await page.locator('#adminDashboard .submission-card').filter({ hasText: submittedTitle }).waitFor();
            await page.locator('#adminDashboard .update-card').filter({ hasText: suggestedTitle }).waitFor();
            await assertMissionsLayout('signed-in', true);
          } },
        { id: 'admin-dashboard', dataMode: 'tagged-database',
          visit: () => page.reload({ waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await page.locator('#adminDashboard .submission-card').filter({ hasText: submittedTitle }).waitFor();
            await page.locator('#adminDashboard .update-card').filter({ hasText: suggestedTitle }).waitFor();
            if (!(await page.locator('.admin-status').textContent()).includes(longAdminLabel)) {
              throw new Error('Reload lost the browser-local literal display label');
            }
            await assertMissionsLayout('pending-review', true);
          } },
        { id: 'submission-review', dataMode: 'tagged-database',
          visit: () => page.locator('#adminDashboard .submission-card').filter({ hasText: submittedTitle })
            .getByRole('button', { name: 'Approve', exact: true }).click(),
          verify: async () => {
            await page.locator('.mission-card').getByRole('heading', { name: submittedTitle, exact: true }).waitFor();
            const stored = (await api('/missions')).missions.find(m => m.title === submittedTitle);
            if (!stored || stored.test_run_id !== run.id) throw new Error('Approval did not create a tagged mission');
            publishedId = stored.id;
          } },
        { id: 'edit-review', dataMode: 'tagged-database',
          visit: () => page.locator('#adminDashboard .update-card').filter({ hasText: suggestedTitle })
            .getByRole('button', { name: 'Approve', exact: true }).click(),
          verify: async () => {
            await card.getByRole('heading', { name: suggestedTitle, exact: true }).waitFor();
            if ((await api(`/updates/${updateId}/status`)).status !== 'approved') throw new Error('Edit was not approved in H2');
          } },
        { id: 'edit-status', dataMode: 'tagged-database',
          visit: () => page.reload({ waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await card.waitFor();
            await page.waitForFunction(id => !JSON.parse(localStorage.getItem('mission_edit_suggestions') || '[]')
              .some(item => item.id === id), updateId);
            if (!dialogs.some(text => text.includes('was approved'))) throw new Error('Approved edit notification missing');
            const tracked = await page.evaluate(() => JSON.parse(localStorage.getItem('mission_edit_suggestions') || '[]'));
            if (tracked.some(item => item.id === updateId)) throw new Error('Approved edit stayed pending in browser storage');
          } },
        { id: 'submission-reject', dataMode: 'tagged-database',
          visit: async () => {
            await api('/submissions', 'POST', submission(`Rejected ${run.id}`));
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('#adminDashboard .submission-card').filter({ hasText: `Rejected ${run.id}` })
              .getByRole('button', { name: 'Reject', exact: true }).click();
          },
          verify: async () => {
            await page.getByText('No pending submissions.', { exact: true }).waitFor();
            const rows = (await api('/submissions', 'GET', undefined, true)).submissions;
            if (!rows.some(row => row.title === `Rejected ${run.id}` && row.status === 'rejected')) throw new Error('Submission rejection was not persisted');
          } },
        { id: 'edit-reject', dataMode: 'tagged-database',
          visit: async () => {
            rejectedUpdateId = (await api(`/missions/${mission.id}`, 'PUT', submission(`Rejected edit ${run.id}`))).update_id;
            await page.reload({ waitUntil: 'domcontentloaded' });
            await page.locator('#adminDashboard .update-card').filter({ hasText: `Rejected edit ${run.id}` })
              .getByRole('button', { name: 'Reject', exact: true }).click();
          },
          verify: async () => {
            await page.getByText('No pending edit suggestions.', { exact: true }).waitFor();
            if ((await api(`/updates/${rejectedUpdateId}/status`)).status !== 'rejected') throw new Error('Edit rejection was not persisted');
            if ((await api(`/missions/${mission.id}`)).mission.title !== suggestedTitle) throw new Error('Rejected edit changed the mission');
          } },
        { id: 'delete-mission', dataMode: 'tagged-database',
          visit: async () => {
            await api(`/missions/${publishedId}`, 'DELETE', undefined, true);
            await page.reload({ waitUntil: 'domcontentloaded' });
          },
          verify: async () => {
            await card.waitFor();
            if (await page.locator(`.mission-card[data-mission-id="${publishedId}"]`).count()) throw new Error('Deleted mission remained visible');
            const state = await api('/__e2e/status');
            if (state.mission_count !== 1 || state.tables.comments !== 2 || state.tables.mission_completions !== 2
              || state.tables.completion_feedback !== 1 || state.tables.submissions !== 2 || state.tables.mission_updates !== 2
              || state.tables.mission_ratings !== 1 || state.tables.reviews !== 1) {
              throw new Error(`Missions persistent lifecycle counts differ: ${JSON.stringify(state.tables)}`);
            }
          } },
        { id: 'logout', dataMode: 'isolated-browser',
          visit: () => page.getByRole('button', { name: 'Logout', exact: true }).click(),
          verify: async () => {
            await page.getByRole('button', { name: 'Admin Login' }).waitFor();
            if (await page.evaluate(() => localStorage.getItem('admin_token'))) throw new Error('Browser admin token remained after logout');
            await assertMissionsLayout('logged-out', false);
          } },
        { id: 'api-docs', dataMode: 'stateless', page: docsPage,
          visit: () => docsPage.goto(new URL('/api', baseUrl).toString(), { waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await docsPage.locator('#swagger-ui .info .title').waitFor();
            if (!(await api('/swagger.json')).paths?.['/missions']) throw new Error('API documentation omitted missions');
            if (errors.length) throw new Error(`Missions browser errors: ${errors.join('; ')}`);
          } },
      ]);
      await page.evaluate(() => localStorage.clear());
      if (await page.evaluate(() => localStorage.length)) throw new Error('Missions browser data remains');
    }, isolatedRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); real H2 lifecycle and zero residual rows verified`);
} else if (appId === 'flight-track-analyzer') {
  const isolatedRunId = process.env.AVIATION_E2E_RUN_ID
    ? parseE2ERunId(process.env.AVIATION_E2E_RUN_ID) : undefined;
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
    const kml = gunzipSync(readFileSync(new URL('./e2e-fixtures/kmlab-standard.kml.gz', import.meta.url)));
    const seeded = await seedRemoteFixture(run, { appId, baseUrl, fetch }, 'flight',
      run.tag({ aircraft: 'E2E', kml_base64: kml.toString('base64') }));
    if (!seeded?.id || seeded.test_run_id !== run.id) throw new Error('KMLab fixture was not tagged');
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      await installE2EApiHeaders(page, baseUrl, appId, run);
      run.onCleanup(async () => {
        await page.evaluate(() => localStorage.removeItem('kmlab.tail'));
        await context.close();
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      let uploadedId;
      const verifyFreshFlights = async tails => {
        const fresh = await browser.newContext(browserContextOptions);
        try {
          const freshPage = await fresh.newPage();
          freshPage.on('pageerror', error => errors.push(error.message));
          await installIsolatedPageAssets(freshPage);
          await installE2EApiHeaders(freshPage, baseUrl, appId, run);
          await freshPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
          await freshPage.getByRole('heading', { name: `Flights (${tails.length})`, exact: true }).waitFor();
          for (const tail of tails) await freshPage.getByRole('cell', { name: tail, exact: true }).waitFor();
          if (!tails.length) await freshPage.getByText('No flights yet. Upload a KML tracklog to begin.').waitFor();
        } finally { await fresh.close(); latestPage = page; }
      };
      await runDeclaredScreens(['flights', 'upload', 'flight-detail', 'explanation', 'summary', 'performance', 'help', 'delete'], [
        {
          id: 'flights', dataMode: 'tagged-database',
          visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await page.getByRole('heading', { name: 'Flights (1)' }).waitFor();
            await page.getByRole('row', { name: /E2E/ }).waitFor();
            if (await page.locator('tbody tr').count() !== 1) throw new Error('KMLab production flight leaked into test run');
          },
        },
        {
          id: 'upload', dataMode: 'tagged-database',
          visit: async () => {
            const filename = `${run.id}-upload.kml`;
            // Whitespace keeps the authored flight unchanged but gives the raw file its own identity.
            await page.locator('input[type="file"]').setInputFiles({ name: filename,
              mimeType: 'application/vnd.google-earth.kml+xml', buffer: Buffer.concat([kml, Buffer.from('\n')]) });
            await page.getByLabel(`tail number for ${filename}`, { exact: true }).fill('E2EUP');
            const response = page.waitForResponse(result => new URL(result.url()).pathname === '/api/flights'
              && result.request().method() === 'POST');
            await page.getByRole('button', { name: 'Upload', exact: true }).click();
            const uploaded = await response;
            if (!uploaded.ok()) throw new Error(`KMLab UI upload returned HTTP ${uploaded.status()}`);
            const results = (await uploaded.json()).results;
            if (results?.length !== 1 || results[0].error || results[0].duplicate
              || results[0].aircraft !== 'E2EUP' || !results[0].id || results[0].id === seeded.id) {
              throw new Error('KMLab UI upload did not create the isolated flight');
            }
            uploadedId = results[0].id;
          },
          verify: async () => {
            await page.getByRole('heading', { name: 'Flights (2)', exact: true }).waitFor();
            await page.getByRole('cell', { name: 'E2EUP', exact: true }).waitFor();
            await verifyFreshFlights(['E2E', 'E2EUP']);
          },
        },
        {
          id: 'flight-detail', dataMode: 'tagged-database',
          visit: () => page.getByRole('row').filter({ has: page.getByRole('cell', { name: 'E2EUP', exact: true }) }).click(),
          verify: async () => {
            await page.getByRole('heading', { name: 'Ground track' }).waitFor();
            await page.getByRole('heading', { name: 'Flight conditions' }).waitFor();
            await page.getByRole('button', { name: 'Save', exact: true }).click();
            await page.getByRole('heading', { name: 'Ground track' }).waitFor();
          },
        },
        explanationScreen(page, run, explanationApi(), () => `"flightId": ${JSON.stringify(String(uploadedId))}`),
        {
          id: 'summary', dataMode: 'tagged-database',
          visit: () => page.locator('#nav button[data-view="summary"]').click(),
          verify: async () => {
            await page.getByRole('heading', { name: 'Summary' }).waitFor();
            await page.getByText('hours airborne').waitFor();
          },
        },
        {
          id: 'performance', dataMode: 'tagged-database',
          visit: () => page.locator('#nav button[data-view="performance"]').click(),
          verify: async () => {
            await page.getByRole('heading', { name: 'Performance', exact: true }).waitFor();
            await page.getByText('Documented (AFM/POH) reference table').click();
            await page.getByRole('textbox', { name: 'take-off POH table' }).fill('0,15,780,1385');
            const refreshed = page.waitForResponse(response => response.request().method() === 'GET'
              && /^\/api\/aircraft\/[^/]+\/poh$/.test(new URL(response.url()).pathname));
            await page.getByRole('button', { name: 'Save reference' }).click();
            const reference = await (await refreshed).json();
            if (reference.takeoff?.[0]?.ground_roll_ft !== 780 || reference.takeoff?.[0]?.total50_ft !== 1385) {
              throw new Error('KMLab saved POH reference was not returned by the real test store');
            }
            await page.getByRole('heading', { name: 'Performance', exact: true }).waitFor();
          },
        },
        {
          id: 'help', dataMode: 'stateless',
          visit: () => page.locator('#help-btn').click(),
          verify: async () => {
            await page.getByText('Hampel').first().waitFor();
            await page.getByRole('dialog', { name: 'Help' }).getByRole('button', { name: 'Close help' }).click();
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
        {
          id: 'delete', dataMode: 'tagged-database',
          visit: async () => {
            // Reproduce navigation while the previous view's final read is pending.
            // Success uses the real backend response; the tagged 503 exercises its error path.
            for (const outcome of ['success', 'error']) {
              // Duplicate route selections preserve drafts; start from another settled view.
              await page.locator('#nav button[data-view="flights"]').click();
              await page.getByRole('heading', { name: 'Flights (2)', exact: true }).waitFor();
              let heldRoute;
              let releaseObserved;
              let timer;
              let released = false;
              const observed = new Promise(resolve => { releaseObserved = resolve; });
              const pattern = `${new URL(baseUrl).origin}/api/aircraft/*/poh`;
              const hold = async route => {
                if (!heldRoute && route.request().method() === 'GET') {
                  heldRoute = route;
                  releaseObserved();
                  return;
                }
                await route.fallback();
              };
              await page.route(pattern, hold);
              try {
                const timeout = new Promise((_, reject) => {
                  timer = setTimeout(() => reject(new Error('KMLab Performance read was not observed')), 10000);
                });
                await Promise.all([Promise.race([observed, timeout]),
                  page.locator('#nav button[data-view="performance"]').click()]);
                clearTimeout(timer);
                await page.locator('#nav button[data-view="flights"]').click();
                await page.getByRole('heading', { name: 'Flights (2)', exact: true }).waitFor();
                const completed = page.waitForResponse(response => response.request().method() === 'GET'
                  && /^\/api\/aircraft\/[^/]+\/poh$/.test(new URL(response.url()).pathname));
                released = true;
                if (outcome === 'success') {
                  await heldRoute.continue({ headers: { ...heldRoute.request().headers(), ...run.headersFor(appId) } });
                } else {
                  await heldRoute.fulfill({ status: 503, contentType: 'application/json',
                    body: JSON.stringify(run.tag({ error: 'Synthetic deferred performance failure' })) });
                }
                await (await completed).finished();
                // Observe a paint after the response's promise callbacks have run.
                await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
                if (!await page.getByRole('heading', { name: 'Flights (2)', exact: true }).isVisible()) {
                  throw new Error(`Late Performance ${outcome} replaced the selected Flights view`);
                }
                console.log(JSON.stringify(run.tag({ schema: 'aviation/e2e-navigation-race@1',
                  app: appId, outcome, result: 'passed' })));
              } finally {
                clearTimeout(timer);
                if (heldRoute && !released) await heldRoute.abort().catch(() => {});
                await page.unroute(pattern, hold);
              }
            }
            for (const flight of [{ id: uploadedId, tail: 'E2EUP' }, { id: seeded.id, tail: 'E2E' }]) {
              page.once('dialog', dialog => dialog.accept());
              const [deleted] = await Promise.all([
                page.waitForResponse(result => new URL(result.url()).pathname === `/api/flights/${flight.id}`
                  && result.request().method() === 'DELETE'),
                page.getByRole('row').filter({ has: page.getByRole('cell', { name: flight.tail, exact: true }) })
                  .getByRole('button', { name: 'Delete', exact: true }).click({ timeout: 10000 }),
              ]);
              if (!deleted.ok() || (await deleted.json()).deleted !== flight.id) {
                throw new Error('KMLab UI deletion did not remove the selected flight');
              }
              await page.getByRole('cell', { name: flight.tail, exact: true }).waitFor({ state: 'detached' });
            }
          },
          verify: async () => {
            await page.getByRole('heading', { name: 'Flights (0)', exact: true }).waitFor();
            await verifyFreshFlights([]);
            const response = await fetch(new URL('/api/flights', baseUrl), { headers: run.headersFor(appId) });
            if (!response.ok || (await response.json()).flights?.length !== 0) throw new Error('KMLab deleted flights remained in server state');
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
      ]);
    }, isolatedRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); tagged SQLite run removed`);
} else if (appId === 'flight-planner') {
  const isolatedRunId = process.env.AVIATION_E2E_RUN_ID
    ? parseE2ERunId(process.env.AVIATION_E2E_RUN_ID) : undefined;
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      if (isolatedRunId) {
        const headers = { ...run.headersFor(appId), 'content-type': 'application/json' };
        const statusUrl = new URL('/__e2e/status', baseUrl);
        const initial = await fetch(statusUrl, { headers });
        if (!initial.ok || (await initial.json()).saved_plan_count !== 0) {
          throw new Error('Planner isolated test store did not start empty');
        }
        let planId;
        let recordingId;
        run.onCleanup(async () => {
          if (planId !== undefined) {
            const deleted = await fetch(new URL(`/flight-plans/${planId}`, baseUrl), {
              method: 'DELETE', headers: run.headersFor(appId),
            });
            if (deleted.status !== 204) throw new Error(`Planner test plan cleanup failed: HTTP ${deleted.status}`);
          }
          if (recordingId !== undefined) {
            const removedRecording = await fetch(new URL(`/flight-recordings/${recordingId}`, baseUrl), {
              method: 'DELETE', headers: run.headersFor(appId),
            });
            if (!removedRecording.ok) throw new Error(`Planner test recording cleanup failed: HTTP ${removedRecording.status}`);
          }
          const status = await fetch(statusUrl, { headers: run.headersFor(appId) });
          const counts = status.ok ? await status.json() : null;
          if (!counts || counts.saved_plan_count !== 0 || counts.recording_count !== 0) {
            throw new Error('Planner test records remain after cleanup');
          }
        });
        const created = await fetch(new URL('/flight-plans/', baseUrl), { method: 'POST', headers,
          body: JSON.stringify({ name: `E2E saved plan ${run.id}`, origin: 'KOAK', destination: 'KSFO' }) });
        if (created.status !== 201) throw new Error(`Planner test plan create failed: HTTP ${created.status}`);
        planId = (await created.json()).metadata.id;
        const recording = await fetch(new URL('/flight-recordings/', baseUrl), { method: 'POST', headers,
          body: JSON.stringify({ metadata: { name: `E2E recording ${run.id}` }, telemetry: {}, events: [] }) });
        if (!recording.ok) throw new Error(`Planner test recording create failed: HTTP ${recording.status}`);
        recordingId = (await recording.json()).metadata.id;
        const status = await fetch(statusUrl, { headers: run.headersFor(appId) });
        const counts = status.ok ? await status.json() : null;
        if (!counts || counts.saved_plan_count !== 1 || counts.recording_count !== 1) {
          throw new Error('Planner test records were not tagged in the isolated store');
        }
      }
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      run.onCleanup(async () => {
        await page.evaluate(() => localStorage.clear());
        if (await page.evaluate(() => localStorage.length)) throw new Error('Planner browser data remains');
        await context.close();
      });
      const mocks = standardE2EMocks(run.id).planner;
      const airport = mocks.airport;
      const origin = new URL(baseUrl).origin;
      if (isolatedRunId) await page.route(`${origin}/**`, route => route.continue({ headers: {
        ...route.request().headers(), ...run.headersFor(appId),
      } }));
      await page.route(`${origin}/flight-plans/**`, async route => {
        if (isolatedRunId) {
          await route.continue({ headers: { ...route.request().headers(), ...run.headersFor(appId) } });
          return;
        }
        if (route.request().method() !== 'GET') throw new Error('Planner E2E attempted a production plan write');
        await route.fulfill({ status: 200, contentType: 'application/json',
          body: JSON.stringify([mocks.savedPlan]) });
      });
      await page.route(`${origin}/api/**`, async route => {
        const path = new URL(route.request().url()).pathname;
        if (path === '/api/explain' || path.startsWith('/api/explain/')) {
          await route.fallback();
          return;
        }
        let body;
        let status = 200;
        if (path === '/api/meta') body = run.tag({ repo_url: null, revision: 'e2e' });
        else if (path === '/api/issues/enabled') body = run.tag({ enabled: false, created: false });
        else if (path === '/api/aviation-weather/taf' && route.request().method() === 'GET') {
          const station = new URL(route.request().url()).searchParams.get('airport');
          if (!Object.hasOwn(mocks.tafs, station)) throw new Error(`Unexpected TAF station: ${station}`);
          body = mocks.tafs[station];
        }
        else if (path === '/api/airports/search') body = [airport];
        else if (path === '/api/airports/KOAK') body = run.tag(airport);
        else if (path === '/api/procedures') {
          throw new Error('VFR planner requested instrument procedures');
        }
        else if (path === '/api/plan/stream' && route.request().method() === 'POST') {
          const request = route.request().postDataJSON();
          if (request.mode !== 'route' || request.origin !== 'KOAK' || request.destination !== 'KSFO') {
            throw new Error('Unexpected route planning request');
          }
          await route.fulfill({ status: 200, contentType: 'text/event-stream',
            body: `event: done\ndata: ${JSON.stringify(run.tag({ plan: mocks.routePlan }))}\n\n` });
          return;
        }
        else if (path === '/api/terrain/profile') body = run.tag({ points: [] });
        else if (path === '/api/plan' && route.request().method() === 'POST') {
          const request = route.request().postDataJSON();
          if (request.mode !== 'local' || request.airport !== 'KOAK') throw new Error('Unexpected planner request');
          body = run.tag({ airport: 'KOAK', radius_nm: request.radius_nm, center: airport,
            nearby_airports: [{ ...airport, icao: 'KSFO', name: 'San Francisco International',
              latitude: 37.619, longitude: -122.375, distance_nm: 10 }] });
        } else if (/^\/api\/weather\/(KOAK|KSFO)$/.test(path)) {
          body = run.tag({ ...mocks.weather, airport: path.split('/')[3] });
        } else if (/^\/api\/weather\/(KOAK|KSFO)\/forecast$/.test(path)) {
          body = run.tag({ airport: path.split('/')[3], days: 3, daily: [
            { date: '2026-12-04', temp_max_f: 68, temp_min_f: 0, precipitation_mm: 0, wind_speed_max_kt: null },
          ] });
        } else if (/^\/api\/weather\/(KOAK|KSFO)\/recommendations$/.test(path)) {
          body = run.tag({ airport: path.split('/')[3], current_category: 'VFR',
            recommendation: 'Synthetic E2E weather', warnings: [], best_departure_windows: [] });
        }
        else if (path === '/api/airspace/nearby') body = run.tag({ type: 'FeatureCollection', features: [] });
        else throw new Error(`Unexpected planner API request: ${route.request().method()} ${path}`);
        await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await runDeclaredScreens(['planner', 'import-export', 'saved-plan', 'route-results', 'explanation', 'local-results', 'weather', 'airports'], [
        {
          id: 'planner', dataMode: 'sdk-mock',
          visit: async () => {
            await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
            await page.getByRole('combobox', { name: 'Origin' }).fill('KOAK');
          },
          verify: async () => {
            await page.getByText('Select a planning mode and enter details to generate a plan').waitFor();
            if (await page.getByText(/^Joystick:/).count()) throw new Error('Simulator controls leaked into planner');
            if (await page.getByRole('combobox', { name: 'Procedure' }).count()) {
              throw new Error('Instrument procedure selection leaked into VFR planning');
            }
            if (await page.getByText('Something went wrong').count()) {
              throw new Error('Planner crossed into the error boundary');
            }
          },
        },
        {
          id: 'import-export', dataMode: 'isolated-browser',
          visit: () => page.getByRole('button', { name: 'Import/Export Flight Plan' }).click(),
          verify: async () => {
            const dialog = page.getByRole('dialog');
            await dialog.getByRole('heading', { name: 'Import Flight Plan' }).waitFor();
            await dialog.locator('input[type="file"]').setInputFiles({
              name: `${run.id}.txt`, mimeType: 'text/plain', buffer: Buffer.from(run.id),
            });
            await dialog.getByText('Invalid file type. Please select a GPX, FPL, or KML file.').waitFor();
            await dialog.getByRole('button', { name: 'Cancel' }).click();
          },
        },
        {
          id: 'saved-plan', dataMode: isolatedRunId ? 'tagged-database' : 'sdk-mock',
          visit: async () => {
            await page.getByRole('button', { name: 'Load Flight Plan' }).click();
            await page.getByText(`E2E saved plan ${run.id}`).click();
          },
          verify: async () => {
            const value = await page.getByRole('combobox', { name: 'Origin' }).inputValue();
            if (value !== 'KOAK') throw new Error(`Saved plan origin did not load: ${value}`);
            const destination = await page.getByRole('combobox', { name: 'Destination' }).inputValue();
            if (destination !== 'KSFO') throw new Error(`Saved plan destination did not load: ${destination}`);
          },
        },
        {
          id: 'route-results', dataMode: 'sdk-mock',
          visit: () => page.getByRole('button', { name: 'Plan Route', exact: true }).click(),
          verify: async () => {
            await page.getByText('Route Results', { exact: true }).waitFor();
            await page.getByText('Route: KOAK → KSFO', { exact: true }).waitFor();
            await page.getByText('Groundspeed: 100 kt', { exact: true }).waitFor();
            await exerciseAviationDataPanel(page, run.id, 'KOAK KSFO');
            for (const station of ['KOAK', 'KSFO']) {
              const panel = page.getByRole('region', { name: `${station} TAF` });
              const expected = mocks.tafs[station].reports[0].rawTAF;
              const text = panel.getByText(expected, { exact: true });
              await text.waitFor();
              if (await text.textContent() !== expected) throw new Error(`Incomplete TAF text for ${station}`);
              await panel.getByText('Station: ' + station + ' · Issued: 2026-10-24 17:20:00 UTC', { exact: true }).waitFor();
              await panel.getByText('Valid: 2026-10-24 18:00:00 UTC – 2026-10-25 18:00:00 UTC', { exact: true }).waitFor();
              await panel.getByText(/SDK synthetic TAF fixture/).waitFor();
            }
          },
        },
        explanationScreen(page, run, explanationApi(), 'Calculated VFR route'),
        {
          id: 'local-results', dataMode: 'sdk-mock',
          visit: async () => {
            await page.getByRole('button', { name: 'Local Flight' }).click();
            await page.getByRole('combobox', { name: 'Airport', exact: true }).fill('KOAK');
            await page.getByRole('button', { name: 'Plan Local Flight' }).click();
          },
          verify: async () => {
            await page.getByText('Center: KOAK (radius 25 nm)').waitFor();
            await page.getByText('Local Results').waitFor();
          },
        },
        {
          id: 'weather', dataMode: 'sdk-mock',
          visit: async () => {
            await page.getByRole('tab', { name: /Weather/ }).click();
            await page.getByRole('textbox', { name: 'Airport Code' }).fill('KOAK');
            await page.getByRole('button', { name: 'Get Weather' }).click();
          },
          verify: async () => {
            await page.getByText('Current Weather - KOAK').waitFor();
            await page.getByText('Synthetic E2E weather').first().waitFor();
          },
        },
        {
          id: 'airports', dataMode: 'sdk-mock',
          visit: async () => {
            await page.getByRole('tab', { name: /Airports/ }).click();
            await page.getByRole('textbox', { name: 'Search', exact: true }).fill('KOAK');
            await page.getByRole('button', { name: 'Search Airports' }).click();
            await page.getByRole('row', { name: /E2E Oakland/ }).click();
          },
          verify: async () => {
            await page.getByText('Airport Details').waitFor();
            await page.getByText(airport.name).last().waitFor();
            const label = page.getByRole('heading', { name: airport.name, exact: true });
            if (await label.evaluate(el => el.scrollWidth > el.clientWidth)) throw new Error('Airport name is clipped');
            const forecast = page.getByRole('region', { name: 'Airport daily forecast', exact: true });
            await expect(forecast.getByRole('row').last()).toHaveText('2026-12-046800—');
            await expect(forecast.getByRole('columnheader')).toHaveCount(5);
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
      ]);
    }, isolatedRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); browser fixtures removed`);
} else if (appId === 'foreflight-dashboard') {
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      const fixture = standardForeFlightCsv(run.id);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await runDeclaredScreens(['upload', 'dashboard', 'flight-detail', 'explanation', 'search', 'reset'], [
        {
          id: 'upload', dataMode: 'isolated-browser',
          visit: async () => {
            await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
            await page.locator('#file-input').setInputFiles({ name: fixture.filename,
              mimeType: 'text/csv', buffer: Buffer.from(fixture.content) });
          },
          verify: async () => {
            await page.getByText(`Selected: ${fixture.filename}`).waitFor();
            await expect(page.getByRole('button', { name: 'Process Logbook' })).toBeEnabled();
          },
        },
        {
          id: 'dashboard', dataMode: 'stateless',
          visit: async () => {
            const response = page.waitForResponse(result => result.url().includes('/api/process-logbook'));
            await page.getByRole('button', { name: 'Process Logbook' }).click();
            const processed = await response;
            if (!processed.ok()) throw new Error(`Stateless logbook upload returned HTTP ${processed.status()}`);
            const body = await processed.json();
            if (body.logbook_filename !== fixture.filename || body.entries?.[0]?.pic_time !== 0.2
              || body.entries?.[0]?.solo_time !== 0.2 || body.error_count !== 0) {
              throw new Error(`Tagged logbook response failed validation: ${JSON.stringify(body)}`);
            }
          },
          verify: async () => {
            await page.getByRole('heading', { name: 'Logbook Dashboard' }).waitFor();
            await page.getByText('All Time Totals').waitFor();
            // Toast timers pause on hover. Move away and let the upload notice
            // finish before using the header control underneath it.
            await page.mouse.move(1, browserContextOptions.viewport.height - 1);
            await page.getByRole('status').filter({ hasText: 'Successfully processed' })
              .waitFor({ state: 'hidden' });
            if (await page.getByText('Data Validation Errors').count()) {
              throw new Error('Correct Solo/PIC overlap was flagged as an error');
            }
          },
        },
        {
          id: 'flight-detail', dataMode: 'isolated-browser',
          visit: () => page.getByRole('button', { name: 'Expand flight details' }).first().click(),
          verify: async () => {
            await page.getByText('Solo Time:').waitFor();
            await page.getByText(run.id).waitFor();
          },
        },
        explanationScreen(page, run, explanationApi(), 'expandedFlights'),
        {
          id: 'search', dataMode: 'isolated-browser',
          visit: () => page.getByPlaceholder('Search flights...').fill('NO_MATCH_E2E'),
          verify: async () => {
            await page.getByText('No flights found matching your criteria.').waitFor();
            await page.getByPlaceholder('Search flights...').fill('N125CM');
            await page.getByRole('button', { name: 'Collapse flight details' }).first().waitFor();
          },
        },
        {
          id: 'reset', dataMode: 'isolated-browser',
          visit: () => page.getByRole('button', { name: 'Upload New Logbook' }).click(),
          verify: async () => {
            await page.getByRole('heading', { name: 'ForeFlight Logbook Dashboard' }).waitFor();
            if (await page.getByText(fixture.filename).count()) throw new Error('Logbook remained after reset');
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
      ]);
      await context.close();
    });
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); stateless upload and browser data cleared`);
} else if (appId === 'g1000-simulator') {
  if (!isolatedHost || !process.env.AVIATION_E2E_RUN_ID) {
    throw new Error('G1000 settings E2E requires an isolated signed runtime');
  }
  const existingRunId = parseE2ERunId(process.env.AVIATION_E2E_RUN_ID);
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const context = await browser.newContext(browserContextOptions);
      run.onCleanup(() => context.close());
      const api = { appId, baseUrl, fetch: async (...args) => {
        const response = await fetch(...args);
        if (response.ok && args[1]?.method === 'GET' && String(args[0]).includes('/__e2e/runs/')) {
          console.log(JSON.stringify({ schema: 'aviation/e2e-residual@1', app: appId, ...await response.clone().json() }));
        }
        return response;
      } };
      await seedRemoteFixture(run, api, 'settings', run.tag({ purpose: 'settings-browser' }));
      const catalogResponse = await fetch(new URL('/api/settings', baseUrl), { headers: run.headersFor(appId) });
      if (!catalogResponse.ok) throw new Error('Settings catalog could not be read');
      const catalog = (await catalogResponse.json()).services;
      if (!Array.isArray(catalog) || !catalog.some(service => service.id === 'rcc')) {
        throw new Error('Shared explanation provider is missing from the settings catalog');
      }
      const serviceCount = catalog.length;
      const state = async () => {
        const response = await fetch(new URL('/__e2e/status', baseUrl), { headers: run.headersFor(appId) });
        if (!response.ok) throw new Error(`Settings ownership check failed: HTTP ${response.status}`);
        const value = await response.json();
        assertTestDataForRun(value, run.id);
        for (const entry of value.entries) assertTestDataForRun(entry, run.id);
        if (value.run_records !== 1) throw new Error('Missing persisted settings run record');
        return value;
      };
      const page = await context.newPage();
      const errors = [];
      const origin = new URL(baseUrl).origin;
      const prepare = async target => {
        target.setDefaultTimeout(15000);
        await installIsolatedPageAssets(target);
        await target.route(`${origin}/**`, route => route.continue({
          headers: { ...route.request().headers(), ...run.headersFor(appId) },
        }));
        target.on('pageerror', error => errors.push(error.message));
        target.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        target.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
        target.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
      };
      await prepare(page);
      const sample = `synthetic-settings-${run.id}`;
      let freshPage;
      await runDeclaredScreens(['dashboard', 'explanation', 'settings', 'settings-reload', 'settings-delete'], [
        {
          id: 'dashboard', dataMode: 'isolated-browser',
          visit: async () => {
            await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
            await page.getByRole('button', { name: 'Add Test Alert' }).click();
          },
          verify: async () => {
            await page.getByText('This is a test alert').waitFor();
            await page.getByRole('button', { name: 'Acknowledge' }).click();
            await page.waitForFunction(() => [...document.querySelectorAll('div[style]')].some(element =>
              element.style.opacity === '0.5' && element.textContent?.includes('This is a test alert')),
            null, { timeout: 5000 });
          },
        },
        explanationScreen(page, run, api, 'This is a test alert'),
        {
          id: 'settings', dataMode: 'isolated-keystore',
          visit: async () => {
            await page.goto(new URL('/settings', baseUrl).toString(), { waitUntil: 'domcontentloaded' });
            await page.getByText(`0 of ${serviceCount} services configured — ${serviceCount} need setup`, { exact: true }).waitFor();
            await page.getByText('Decision explanations', { exact: true }).waitFor();
            await page.getByText('OpenWeatherMap', { exact: true }).click();
            await page.getByPlaceholder('Enter API Key', { exact: true }).fill(sample);
            await page.getByRole('button', { name: 'Save', exact: true }).first().click();
          },
          verify: async () => {
            await page.getByText('Saved successfully.', { exact: true }).waitFor();
            const persisted = await state();
            if (persisted.records !== 1 || persisted.count !== 2
              || JSON.stringify(persisted).includes(sample)) throw new Error('Settings write was not persisted and redacted');
          },
        },
        {
          id: 'settings-reload', dataMode: 'isolated-keystore',
          visit: async () => {
            const fresh = await browser.newContext(browserContextOptions);
            run.onCleanup(() => fresh.close());
            freshPage = await fresh.newPage();
            await prepare(freshPage);
            await freshPage.goto(new URL('/settings', baseUrl).toString(), { waitUntil: 'domcontentloaded' });
            await freshPage.getByRole('button', { name: 'Refresh', exact: true }).waitFor();
            await freshPage.getByText('OpenWeatherMap', { exact: true }).click();
          },
          verify: async () => {
            await freshPage.getByText('Configured ✓', { exact: true }).waitFor();
            await freshPage.getByText(`1 of ${serviceCount} services configured — ${serviceCount - 1} need setup`, { exact: true }).waitFor();
            if ((await state()).records !== 1) throw new Error('Settings did not survive a fresh browser context');
          },
        },
        {
          id: 'settings-delete', dataMode: 'isolated-keystore',
          visit: async () => {
            const deleted = await fetch(new URL('/api/settings/secrets/openweather/api_key', baseUrl), {
              method: 'DELETE', headers: run.headersFor(appId),
            });
            if (!deleted.ok || (await deleted.json()).deleted !== true) throw new Error('Settings field was not deleted');
            await freshPage.reload({ waitUntil: 'domcontentloaded' });
            await freshPage.getByRole('button', { name: 'Refresh', exact: true }).waitFor();
            await freshPage.getByText('OpenWeatherMap', { exact: true }).click();
          },
          verify: async () => {
            await freshPage.getByText(`0 of ${serviceCount} services configured — ${serviceCount} need setup`, { exact: true }).waitFor();
            const emptyField = freshPage.getByPlaceholder('Enter API Key', { exact: true });
            await emptyField.waitFor();
            if (!(await emptyField.isEnabled()) || await freshPage.getByText('Configured ✓', { exact: true }).count()) {
              throw new Error('Deleted settings are still configured or unavailable in the fresh browser');
            }
            if ((await state()).records !== 0) throw new Error('Deleted settings remain');
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
            if (await freshPage.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error('Settings overflow the viewport');
          },
          afterVerify: () => { latestPage = page; },
        },
      ]);
    }, existingRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); encrypted fixtures and run record removed`);
} else if (appId === 'flight-tracker') {
  if (!isolatedHost || !process.env.AVIATION_E2E_RUN_ID) {
    throw new Error('Flight Tracker E2E requires an isolated signed service instance');
  }
  const existingRunId = parseE2ERunId(process.env.AVIATION_E2E_RUN_ID);
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const context = await browser.newContext(browserContextOptions);
      run.onCleanup(() => context.close());
      const api = { appId, baseUrl, fetch: async (...args) => {
        const response = await fetch(...args);
        if (response.ok && args[1]?.method === 'GET' && String(args[0]).includes('/__e2e/runs/')) {
          console.log(JSON.stringify({ schema: 'aviation/e2e-residual@1', app: appId, ...await response.clone().json() }));
        }
        return response;
      } };
      await seedRemoteFixture(run, api, 'flight', run.tag({ ...standardE2EMocks(run.id).tracker.flights[0],
        // Keep the synthetic feed point inside the initial world viewport at both widths.
        latitude: 20, longitude: 0 }));
      const tracked = async () => {
        const response = await fetch(new URL('/api/tracked', baseUrl), { headers: run.headersFor(appId) });
        if (!response.ok) throw new Error(`Tracking API failed: ${response.status}`);
        return response.json();
      };
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      await installIsolatedPageAssets(page);
      const origin = new URL(baseUrl).origin;
      await page.route(`${origin}/**`, route => route.continue({
        headers: { ...route.request().headers(), ...run.headersFor(appId) },
      }));
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
      await runDeclaredScreens(['dashboard', 'track', 'explanation', 'remove'], [
        {
          id: 'dashboard', dataMode: 'tagged-memory',
          visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await page.getByText('Live flights: 1').waitFor();
            await page.locator('.aircraft-icon').first().waitFor();
            await page.getByText('No flights tracked yet.').waitFor();
          },
        },
        {
          id: 'track', dataMode: 'tagged-memory',
          visit: () => page.locator('.aircraft-icon').first().click(),
          verify: async () => {
            await page.locator('#tracked-body').getByText('E2E123').waitFor();
            await page.getByText('1 flights tracked').waitFor();
            const state = await tracked();
            if (state.total !== 1 || state.tracked[0].test_run_id !== run.id
              || !state.tracked[0].history.length || state.tracked[0].history.some(row => row.test_run_id !== run.id || row.is_test_data !== true)) {
              throw new Error('Real service tracking state or tags did not persist');
            }
            const freshContext = await browser.newContext(browserContextOptions);
            run.onCleanup(() => freshContext.close());
            const freshPage = await freshContext.newPage();
            freshPage.setDefaultTimeout(15000);
            freshPage.on('pageerror', error => errors.push(error.message));
            freshPage.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
            freshPage.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
            freshPage.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
            await installIsolatedPageAssets(freshPage);
            await freshPage.route(`${origin}/**`, route => route.continue({
              headers: { ...route.request().headers(), ...run.headersFor(appId) },
            }));
            await freshPage.goto(baseUrl, { waitUntil: 'domcontentloaded' });
            await freshPage.locator('#tracked-body').getByText('E2E123').waitFor();
            latestPage = page;
          },
        },
        explanationScreen(page, run, explanationApi(), 'E2E123'),
        {
          id: 'remove', dataMode: 'tagged-memory',
          visit: () => page.locator('#tracked-body').getByRole('button', { name: 'Remove' }).click(),
          verify: async () => {
            await page.getByText('0 flights tracked').waitFor();
            await page.getByText('No flights tracked yet.').waitFor();
            if ((await tracked()).total !== 0) throw new Error('Real service track remains after deletion');
          },
        },
      ]);
      const invalid = await page.evaluate(() => ({ overflow: document.documentElement.scrollWidth > innerWidth + 1,
        invalidNumber: /\b(?:NaN|Infinity)\b/.test(document.body.innerText) }));
      if (invalid.overflow || invalid.invalidNumber) throw new Error(`Invalid rendered tracker: ${JSON.stringify(invalid)}`);
      if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
    }, existingRunId);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); real tracked state and SDK fixtures removed`);
} else if (appId === 'aviation-chat') {
  await withApplicationRun(secret, async run => {
    const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true,
      ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
    try {
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
      page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
    let root, health, invalid, mock, denied;
    await runDeclaredScreens(['root', 'health', 'chat-invalid', 'chat-mock', 'chat-auth', 'explanation'], [
      {
        id: 'root', dataMode: 'stateless',
        visit: async () => { root = await fetch(baseUrl); },
        verify: async () => {
          if (!root.ok || !(await root.text()).includes('does not have a standalone chat interface')) {
            throw new Error('Chat API landing page failed');
          }
        },
      },
      {
        id: 'health', dataMode: 'stateless',
        visit: async () => { health = await fetch(new URL('/health', baseUrl)); },
        verify: async () => {
          const body = await health.json();
          if (!health.ok || body.status !== 'ok' || body.service !== 'aviation-chat') {
            throw new Error('Chat health contract failed');
          }
        },
      },
      {
        id: 'chat-invalid', dataMode: 'stateless',
        visit: async () => { invalid = await fetch(new URL('/chat', baseUrl), { method: 'POST',
          headers: { ...run.headersFor(appId), 'content-type': 'application/json' }, body: '{}' }); },
        verify: async () => { if (invalid.status !== 400) throw new Error('Invalid chat body was accepted'); },
      },
      {
        id: 'chat-mock', dataMode: 'sdk-mock',
        visit: async () => { mock = await fetch(new URL('/chat', baseUrl), { method: 'POST',
          headers: { ...run.headersFor(appId), 'content-type': 'application/json' },
          body: JSON.stringify({ userId: run.id, appId: 'flight-planner', message: 'Synthetic E2E request' }) }); },
        verify: async () => {
          const body = await mock.json();
          if (!mock.ok || body.is_test_data !== true || body.test_run_id !== run.id
            || body.model !== 'e2e-mock' || !body.content.includes('flight-planner')) {
            throw new Error(`Chat mock contract failed: ${JSON.stringify(body)}`);
          }
        },
      },
      {
        id: 'chat-auth', dataMode: 'stateless',
        visit: async () => { denied = await fetch(new URL('/chat', baseUrl), { method: 'POST',
          headers: { 'x-aviation-test-run': run.id, 'content-type': 'application/json' }, body: '{}' }); },
        verify: async () => { if (denied.status !== 403) throw new Error('Partial test credentials were accepted'); },
      },
      explanationScreen(page, run, explanationApi(), '"gatewayConfigured": false',
        () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' })),
    ]);
      await exerciseE2EFeedback(page, appId, run.id);
      if (errors.length) throw new Error(`Chat browser errors: ${errors.join('; ')}`);
      await context.close();
    } finally { await browser.close(); }
  });
  console.log(`remote E2E passed: ${appId} (${baseUrl}); no persistent fixture created`);
} else if (appId === 'weather-briefing') {
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installIsolatedPageAssets(page);
      run.onCleanup(async () => {
        await page.evaluate(() => localStorage.removeItem('weather-briefing.customStations'));
        if (await page.evaluate(() => localStorage.getItem('weather-briefing.customStations'))) {
          throw new Error('Weather custom stations remain after E2E cleanup');
        }
        await context.close();
      });
      const mocks = standardE2EMocks(run.id);
      const baseStation = mocks.weatherStations.stations[0];
      const airport = { ...baseStation, code: 'KOAK', name: 'Oakland International', metar: mocks.weather.metar, taf: mocks.planner.tafs.KOAK,
        metar_reports: { ...baseStation.metar_reports, reports: [{ icaoId: 'KOAK', rawOb: mocks.weather.metar, reportTime: baseStation.updatedAt }] } };
      await installE2ENetworkMocks(page, baseUrl, run, [
        { path: '/stations?region=us', response: mocks.weatherStations },
        { path: '/station?code=KOAK', response: run.tag({ station: airport }) },
        { path: '/briefing?station=KOAK', response: mocks.weather,
          textBody: `WEATHER BRIEFING: KOAK\nMETAR observation: ${mocks.weather.metar}\nTAF forecast: ${mocks.weather.taf}\nSynthetic E2E ${run.id}` },
      ]);
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await runDeclaredScreens(['map-stations', 'custom-station', 'briefing', 'forecast', 'explanation'], [
        {
          id: 'map-stations', dataMode: 'sdk-mock',
          visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
          verify: async () => {
            await page.getByRole('heading', { name: /Global Weather Map/ }).waitFor();
            await page.locator('#station-list .station-card').first().waitFor();
            await page.locator('#station-list').getByRole('heading', { name: 'KSFO', exact: true }).waitFor();
          },
        },
        {
          id: 'custom-station', dataMode: 'isolated-browser',
          visit: async () => {
            await page.locator('#station-input').fill('KOAK');
            await page.locator('#station-input').blur();
          },
          verify: async () => {
            const options = await page.locator('#station option').evaluateAll(elements =>
              elements.map(element => element.value));
            if (!options.includes('KOAK')) throw new Error('Custom airport was not added');
            const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('weather-briefing.customStations')));
            if (!saved.includes('KOAK')) throw new Error('Custom airport was not saved in the test browser');
          },
        },
        {
          id: 'briefing', dataMode: 'sdk-mock',
          visit: () => page.getByRole('button', { name: 'Get Briefing' }).click(),
          verify: async () => {
            await page.locator('#briefing-output').getByText(`Synthetic E2E ${run.id}`).waitFor();
          },
        },
        {
          id: 'forecast', dataMode: 'sdk-mock',
          visit: async () => { await page.locator('#station-list details').filter({ hasText: 'TAF forecast' }).first().locator('summary').click(); },
          verify: async () => {
            await page.locator('#briefing-output').getByText('TAF forecast:', { exact: false }).waitFor();
            await page.locator('#station-list pre').filter({ hasText: 'TAF KSFO' }).waitFor();
            await exerciseAviationDataPanel(page, run.id, 'KOAK');
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
        explanationScreen(page, run, explanationApi(), 'KOAK'),
      ]);
    });
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); browser fixtures removed`);
} else if (appId === 'meta-app') {
  const manifest = JSON.parse(readFileSync(new URL('./apps.json', import.meta.url), 'utf8'));
  const expected = manifest.apps.filter(app => app.launcher_visible !== false)
    .map(app => `https://${app.hostname || app.name}.${manifest.domain}/`);
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
    const context = await browser.newContext(browserContextOptions);
    const page = await context.newPage();
      await installIsolatedPageAssets(page);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
    page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
    await runDeclaredScreens(['launcher', 'explanation', 'settings'], [
      {
        id: 'launcher', dataMode: 'stateless',
        visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
        verify: async () => {
          await page.getByRole('heading', { name: /Aviation Suite/ }).first().waitFor();
          const catalogResponse = await context.request.get(new URL('/api/v1/services', baseUrl).href);
          if (!catalogResponse.ok()) throw new Error('Meta App API discovery is unavailable');
          const catalog = await catalogResponse.json();
          assertGatewayCatalog(catalog);
          const openapiResponse = await context.request.get(new URL('/api/v1/openapi.json', baseUrl).href);
          if (!openapiResponse.ok() || (await openapiResponse.json()).openapi !== '3.1.0') throw new Error('Meta App OpenAPI is unavailable');
          const mcpResponse = await context.request.post(new URL('/mcp', baseUrl).href, {
            headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
            data: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
          });
          const mcpText = await mcpResponse.text();
          const mcpJson = JSON.parse(mcpText.startsWith('event:') || mcpText.startsWith('data:')
            ? mcpText.split('\n').find(line => line.startsWith('data:')).slice(5).trim() : mcpText);
          if (!mcpResponse.ok()) throw new Error('Meta App MCP discovery is unavailable');
          assertGatewayTools(mcpJson.result?.tools);
          const missingApi = await context.request.get(new URL('/api/v2/services', baseUrl).href);
          if (missingApi.status() !== 404 || !(missingApi.headers()['content-type'] || '').includes('application/json')) throw new Error('Unknown Meta App API must return a JSON 404');
          const links = await page.locator('.launcher-card-cta[href]').evaluateAll(elements =>
            elements.map(element => element.getAttribute('href')));
          const missing = expected.filter(url => !links.includes(url));
          if (missing.length || links.length !== expected.length) {
            throw new Error(`Launcher inventory mismatch: missing=${missing} count=${links.length}/${expected.length}`);
          }
          console.log(JSON.stringify(await exerciseMetaChatLocal(page, `Isolated local draft ${run.id}`)));
        },
      },
      explanationScreen(page, run, explanationApi(), '"selectedPane": "launcher"'),
      {
        id: 'settings', dataMode: 'stateless',
        visit: () => page.locator('.launcher-card').filter({ hasText: 'Open Settings' }).click(),
        verify: async () => {
          await page.getByRole('heading', { level: 1, name: 'Aviation Suite Settings' }).waitFor();
          await page.getByRole('heading', { name: 'Service Registry' }).waitFor();
          await page.getByText('Decision explanations', { exact: true }).waitFor();
          if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) {
            throw new Error('Launcher service registry overflows the viewport');
          }
          const rows = await page.locator('.settings-registry-table tbody tr').count();
          if (rows === 0 || await page.getByRole('button', { name: 'Refresh', exact: true }).count()) {
            throw new Error('Launcher settings must show the shared service catalog and per-app links');
          }
          await exerciseE2EExplanation(page, run, explanationApi(), '"selectedPane": "settings"');
          if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
        },
        afterVerify: async () => {
          await page.getByRole('button', { name: 'Back to Launcher' }).click();
          await page.locator('.launcher-grid').waitFor();
        },
      },
    ]);
    await context.close();
    });
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); isolated browser closed`);
} else if (appId === 'preflight-check') {
  if (!isolatedHost || !process.env.AVIATION_E2E_RUN_ID) throw new Error('Preflight E2E requires an isolated signed runtime');
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    await withApplicationRun(secret, async run => {
      const api = { appId, baseUrl, fetch: async (...args) => {
        const response = await fetch(...args);
        if (response.ok && args[1]?.method === 'GET' && String(args[0]).includes('/__e2e/runs/')) {
          console.log(JSON.stringify({ schema: 'aviation/e2e-residual@1', app: appId, ...await response.clone().json() }));
        }
        return response;
      } };
      const context = await browser.newContext(browserContextOptions);
      const page = await context.newPage();
      await installE2EApiHeaders(page, baseUrl, appId, run);
      await installIsolatedPageAssets(page);
      run.onCleanup(async () => {
        await page.evaluate(() => {
          localStorage.removeItem('aviation-preflight-profile-v1');
          localStorage.removeItem('aviation-preflight-risk-v1');
        });
        const remaining = await page.evaluate(() =>
          ['aviation-preflight-profile-v1', 'aviation-preflight-risk-v1'].filter(key => localStorage.getItem(key)));
        if (remaining.length) throw new Error(`Preflight data remains: ${remaining}`);
        console.log(`Preflight browser storage residuals for ${run.id}: 0`);
        await context.close();
      });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
      page.on('requestfailed', request => errors.push(`${request.failure()?.errorText} ${request.url()}`));
      page.on('response', response => { if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`); });
      await runDeclaredScreens(['aircraft-profile', 'profile-reload', 'loading', 'explanation', 'risk', 'references', 'clear-profile'], [
        {
          id: 'aircraft-profile', dataMode: 'isolated-browser',
          visit: async () => {
            await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
            await page.locator('#registration').fill('N123ET');
            await page.locator('#emptyWeight').fill('1500');
            await page.locator('#emptyArm').fill('39');
            await page.locator('#maxGross').fill('2300');
            await page.locator('#fuelArm').fill('48');
            await page.locator('.station-name').first().fill('Front seats');
            await page.locator('.station-arm').first().fill('37');
            await page.locator('.envelope-row').first().locator('.envelope-weight').fill('1500');
            await page.locator('.envelope-row').first().locator('.forward').fill('35');
            await page.locator('.envelope-row').first().locator('.aft').fill('47');
            await page.locator('.envelope-row').nth(1).locator('.envelope-weight').fill('2300');
            await page.locator('.envelope-row').nth(1).locator('.forward').fill('41');
            await page.locator('.envelope-row').nth(1).locator('.aft').fill('47');
            await page.getByRole('button', { name: 'Save aircraft profile' }).click();
          },
          verify: async () => {
            await page.getByText('Aircraft profile saved in this browser.').waitFor();
            const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('aviation-preflight-profile-v1')));
            if (saved.registration !== 'N123ET') throw new Error('Profile was not saved');
          },
        },
        {
          id: 'profile-reload', dataMode: 'isolated-browser',
          visit: () => page.reload({ waitUntil: 'domcontentloaded' }),
          verify: async () => {
            if (await page.locator('#registration').inputValue() !== 'N123ET'
              || await page.locator('#emptyWeight').inputValue() !== '1500'
              || await page.locator('.station-name').first().inputValue() !== 'Front seats'
              || await page.locator('.station-arm').first().inputValue() !== '37'
              || await page.locator('.envelope-row').count() !== 2) throw new Error('Preflight profile did not survive reload');
          },
        },
        {
          id: 'loading', dataMode: 'isolated-browser',
          visit: async () => {
            await page.locator('.station-weight').first().fill('170');
            await page.locator('#fuelGallons').fill('40');
            await page.locator('#fuelBurnGallons').fill('20');
            await page.getByRole('button', { name: 'Calculate takeoff and landing' }).click();
          },
          verify: async () => {
            const result = await page.locator('#results').innerText();
            if (!(await page.locator('#loads').innerText()).includes('Front seats: 170 lb')) {
              throw new Error('Loading summary differs from the entered station weight');
            }
            if (!result.includes('1910.00') || !result.includes('1790.00')
              || !result.includes('Within entered limits')) throw new Error(`Bad loading result: ${result}`);
          },
        },
        explanationScreen(page, run, api, '1910'),
        {
          id: 'risk', dataMode: 'isolated-browser',
          visit: async () => {
            await page.locator('.risk').first().check();
            await page.locator('#riskNotes').fill(`Synthetic review ${run.id}`);
          },
          verify: async () => {
            await page.getByText('1 of 4 review areas checked.').waitFor();
            const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('aviation-preflight-risk-v1')));
            if (stored.notes !== `Synthetic review ${run.id}` || stored.pilot !== true) {
              throw new Error('Risk review did not retain the run fixture');
            }
            await page.reload({ waitUntil: 'domcontentloaded' });
            if (!await page.locator('.risk').first().isChecked()
              || await page.locator('#riskNotes').inputValue() !== `Synthetic review ${run.id}`) {
              throw new Error('Risk review did not survive reload');
            }
          },
        },
        {
          id: 'references', dataMode: 'stateless',
          visit: async () => page.getByRole('heading', { name: 'References', exact: true }).scrollIntoViewIfNeeded(),
          verify: async () => {
            await page.getByRole('link', { name: 'FAA Weight & Balance Handbook' }).waitFor();
            const riskBefore = await page.locator('.risk:checked').count();
            await exerciseAviationDataPanel(page, run.id);
            if (await page.locator('.risk:checked').count() !== riskBefore) throw new Error('Data loading changed preflight decisions');
            if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
          },
        },
        {
          id: 'clear-profile', dataMode: 'isolated-browser',
          visit: async () => {
            await Promise.all([page.waitForEvent('domcontentloaded'),
              page.getByRole('button', { name: 'Clear profile', exact: true }).click()]);
          },
          verify: async () => {
            await page.waitForFunction(() => !localStorage.getItem('aviation-preflight-profile-v1')
              && document.getElementById('registration').value === '');
            if (await page.locator('#emptyWeight').inputValue() !== ''
              || await page.locator('.station-name').count() !== 1
              || await page.locator('#riskNotes').inputValue() !== `Synthetic review ${run.id}`
              || !await page.locator('.risk').first().isChecked()) throw new Error('Clear Profile changed the wrong persisted state');
          },
        },
      ]);
    }, process.env.AVIATION_E2E_RUN_ID ? parseE2ERunId(process.env.AVIATION_E2E_RUN_ID) : undefined);
  } finally { await browser.close(); }
  console.log(`remote E2E passed: ${appId} (${baseUrl}); browser fixtures removed`);
} else await withApplicationRun(secret, async run => {
  const api = { appId, baseUrl, fetch };
  const seeded = await seedRemoteFixture(run, api, 'accident', standardE2EFixtures(run.id).accident);
  if (!seeded || typeof seeded !== 'object' || !('id' in seeded)) throw new Error('Seed did not return an event ID');
  const browser = traceE2EBrowser(await launchOwnedBrowser(chromium, { headless: true, ...(executable ? { executablePath: executable } : {}) }), appId, process.env.AVIATION_E2E_TRACE_DIR);
  try {
    const page = await browser.newPage(browserContextOptions);
    await installIsolatedPageAssets(page);
    await installE2EApiHeaders(page, baseUrl, appId, run);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await runDeclaredScreens(['list', 'filters', 'citations', 'detail-map', 'explanation'], [
      {
        id: 'list', dataMode: 'tagged-database',
        visit: () => page.goto(baseUrl, { waitUntil: 'domcontentloaded' }),
        verify: async () => {
          await page.getByRole('heading', { name: 'Aviation Accident Tracker' }).waitFor();
          await page.getByRole('row', { name: /N123ET/ }).waitFor();
          const records = await page.locator('tbody tr[aria-label^="View details"]').count();
          if (records !== 1) throw new Error(`Expected only the tagged fixture; found ${records} rows`);
          await page.locator('.leaflet-container').waitFor();
          if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
        },
      },
      {
        id: 'filters', dataMode: 'tagged-database',
        visit: async () => {
          await page.getByLabel('Category:').selectOption('commercial');
          await page.getByText('No events found for current filters.').waitFor();
          await page.getByLabel('Category:').selectOption('general');
          await page.getByLabel('Region:').selectOption('CA');
          await page.getByPlaceholder('registration/operator/summary').fill('N123ET');
        },
        verify: async () => {
          await page.getByRole('row', { name: /N123ET/ }).waitFor();
          const count = await page.locator('tbody tr[aria-label^="View details"]').count();
          if (count !== 1) throw new Error(`Filtered fixture count is ${count}`);
        },
      },
      {
        id: 'citations', dataMode: 'tagged-database',
        visit: () => page.getByRole('button', { name: 'Show citations for N123ET' }).click(),
        verify: async () => {
          await page.getByText('Known citations').waitFor();
          const link = page.locator('tbody a[href^="https://example.invalid/e2e/"]');
          await link.first().waitFor();
          if (!(await link.first().getAttribute('href')).includes(run.id)) {
            throw new Error('Citation belongs to a different test run');
          }
        },
      },
      {
        id: 'detail-map', dataMode: 'tagged-database',
        visit: () => page.getByRole('row', { name: /View details for N123ET/ }).click(),
        verify: async () => {
          const detail = page.getByRole('dialog');
          await detail.getByText('Synthetic E2E event').waitFor();
          await detail.getByText('@ 37.721, -122.221').waitFor();
          await detail.getByRole('button', { name: 'Close' }).click();
          await page.locator('.leaflet-marker-icon').first().waitFor();
          if (errors.length) throw new Error(`Browser errors: ${errors.join('; ')}`);
        },
      },
      { ...explanationScreen(page, run, explanationApi(), 'N123ET', async () => {
          await page.getByRole('row', { name: /View details for N123ET/ }).click();
          await page.getByRole('dialog').getByText('Synthetic E2E event').waitFor();
        }, { name: 'Explain selected event', explanationAvailable: false }), afterVerify: () => page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click() },
    ]);
    await page.close();
  } finally {
    await browser.close();
  }
});
if (appId === 'aviation-accident-tracker')
  console.log(`remote E2E passed: ${appId} (${baseUrl}); tagged fixture removed`);
