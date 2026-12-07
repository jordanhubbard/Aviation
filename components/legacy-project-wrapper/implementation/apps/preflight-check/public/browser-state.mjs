// Application record/resource admission. Aviation calculations remain SDK-owned.
export const stateLimits = Object.freeze({ stations: 64, envelope: 128, notes: 8192 });
function need(condition) { if (!condition) throw new Error('Invalid saved planning record'); }
function shape(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function parse(raw, maximum) {
  need(typeof raw === 'string' && raw.length <= maximum && new TextEncoder().encode(raw).length <= maximum);
  return JSON.parse(raw);
}
export function decodeProfile(raw, calculateLoad) {
  const value = parse(raw, 256 * 1024);
  const numbers = ['emptyWeight', 'emptyArm', 'maxGross', 'fuelArm', 'fuelDensity'];
  need(shape(value, ['registration', ...numbers, 'stations', 'envelope']));
  need(typeof value.registration === 'string' && value.registration.trim().length > 0 && value.registration.length <= 64);
  need(numbers.every(key => typeof value[key] === 'number' && Number.isFinite(value[key])));
  need(Array.isArray(value.stations) && value.stations.length >= 1 && value.stations.length <= stateLimits.stations);
  need(value.stations.every(row => shape(row, ['name', 'arm']) && typeof row.name === 'string'
    && row.name.trim().length > 0 && row.name.length <= 80 && typeof row.arm === 'number' && Number.isFinite(row.arm)));
  need(Array.isArray(value.envelope) && value.envelope.length >= 2 && value.envelope.length <= stateLimits.envelope);
  need(value.envelope.every(row => shape(row, ['weight', 'forward', 'aft'])
    && ['weight', 'forward', 'aft'].every(key => typeof row[key] === 'number' && Number.isFinite(row[key]))));
  calculateLoad(value, { stationWeights: value.stations.map(() => 0), fuelGallons: 0, fuelBurnGallons: 0 });
  return value;
}
export function decodeRisk(raw) {
  const value = parse(raw, 64 * 1024);
  const flags = ['pilot', 'aircraft', 'environment', 'external'];
  need(shape(value, [...flags, 'notes']) && flags.every(key => typeof value[key] === 'boolean')
    && typeof value.notes === 'string' && value.notes.length <= stateLimits.notes);
  return value;
}
export function readSaved(getStorage, key, decode) {
  let raw;
  try { raw = getStorage().getItem(key); }
  catch { return { status: 'unavailable' }; }
  if (raw === null) return { status: 'empty' };
  try { return { status: 'loaded', value: decode(raw) }; }
  catch { return { status: 'invalid' }; }
}
export function writeSaved(getStorage, key, raw) {
  try { getStorage().setItem(key, raw); return true; }
  catch { return false; }
}
export function clearSaved(getStorage, key) {
  try { getStorage().removeItem(key); return true; }
  catch { return false; }
}
