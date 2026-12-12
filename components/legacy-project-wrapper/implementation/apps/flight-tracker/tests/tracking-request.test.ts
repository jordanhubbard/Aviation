import { PassThrough } from 'node:stream';
import { request, type IncomingMessage, type ServerResponse, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFlightTrackerServer } from '../src/index.ts';
import { FlightTrackerService } from '../src/service';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }) }));
let service: FlightTrackerService;
let server: Server;
let track: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  service = new FlightTrackerService({ name: 'tracking-request-fixture', enabled: true });
  service.replaceLiveFlights([{ icao24: 'abc123', callsign: 'SYNTHETIC', originCountry: 'Fixture',
    latitude: 0, longitude: 0, baroAltitude: null, geoAltitude: null, velocity: null,
    heading: null, onGround: true, lastContact: null, verticalRate: null }]);
  track = vi.spyOn(service, 'trackAircraft');
  server = createFlightTrackerServer(service, {});
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
  service.clearTracking();
  vi.restoreAllMocks();
});
async function listen() {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as { port: number }).port;
}
function call(port: number, body: Buffer | string, end = true) {
  return new Promise<{ status: number; body: unknown; connection?: string }>((resolve, reject) => {
    const client = request({ hostname: '127.0.0.1', port, method: 'POST', path: '/api/tracked',
      agent: false, headers: { 'content-type': 'application/json' } }, response => {
      let text = '';
      response.on('data', chunk => { text += chunk; });
      response.on('end', () => {
        resolve({ status: response.statusCode!, body: JSON.parse(text), connection: response.headers.connection });
        client.destroy();
      });
      response.on('error', reject);
    });
    client.on('error', reject);
    if (end) client.end(body); else client.write(body);
  });
}
function sizedJson(bytes: number) {
  const prefix = '{"icao24":"abc123","padding":"';
  const remaining = bytes - Buffer.byteLength(prefix + '"}');
  return prefix + 'é'.repeat(Math.floor(remaining / 2)) + (remaining % 2 ? 'x' : '') + '"}';
}
async function controlledHandler(body: string) {
  const incoming = new PassThrough();
  Object.assign(incoming, { method: 'POST', url: '/api/tracked', headers: {} });
  const response = { writeHead: vi.fn(), end: vi.fn(), setHeader: vi.fn(), destroyed: false };
  const handler = server.listeners('request')[0] as
    (req: IncomingMessage, res: ServerResponse) => Promise<void>;
  const settled = handler(incoming as unknown as IncomingMessage, response as unknown as ServerResponse);
  incoming.end(body);
  return { settled, response };
}

describe('controlled handler admission witnesses', () => {
  it('contains null JSON without an escaped handler rejection', async () => {
    const { settled, response } = await controlledHandler('null');
    await expect(settled).resolves.toBeUndefined();
    expect(response.writeHead.mock.calls[0][0]).toBe(400);
    expect(track).not.toHaveBeenCalled();
  });
  it('refuses an oversized valid body before calling tracking state', async () => {
    const { settled, response } = await controlledHandler(sizedJson(65537));
    await settled;
    expect(response.writeHead.mock.calls[0][0]).toBe(413);
    expect(track).not.toHaveBeenCalled();
  });
});

describe('loopback tracking request admission', () => {
  it.each(['', '{', 'null', '[]', 'true', '42', '"abc123"', '{}', '{"icao24":7}',
    '{"icao24":true}', '{"icao24":[]}', '{"icao24":{}}', '{"icao24":""}',
    '{"icao24":"zzzzzz"}', '{"icao24":"abc1234"}'])
    ('rejects invalid body %s without changing tracks', async body => {
      const port = await listen();
      expect((await call(port, body)).status).toBe(400);
      expect(track).not.toHaveBeenCalled();
      expect(service.getTrackedAircraft()).toEqual([]);
      expect((await call(port, '{"icao24":"abc123"}')).status).toBe(200);
    });
  it('preserves case/whitespace normalization and missing-flight status', async () => {
    const port = await listen();
    expect((await call(port, '{"icao24":" ABC123 "}')).status).toBe(200);
    expect(service.getTrackedAircraft().map(row => row.icao24)).toEqual(['abc123']);
    expect((await call(port, '{"icao24":"ffffff"}')).status).toBe(404);
    expect(service.getTrackedAircraft()).toHaveLength(1);
  });
  it('accepts exactly 65536 UTF-8 bytes', async () => {
    const port = await listen(), body = sizedJson(65536);
    expect(Buffer.byteLength(body)).toBe(65536);
    expect(body.length).toBeLessThan(65536);
    expect((await call(port, body)).status).toBe(200);
    expect(service.getTrackedAircraft()).toHaveLength(1);
  });
  it('refuses 65537 UTF-8 bytes and closes that connection', async () => {
    const port = await listen(), body = sizedJson(65537);
    expect(Buffer.byteLength(body)).toBe(65537);
    const response = await call(port, body);
    expect(response.status).toBe(413);
    expect(response.connection).toBe('close');
    expect(track).not.toHaveBeenCalled();
    expect(service.getTrackedAircraft()).toEqual([]);
  });
  it('refuses a chunked overflow before the sender ends its body', async () => {
    const port = await listen();
    expect((await call(port, sizedJson(65537), false)).status).toBe(413);
    expect(track).not.toHaveBeenCalled();
    expect((await call(port, '{"icao24":"abc123"}')).status).toBe(200);
  });
  it('settles an aborted partial request without a mutation and serves a later client', async () => {
    const port = await listen();
    const seen = new Promise<IncomingMessage>(resolve => server.once('request', incoming => {
      incoming.once('data', () => resolve(incoming));
    }));
    const client = request({ hostname: '127.0.0.1', port, method: 'POST', path: '/api/tracked', agent: false });
    client.on('error', () => {}); // This fixture deliberately aborts its own socket.
    client.write('{"icao24":');
    const incoming = await seen;
    const closed = new Promise<void>(resolve => incoming.once('close', resolve));
    client.destroy();
    await closed;
    expect(track).not.toHaveBeenCalled();
    expect(service.getTrackedAircraft()).toEqual([]);
    expect((await call(port, '{"icao24":"abc123"}')).status).toBe(200);
  });
});
