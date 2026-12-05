import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLoad } from '../../packages/shared-sdk/dist-esm/aviation/weight-balance.js';
import { stateLimits, decodeProfile, decodeRisk, readSaved, writeSaved, clearSaved } from './public/browser-state.mjs';
const profile = () => ({ registration: 'SYNTHETIC', emptyWeight: 1500, emptyArm: 39, maxGross: 2300,
  fuelArm: 48, fuelDensity: 6, stations: [{ name: 'Front seats', arm: 37 }],
  envelope: [{ weight: 1500, forward: 35, aft: 47 }, { weight: 2300, forward: 41, aft: 47 }] });
const risk = () => ({ pilot: false, aircraft: true, environment: false, external: false, notes: 'Synthetic review' });
test('valid legacy profile is admitted through the real SDK without mutation', () => {
  const value = profile(), raw = JSON.stringify(value); let observed;
  const loaded = decodeProfile(raw, (data, loading) => { observed = loading; return calculateLoad(data, loading); });
  assert.deepEqual(loaded, value); assert.equal(JSON.stringify(value), raw);
  assert.deepEqual(observed, { stationWeights: [0], fuelGallons: 0, fuelBurnGallons: 0 });
});
test('valid risk false/true/empty-note values remain exact values', () => {
  const value = risk(); value.notes = ''; assert.deepEqual(decodeRisk(JSON.stringify(value)), value);
});
test('risk flags never accept strings, numbers, missing fields or extra keys', () => {
  for (const bad of ['false', 0, 1, null, [], {}]) assert.throws(() => decodeRisk(JSON.stringify({ ...risk(), pilot: bad })));
  const missing = risk(); delete missing.pilot; assert.throws(() => decodeRisk(JSON.stringify(missing)));
  assert.throws(() => decodeRisk(JSON.stringify({ ...risk(), unknown: true })));
});
test('risk notes require bounded strings before restoration', () => {
  for (const notes of [null, {}, 3, 'x'.repeat(stateLimits.notes + 1)]) assert.throws(() => decodeRisk(JSON.stringify({ ...risk(), notes })));
  const value = risk(); value.notes = 'x'.repeat(stateLimits.notes); assert.equal(decodeRisk(JSON.stringify(value)).notes.length, stateLimits.notes);
});
test('profile shape rejects extra, missing and nonfinite/string numeric fields', () => {
  for (const change of [v => { v.extra = 1; }, v => { delete v.emptyArm; }, v => { v.emptyArm = '39'; },
    v => { v.stations[0].arm = null; }, v => { v.envelope[0].forward = '35'; }, v => { v.stations[0].extra = true; }]) {
    const value = profile(); change(value); assert.throws(() => decodeProfile(JSON.stringify(value), calculateLoad));
  }
  assert.throws(() => decodeProfile(JSON.stringify(profile()).replace('1500', '1e309'), calculateLoad));
});
test('profile bounds reject excessive labels and rows before calling the domain validator', () => {
  for (const change of [v => { v.registration = 'x'.repeat(65); }, v => { v.stations[0].name = 'x'.repeat(81); },
    v => { v.stations = Array.from({ length: 65 }, () => ({ name: 'Seat', arm: 37 })); },
    v => { v.envelope = Array.from({ length: 129 }, (_, i) => ({ weight: 1500 + i, forward: 35, aft: 47 })); }]) {
    const value = profile(); change(value); let called = false;
    assert.throws(() => decodeProfile(JSON.stringify(value), () => { called = true; })); assert.equal(called, false);
  }
});
test('inclusive profile resource limits remain admitted without another algorithm', () => {
  const value = profile(); value.registration = 'x'.repeat(64);
  value.stations = Array.from({ length: 64 }, (_, i) => ({ name: String(i).padEnd(80, 'x'), arm: 37 }));
  value.envelope = Array.from({ length: 128 }, (_, i) => ({ weight: 1500 + i * 10, forward: 35, aft: 47 }));
  assert.equal(decodeProfile(JSON.stringify(value), calculateLoad).stations.length, 64);
});
test('domain rejection stays authoritative and within-limits is not required for profile admission', () => {
  const value = profile(); value.fuelDensity = -1;
  assert.throws(() => decodeProfile(JSON.stringify(value), calculateLoad));
  const emptyOutside = profile(); emptyOutside.envelope[0].weight = 1600;
  assert.equal(decodeProfile(JSON.stringify(emptyOutside), calculateLoad).emptyWeight, 1500);
});
test('raw JSON limits and malformed data refuse before domain admission', () => {
  for (const raw of ['{', 'null', '[]', ' '.repeat(256 * 1024 + 1), 'é'.repeat(256 * 1024)]) {
    let called = false; assert.throws(() => decodeProfile(raw, () => { called = true; })); assert.equal(called, false);
  }
});
test('read faults and invalid JSON never call storage mutation methods', () => {
  for (const mode of ['read', 'parse']) {
    let writes = 0, removes = 0;
    const storage = { getItem() { if (mode === 'read') throw Error('PRIVATE'); return '{PRIVATE'; },
      setItem() { writes++; }, removeItem() { removes++; } };
    assert.equal(readSaved(() => storage, 'fixture', decodeRisk).status, mode === 'read' ? 'unavailable' : 'invalid');
    assert.equal(writes + removes, 0);
  }
});
test('unavailable accessors and missing records have distinct bounded outcomes', () => {
  assert.deepEqual(readSaved(() => { throw Error('PRIVATE'); }, 'fixture', decodeRisk), { status: 'unavailable' });
  assert.deepEqual(readSaved(() => ({ getItem: () => null }), 'fixture', decodeRisk), { status: 'empty' });
});
test('write and explicit clear failures return failure without leaking exception contents', () => {
  const access = () => ({ setItem() { throw Error('PRIVATE'); }, removeItem() { throw Error('PRIVATE'); } });
  assert.equal(writeSaved(access, 'fixture', '{}'), false); assert.equal(clearSaved(access, 'fixture'), false);
  const values = new Map(); const ok = () => ({ setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) });
  assert.equal(writeSaved(ok, 'fixture', '{}'), true); assert.equal(values.get('fixture'), '{}');
  assert.equal(clearSaved(ok, 'fixture'), true); assert.equal(values.has('fixture'), false);
});
