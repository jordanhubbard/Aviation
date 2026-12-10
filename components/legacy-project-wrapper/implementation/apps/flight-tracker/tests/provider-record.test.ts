import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined }) }));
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
