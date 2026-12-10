import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { request } from 'node:http';
import { once } from 'node:events';
import { FlightTrackerService } from '../src/service';
import { createFlightTrackerServer } from '../src/index.ts';
const weather = vi.hoisted(() => vi.fn());
vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined }) }));
vi.mock('@aviation/shared-sdk', async importOriginal => ({
  ...await importOriginal<typeof import('@aviation/shared-sdk')>(), fetchMetarRaw: weather,
}));
const vector = ['abc123', 'SYNTHETIC', 'Fixture', null, 1, 0, 0, null, false, null, null, null, null, null];
const response = (states: unknown = [vector], status = 200) => ({
  ok: status === 200, status, headers: { get: () => '30' }, json: async () => ({ states }),
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(settle => { resolve = settle; });
  return { promise, resolve };
}
function pendingFeed() {
  const pending = deferred<Response>(), entered = deferred<void>();
  vi.mocked(global.fetch).mockImplementationOnce(() => { entered.resolve(); return pending.promise; });
  return { ...pending, entered: entered.promise };
}
let service: FlightTrackerService;
let internal: any;
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));
  weather.mockReset().mockResolvedValue(undefined);
  service = new FlightTrackerService({ name: 'feed-lifecycle-fixture', enabled: true });
  internal = service;
});
afterEach(async () => {
  if (service.getStatus().status === 'running') await service.stop();
  service.clearTracking();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function seed() {
  vi.mocked(global.fetch).mockResolvedValueOnce(response() as Response);
  await internal.pollLiveFlights();
  expect(service.trackAircraft('abc123')).toBe(true);
}
it('preceding: clears old flights and marks a track inactive on a successful empty snapshot', async () => {
  await seed();
  vi.mocked(global.fetch).mockResolvedValueOnce(response([]) as Response);
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getTrackedAircraft()[0]).toMatchObject({ isActive: false });
  expect(service.getTrackedAircraft()[0].history).toHaveLength(1);
});
it('preceding: refuses a delayed feed response after an actual service stop', async () => {
  await service.start();
  const pending = pendingFeed();
  const poll = internal.pollLiveFlights();
  await pending.entered;
  const signal = vi.mocked(global.fetch).mock.calls.at(-1)![1]!.signal!;
  expect(signal.aborted).toBe(false);
  await service.stop();
  expect(signal.aborted).toBe(true);
  pending.resolve(response() as Response); // Deliberately ignore abort to verify the write fence too.
  await poll;
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getTrackedAircraft()).toEqual([]);
});
it('preceding: refuses a delayed weather response after clear and stops the old airport sequence', async () => {
  const pending = deferred<string>();
  weather.mockReturnValueOnce(pending.promise);
  const poll = internal.updateAirportWeather(['KSFO', 'KJFK']);
  service.clearTracking();
  pending.resolve('KSFO 251200Z 00000KT 10SM CLR 15/10 A3000');
  await poll;
  expect(service.getAirportConditions('KSFO')).toBeUndefined();
  expect(weather).toHaveBeenCalledTimes(1);
});
it('accepts provider null states as an empty snapshot', async () => {
  await seed();
  vi.mocked(global.fetch).mockResolvedValueOnce(response(null) as Response);
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getTrackedAircraft()[0].isActive).toBe(false);
});
it.each([429, 503])('retains the previous receipt and history on HTTP %s', async status => {
  await seed();
  const before = service.getLiveFeedStatus();
  vi.setSystemTime(Date.now() + 1000);
  vi.mocked(global.fetch).mockResolvedValueOnce(response([], status) as Response);
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toHaveLength(1);
  expect(service.getTrackedAircraft()[0].history).toHaveLength(1);
  expect(service.getLiveFeedStatus()).toEqual({ status: status === 429 ? 'throttled' : 'unavailable', receivedAt: before.receivedAt });
});
it('distinguishes a malformed envelope from an empty snapshot', async () => {
  await seed();
  const before = service.getLiveFeedStatus();
  vi.mocked(global.fetch).mockResolvedValueOnce({ ...response(), json: async () => ({}) } as Response);
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toHaveLength(1);
  expect(service.getLiveFeedStatus()).toEqual({ status: 'unavailable', receivedAt: before.receivedAt });
});
it('records receipt only after JSON settles and exposes a defensive metadata snapshot', async () => {
  const pending = deferred<{ states: unknown[] }>();
  vi.mocked(global.fetch).mockResolvedValueOnce({ ...response(), json: () => pending.promise } as Response);
  const poll = internal.pollLiveFlights();
  await Promise.resolve();
  vi.setSystemTime(new Date('2026-11-25T12:00:10Z'));
  pending.resolve({ states: [vector] });
  await poll;
  const state = service.getLiveFeedStatus();
  expect(state).toEqual({ status: 'available', receivedAt: '2026-11-25T12:00:10.000Z' });
  state.receivedAt = 'changed outside service';
  expect(service.getLiveFeedStatus().receivedAt).toBe('2026-11-25T12:00:10.000Z');
});
it('refuses a response whose JSON settles after clear', async () => {
  const pending = deferred<{ states: unknown[] }>();
  const entered = deferred<void>();
  vi.mocked(global.fetch).mockResolvedValueOnce({ ...response(), json: () => { entered.resolve(); return pending.promise; } } as Response);
  const poll = internal.pollLiveFlights();
  await entered.promise;
  service.clearTracking();
  pending.resolve({ states: [vector] });
  await poll;
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getLiveFeedStatus()).toEqual({ status: 'unknown', receivedAt: null });
});
it('prevents an old rate limit from throttling a new lifetime', async () => {
  const pending = pendingFeed();
  const old = internal.pollLiveFlights();
  await pending.entered;
  service.clearTracking();
  pending.resolve(response([], 429) as Response);
  await old;
  vi.mocked(global.fetch).mockResolvedValueOnce(response() as Response);
  await internal.pollLiveFlights();
  expect(service.getLiveFlights()).toHaveLength(1);
  expect(service.getLiveFeedStatus().status).toBe('available');
});
it('prevents old completion from releasing a newer in-flight request', async () => {
  const first = pendingFeed();
  const old = internal.pollLiveFlights();
  await first.entered;
  service.clearTracking();
  const second = pendingFeed();
  const current = internal.pollLiveFlights();
  await second.entered;
  expect(global.fetch).toHaveBeenCalledTimes(2);
  first.resolve(response() as Response);
  await old;
  await internal.pollLiveFlights();
  expect(global.fetch).toHaveBeenCalledTimes(2);
  second.resolve(response([]) as Response);
  await current;
  expect(service.getLiveFlights()).toEqual([]);
  expect(service.getLiveFeedStatus().status).toBe('available');
});
it('leaves another instance unaffected by a clear', async () => {
  const other = new FlightTrackerService({ name: 'separate-feed-fixture', enabled: true });
  const pending = pendingFeed();
  const poll = (other as any).pollLiveFlights();
  await pending.entered;
  service.clearTracking();
  pending.resolve(response() as Response);
  await poll;
  expect(other.getLiveFlights()).toHaveLength(1);
  other.clearTracking();
});
it('HTTP reads preserve receipt time rather than manufacturing a new observation time', async () => {
  await seed();
  const received = service.getLiveFeedStatus().receivedAt;
  vi.useRealTimers();
  const server = createFlightTrackerServer(service, {});
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const call = () => new Promise<any>((resolve, reject) => {
    const client = request({ hostname: '127.0.0.1', port: (server.address() as { port: number }).port, path: '/api/flights', agent: false }, res => {
      let body = ''; res.on('data', chunk => { body += chunk; });
      res.on('end', () => resolve(JSON.parse(body))); res.on('error', reject);
    });
    client.on('error', reject); client.end();
  });
  try {
    const first = await call(), second = await call();
    expect(first.feed).toEqual({ status: 'available', receivedAt: received });
    expect(first.updatedAt).toBe(received);
    expect(second.updatedAt).toBe(received);
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
});

it('keeps future scheduled polling active after a clear in the same running lifetime', async () => {
  await service.start();
  service.clearTracking();
  vi.mocked(global.fetch).mockResolvedValueOnce(response() as Response);
  await vi.advanceTimersByTimeAsync(Number(process.env.FLIGHT_LIVE_POLL_MS));
  expect(service.getLiveFlights()).toHaveLength(1);
  expect(service.getLiveFeedStatus().status).toBe('available');
});
it('refuses old timer callbacks after a real stop/restart', async () => {
  const schedule = vi.spyOn(global, 'setInterval');
  await service.start();
  const old = schedule.mock.calls.map(args => args[0]);
  expect(old).toHaveLength(2);
  await service.stop();
  await service.start();
  const calls = vi.mocked(global.fetch).mock.calls.length;
  for (const callback of old) {
    expect(typeof callback).toBe('function');
    (callback as () => void)();
  }
  await Promise.resolve();
  expect(global.fetch).toHaveBeenCalledTimes(calls);
});

it('clears an old provider receipt when a snapshot is admitted explicitly', async () => {
  await seed();
  expect(service.getLiveFeedStatus().status).toBe('available');
  service.replaceLiveFlights(service.getLiveFlights());
  expect(service.getLiveFeedStatus()).toEqual({ status: 'unknown', receivedAt: null });
});
