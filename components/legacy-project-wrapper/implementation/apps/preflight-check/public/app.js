import { calculateLoad } from './calculations.js';
import '/api/explain/widget.js';
import { stateLimits, decodeProfile, decodeRisk, readSaved, writeSaved, clearSaved } from './browser-state.mjs';

const $ = id => document.getElementById(id);
const number = id => Number($(id).value);
const savedKey = 'aviation-preflight-profile-v1';
const riskKey = 'aviation-preflight-risk-v1';
const performanceReference = document.querySelector('aviation-performance-reference');
let publishedCalculation = null;
function clearPerformanceReference() {
  performanceReference.setAttribute('registration', $('registration').value.trim().toUpperCase());
  performanceReference.context = {};
}
function invalidateCalculation() {
  const hadResult = publishedCalculation !== null;
  publishedCalculation = null;
  clearPerformanceReference();
  if (hadResult) $('results').replaceChildren(Object.assign(document.createElement('p'), {
    textContent: 'Inputs changed. Calculate again to see current loading results.',
  }));
}
function isLoadingInput(target) {
  if (['registration', 'emptyWeight', 'emptyArm', 'maxGross', 'fuelArm', 'fuelDensity',
    'fuelGallons', 'fuelBurnGallons'].some(id => $(id) === target)) return true;
  return [['.station', ['.station-name', '.station-arm', '.station-weight']],
    ['.envelope-row', ['.envelope-weight', '.forward', '.aft']]].some(([rows, fields]) =>
    [...document.querySelectorAll(rows)].some(row => fields.some(field => row.querySelector(field) === target)));
}
document.querySelector('main').addEventListener('input', event => {
  if (isLoadingInput(event.target)) invalidateCalculation();
});
customElements.whenDefined('aviation-performance-reference').then(syncPerformanceReference);

$('chartAirport').addEventListener('input', () => {
  const airport = $('chartAirport').value.trim().toUpperCase();
  const valid = /^[A-Z0-9]{3,4}$/.test(airport);
  for (const [id, base] of [['airportCharts', 'https://flight-planner.jordanhubbard.net/charts'], ['airportProcedures', 'https://g1000-simulator.jordanhubbard.net/procedures']]) {
    $(id).setAttribute('aria-disabled', String(!valid));
    if (valid) $(id).href = base + '?airport=' + encodeURIComponent(airport);
    else $(id).removeAttribute('href');
  }
  $('chartAirportStatus').textContent = valid ? 'References will use ' + airport + ' as published. Verify source coverage after opening.' : 'Enter the three- or four-character identifier published by the source.';
});

function addStation(name = '', arm = '', weight = '') {
  if ($('stations').children.length >= stateLimits.stations) {
    $('profileStorageStatus').textContent = 'The station limit has been reached.';
    return;
  }
  const row = document.createElement('div');
  row.className = 'row station';
  row.innerHTML = '<label>Station <input class="station-name" maxlength="80" placeholder="Pilot / front seats"></label><label>Arm (in) <input class="station-arm" type="number" step="any"></label><label>Load (lb) <input class="station-weight" type="number" min="0" step="any"></label><button type="button">Remove</button>';
  row.querySelector('.station-name').value = name;
  row.querySelector('.station-arm').value = arm;
  row.querySelector('.station-weight').value = weight;
  row.querySelector('button').onclick = () => { row.remove(); syncLoads(); };
  row.querySelector('.station-name').oninput = syncLoads;
  row.querySelector('.station-weight').oninput = syncLoads;
  $('stations').append(row);
  syncLoads();
}

function addEnvelope(weight = '', forward = '', aft = '') {
  if ($('envelope').children.length >= stateLimits.envelope) {
    $('profileStorageStatus').textContent = 'The envelope row limit has been reached.';
    return;
  }
  const row = document.createElement('div');
  row.className = 'row envelope-row';
  row.innerHTML = '<label>Weight (lb) <input class="envelope-weight" type="number" step="any"></label><label>Forward CG (in) <input class="forward" type="number" step="any"></label><label>Aft CG (in) <input class="aft" type="number" step="any"></label><button type="button">Remove</button>';
  row.querySelector('.envelope-weight').value = weight;
  row.querySelector('.forward').value = forward;
  row.querySelector('.aft').value = aft;
  row.querySelector('button').onclick = () => { row.remove(); invalidateCalculation(); };
  $('envelope').append(row);
  invalidateCalculation();
}

function syncLoads() {
  invalidateCalculation();
  const loads = $('loads');
  loads.replaceChildren();
  for (const row of document.querySelectorAll('.station')) {
    const label = document.createElement('p');
    const weight = row.querySelector('.station-weight').value.trim();
    label.textContent = `${row.querySelector('.station-name').value || 'Unnamed station'}: ${weight ? weight + ' lb' : 'Not entered'}`;
    loads.append(label);
  }
}

function profile() {
  const stationRows = [...document.querySelectorAll('.station')];
  const envelopeRows = [...document.querySelectorAll('.envelope-row')];
  const stations = stationRows.map(row => ({
    name: row.querySelector('.station-name').value.trim(),
    arm: Number(row.querySelector('.station-arm').value),
  }));
  const envelope = envelopeRows.map(row => ({
    weight: Number(row.querySelector('.envelope-weight').value),
    forward: Number(row.querySelector('.forward').value),
    aft: Number(row.querySelector('.aft').value),
  }));
  if (!$('registration').value.trim() || ['emptyWeight', 'emptyArm', 'maxGross', 'fuelArm', 'fuelDensity'].some(id => !$(id).value)
    || stations.length < 1 || stations.some(station => !station.name)
    || stationRows.some(row => !row.querySelector('.station-arm').value)
    || envelope.length < 2 || envelope.some(row => row.weight <= 0)
    || envelopeRows.some(row => !row.querySelector('.forward').value || !row.querySelector('.aft').value)) {
    throw new Error('Enter aircraft data, at least one named station with an arm, and two valid envelope rows.');
  }
  return { registration: $('registration').value.trim(), emptyWeight: number('emptyWeight'),
    emptyArm: number('emptyArm'), maxGross: number('maxGross'), fuelArm: number('fuelArm'),
    fuelDensity: number('fuelDensity'), stations, envelope };
}

function loading() {
  const weights = [...document.querySelectorAll('.station')].map(row => row.querySelector('.station-weight'));
  if ([...weights, $('fuelGallons'), $('fuelBurnGallons')].some(field => !field.value.trim())) {
    throw new Error('Enter every station load, takeoff fuel and fuel burn. Enter 0 explicitly when none is planned.');
  }
  return { stationWeights: weights.map(field => Number(field.value)),
    fuelGallons: number('fuelGallons'), fuelBurnGallons: number('fuelBurnGallons') };
}

function currentCalculation() {
  if (publishedCalculation) {
    try {
      if (JSON.stringify([profile(), loading()]) === publishedCalculation.key) return publishedCalculation.result;
    } catch { /* An incomplete form cannot retain a previously published result. */ }
    invalidateCalculation();
  }
  return null;
}

function syncPerformanceReference() {
  const result = currentCalculation();
  clearPerformanceReference();
  if (result) performanceReference.context = {
    takeoff_weight_lb: result.takeoff.weight, landing_weight_lb: result.landing.weight,
  };
}

function resultTable(result) {
  const format = value => Number.isFinite(value) ? value.toFixed(2) : '—';
  const row = (name, condition) => `<tr><th>${name}</th><td>${format(condition.weight)}</td><td>${format(condition.cg)}</td><td>${condition.limits ? `${format(condition.limits.forward)}–${format(condition.limits.aft)}` : 'Outside entered range'}</td><td class="${condition.withinLimits ? 'good' : 'bad'}">${condition.withinLimits ? 'Within entered limits' : condition.problems.join('; ')}</td></tr>`;
  return `<table><thead><tr><th>Condition</th><th>Weight (lb)</th><th>CG (in)</th><th>CG limits (in)</th><th>Result</th></tr></thead><tbody>${row('Takeoff', result.takeoff)}${row('Landing', result.landing)}</tbody></table>`;
}

function calculate() {
  publishedCalculation = null;
  clearPerformanceReference();
  try {
    const aircraft = profile(), loads = loading();
    const result = calculateLoad(aircraft, loads);
    publishedCalculation = { key: JSON.stringify([aircraft, loads]), result };
    $('results').innerHTML = resultTable(result);
    syncPerformanceReference();
  } catch (error) {
    publishedCalculation = null;
    clearPerformanceReference();
    $('results').replaceChildren(Object.assign(document.createElement('p'), { className: 'bad', textContent: error.message }));
  }
}

function restore() {
  const profileState = readSaved(() => localStorage, savedKey, raw => decodeProfile(raw, calculateLoad));
  if (profileState.status === 'loaded') {
    const saved = profileState.value;
    for (const id of ['registration', 'emptyWeight', 'emptyArm', 'maxGross', 'fuelArm', 'fuelDensity']) $(id).value = saved[id];
    $('stations').replaceChildren(); $('envelope').replaceChildren();
    for (const station of saved.stations) addStation(station.name, station.arm);
    for (const row of saved.envelope) addEnvelope(row.weight, row.forward, row.aft);
  } else if (profileState.status !== 'empty') {
    $('profileStorageStatus').textContent = 'Saved profile could not be loaded. Its stored record has not been deliberately cleared; you can enter a profile here.';
  }
  if (!$('stations').children.length) addStation();
  if (!$('envelope').children.length) { addEnvelope(); addEnvelope(); }
  const riskState = readSaved(() => localStorage, riskKey, decodeRisk);
  if (riskState.status === 'loaded') {
    document.querySelectorAll('.risk').forEach(box => { box.checked = riskState.value[box.dataset.risk]; });
    $('riskNotes').value = riskState.value.notes;
  } else if (riskState.status !== 'empty') {
    $('riskStorageStatus').textContent = 'Saved review could not be loaded. Its stored record has not been deliberately cleared; this review starts unchecked.';
  }
  updateRisk(false);
}

function updateRisk(persist = true) {
  const state = Object.fromEntries([...document.querySelectorAll('.risk')].map(box => [box.dataset.risk, box.checked]));
  state.notes = $('riskNotes').value;
  const checked = [...document.querySelectorAll('.risk')].filter(box => box.checked).length;
  $('riskStatus').textContent = `${checked} of 4 review areas checked. This is a planning record, not an automated go/no-go decision.`;
  if (persist) {
    let raw;
    try { raw = JSON.stringify(state); decodeRisk(raw); }
    catch { $('riskStorageStatus').textContent = 'Review could not be saved. Shorten notes; your current entries remain here.'; return; }
    $('riskStorageStatus').textContent = writeSaved(() => localStorage, riskKey, raw)
      ? 'Review saved in this browser.' : 'Review could not be saved. Your current entries remain here.';
  }
}

$('addStation').onclick = () => addStation();
$('addEnvelope').onclick = () => addEnvelope();
$('calculate').onclick = calculate;
$('saveProfile').onclick = () => {
  syncPerformanceReference();
  try { const raw = JSON.stringify(profile()); decodeProfile(raw, calculateLoad);
    if (!writeSaved(() => localStorage, savedKey, raw)) {
      $('profileStorageStatus').textContent = 'Profile could not be saved. Your current entries remain here.';
      return;
    }
    $('profileStorageStatus').textContent = 'Aircraft profile saved in this browser. Flight loads are not saved.';
  } catch { $('profileStorageStatus').textContent = 'Profile could not be saved. Check the aircraft data and row limits; your current entries remain here.'; }
};
$('clearProfile').onclick = () => {
  if (clearSaved(() => localStorage, savedKey)) location.reload();
  else $('profileStorageStatus').textContent = 'Profile could not be cleared. Your current entries remain here.';
};
document.querySelectorAll('.risk').forEach(box => { box.onchange = () => updateRisk(); });
$('riskNotes').oninput = () => updateRisk();
restore();
window.AviationExplain.registerContext(() => {
  const load = currentCalculation() || { validation: 'Calculate the current loading inputs first.' };
  return {
    application: 'Preflight Check',
    decision: 'Weight and balance limits and completed pilot review areas',
    load,
    review: Object.fromEntries([...document.querySelectorAll('.risk')].map(box => [box.dataset.risk, box.checked])),
    reviewStatus: $('riskStatus').textContent,
  };
}, 'Which supplied loading limits and review items need my attention?');
