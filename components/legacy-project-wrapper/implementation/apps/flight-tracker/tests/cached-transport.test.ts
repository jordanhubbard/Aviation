import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createServer, request, type Server } from 'node:http';
import { once } from 'node:events';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { FlightTrackerService } from '../src/service';
import { createFlightTrackerServer } from '../src/index.ts';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }) }));
const metaRequire = createRequire(new URL('../../meta-app/package.json', import.meta.url));
const { createGateway, sendJson } = await import('../../meta-app/gateway.mjs');
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(metaRequire.resolve('@modelcontextprotocol/client')).href);

// The global fetch remains the provider-denial mock installed by test policy.
// This bounded, HTTP-only carrier connects the actual loopback HTTP/MCP servers.
const loopbackFetch: typeof fetch = (input, init = {}) => new Promise((resolve, reject) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password) {
    reject(new Error('Fixture transport requires an owned loopback HTTP origin')); return;
  }
  if (init.body !== undefined && init.body !== null && typeof init.body !== 'string') {
    reject(new Error('Fixture transport requires a JSON string body')); return;
  }
  if (typeof init.body === 'string' && Buffer.byteLength(init.body) > 4 * 1024 * 1024) {
    reject(new Error('Fixture request exceeds the MCP bound')); return;
  }
  const client = request(url, { method: init.method || 'GET', headers: Object.fromEntries(new Headers(init.headers).entries()),
    agent: false, signal: init.signal || undefined }, response => {
    const chunks: Buffer[] = []; let size = 0;
    response.on('data', chunk => {
      size += chunk.length;
      if (size > 4 * 1024 * 1024) { response.destroy(new Error('Fixture response exceeds the MCP bound')); return; }
      chunks.push(Buffer.from(chunk));
    });
    response.on('error', reject);
    response.on('end', () => {
      const headers = new Headers();
      for (const [name, value] of Object.entries(response.headers)) if (value !== undefined) {
        headers.set(name, Array.isArray(value) ? value.join(', ') : value);
      }
      const status = response.statusCode || 500;
      resolve(new Response([204, 205, 304].includes(status) ? null : Buffer.concat(chunks), { status, headers }));
    });
  });
  client.on('error', reject); if (init.body) client.write(init.body); client.end();
});

let service: FlightTrackerService;
let servers: Server[];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-04T00:00:00Z'));
  vi.stubEnv('FLIGHT_LIVE_MIN_FETCH_MS', '0');
  vi.stubEnv('OPENSKY_USERNAME', undefined); vi.stubEnv('OPENSKY_PASSWORD', undefined);
  service = new FlightTrackerService({ name: 'cached-transport-fixture', enabled: true }); servers = [];
});
afterEach(async () => {
  for (const server of servers.reverse()) {
    server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve()));
  }
  service.clearTracking(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks();
});
async function listen(server: Server) {
  servers.push(server); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  return 'http://127.0.0.1:' + (server.address() as { port: number }).port;
}
const row = (id: unknown = '  AbC123  ', ground: unknown = false) =>
  [id, '<img onerror="fixture=true">', 'Fixture', null, 0, 0, 0, 0, ground, 0, 0, 0, null, 0];

it('uses provider position time across cached reads, tracked history and local replacements', async () => {
  const origin = await listen(createFlightTrackerServer(service, {}));
  const now = Date.now();
  const seconds = Math.floor(now / 1000);
  const vector = (id: string, observed: unknown) => {
    const state = row(id);
    state[3] = observed;
    state[4] = seconds;
    return state;
  };
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({
    states: [
      vector('abc123', seconds - 15),
      vector('def456', null),
      vector('aaa111', seconds + 1),
      vector('bbb222', String(seconds)),
      vector('ccc333', seconds - 0.5),
    ],
  })));
  await (service as any).pollLiveFlights();
  expect(service.trackAircraft('abc123')).toBe(true);

  const unknown = { observedAt: null, ageSeconds: null, freshness: 'unknown' };
  const observedAt = new Date(now - 15000).toISOString();
  const live = await (await loopbackFetch(origin + '/api/flights')).json();
  expect(live.flights.map((flight: any) => flight.positionObservation)).toEqual([
    { observedAt, ageSeconds: 15, freshness: 'recent' }, unknown, unknown, unknown, unknown,
  ]);
  expect(live.flights[0].lastContact).toBe(seconds);

  vi.setSystemTime(now + 1);
  const tracked = (await (await loopbackFetch(origin + '/api/tracked')).json()).tracked[0];
  expect(tracked.positionObservation).toEqual({ observedAt, ageSeconds: 15, freshness: 'stale' });
  expect(tracked.position.observedAt).toBe(observedAt);
  expect(tracked.position.timestamp).toBe(new Date(now).toISOString());

  service.replaceLiveFlights(service.getLiveFlights());
  const replacement = await (await loopbackFetch(origin + '/api/flights')).json();
  expect(replacement.snapshotReceipt.source).toBe('local');
  expect(replacement.flights.every((flight: any) =>
    flight.positionObservation.freshness === 'unknown')).toBe(true);
});

it.each([false, true])('projects admitted provider records through real HTTP/gateway/MCP (public registration %j)', async publicReads => {
  const privatePlugin = { id: 'private-fixture-plugin', name: 'Fixture', version: '1', initialize: vi.fn(), destroy: vi.fn() };
  service.registerPlugin(privatePlugin); expect(privatePlugin.initialize).not.toHaveBeenCalled();
  const app = createFlightTrackerServer(service, publicReads ? { AVIATION_TRACKING_PUBLIC_READS: '1' } : {});
  const observedCredentials: (string | undefined)[] = [];
  app.on('request', request => observedCredentials.push(request.headers.authorization));
  const origin = await listen(app);
  const gateway = createGateway({ bindings: { tracking: { origin } } });
  const edge = await listen(createServer(async (request, response) => {
    if (!(await gateway.handle(request, response))) sendJson(response, 404, {});
  }));
  const client = new Client({ name: 'actual-provider-cache', version: '1' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), {
      fetch: loopbackFetch, requestInit: { headers: { authorization: 'Bearer transport-only-fixture' } },
    }));
    const catalog = await (await loopbackFetch(edge + '/api/v1/services')).json();
    const entry = catalog.services.find((value: any) => value.namespace === 'tracking');
    const schema = await (await loopbackFetch(origin + entry.openapi.path)).json();
    expect(Object.keys(schema.paths).sort()).toEqual(['/api/flights', '/api/registration/{registration}/position', '/api/tracked', '/api/tracked/{icao24}']);
    expect(schema.paths['/api/registration/{registration}/position'].get.security).toEqual(publicReads ? [] : [{ registrationTrackingBearer: [] }]);
    const flightSchema = schema.paths['/api/flights'].get.responses[200].content['application/json'].schema;
    expect(flightSchema.properties.snapshotReceipt.type).toEqual(['object', 'null']);
    expect(flightSchema.properties.snapshotReceipt.properties.source.enum).toEqual(['opensky', 'local']);
    expect(await (await loopbackFetch(edge + entry.openapi.http)).json()).toEqual(schema);
    expect(JSON.parse((await client.readResource({ uri: entry.openapi.resource })).contents[0].text)).toEqual(schema);
    expect(JSON.parse((await client.callTool({ name: entry.openapi.describeTool, arguments: {} })).content[0].text)).toEqual(schema);
    const positionTime = Date.now() - 5000;
    const observedAt = new Date(positionTime).toISOString();
    const admitted = row();
    admitted[3] = positionTime / 1000;
    expect(schema.components.schemas.PositionObservation.properties.freshness.enum)
      .toEqual(['recent', 'stale', 'unknown']);
    let expectedReceiptTime = new Date().toISOString();
    async function compare() {
      const before = structuredClone({ live: service.getLiveFlights(), tracked: service.getTrackedAircraft() });
      for (const path of ['/api/flights', '/api/tracked']) {
        const direct = await loopbackFetch(origin + path), http = await loopbackFetch(edge + '/api/v1/tracking' + path);
        const tool = (await client.callTool({ name: 'v1.tracking.request', arguments: { path } })).structuredContent;
        expect(direct.status).toBe(200); expect(http.status).toBe(200); expect(tool.status).toBe(200);
        const bodies = [await direct.json(), await http.json(), JSON.parse(tool.body)];
        if (path === '/api/flights') for (const body of bodies) {
          expect(Number.isFinite(Date.parse(body.updatedAt))).toBe(true); delete body.updatedAt;
          expect(body.snapshotReceipt).toEqual({ source: 'opensky', receivedAt: expectedReceiptTime });
        }
        expect(bodies[1]).toEqual(bodies[0]); expect(bodies[2]).toEqual(bodies[0]);
        const key = path === '/api/flights' ? 'flights' : 'tracked';
        const contract = schema.components.schemas[path === '/api/flights' ? 'CachedLiveFlight' : 'CachedTrackedAircraft'];
        for (const record of bodies[0][key]) {
          for (const field of contract.required) expect(Object.hasOwn(record, field)).toBe(true);
          expect(record.display).toEqual({ altitudeFt: 0, speedKnots: 0 });
          const ageSeconds = (Date.now() - positionTime) / 1000;
          expect(record.positionObservation).toEqual({
            observedAt, ageSeconds, freshness: ageSeconds <= 15 ? 'recent' : 'stale',
          });
          if (path === '/api/tracked') expect(record.position.observedAt).toBe(observedAt);
        }
      }
      expect({ live: service.getLiveFlights(), tracked: service.getTrackedAircraft() }).toEqual(before);
    }
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: [admitted, row('bad-id'), row('def456', 'false')] })));
    await (service as any).pollLiveFlights(); expect(service.getLiveFlights().map(value => value.icao24)).toEqual(['abc123']);
    async function mutation(method: string, path: string, body: string | undefined, status: number) {
      const headers = { 'content-type': 'application/json' };
      const direct = await loopbackFetch(origin + path, { method, headers, body });
      const http = await loopbackFetch(edge + '/api/v1/tracking' + path, { method, headers, body });
      const tool = (await client.callTool({ name: 'v1.tracking.request',
        arguments: { path, method, headers, ...(body === undefined ? {} : { body }) } })).structuredContent;
      expect([direct.status, http.status, tool.status]).toEqual([status, status, status]);
      const expected = await direct.json();
      expect(await http.json()).toEqual(expected); expect(JSON.parse(tool.body)).toEqual(expected);
      return expected;
    }
    for (const value of ['{', 'null', '[]', JSON.stringify({ icao24: 7 }), JSON.stringify({ icao24: 'zzzzzz' })]) {
      await mutation('POST', '/api/tracked', value, 400);
      expect(service.getTrackedAircraft()).toEqual([]);
    }
    await mutation('POST', '/api/tracked', JSON.stringify({ icao24: 'ffffff' }), 404);
    const prefix = '{"icao24":" ABC123 ","padding":"';
    const sized = (bytes: number) => prefix + 'x'.repeat(bytes - Buffer.byteLength(prefix + '"}')) + '"}';
    for (const bytes of [65537, 131072]) {
      const body = sized(bytes); expect(Buffer.byteLength(body)).toBe(bytes);
      await mutation('POST', '/api/tracked', body, 413);
      expect(service.getTrackedAircraft()).toEqual([]);
    }
    await mutation('POST', '/api/tracked', sized(65536), 200);
    expect(service.getTrackedAircraft().map(value => value.icao24)).toEqual(['abc123']);
    await mutation('POST', '/api/tracked', JSON.stringify({ icao24: ' ABC123 ' }), 200);
    expect(service.getTrackedAircraft()).toHaveLength(1);
    await mutation('DELETE', '/api/tracked/ABC123', undefined, 200);
    expect(service.getTrackedAircraft()).toEqual([]);
    await mutation('DELETE', '/api/tracked/ABC123', undefined, 200);
    await mutation('DELETE', '/api/tracked/not-a-hex-id', undefined, 200);
    await mutation('DELETE', '/api/tracked/', undefined, 400);
    await mutation('POST', '/api/tracked', JSON.stringify({ icao24: 'abc123' }), 200);
    await compare();
    const history = structuredClone(service.getTrackedAircraft()[0].history);
    const elapsed = vi.spyOn(performance, 'now').mockReturnValue(0);
    vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 429 }));
    await (service as any).refreshLiveFlights(); await compare();
    const callsBeforeBlockedPoll = vi.mocked(fetch).mock.calls.length;
    await (service as any).refreshLiveFlights();
    expect(fetch).toHaveBeenCalledTimes(callsBeforeBlockedPoll);
    elapsed.mockReturnValue(15_000);
    vi.setSystemTime(Date.now() + 15_000);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: {} })));
    await (service as any).refreshLiveFlights(); await compare();
    expect(warning).toHaveBeenCalledExactlyOnceWith('Invalid Flight Tracker provider response');
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: [] })));
    expectedReceiptTime = new Date().toISOString();
    await (service as any).pollLiveFlights(); await compare();
    expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()[0]).toMatchObject({ isActive: false, history });
    const hidden = await loopbackFetch(origin + '/api/plugin-status');
    expect(hidden.headers.get('content-type')).toContain('text/html');
    expect(await hidden.text()).not.toContain('cleanupFailed');
    expect(service.getPluginStatus()).toEqual({ registered: 1, owned: 0, cleanupFailed: false });
    expect(privatePlugin.initialize).not.toHaveBeenCalled(); expect(privatePlugin.destroy).not.toHaveBeenCalled();
    expect(observedCredentials.every(value => value === undefined)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(4);
    for (const [url, options] of vi.mocked(fetch).mock.calls) {
      expect(new URL(String(url)).origin).toBe('https://opensky-network.org');
      expect((options?.headers as Record<string, string>).Authorization).toBeUndefined();
    }
  } finally { await client.close(); await gateway.close(); }
});

it('preserves the admitted snapshot timestamp across cached reads', async () => {
  const origin = await listen(createFlightTrackerServer(service, {}));
  const read = async () => (await loopbackFetch(origin + '/api/flights')).json();
  expect((await read()).snapshotReceipt).toBeNull();
  const admittedAt = new Date('2026-12-04T00:00:00Z');
  vi.setSystemTime(admittedAt);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: [row()] })));
  await (service as any).pollLiveFlights();
  expect(service.getLiveFlights()).toHaveLength(1);

  const first = await read();
  const secondReadAt = new Date(admittedAt.getTime() + 5_000);
  vi.setSystemTime(secondReadAt);
  const second = await read();
  expect(first.snapshotReceipt).toEqual({ source: 'opensky', receivedAt: admittedAt.toISOString() });
  expect(second.snapshotReceipt).toEqual(first.snapshotReceipt);
  expect(second.updatedAt).toBe(secondReadAt.toISOString());

  vi.mocked(fetch).mockResolvedValueOnce(new Response('{}'));
  await (service as any).pollLiveFlights();
  expect((await read()).snapshotReceipt).toEqual(first.snapshotReceipt);

  vi.mocked(fetch).mockResolvedValueOnce(new Response('{"states":null}'));
  await (service as any).pollLiveFlights();
  expect(await read()).toMatchObject({
    flights: [], snapshotReceipt: { source: 'opensky', receivedAt: secondReadAt.toISOString() },
  });
  service.replaceLiveFlights([]);
  expect((await read()).snapshotReceipt).toEqual({ source: 'local', receivedAt: secondReadAt.toISOString() });
  service.clearTracking();
  expect((await read()).snapshotReceipt).toBeNull();
});

it.each(['clear', 'replace'])('fences a provider completion after local %s', async operation => {
  const origin = await listen(createFlightTrackerServer(service, {}));
  let finish!: (response: Response) => void;
  let signalAdmission!: () => void;
  const admission = new Promise<void>(resolve => { signalAdmission = resolve; });
  vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => {
    finish = resolve;
    signalAdmission();
  }));
  const poll = (service as any).pollLiveFlights();
  await admission;
  if (operation === 'clear') service.clearTracking();
  else service.replaceLiveFlights([]);
  finish(new Response(JSON.stringify({ states: [row()] })));
  await poll;

  const view = await (await loopbackFetch(origin + '/api/flights')).json();
  expect(view.flights).toEqual([]);
  expect(view.snapshotReceipt).toEqual(operation === 'clear' ? null : {
    source: 'local', receivedAt: new Date().toISOString(),
  });
});

it('preserves tracked observations on cooldown and refused polls', async () => {
  const origin = await listen(createFlightTrackerServer(service, {}));
  const read = async () => (await loopbackFetch(origin + '/api/tracked')).json();
  const elapsed = vi.spyOn(performance, 'now').mockReturnValue(0);
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ states: [row()] })));
  await (service as any).pollLiveFlights();
  expect(service.trackAircraft('abc123')).toBe(true);
  const original = (await read()).tracked;
  expect(original[0]).toMatchObject({ isActive: true, history: [{ latitude: 0, longitude: 0 }] });

  vi.setSystemTime(Date.now() + 5_000);
  vi.mocked(fetch).mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '30' } }));
  await (service as any).pollLiveFlights();
  const throttled = (await read()).tracked;
  vi.setSystemTime(Date.now() + 5_000);
  await (service as any).pollLiveFlights();
  const skipped = (await read()).tracked;
  expect(fetch).toHaveBeenCalledTimes(2);

  elapsed.mockReturnValue(30_000);
  vi.setSystemTime(Date.now() + 20_000);
  vi.mocked(fetch).mockResolvedValueOnce(new Response('{}'));
  await (service as any).pollLiveFlights();
  expect(fetch).toHaveBeenCalledTimes(3);
  const refused = (await read()).tracked;
  expect({ throttled, skipped, refused }).toEqual({
    throttled: original, skipped: original, refused: original,
  });
});
