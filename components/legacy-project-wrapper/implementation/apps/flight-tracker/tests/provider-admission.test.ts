import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';
vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined }) }));
const settings = {
  FLIGHT_TRACK_MAX_POINTS: '60', FLIGHT_LIVE_POLL_MS: '10000', FLIGHT_LIVE_MIN_FETCH_MS: '0',
  FLIGHT_LIVE_BACKOFF_MS: '15000', FLIGHT_LIVE_MAX_BACKOFF_MS: '120000',
};
let service: FlightTrackerService;
let internal: any;
function create() { return new FlightTrackerService({ name: 'provider-admission-fixture', enabled: true }); }
function vector(lat: unknown = 0, lon: unknown = 0) {
  return ['abc123', 'SYNTHETIC', 'Fixture', null, 0, lon, lat, null, false, null, null, null, null, null];
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));
  for (const [key, value] of Object.entries(settings)) vi.stubEnv(key, value);
  service = create(); internal = service;
});
afterEach(() => { service.clearTracking(); vi.unstubAllEnvs(); vi.useRealTimers(); });
async function limited(headers: Record<string, string>) {
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response('', { status: 429, headers }));
  await internal.fetchOpenSkyStates();
  return internal.liveThrottleUntil - Date.now();
}
it('preceding: honors the provider-specific cooldown beyond the local backoff cap', async () => {
  expect(await limited({ 'X-Rate-Limit-Retry-After-Seconds': '3600' })).toBe(3600000);
});
it('preceding: does not shorten a valid standard Retry-After to the local cap', async () => {
  expect(await limited({ 'Retry-After': '3600' })).toBe(3600000);
});
it('preceding: rejects a non-finite provider position', () => {
  expect(internal.mapOpenSkyState(vector(NaN, 0))).toBeNull();
});
it('preceding: rejects invalid numeric configuration instead of admitting NaN', () => {
  vi.stubEnv('FLIGHT_LIVE_POLL_MS', 'NaN');
  expect(create).toThrow('Invalid Flight Tracker numeric configuration');
});
it('uses the longest valid server cooldown and holds all polling until that time', async () => {
  const wait = await limited({ 'X-Rate-Limit-Retry-After-Seconds': '300', 'Retry-After': '600' });
  expect(wait).toBe(600000);
  vi.mocked(global.fetch).mockClear();
  await vi.advanceTimersByTimeAsync(wait - 1);
  await internal.refreshLiveFlights(); expect(global.fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await internal.refreshLiveFlights(); expect(global.fetch).toHaveBeenCalledTimes(1);
});
it('falls back to valid standard HTTP-date when the provider header is invalid', async () => {
  const date = new Date(Date.now() + 300000).toUTCString();
  expect(await limited({ 'X-Rate-Limit-Retry-After-Seconds': 'Infinity', 'Retry-After': date })).toBe(300000);
});
it.each(['Infinity', '-1', 'NaN', '0x10', '1e309', '   ', 'garbage'])('uses local backoff for invalid wait %j', async value => {
  expect(await limited({ 'X-Rate-Limit-Retry-After-Seconds': value, 'Retry-After': value })).toBe(15000);
});
it('keeps a local backoff floor when the server permits immediate retry', async () => {
  expect(await limited({ 'Retry-After': '0' })).toBe(15000);
});
it('accepts fractional seconds conservatively without truncating the wait', () => {
  expect(internal.parseRetryAfterMs('0.0001')).toBe(1);
});
it.each([[NaN, 0], [Infinity, 0], [-Infinity, 0], [91, 0], [-91, 0], [0, 181], [0, -181], [0, NaN]])
  ('drops invalid coordinates %j', (lat, lon) => { expect(internal.mapOpenSkyState(vector(lat, lon))).toBeNull(); });
it.each([[0, 0], [90, 180], [-90, -180]])('preserves valid boundary coordinates %j', (lat, lon) => {
  expect(internal.mapOpenSkyState(vector(lat, lon))).toMatchObject({ latitude: lat, longitude: lon });
});
it('filters overflowed numeric coordinates through the real JSON response path', async () => {
  const body = JSON.stringify({ states: [vector('OVERFLOW', 0)] }).replace('"OVERFLOW"', '1e309');
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response(body));
  await internal.refreshLiveFlights();
  expect(service.getLiveFlights()).toEqual([]);
});
it('maps non-finite optional numbers to null and preserves zero observations', () => {
  const fields = { lastContact: 4, baroAltitude: 7, velocity: 9, heading: 10, verticalRate: 11, geoAltitude: 13 };
  for (const [field, index] of Object.entries(fields)) {
    for (const value of [NaN, Infinity, -Infinity]) {
      const row = vector(); row[index] = value;
      expect(internal.mapOpenSkyState(row)[field]).toBeNull();
    }
    const zero = vector(); zero[index] = 0;
    expect(internal.mapOpenSkyState(zero)[field]).toBe(0);
  }
});
it.each(Object.keys(settings))('rejects invalid %s forms without echoing values', key => {
  for (const invalid of ['NaN', 'Infinity', '', '-1', '1.5', '2147483648', 'PRIVATE_INVALID_SETTING']) {
    vi.stubEnv(key, invalid);
    let error: Error | undefined;
    try { create(); } catch (caught) { error = caught as Error; }
    expect(error?.message).toBe('Invalid Flight Tracker numeric configuration: ' + key);
    expect(error?.message).not.toContain(invalid === '' ? 'value=' : invalid);
  }
  expect(global.fetch).not.toHaveBeenCalled();
});
it('bounds history capacity and rejects reversed backoff bounds', () => {
  vi.stubEnv('FLIGHT_TRACK_MAX_POINTS', '10001'); expect(create).toThrow('numeric configuration');
  vi.stubEnv('FLIGHT_TRACK_MAX_POINTS', '60'); vi.stubEnv('FLIGHT_LIVE_BACKOFF_MS', '120001');
  expect(create).toThrow('backoff bounds');
});
it.each(['FLIGHT_TRACK_MAX_POINTS', 'FLIGHT_LIVE_POLL_MS', 'FLIGHT_LIVE_BACKOFF_MS', 'FLIGHT_LIVE_MAX_BACKOFF_MS'])
  ('rejects zero %s', key => { vi.stubEnv(key, '0'); expect(create).toThrow('numeric configuration'); });
it('accepts inclusive capacities, timer bounds and explicit zero fetch spacing', () => {
  vi.stubEnv('FLIGHT_TRACK_MAX_POINTS', '10000'); vi.stubEnv('FLIGHT_LIVE_POLL_MS', '2147483647');
  vi.stubEnv('FLIGHT_LIVE_MIN_FETCH_MS', '0'); vi.stubEnv('FLIGHT_LIVE_BACKOFF_MS', '1'); vi.stubEnv('FLIGHT_LIVE_MAX_BACKOFF_MS', '2147483647');
  expect(create).not.toThrow();
});

it('does not shorten elapsed cooldown after a forward wall-clock adjustment', async () => {
  await limited({ 'X-Rate-Limit-Retry-After-Seconds': '300' });
  vi.mocked(global.fetch).mockClear();
  vi.setSystemTime(Date.now() + 86400000);
  await internal.refreshLiveFlights(); expect(global.fetch).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(300000);
  await internal.refreshLiveFlights(); expect(global.fetch).toHaveBeenCalledTimes(1);
});
