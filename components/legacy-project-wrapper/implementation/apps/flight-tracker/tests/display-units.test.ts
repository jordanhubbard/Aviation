import { request, type Server } from 'node:http';
import { once } from 'node:events';
import { createContext, runInContext } from 'node:vm';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { convert, speedConvert } from '@aviation/shared-sdk/aviation/navigation';
import { createFlightTrackerServer } from '../src/index.ts';
import { FlightTrackerService, type FlightState } from '../src/service';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }) }));
let service: FlightTrackerService;
let server: Server;
let port: number;
const sample = (extra: Partial<FlightState> = {}): FlightState => ({
  icao24: 'abc123', callsign: 'SYNTHETIC', originCountry: 'Fixture',
  longitude: 0, latitude: 0, baroAltitude: 2000, geoAltitude: 1000,
  velocity: 100, heading: 0, onGround: false, lastContact: null, verticalRate: null, ...extra,
});
beforeEach(async () => {
  service = new FlightTrackerService({ name: 'display-units-fixture', enabled: true });
  server = createFlightTrackerServer(service, {}); server.listen(0, '127.0.0.1');
  await once(server, 'listening'); port = (server.address() as { port: number }).port;
});
afterEach(async () => {
  server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  service.clearTracking(); vi.restoreAllMocks();
});
function get(path: string, targetPort = port, method = 'GET'): Promise<string> {
  return new Promise((resolve, reject) => {
    const client = request({ hostname: '127.0.0.1', port: targetPort, path, method, agent: false }, response => {
      let text = ''; response.setEncoding('utf8'); response.on('data', chunk => { text += chunk; });
      response.on('end', () => { response.statusCode === 200 ? resolve(text) : reject(new Error('Unexpected fixture response')); });
      response.on('error', reject);
    }); client.on('error', reject); client.end();
  });
}
async function bodies() {
  return { flights: JSON.parse(await get('/api/flights')), tracked: JSON.parse(await get('/api/tracked')) };
}
it.each([
  { geo: 1000, baro: 2000, velocity: 100, altitudeFt: 3280.84, speedKnots: 100 / 0.514444 },
  { geo: 0, baro: 2000, velocity: 0, altitudeFt: 0, speedKnots: 0 },
  { geo: null, baro: -100, velocity: null, altitudeFt: -328.084, speedKnots: null },
  { geo: null, baro: null, velocity: null, altitudeFt: null, speedKnots: null },
  { geo: NaN, baro: 500, velocity: Infinity, altitudeFt: null, speedKnots: null },
  { geo: Number.MAX_VALUE, baro: 0, velocity: Number.MAX_VALUE, altitudeFt: null, speedKnots: null },
])('projects current live/track values without changing raw state: $geo/$baro/$velocity', async row => {
  const flight = sample({ geoAltitude: row.geo, baroAltitude: row.baro, velocity: row.velocity });
  service.replaceLiveFlights([flight]); expect(service.trackAircraft(flight.icao24)).toBe(true);
  const liveBefore = structuredClone(service.getLiveFlights()), trackedBefore = structuredClone(service.getTrackedAircraft());
  const data = await bodies();
  for (const record of [data.flights.flights[0], data.tracked.tracked[0]]) {
    expect(record.display).toEqual({ altitudeFt: row.altitudeFt, speedKnots: row.speedKnots });
  }
  expect(data.flights.flights[0].baroAltitude).toBe(row.baro);
  expect(service.getLiveFlights()).toEqual(liveBefore); expect(service.getTrackedAircraft()).toEqual(trackedBefore);
});
it('uses unknown display values when a track has no current position', async () => {
  service.replaceLiveFlights([sample()]); service.trackAircraft('abc123');
  const track = service.getTrackedAircraft()[0];
  vi.spyOn(service, 'getTrackedAircraft').mockReturnValue([{ ...track, position: null }]);
  expect(JSON.parse(await get('/api/tracked')).tracked[0].display).toEqual({ altitudeFt: null, speedKnots: null });
});

class Element {
  children: Element[] = [];
  style: Record<string, string> = {};
  textContent = '';
  className = '';
  set innerHTML(_value: string) { this.children = []; }
  appendChild(child: Element) { this.children.push(child); }
  addEventListener() {}
}
// Execute the actual served main inline script with controlled DOM/map/network
// adapters. No external scripts, browser, provider, or application main is started.
async function view(data: Awaited<ReturnType<typeof bodies>>) {
  const html = await get('/');
  const script = /<script>\s*([\s\S]*?)<\/script>/.exec(html)?.[1]; expect(script).toBeTruthy();
  const ids = new Map<string, Element>(), tooltips: Array<Element | string> = [];
  const tooltipCalls = { bind: 0, update: 0 };
  const element = (id: string) => { if (!ids.has(id)) ids.set(id, new Element()); return ids.get(id)!; };
  const map = { setView() { return this; }, getBounds: () => ({ getSouth: () => -90,
    getWest: () => -180, getNorth: () => 90, getEast: () => 180 }), on() {}, removeLayer() {} };
  const marker = () => ({ setLatLng() {}, setIcon() {},
    bindTooltip(text: Element | string) { tooltipCalls.bind++; tooltips.push(text); },
    setTooltipContent(text: Element | string) { tooltipCalls.update++; tooltips.push(text); },
    on() {}, addTo() { return this; } });
  const context = createContext({ URLSearchParams,
    document: { getElementById: element, createElement: () => new Element() },
    L: { map: () => map, tileLayer: () => ({ addTo() {} }), divIcon: (value: unknown) => value,
      marker, polyline: () => ({ addTo() { return this; }, setLatLngs() {} }) },
    fetch: async (path: string) => {
      if (!path.startsWith('/api/flights?') && path !== '/api/tracked') throw new Error('Unexpected inline-script fixture request');
      return { ok: true, json: async () => path === '/api/tracked' ? data.tracked : data.flights };
    }, setInterval: () => 0,
  });
  runInContext(script!, context, { timeout: 1000 });
  for (let i = 0; i < 12; i++) await Promise.resolve();
  return { rows: element('tracked-body').children, tooltips, tooltipCalls,
    redraw(flights: unknown[]) {
      context.fixtureFlights = flights;
      runInContext('updateMarkers(fixtureFlights)', context, { timeout: 1000 });
    } };
}
it.each([
  { altitude: 12345.25, speed: 67.25, textAltitude: Math.round(12345.25).toLocaleString() + ' ft', textSpeed: '67 kt' },
  { altitude: 0, speed: 0, textAltitude: '0 ft', textSpeed: '0 kt' },
  { altitude: -123.25, speed: 12, textAltitude: '-123 ft', textSpeed: '12 kt' },
  { altitude: NaN, speed: Infinity, textAltitude: '—', textSpeed: '—' },
])('composes SDK results into tooltip/table without reconversion: $textAltitude/$textSpeed', async row => {
  const altitude = vi.spyOn(convert, 'metersToFeet').mockReturnValue(row.altitude);
  const speed = vi.spyOn(speedConvert, 'mpsToKnots').mockReturnValue(row.speed);
  service.replaceLiveFlights([sample({ geoAltitude: 10, velocity: 20 })]); service.trackAircraft('abc123');
  const data = await bodies(); expect(altitude).toHaveBeenCalledWith(10); expect(speed).toHaveBeenCalledWith(20);
  const rendered = await view(data);
  expect(rendered.rows).toHaveLength(1);
  expect(rendered.rows[0].children[1].textContent).toBe(row.textAltitude);
  expect(rendered.rows[0].children[2].textContent).toBe(row.textSpeed);
  expect((rendered.tooltips.at(-1) as Element).textContent).toBe('SYNTHETIC • ' + row.textAltitude + ' • Position time unknown');
});
it('does not infer display units from raw SI fields when the display projection is missing', async () => {
  service.replaceLiveFlights([sample()]); service.trackAircraft('abc123');
  const data = await bodies(); delete data.flights.flights[0].display; delete data.tracked.tracked[0].display;
  const rendered = await view(data);
  expect(rendered.rows[0].children[1].textContent).toBe('—'); expect(rendered.rows[0].children[2].textContent).toBe('—');
  expect((rendered.tooltips.at(-1) as Element).textContent).toBe('SYNTHETIC • — • Position time unknown');
});

it('preceding: passes markup-looking callsigns to an owned text node, not an HTML string', async () => {
  const callsign = '<img src=x onerror="providerExecuted=true">';
  service.replaceLiveFlights([sample({ callsign })]);
  const data = await bodies();
  const rendered = await view(data);
  const first = rendered.tooltips.at(-1);
  expect(first).toBeInstanceOf(Element);
  expect((first as Element).children).toEqual([]);
  expect((first as Element).textContent).toBe(callsign + ' • ' + Math.round(3280.84).toLocaleString() + ' ft • Position time unknown');
  data.flights.flights[0].callsign = '<svg onload="providerExecuted=true">';
  rendered.redraw(data.flights.flights);
  const next = rendered.tooltips.at(-1);
  expect(next).not.toBe(first);
  expect((next as Element).textContent).toContain('<svg onload=');
  expect((next as Element).children).toEqual([]);
  expect((first as Element).textContent).toContain('<img src=');
  expect(rendered.tooltipCalls.bind).toBe(1);
  expect(rendered.tooltipCalls.update).toBeGreaterThanOrEqual(1);
});

it('renders an empty-callsign fallback identity as literal tooltip text', async () => {
  const identity = '<b>fixture-identity</b>';
  service.replaceLiveFlights([sample({ icao24: identity, callsign: '', geoAltitude: null, baroAltitude: null })]);
  const rendered = await view(await bodies());
  const tooltip = rendered.tooltips.at(-1) as Element;
  expect(tooltip).toBeInstanceOf(Element);
  expect(tooltip.textContent).toBe(identity + ' • — • Position time unknown');
  expect(tooltip.children).toEqual([]);
});


it('publishes both cached operations without weakening registration authorization', async () => {
  const schema = JSON.parse(await get('/api/registration/openapi.json'));
  expect(Object.keys(schema.paths).sort()).toEqual(['/api/flights', '/api/registration/{registration}/position', '/api/tracked', '/api/tracked/{icao24}']);
  for (const path of ['/api/flights', '/api/tracked']) {
    expect(schema.paths[path].get.security).toEqual([]);
    expect(schema.paths[path].get.responses['200'].content['application/json'].schema.required).toContain('total');
  }
  expect(schema.paths['/api/registration/{registration}/position'].get.security).toEqual([{ registrationTrackingBearer: [] }]);
  expect(schema.components.schemas.DisplayUnits.required).toEqual(['altitudeFt', 'speedKnots']);
  const post = schema.paths['/api/tracked'].post;
  expect(post.operationId).toBe('trackCachedAircraft'); expect(post.security).toEqual([]);
  expect(post['x-max-request-body-bytes']).toBe(65536);
  expect(post.requestBody.content['application/json'].schema.$ref).toBe('#/components/schemas/TrackingSelector');
  const selector = schema.components.schemas.TrackingSelector;
  expect(selector.additionalProperties).toBe(true); expect(selector.required).toEqual(['icao24']);
  expect(new RegExp(selector.properties.icao24.pattern).test(' ABC123 ')).toBe(true);
  expect(new RegExp(selector.properties.icao24.pattern).test('zzzzzz')).toBe(false);
  expect(post.responses['413'].content['application/json'].schema.$ref).toBe('#/components/schemas/TrackingMutationError');
  const remove = schema.paths['/api/tracked/{icao24}'].delete;
  expect(remove.operationId).toBe('removeTrackedAircraft'); expect(remove.security).toEqual([]);
  expect(remove.responses['200'].content['application/json'].schema.$ref).toBe('#/components/schemas/TrackingRemoved');

});

it('retains cached paths when explicitly public registration mode is selected', async () => {
  const other = createFlightTrackerServer(service, { AVIATION_TRACKING_PUBLIC_READS: '1' });
  other.listen(0, '127.0.0.1'); await once(other, 'listening');
  try {
    const schema = JSON.parse(await get('/api/registration/openapi.json', (other.address() as { port: number }).port));
    expect(Object.keys(schema.paths).sort()).toEqual(['/api/flights', '/api/registration/{registration}/position', '/api/tracked', '/api/tracked/{icao24}']);
    for (const path of ['/api/flights', '/api/tracked', '/api/registration/{registration}/position']) expect(schema.paths[path].get.security).toEqual([]);
    expect(schema.paths['/api/tracked'].post.security).toEqual([]);
    expect(schema.paths['/api/tracked/{icao24}'].delete.security).toEqual([]);
  } finally { other.closeAllConnections(); await new Promise<void>(resolve => other.close(() => resolve())); }
});

it('preserves complete/partial query bounds and ignores no raw fields', async () => {
  const flight = sample(); service.replaceLiveFlights([flight]);
  const read = vi.spyOn(service, 'getLiveFlights');
  const partial = JSON.parse(await get('/api/flights?lamin=20'));
  expect(partial.flights).toHaveLength(1); expect(read).toHaveBeenLastCalledWith(undefined);
  const bounded = JSON.parse(await get('/api/flights?lamin=-1&lomin=-1&lamax=1&lomax=1'));
  expect(bounded.flights).toHaveLength(1);
  expect(read).toHaveBeenLastCalledWith({ lamin: -1, lomin: -1, lamax: 1, lomax: 1 });
  expect(bounded.flights[0]).toMatchObject(flight);
  expect(Number.isFinite(Date.parse(bounded.updatedAt))).toBe(true);
  expect(JSON.parse(await get('/api/flights?lamin=20&lomin=20&lamax=30&lomax=30')).flights).toEqual([]);
});


it.each(['/api/flights', '/api/tracked'])('preserves the legacy HTML fallback for unsupported PATCH %s', async path => {
  const liveRead = vi.spyOn(service, 'getLiveFlights');
  const trackedRead = vi.spyOn(service, 'getTrackedAircraft');
  const html = await get(path, port, 'PATCH');
  expect(html).toContain('<title>Flight Tracker</title>');
  expect(liveRead).not.toHaveBeenCalled(); expect(trackedRead).not.toHaveBeenCalled();
});
