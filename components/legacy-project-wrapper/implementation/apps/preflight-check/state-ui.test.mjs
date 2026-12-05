import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createContext, runInContext } from 'node:vm';
import { calculateLoad } from '../../packages/shared-sdk/dist-esm/aviation/weight-balance.js';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const profileKey = 'aviation-preflight-profile-v1', riskKey = 'aviation-preflight-risk-v1';
const helperURL = new URL('./public/browser-state.mjs', import.meta.url);
const helpers = existsSync(helperURL) ? await import(helperURL) : {};

class Element {
  _value = ''; _text = ''; checked = false; children = []; dataset = {}; className = '';
  set value(value) { this._value = String(value); }
  get value() { return this._value; }
  set textContent(value) { this._text = String(value); this.html = ''; this.children = []; }
  get textContent() { return this._text; }
  attributes = new Map(); fields = new Map(); listeners = new Map();
  setAttribute(k, v) { this.attributes.set(k, v); }
  removeAttribute(k) { this.attributes.delete(k); }
  addEventListener(k, fn) { this.listeners.set(k, fn); }
  append(child) { child.parent = this; this.children.push(child); }
  replaceChildren(...children) { this.children = []; this.textContent = ''; children.forEach(x => this.append(x)); }
  remove() { this.parent.children = this.parent.children.filter(x => x !== this); }
  set innerHTML(html) {
    this.html = html; this._text = ''; this.children = []; this.fields = new Map();
    for (const [, cls] of html.matchAll(/class="([^"]+)"/g)) this.fields.set('.' + cls, new Element());
    if (html.includes('<button')) this.fields.set('button', new Element());
  }
  get innerHTML() { return this.html || ''; }
  querySelector(selector) { assert.ok(this.fields.has(selector), 'known row selector'); return this.fields.get(selector); }
}
async function app({ saved = {}, readFails = false, writeFails = false, removeFails = false, accessorFails = false,
  deferReference = false, calculator = calculateLoad } = {}) {
  const values = new Map(Object.entries(saved)), calls = { read: 0, write: 0, remove: 0, reload: 0 };
  const storage = {
    getItem(k) { calls.read++; if (readFails) throw Error('PRIVATE_READ'); return values.get(k) ?? null; },
    setItem(k, v) { calls.write++; if (writeFails) throw Error('PRIVATE_WRITE'); values.set(k, v); },
    removeItem(k) { calls.remove++; if (removeFails) throw Error('PRIVATE_REMOVE'); values.delete(k); },
  };
  const html = readFileSync(new URL('./public/index.html', import.meta.url), 'utf8');
  const ids = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map(x => [x[1], new Element()]));
  const main = new Element(), reference = new Element();
  const risk = ['pilot', 'aircraft', 'environment', 'external'].map(key => Object.assign(new Element(), { dataset: { risk: key } }));
  const document = {
    getElementById: id => ids.get(id) ?? null,
    createElement: () => new Element(),
    querySelector: name => name === 'main' ? main : name === 'aviation-performance-reference' ? reference : null,
    querySelectorAll: name => name === '.risk' ? risk : name === '.station' ? ids.get('stations').children
      : name === '.envelope-row' ? ids.get('envelope').children : assert.fail('unknown document selector'),
  };
  let releaseReference, explanation;
  const referenceReady = deferReference ? new Promise(resolve => { releaseReference = resolve; }) : Promise.resolve();
  const sandbox = { document, customElements: { whenDefined: () => referenceReady },
    window: { AviationExplain: { registerContext(fn) { explanation = fn; } } }, location: { reload() { calls.reload++; } },
    TextEncoder, exports: {}, require(name) {
      if (name === './calculations.js') return { calculateLoad: calculator };
      if (name === './browser-state.mjs') return helpers;
      if (name === '/api/explain/widget.js') return {};
      assert.fail('undeclared app import');
    } };
  Object.defineProperty(sandbox, 'localStorage', { get() { if (accessorFails) throw Error('PRIVATE_ACCESSOR'); return storage; } });
  const source = readFileSync(new URL('./public/app.js', import.meta.url), 'utf8');
  const emitted = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  runInContext(emitted, createContext(sandbox), { timeout: 1000 });
  await Promise.resolve();
  return { ids, values, calls, risk, main, reference, explain: () => explanation(),
    defineReference: async () => { releaseReference?.(); await Promise.resolve(); await Promise.resolve(); } };
}
test('preceding: failed reads do not delete or overwrite saved originals', async () => {
  const saved = { [profileKey]: 'PRIVATE_PROFILE', [riskKey]: 'PRIVATE_RISK' };
  const result = await app({ saved, readFails: true });
  assert.equal(result.calls.remove, 0); assert.equal(result.calls.write, 0);
  assert.equal(result.values.get(profileKey), saved[profileKey]);
  assert.match(result.ids.get('profileStorageStatus').textContent, /could not be loaded/i);
});
test('preceding: malformed risk flags never become checked assertions', async () => {
  const raw = JSON.stringify({ pilot: 'false', aircraft: false, environment: false, external: false, notes: '' });
  const result = await app({ saved: { [riskKey]: raw } });
  assert.equal(result.risk.some(x => x.checked), false);
  assert.equal(result.values.get(riskKey), raw); assert.equal(result.calls.write, 0);
});
test('unavailable storage accessor leaves controls initialized and reports both loads', async () => {
  const result = await app({ accessorFails: true });
  assert.equal(result.ids.get('stations').children.length, 1);
  assert.equal(result.ids.get('envelope').children.length, 2);
  assert.match(result.ids.get('profileStorageStatus').textContent, /could not be loaded/i);
  assert.match(result.ids.get('riskStorageStatus').textContent, /could not be loaded/i);
});
test('risk edits remain visible when saving fails, without an uncaught storage error', async () => {
  const result = await app({ writeFails: true });
  result.risk[0].checked = true; result.risk[0].onchange();
  assert.match(result.ids.get('riskStatus').textContent, /1 of 4/);
  assert.match(result.ids.get('riskStorageStatus').textContent, /could not be saved/i);
  assert.doesNotMatch(result.ids.get('riskStorageStatus').textContent, /PRIVATE/);
});
test('failed explicit clear does not reload or destroy the current form', async () => {
  const result = await app({ removeFails: true }); result.ids.get('registration').value = 'SYNTHETIC';
  result.ids.get('clearProfile').onclick();
  assert.equal(result.calls.reload, 0); assert.equal(result.ids.get('registration').value, 'SYNTHETIC');
  assert.match(result.ids.get('profileStorageStatus').textContent, /could not be cleared/i);
});
const legacyProfile = () => ({ registration: 'SYNTHETIC', emptyWeight: 1500, emptyArm: 39,
  maxGross: 2300, fuelArm: 48, fuelDensity: 6, stations: [{ name: 'Seat', arm: 37 }],
  envelope: [{ weight: 1500, forward: 35, aft: 47 }, { weight: 2300, forward: 41, aft: 47 }] });
test('valid legacy state restores without writes, then only explicit profile save/clear mutates it', async () => {
  const saved = { [profileKey]: JSON.stringify(legacyProfile()),
    [riskKey]: JSON.stringify({ pilot: false, aircraft: true, environment: false, external: false, notes: 'Review' }) };
  const result = await app({ saved });
  assert.equal(result.ids.get('registration').value, 'SYNTHETIC'); assert.equal(result.risk[1].checked, true);
  assert.equal(result.ids.get('riskNotes').value, 'Review'); assert.equal(result.calls.write + result.calls.remove, 0);
  result.ids.get('saveProfile').onclick(); assert.equal(result.calls.write, 1);
  assert.deepEqual(JSON.parse(result.values.get(profileKey)), legacyProfile());
  result.ids.get('clearProfile').onclick(); assert.equal(result.calls.reload, 1);
  assert.equal(result.values.has(profileKey), false); assert.equal(result.values.get(riskKey), saved[riskKey]);
});
test('row creation is bounded before extra controls can be appended', async () => {
  const result = await app();
  for (let i = 0; i < 70; i++) result.ids.get('addStation').onclick();
  for (let i = 0; i < 130; i++) result.ids.get('addEnvelope').onclick();
  assert.equal(result.ids.get('stations').children.length, 64);
  assert.equal(result.ids.get('envelope').children.length, 128);
  assert.match(result.ids.get('profileStorageStatus').textContent, /limit/); assert.equal(result.calls.write, 0);
});
test('UI calculation still delegates invalid envelope rejection to the real SDK', async () => {
  const result = await app({ saved: { [profileKey]: JSON.stringify(legacyProfile()) } });
  result.ids.get('envelope').children[0].querySelector('.forward').value = '90';
  result.ids.get('fuelGallons').value = '0'; result.ids.get('fuelBurnGallons').value = '0';
  result.ids.get('stations').children[0].querySelector('.station-weight').value = '0';
  result.ids.get('calculate').onclick();
  assert.equal(result.ids.get('results').children[0].className, 'bad');
  assert.match(result.ids.get('results').children[0].textContent, /Envelope/);
});

async function loadingFixture(options = {}) {
  const result = await app({ saved: { [profileKey]: JSON.stringify(legacyProfile()) }, ...options });
  result.ids.get('stations').children[0].querySelector('.station-weight').value = '0';
  result.ids.get('fuelGallons').value = '0'; result.ids.get('fuelBurnGallons').value = '0';
  return result;
}
function calculate(result) { result.ids.get('calculate').onclick(); }
function input(result, target) { result.main.listeners.get('input')({ target }); }
function table(result) { return result.ids.get('results').innerHTML; }

test('638 preceding: missing station/fuel inputs cannot become a zero-load result', async () => {
  const result = await loadingFixture();
  result.ids.get('stations').children[0].querySelector('.station-weight').value = '';
  result.ids.get('fuelGallons').value = ''; result.ids.get('fuelBurnGallons').value = '';
  calculate(result); assert.doesNotMatch(table(result), /<table>/);
  assert.match(result.ids.get('results').children[0].textContent, /enter/i);
});
test('638 preceding: editing a profile input revokes the old table', async () => {
  const result = await loadingFixture(); calculate(result); assert.match(table(result), /<table>/);
  result.ids.get('emptyWeight').value = '1510'; input(result, result.ids.get('emptyWeight'));
  assert.doesNotMatch(table(result), /<table>/); assert.equal(Object.keys(result.reference.context).length, 0);
});
test('638 preceding: removing an envelope row revokes the reference result', async () => {
  const result = await loadingFixture(); calculate(result);
  assert.equal(result.reference.context.takeoff_weight_lb, 1500);
  result.ids.get('envelope').children[0].querySelector('button').onclick();
  assert.equal(Object.keys(result.reference.context).length, 0); assert.doesNotMatch(table(result), /<table>/);
});
test('638 preceding: explanation requires an explicitly published current calculation', async () => {
  const result = await loadingFixture();
  assert.match(result.explain().load.validation, /calculate/i);
  calculate(result); assert.equal(result.explain().load.takeoff.weight, 1500);
  result.ids.get('emptyWeight').value = '1510'; // Consumer fence also handles a missed input event.
  assert.match(result.explain().load.validation, /calculate/i);
  assert.equal(Object.keys(result.reference.context).length, 0);
});
test('restored flight loads remain unknown; explicit zero remains a calculable value', async () => {
  const initial = await app({ saved: { [profileKey]: JSON.stringify(legacyProfile()) } });
  assert.equal(initial.ids.get('stations').children[0].querySelector('.station-weight').value, '');
  assert.match(initial.ids.get('loads').children[0].textContent, /not entered/i);
  const result = await loadingFixture(); calculate(result);
  assert.match(table(result), /1500\.00/); assert.equal(result.reference.context.takeoff_weight_lb, 1500);
  for (const field of [result.ids.get('fuelGallons'), result.ids.get('fuelBurnGallons'),
    result.ids.get('stations').children[0].querySelector('.station-weight')]) {
    const old = field.value; field.value = '   '; calculate(result);
    assert.doesNotMatch(table(result), /<table>/); field.value = old;
  }
});
test('every relevant profile/loading input invalidates publication', async () => {
  const selectors = ['registration', 'emptyWeight', 'emptyArm', 'maxGross', 'fuelArm', 'fuelDensity',
    'fuelGallons', 'fuelBurnGallons', '.station-name', '.station-arm', '.station-weight',
    '.envelope-weight', '.forward', '.aft'];
  for (const selector of selectors) {
    const result = await loadingFixture(); calculate(result);
    const target = selector[0] !== '.' ? result.ids.get(selector)
      : result.ids.get(selector.startsWith('.station') ? 'stations' : 'envelope').children[0].querySelector(selector);
    input(result, target);
    assert.doesNotMatch(table(result), /<table>/, selector);
    assert.equal(Object.keys(result.reference.context).length, 0, selector);
  }
});
test('successful station/envelope additions and removals invalidate publication', async () => {
  for (const mutation of [r => r.ids.get('addStation').onclick(), r => r.ids.get('addEnvelope').onclick(),
    r => r.ids.get('stations').children[0].querySelector('button').onclick(),
    r => r.ids.get('envelope').children[0].querySelector('button').onclick()]) {
    const result = await loadingFixture(); calculate(result); mutation(result);
    assert.doesNotMatch(table(result), /<table>/); assert.equal(Object.keys(result.reference.context).length, 0);
  }
});
test('risk and chart inputs do not revoke unchanged loading results', async () => {
  const result = await loadingFixture(); calculate(result); const original = table(result);
  for (const target of [result.ids.get('riskNotes'), result.risk[0], result.ids.get('chartAirport'), result.reference]) input(result, target);
  assert.equal(table(result), original); assert.equal(result.reference.context.takeoff_weight_lb, 1500);
});
test('only explicit Calculate republishes and explanation does not recalculate', async () => {
  let calls = 0; const result = await loadingFixture({ calculator: (...args) => { calls++; return calculateLoad(...args); } });
  calculate(result); const computed = calls;
  assert.equal(result.explain().load.takeoff.weight, 1500); assert.equal(calls, computed);
  result.ids.get('fuelGallons').value = '10'; input(result, result.ids.get('fuelGallons'));
  assert.match(result.explain().load.validation, /calculate/i); assert.equal(calls, computed);
  calculate(result); assert.equal(result.reference.context.takeoff_weight_lb, 1560);
});
test('late reference definition preserves current publication and cannot revive a revoked result', async () => {
  for (const revoke of [false, true]) {
    const result = await loadingFixture({ deferReference: true }); calculate(result);
    if (revoke) input(result, result.ids.get('fuelGallons'));
    await result.defineReference();
    if (revoke) assert.equal(Object.keys(result.reference.context).length, 0);
    else assert.equal(result.reference.context.takeoff_weight_lb, 1500);
  }
});
test('failed calculation clears a previously published result', async () => {
  const result = await loadingFixture(); calculate(result);
  result.ids.get('fuelBurnGallons').value = '1'; calculate(result);
  assert.doesNotMatch(table(result), /<table>/); assert.equal(Object.keys(result.reference.context).length, 0);
  assert.match(result.explain().load.validation, /calculate/i);
});
test('profile-save zero-load validation does not replace or republish flight results', async () => {
  const result = await loadingFixture(); result.ids.get('fuelGallons').value = '10'; calculate(result);
  const original = table(result); result.ids.get('saveProfile').onclick();
  assert.equal(table(result), original); assert.equal(result.reference.context.takeoff_weight_lb, 1560);
  assert.equal(result.explain().load.takeoff.weight, 1560);
});
test('refused capacity additions preserve an unchanged published calculation', async () => {
  const result = await loadingFixture();
  for (let i = 1; i < 64; i++) result.ids.get('addStation').onclick();
  for (const row of result.ids.get('stations').children) {
    row.querySelector('.station-name').value = 'Seat'; row.querySelector('.station-arm').value = '37';
    row.querySelector('.station-weight').value = '0';
  }
  for (let i = 2; i < 128; i++) result.ids.get('addEnvelope').onclick();
  result.ids.get('envelope').children.forEach((row, i) => {
    row.querySelector('.envelope-weight').value = String(1500 + i * 10);
    row.querySelector('.forward').value = '35'; row.querySelector('.aft').value = '47';
  });
  calculate(result); const original = table(result); assert.match(original, /<table>/);
  result.ids.get('addStation').onclick(); result.ids.get('addEnvelope').onclick();
  assert.equal(table(result), original); assert.equal(result.reference.context.takeoff_weight_lb, 1500);
});
test('profile save cannot publish a validation load or retain missed-edit publication', async () => {
  const result = await loadingFixture(); result.ids.get('saveProfile').onclick();
  assert.doesNotMatch(table(result), /<table>/); assert.match(result.explain().load.validation, /calculate/i);
  calculate(result); result.ids.get('emptyWeight').value = '1510';
  result.ids.get('saveProfile').onclick();
  assert.doesNotMatch(table(result), /<table>/); assert.equal(Object.keys(result.reference.context).length, 0);
  assert.match(result.explain().load.validation, /calculate/i);
});
