const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const staticDir = path.join(__dirname, '../static');
const sdkAsset = './dist/navigation-distance.js';

function element(_namespace, tag) {
  return {
    tag, attrs: {}, children: [],
    setAttribute(key, value) { this.attrs[key] = String(value); },
    append(...children) { this.children.push(...children); },
    addEventListener() {},
  };
}

async function loadCharts(link) {
  const context = vm.createContext({ document: { createElementNS: element } });
  const charts = new vm.SourceTextModule(readFileSync(path.join(staticDir, 'charts.js'), 'utf8'), { context });
  await charts.link((specifier) => {
    assert.equal(specifier, sdkAsset);
    return link(context);
  });
  await charts.evaluate();
  return charts.namespace;
}

function scale(svg) {
  const bar = svg.children.find(({ tag, attrs }) => tag === 'line' && attrs.stroke === 'var(--ink)');
  const label = svg.children.find(({ tag, attrs }) => tag === 'text' && attrs.x === bar.attrs.x1);
  return { label: label.textContent, width: Number(bar.attrs.x2) - Number(bar.attrs.x1) };
}

function ground(trackMap, span) {
  return scale(trackMap({ x: [0, span], y: [0, 0], alt: [0, 1], phase: [0, 1] }));
}

function pattern(patternPlot, span) {
  const path = { u_ft: [-500, span - 500], v_ft: [0, 0], leg: ['upwind', 'upwind'] };
  return scale(patternPlot({ patterns: [{ path }] }));
}

test('the shipped SDK module preserves both chart scales and the rounded threshold', async () => {
  const asset = readFileSync(path.join(staticDir, sdkAsset));
  const builtSdk = path.join(__dirname, '../../../../packages/shared-sdk/dist-esm/aviation/navigation/distance.js');
  assert.deepEqual(asset, readFileSync(builtSdk));
  const { trackMap, patternPlot } = await loadCharts(context => new vm.SourceTextModule(asset.toString('utf8'), { context }));
  assert.deepEqual(ground(trackMap, 1000), { label: '200 m', width: 92.80000000000001 });
  assert.deepEqual(ground(trackMap, 10000), { label: '1.1 nm', width: 92.8 });
  assert.deepEqual(pattern(patternPlot, 18227), { label: '2000 ft', width: 63.64185000274318 });
  assert.deepEqual(pattern(patternPlot, 18228), { label: '1 nm', width: 193.33333333333334 });
});

test('both chart renderers consume navigation SDK conversions', async () => {
  const calls = [];
  const convert = {
    nmToMeters(value) { calls.push(['nmToMeters', value]); return 2000; },
    metersToNm(value) { calls.push(['metersToNm', value]); return 1; },
    metersToFeet(value) { calls.push(['metersToFeet', value]); return 6000.1; },
  };
  const { trackMap, patternPlot } = await loadCharts(context => new vm.SyntheticModule(
    ['convert'], function () { this.setExport('convert', convert); }, { context },
  ));
  assert.equal(ground(trackMap, 10000).label, '1 nm');
  assert.equal(pattern(patternPlot, 18000).label, '1 nm');
  assert.ok(calls.some(([operation, value]) => operation === 'nmToMeters' && value === 1));
  assert.ok(calls.some(([operation, value]) => operation === 'metersToNm' && value === 2000));
  assert.ok(calls.some(([operation, value]) => operation === 'metersToFeet' && value === 2000));
});
