import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }) }));
let service: FlightTrackerService;
let internal: any;
function vector(id: unknown = 'abc123', ground: unknown = false): unknown[] {
  return [id, 'SYNTHETIC', 'Fixture', null, 0, 0, 0, 0, ground, 0, 0, 0, null, 0];
}
async function refresh(states: unknown[]) {
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states })));
  await internal.pollLiveFlights();
}
beforeEach(() => {
  vi.stubEnv('FLIGHT_LIVE_MIN_FETCH_MS', '0');
  service = new FlightTrackerService({ name: 'provider-record-fixture', enabled: true });
  internal = service;
});
afterEach(() => { service.clearTracking(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('preceding: rejects malformed identities with otherwise valid positions', async () => {
  await refresh([vector(''), vector('not-an-aircraft'), vector(null)]);
  expect(service.getLiveFlights()).toEqual([]);
});
it('preceding: does not coerce a string ground-state into an observation', async () => {
  await refresh([vector('abc123', 'false')]);
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.trackAircraft('abc123')).toBe(false);
});
it('normalizes provider identity for the existing tracking API', async () => {
  await refresh([vector('  AbC123  ')]);
  expect(service.getLiveFlights()[0].icao24).toBe('abc123');
  expect(service.trackAircraft('ABC123')).toBe(true);
  expect(service.getTrackedAircraft()[0].icao24).toBe('abc123');
});
it('preserves false, zero and unknown optional numeric observations', async () => {
  const row = vector(); row[7] = null;
  await refresh([row]);
  expect(service.getLiveFlights()[0]).toMatchObject({ onGround: false, latitude: 0,
    longitude: 0, baroAltitude: null, geoAltitude: 0, velocity: 0, heading: 0, lastContact: 0 });
});
it('preserves a true on-ground observation', async () => {
  await refresh([vector('abc123', true)]);
  expect(service.getLiveFlights()[0].onGround).toBe(true);
});
it('rejects non-row values and short vectors', () => {
  for (const row of [null, {}, 'private-row', [], vector().slice(0, 10)]) {
    expect(internal.mapOpenSkyState(row)).toBeNull();
  }
});
it('rejects non-string, nonhex, overlong and control-bearing identities', () => {
  for (const id of [123456, true, {}, [], 'abc12', 'abc1234', 'ggg123', 'abc\u0000123', ' '.repeat(65) + 'abc123']) {
    expect(internal.mapOpenSkyState(vector(id))).toBeNull();
  }
});
it('rejects all non-boolean ground states', () => {
  for (const ground of [null, undefined, 0, 1, '', 'true', 'false', [], {}]) {
    const row = vector(); row[8] = ground;
    expect(internal.mapOpenSkyState(row)).toBeNull();
  }
});
it('retains unknown sentinels for absent or wrongly typed optional labels', () => {
  for (const value of [null, undefined, 3, true, {}, []]) {
    const row = vector(); row[1] = value; row[2] = value;
    expect(internal.mapOpenSkyState(row)).toMatchObject({ callsign: '', originCountry: 'Unknown' });
  }
});
it('does not retain over-limit or control-bearing labels', () => {
  for (const [index, maximum, field, missing] of [[1, 64, 'callsign', ''], [2, 128, 'originCountry', 'Unknown']] as const) {
    for (const value of ['x'.repeat(maximum + 1), 'private\u0000label', 'private\u007flabel', 'private\u0085label', 'private\u2028label']) {
      const row = vector(); row[index] = value;
      expect(internal.mapOpenSkyState(row)[field]).toBe(missing);
    }
  }
});
it('trims bounded labels and preserves ordinary Unicode and boundary lengths', () => {
  const row = vector(); row[1] = '  AB123  '; row[2] = '  Côte d’Ivoire  ';
  expect(internal.mapOpenSkyState(row)).toMatchObject({ callsign: 'AB123', originCountry: 'Côte d’Ivoire' });
  row[1] = 'A'.repeat(64); row[2] = 'B'.repeat(128);
  expect(internal.mapOpenSkyState(row)).toMatchObject({ callsign: row[1], originCountry: row[2] });
  row[1] = ''; row[2] = '   ';
  expect(internal.mapOpenSkyState(row)).toMatchObject({ callsign: '', originCountry: 'Unknown' });
});
it('admits valid mixed-response rows without tracking rejected identities', async () => {
  await refresh([vector('bad-id'), vector('abc123'), vector('def456', 'false')]);
  expect(service.getLiveFlights().map(f => f.icao24)).toEqual(['abc123']);
  expect(service.trackAircraft('def456')).toBe(false);
  expect(service.trackAircraft('abc123')).toBe(true);
  expect(service.getTrackedAircraft()).toHaveLength(1);
});
it('rejects row data silently rather than logging private fields', async () => {
  const warn = vi.spyOn(console, 'warn'); const error = vi.spyOn(console, 'error');
  await refresh([vector('PRIVATE_PROVIDER_IDENTIFIER', 'PRIVATE_PROVIDER_STATE')]);
  expect(service.getLiveFlights()).toEqual([]);
  expect(warn).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
});
it('makes a rejected replacement inactive without inventing another history point', async () => {
  await refresh([vector()]); expect(service.trackAircraft('abc123')).toBe(true);
  const history = service.getTrackedAircraft()[0].history;
  await refresh([vector('abc123', 'false')]);
  expect(service.getTrackedAircraft()[0]).toMatchObject({ isActive: false, history });
});


it.each([[], null])('admits an explicit successful empty/null snapshot without inventing history: %j', async states => {
  await refresh([vector()]); expect(service.trackAircraft('abc123')).toBe(true);
  const history = structuredClone(service.getTrackedAircraft()[0].history);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states })));
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getTrackedAircraft()[0]).toMatchObject({ isActive: false, history });
});

it('preserves cached rows and fixed errors for malformed successful envelopes', async () => {
  const errors = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await refresh([vector()]); const before = structuredClone(service.getLiveFlights());
  for (const payload of [null, [], 1, 'PRIVATE_ENVELOPE', {}, { states: {} }, { states: false }]) {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify(payload)));
    await internal.refreshLiveFlights(); expect(service.getLiveFlights()).toEqual(before);
  }
  expect(errors).toHaveBeenCalledTimes(7);
  for (const call of errors.mock.calls) expect(call).toEqual(['Invalid Flight Tracker provider response']);
});

it('does not turn a provider cooldown into an admitted empty snapshot', async () => {
  await refresh([vector()]); const before = structuredClone(service.getLiveFlights());
  vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '30' } }));
  await internal.refreshLiveFlights(); expect(service.getLiveFlights()).toEqual(before);
});

it.each([[NaN, 0], [Infinity, 0], [-Infinity, 0], [91, 0], [-91, 0], [0, 181], [0, -181], [0, NaN]])
('delegates invalid coordinate refusal to shared navigation: %j', (lat, lon) => {
  const row = vector(); row[6] = lat; row[5] = lon;
  expect(internal.mapOpenSkyState(row)).toBeNull();
});
it.each([[0, 0], [90, 180], [-90, -180]])('preserves coordinate boundaries: %j', (lat, lon) => {
  const row = vector(); row[6] = lat; row[5] = lon;
  expect(internal.mapOpenSkyState(row)).toMatchObject({ latitude: lat, longitude: lon });
});
it('preserves finite optional observations and maps nonfinite numbers to null', () => {
  const fields = { lastContact: 4, baroAltitude: 7, velocity: 9, heading: 10, verticalRate: 11, geoAltitude: 13 };
  for (const [field, index] of Object.entries(fields)) {
    for (const value of [NaN, Infinity, -Infinity]) {
      const row = vector(); row[index] = value; expect(internal.mapOpenSkyState(row)[field]).toBeNull();
    }
    const row = vector(); row[index] = 0; expect(internal.mapOpenSkyState(row)[field]).toBe(0);
  }
});
it('refuses overflowing coordinates through the actual JSON decoding path', async () => {
  const row = vector(); row[6] = 'OVERFLOW';
  const body = JSON.stringify({ states: [row] }).replace('"OVERFLOW"', '1e309');
  vi.mocked(fetch).mockResolvedValueOnce(new Response(body)); await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toEqual([]);
});

it.each([
  { status: 429, headers: { 'Retry-After': '300' } },
  { status: 429, headers: { 'Retry-After': '150', 'X-Rate-Limit-Retry-After-Seconds': '300' } },
  { status: 503, headers: { 'Retry-After': 'Fri, 04 Dec 2026 00:05:00 GMT' } },
] as { status: number; headers: Record<string, string> }[])(
'honors Retry-After beyond the local backoff cap for %j', async ({ status, headers }) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    const start = new Date('2026-12-04T00:00:00Z');
    vi.setSystemTime(start);
    const elapsed = vi.spyOn(performance, 'now').mockReturnValue(0);
    const calls = vi.mocked(fetch).mock.calls.length;
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status, headers }));
    await internal.refreshLiveFlights();

    vi.setSystemTime(start.getTime() + 600_000);
    elapsed.mockReturnValue(121_000);
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: [] })));
    await internal.refreshLiveFlights();
    expect(fetch).toHaveBeenCalledTimes(calls + 1);

    elapsed.mockReturnValue(300_000);
    await internal.refreshLiveFlights();
    expect(fetch).toHaveBeenCalledTimes(calls + 2);
  } finally {
    vi.useRealTimers();
  }
});

it.each(['Infinity', '-1', '1e309', '0x10', 'garbage'])(
  'falls back to the local cooldown for invalid provider delay %s', async delay => {
    const elapsed = vi.spyOn(performance, 'now').mockReturnValue(0);
    const calls = vi.mocked(fetch).mock.calls.length;
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { 'Retry-After': delay } }))
      .mockResolvedValueOnce(new Response('{"states":[]}'));
    await internal.refreshLiveFlights();
    elapsed.mockReturnValue(14_999);
    await internal.refreshLiveFlights();
    expect(fetch).toHaveBeenCalledTimes(calls + 1);
    elapsed.mockReturnValue(15_000);
    await internal.refreshLiveFlights();
    expect(fetch).toHaveBeenCalledTimes(calls + 2);
  },
);

it.each([
  ['FLIGHT_LIVE_POLL_MS', '0'],
  ['FLIGHT_LIVE_MIN_FETCH_MS', 'NaN'],
  ['FLIGHT_LIVE_BACKOFF_MS', '0'],
  ['FLIGHT_LIVE_MAX_BACKOFF_MS', '2147483648'],
  ['FLIGHT_TRACK_MAX_POINTS', '10001'],
])('refuses invalid polling configuration %s', (name, value) => {
  vi.stubEnv(name, value);
  expect(() => new FlightTrackerService({ name: 'invalid-fixture', enabled: true }))
    .toThrow('Invalid Flight Tracker numeric configuration: ' + name);
});
