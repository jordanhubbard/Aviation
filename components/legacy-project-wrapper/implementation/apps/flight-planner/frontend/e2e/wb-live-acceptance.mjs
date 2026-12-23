/** Actual built standalone UI, synthetic read-only catalog. No normal records/providers. */
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { join, resolve, extname, sep } from 'node:path'
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { launchOwnedBrowser } from '../../../../deploy/browser-runner.mjs'
import { liveFixture, liveRecords } from '../src/components/__fixtures__/liveLoading.ts'
const require = createRequire(import.meta.url)
const { chromium, expect } = require('@playwright/test')
const schemas = JSON.parse(
  await readFile(
    new URL(
      '../../../../packages/shared-sdk/conformance/weight-balance-records.json',
      import.meta.url,
    ),
  ),
)
const dist = resolve(process.env.WB_LIVE_DIST || 'dist-weight-balance')
const out = process.env.WB_LIVE_RESULTS
if (!out) throw new Error('WB_LIVE_RESULTS must name an explicit synthetic result folder')
await mkdir(out, { recursive: true })
const api = '/api/aircraft-library/weight-balance'
const records = structuredClone(liveRecords)
const tandem = structuredClone(liveFixture.tail)
tandem.id = 'wb_' + 'e'.repeat(32)
tandem.data.registration = 'TEST-02'
tandem.data.name = 'Synthetic tandem'
tandem.data.configuration_id = 'wb_' + 'f'.repeat(32)
tandem.data.current_empty_record_id = 'wb_' + '1'.repeat(32)
const tc = structuredClone(liveFixture.configuration)
tc.id = tandem.data.configuration_id
tc.data.name = 'Synthetic 8KCAB tandem fixture'
tc.data.stations[0].arm_in = null
const te = structuredClone(liveFixture.empty)
te.id = tandem.data.current_empty_record_id
te.data.tail_id = tandem.id
te.data.configuration_id = tc.id
records.push(tandem, tc, te)
const requests = [],
  errors = [],
  lifecycle = []
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname.startsWith(api)) {
      requests.push({
        method: req.method,
        path: url.pathname,
        query: url.search,
        authorized: req.headers.authorization === 'Bearer synthetic-live-browser-key',
      })
      assert.equal(req.method, 'GET', 'Live loading must not write records')
      assert.equal(req.headers.authorization, 'Bearer synthetic-live-browser-key')
      let value
      if (url.pathname.endsWith('/schemas'))
        value = { schema_version: 'aviation/wb-records@1', schemas: schemas.schemas }
      else if (url.pathname.endsWith('/records'))
        value = {
          items: url.searchParams.get('kind') === 'tail' ? [records[0], tandem] : [],
          next_offset: null,
          catalog_revision: 1,
        }
      else value = records.find((r) => url.pathname.endsWith('/' + r.id))
      assert.ok(value, 'Unexpected API operation ' + req.url)
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
      res.end(JSON.stringify(value))
      return
    }
    const path =
      url.pathname === '/' || url.pathname === '/weight-balance'
        ? join(dist, 'weight-balance.html')
        : resolve(dist, '.' + decodeURIComponent(url.pathname))
    assert.ok(path.startsWith(dist + sep))
    const body = await readFile(path)
    res.writeHead(200, {
      'content-type':
        {
          '.html': 'text/html',
          '.js': 'text/javascript',
          '.css': 'text/css',
          '.ico': 'image/x-icon',
        }[extname(path)] || 'application/octet-stream',
      'cache-control': 'no-store',
    })
    res.end(body)
  } catch (e) {
    errors.push(String(e))
    res.writeHead(500)
    res.end('Synthetic fixture refusal')
  }
})
server.listen(0, '127.0.0.1')
await once(server, 'listening')
const origin = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await launchOwnedBrowser(
    chromium,
    { headless: true },
    { report: (e) => lifecycle.push(e) },
  )
  for (const [name, width, height] of [
    ['desktop', 1440, 1100],
    ['mobile', 390, 844],
    ['narrow', 320, 800],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
    })
    const page = await context.newPage()
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('requestfailed', (r) => errors.push('Failed request ' + r.url()))
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url())
    })
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      // Isolate the unchanged hosted feedback script, matching wb-catalog-acceptance.
      if (
        url.href === 'https://meta-app.jordanhubbard.net/feedback-widget.js' &&
        route.request().resourceType() === 'script'
      )
        return route.fulfill({
          status: 200,
          contentType: 'text/javascript',
          body: '/* isolated shared feedback fixture */',
        })
      if (url.origin !== origin) {
        errors.push('External request')
        return route.abort()
      }
      return route.continue()
    })
    const beforeRequests = requests.length
    await page.goto(origin + '/weight-balance')
    assert.equal(requests.filter((r) => r.path.startsWith(api)).length, beforeRequests)
    await page.getByLabel('Library access key').fill('synthetic-live-browser-key')
    await page.getByRole('button', { name: 'Connect', exact: true }).click()
    await page.getByLabel('Aircraft from your library').selectOption(liveFixture.tail.id)
    await page.getByLabel('Pilot', { exact: true }).fill('180')
    await page.getByLabel('Front seats · seat 2', { exact: true }).fill('150')
    await page.getByLabel('Baggage', { exact: true }).fill('20')
    await page.getByLabel('Main fuel', { exact: true }).fill('20')
    await expect(page.getByText('WITHIN MODELED W&B LIMITS', { exact: true })).toBeVisible()
    await expect(page.getByRole('img', { name: 'Takeoff CG envelope', exact: true })).toBeVisible()
    await page.locator('.wb-live').getByLabel('Fuel input', { exact: true }).selectOption('lb')
    await expect(page.getByLabel('Main fuel', { exact: true })).toHaveValue('120')
    await page.locator('.wb-live').getByLabel('Fuel input', { exact: true }).selectOption('gal')
    await expect(page.getByLabel('Main fuel', { exact: true })).toHaveValue('20')
    await page.getByRole('button', { name: 'Pilot: 180 pounds. Edit load', exact: true }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Pilot', { exact: true })).toBeFocused()
    await page.getByLabel('Baggage', { exact: true }).fill('120')
    await expect(page.getByText('ADJUST LOADING', { exact: true })).toBeVisible()
    await page.getByLabel('Baggage', { exact: true }).fill('20')
    const check = async () => {
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
        false,
        'Document overflow ' + name,
      )
      assert.ok(!/\b(?:NaN|Infinity)\b/.test(await page.locator('main').innerText()))
      assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0)
    }
    await check()
    await page.screenshot({ path: join(out, name + '-side-by-side.png'), fullPage: true })
    await page.getByLabel('Aircraft from your library').selectOption(tandem.id)
    await expect(page.getByRole('img', { name: 'Takeoff CG envelope', exact: true })).toHaveCount(0)
    await page.getByLabel('Pilot', { exact: true }).fill('180')
    await page.getByLabel('Front seats · seat 2', { exact: true }).fill('150')
    await page.getByLabel('Temporary arm for Pilot (in)', { exact: true }).fill('15')
    await page.getByLabel('Main fuel', { exact: true }).fill('20')
    await expect(page.getByText('WITHIN MODELED W&B LIMITS', { exact: true })).toBeVisible()
    await expect(page.getByText('Tandem cabin', { exact: true })).toBeVisible()
    await check()
    await page.screenshot({ path: join(out, name + '-tandem.png'), fullPage: true })
    await page.getByLabel('Aircraft from your library').selectOption(liveFixture.tail.id)
    await expect(page.getByLabel('Pilot', { exact: true })).toHaveValue('180')
    await expect(page.getByLabel('Baggage', { exact: true })).toHaveValue('20')
    await page.getByLabel('Pilot', { exact: true }).fill('')
    await expect(page.getByRole('img', { name: 'Takeoff CG envelope', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click()
    await expect(page.getByLabel('Pilot', { exact: true })).toHaveCount(0)
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log(
    'Desktop 1440, mobile 390 and narrow 320: loading, capacity, units, keyboard, stale-output clearing, aircraft drafts, missing arms, privacy and overflow checks passed.',
  )
} finally {
  if (browser) await browser.close()
  await new Promise((resolve) => server.close(resolve))
  await writeFile(
    join(out, 'report.json'),
    JSON.stringify({ errors, requests, lifecycle }, null, 2),
  )
}
