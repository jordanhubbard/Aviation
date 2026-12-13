import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';
import type { G1000Plugin } from '../src/plugin-interface';

vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }) }));
let service: FlightTrackerService;
beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubEnv('FLIGHT_TRACK_DEMO', undefined);
  vi.stubEnv('FLIGHT_LIVE_POLL_MS', '10000');
  vi.mocked(fetch).mockResolvedValue({ ok: true, status: 200,
    headers: { get: () => null }, json: async () => ({ states: [] }) } as unknown as Response);
  service = new FlightTrackerService({ name: 'plugin-owner-fixture', enabled: true });
});
afterEach(async () => {
  if (service.getStatus().status === 'running') await service.stop().catch(() => {});
  service.clearTracking(); vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks();
});
function plugin(id: string, events: string[] = []) {
  return { id, name: 'Synthetic plugin', version: '1',
    initialize: vi.fn(async () => { events.push(id + ':initialize'); }),
    destroy: vi.fn(async () => { events.push(id + ':destroy'); }),
  };
}
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(settle => { resolve = settle; });
  return { promise, resolve };
}
// The precursor drops initializer promises. Attach a handler at creation so a
// desired-refusal witness cannot create an unhandled rejection in the test host.
function rejected() {
  const promise = Promise.reject(new Error('private-plugin-error'));
  void promise.catch(() => {}); return promise;
}
async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
it('registration defers callbacks and exposes a defensive ownership snapshot', () => {
  const item = plugin('first'); service.registerPlugin(item);
  expect(item.initialize).not.toHaveBeenCalled(); expect(item.destroy).not.toHaveBeenCalled();
  const status = service.getPluginStatus(); expect(status).toEqual({ registered: 1, owned: 0, cleanupFailed: false });
  status.registered = 99; expect(service.getPluginStatus().registered).toBe(1);
});
it.each([
  null, { id: '' }, { id: '   ' }, { id: 'x'.repeat(129) },
  { id: 'valid', initialize: null, destroy: async () => {} },
  { id: 'valid', initialize: async () => {}, destroy: null },
])('refuses invalid registration without invoking code (%j)', input => {
  const valid = plugin('valid');
  const candidate = input === null ? null : { ...valid, ...input };
  expect(() => service.registerPlugin(candidate as unknown as G1000Plugin)).toThrowError(/^Invalid Flight Tracker plugin registration$/);
  expect(valid.initialize).not.toHaveBeenCalled();
});
it('refuses duplicate stable identity and the same object after its id changes', () => {
  const item = plugin('first'); service.registerPlugin(item);
  expect(() => service.registerPlugin(plugin('first'))).toThrowError(/^Invalid Flight Tracker plugin registration$/);
  item.id = 'changed';
  expect(() => service.registerPlugin(item)).toThrowError(/^Invalid Flight Tracker plugin registration$/);
  expect(() => service.registerPlugin(plugin('first'))).toThrow();
  expect(item.initialize).not.toHaveBeenCalled();
});
it('refuses a plugin whose property getter starts the service during registration', async () => {
  const item = plugin('late');
  let startup: Promise<void> | undefined;
  Object.defineProperty(item, 'id', {
    get() {
      startup = service.start();
      return 'late';
    },
  });

  try {
    expect(() => service.registerPlugin(item)).toThrowError(
      /^Flight Tracker plugin registration requires a clean stopped service$/,
    );
  } finally {
    await startup;
  }

  expect(service.getStatus().status).toBe('running');
  expect(service.getPluginStatus()).toEqual({ registered: 0, owned: 0, cleanupFailed: false });
  expect(item.initialize).not.toHaveBeenCalled();
  expect(item.destroy).not.toHaveBeenCalled();
});
it('awaits ordered initialization before any polling and refuses registration during startup', async () => {
  const events: string[] = [], gate = deferred(), first = plugin('first', events), second = plugin('second', events);
  first.initialize.mockImplementation(() => { events.push('first:initialize'); return gate.promise; });
  service.registerPlugin(first); service.registerPlugin(second);
  const start = service.start();
  try {
    await flush(); expect(events).toEqual(['first:initialize']); expect(service.getStatus().status).toBe('starting');
    expect(fetch).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
    expect(() => service.registerPlugin(plugin('late'))).toThrowError(/^Flight Tracker plugin registration requires a clean stopped service$/);
  } finally { gate.resolve(); await start; }
  expect(events).toEqual(['first:initialize', 'second:initialize']); expect(fetch).toHaveBeenCalled();
  expect(first.initialize.mock.calls[0][0]).toEqual({ service });
});
it('refuses registration while running', async () => {
  await service.start(); const item = plugin('late');
  expect(() => service.registerPlugin(item)).toThrowError(/^Flight Tracker plugin registration requires a clean stopped service$/);
  expect(item.initialize).not.toHaveBeenCalled();
});
it('refuses reentrant registration from both initialization and cleanup callbacks', async () => {
  const item = plugin('first');
  const refuse = () => {
    expect(() => service.registerPlugin(plugin('late'))).toThrowError(/^Flight Tracker plugin registration requires a clean stopped service$/);
    return Promise.resolve();
  };
  item.initialize.mockImplementation(refuse); item.destroy.mockImplementation(refuse);
  service.registerPlugin(item); await service.start(); await service.stop();
  expect(service.getPluginStatus().registered).toBe(1);
});
it('clears polling/state before awaited reverse cleanup and refuses registration while stopping', async () => {
  const events: string[] = [], gate = deferred(), first = plugin('first', events), second = plugin('second', events);
  service.registerPlugin(first); service.registerPlugin(second); await service.start();
  second.destroy.mockImplementation(() => {
    events.push('second:destroy'); expect(vi.getTimerCount()).toBe(0);
    expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()).toEqual([]);
    expect(service.getTrackedFlights()).toEqual([]); expect(service.getAirportConditions('KSFO')).toBeUndefined(); return gate.promise;
  });
  const stopping = service.stop();
  try {
    await flush(); expect(events).toEqual(['first:initialize', 'second:initialize', 'second:destroy']);
    expect(service.getStatus().status).toBe('stopping'); expect(first.destroy).not.toHaveBeenCalled();
    expect(() => service.registerPlugin(plugin('late'))).toThrowError(/^Flight Tracker plugin registration requires a clean stopped service$/);
  } finally { gate.resolve(); await stopping; }
  expect(events.at(-1)).toBe('first:destroy'); expect(service.getPluginStatus()).toEqual({ registered: 2, owned: 0, cleanupFailed: false });
});
it('initializes/destroys exactly once per successful lifetime and permits new stopped registration', async () => {
  const first = plugin('first'); service.registerPlugin(first); await service.start(); await service.stop();
  const second = plugin('second'); service.registerPlugin(second); await service.start(); await service.stop();
  expect(first.initialize).toHaveBeenCalledTimes(2); expect(first.destroy).toHaveBeenCalledTimes(2);
  expect(second.initialize).toHaveBeenCalledTimes(1); expect(second.destroy).toHaveBeenCalledTimes(1);
});
it.each(['sync', 'async'])('rolls back a partially failed %s initializer in reverse order without polling', async mode => {
  const events: string[] = [], first = plugin('first', events), second = plugin('second', events), third = plugin('third', events);
  second.initialize.mockImplementation(() => { events.push('second:initialize'); if (mode === 'sync') throw new Error('private-plugin-error'); return rejected(); });
  service.registerPlugin(first); service.registerPlugin(second); service.registerPlugin(third);
  await expect(service.start()).rejects.toThrowError(/^Flight Tracker startup failed$/);
  expect(events).toEqual(['first:initialize', 'second:initialize', 'second:destroy', 'first:destroy']);
  expect(third.initialize).not.toHaveBeenCalled(); expect(third.destroy).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  expect(service.getStatus()).toMatchObject({ status: 'failed', lastError: 'Flight Tracker startup failed' });
  expect(service.getPluginStatus().owned).toBe(0); service.reset();
  second.initialize.mockResolvedValue(); await service.start(); await service.stop();
  expect(third.initialize).toHaveBeenCalledTimes(1);
});
it('rolls back plugins and timers when later startup work fails', async () => {
  const item = plugin('first'); service.registerPlugin(item);
  vi.spyOn(service as any, 'pollFlightData').mockRejectedValueOnce(new Error('private-poll-error'));
  await expect(service.start()).rejects.toThrowError(/^Flight Tracker startup failed$/);
  expect(item.destroy).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
  expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()).toEqual([]);
    expect(service.getTrackedFlights()).toEqual([]); expect(service.getAirportConditions('KSFO')).toBeUndefined();
});
it.each(['sync', 'async'])('continues reverse cleanup after a %s failure and refuses a false reset', async mode => {
  const events: string[] = [], first = plugin('first', events), second = plugin('second', events), third = plugin('third', events);
  second.destroy.mockImplementation(() => { events.push('second:destroy'); if (mode === 'sync') throw new Error('private-plugin-error'); return rejected(); });
  service.registerPlugin(first); service.registerPlugin(second); service.registerPlugin(third); await service.start();
  await expect(service.stop()).rejects.toThrowError(/^Flight Tracker plugin cleanup failed$/);
  expect(events.slice(-3)).toEqual(['third:destroy', 'second:destroy', 'first:destroy']);
  expect(service.getPluginStatus()).toEqual({ registered: 3, owned: 1, cleanupFailed: true });
  expect(() => service.reset()).toThrowError(/^Flight Tracker plugin cleanup remains unresolved$/);
  expect(() => service.registerPlugin(plugin('late'))).toThrow(); await expect(service.start()).rejects.toThrow();
  expect(second.destroy).toHaveBeenCalledTimes(1); expect(second.initialize).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0); expect(console.error).not.toHaveBeenCalled();
  expect(service.getStatus().lastError).toBe('Flight Tracker plugin cleanup failed');
});
it('retains cleanup failure after failed startup and does not expose private exceptions', async () => {
  const first = plugin('first'), second = plugin('second');
  second.initialize.mockImplementation(rejected); first.destroy.mockImplementation(rejected);
  service.registerPlugin(first); service.registerPlugin(second);
  await expect(service.start()).rejects.toThrowError(/^Flight Tracker plugin cleanup failed$/);
  expect(first.destroy).toHaveBeenCalledTimes(1); expect(second.destroy).toHaveBeenCalledTimes(1);
  expect(service.getPluginStatus()).toEqual({ registered: 2, owned: 1, cleanupFailed: true });
  expect(() => service.reset()).toThrow(); expect(JSON.stringify(service.getStatus())).not.toContain('private-plugin-error');
});
it('keeps different service instances and their plugin owners separate', async () => {
  const other = new FlightTrackerService({ name: 'other-plugin-owner', enabled: true });
  const first = plugin('first'), second = plugin('second');
  service.registerPlugin(first); other.registerPlugin(second);
  try {
    await service.start(); await other.start(); await service.stop();
    expect(first.destroy).toHaveBeenCalledTimes(1); expect(second.destroy).not.toHaveBeenCalled();
    expect(other.getPluginStatus().owned).toBe(1);
  } finally { if (other.getStatus().status === 'running') await other.stop(); }
});


it('drains a timer-admitted poll before clearing state and cleaning plugins', async () => {
  const gate = deferred(), item = plugin('poll-owner');
  vi.spyOn(service as any, 'pollFlightData').mockResolvedValue(undefined);
  const live = vi.spyOn(service as any, 'pollLiveFlights').mockResolvedValue(undefined);
  service.registerPlugin(item); await service.start();
  live.mockImplementationOnce(async () => {
    await gate.promise;
    service.replaceLiveFlights([{ icao24: 'abc123', callsign: 'LATE', originCountry: 'Fixture', latitude: 0, longitude: 0,
      geoAltitude: 0, baroAltitude: 0, velocity: 0, heading: 0, onGround: false, lastContact: 0, verticalRate: 0 }]);
    service.trackAircraft('abc123');
  });
  await vi.advanceTimersByTimeAsync(10000);
  expect(live).toHaveBeenCalledTimes(2); // Initial call plus one actual admitted timer callback.
  const stopping = service.stop();
  try {
    await flush(); expect(item.destroy).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
    item.destroy.mockImplementation(async () => {
      expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()).toEqual([]);
    });
  } finally { gate.resolve(); await stopping; }
  expect(item.destroy).toHaveBeenCalledTimes(1); expect(service.getPluginStatus().owned).toBe(0);
});

it('cleans every plugin after an admitted poll rejects and preserves fixed stop failure', async () => {
  let reject!: (reason: Error) => void;
  const gate = new Promise<void>((_, fail) => { reject = fail; }), item = plugin('poll-owner');
  void gate.catch(() => {}); // Preserve deliberate-rejection controls even when a predecessor assertion fails.
  vi.spyOn(service as any, 'pollFlightData').mockResolvedValue(undefined);
  const live = vi.spyOn(service as any, 'pollLiveFlights').mockResolvedValue(undefined);
  service.registerPlugin(item); await service.start(); live.mockImplementationOnce(() => gate);
  await vi.advanceTimersByTimeAsync(10000);
  expect(live).toHaveBeenCalledTimes(2); // Initial call plus one actual admitted timer callback.
  const stopping = service.stop(); void stopping.catch(() => {}); await flush();
  expect(item.destroy).not.toHaveBeenCalled(); reject(new Error('private-poll-failure'));
  await expect(stopping).rejects.toThrowError(/^Flight Tracker poll cleanup failed$/);
  expect(item.destroy).toHaveBeenCalledTimes(1); expect(service.getPluginStatus().owned).toBe(0);
  expect(service.getStatus()).toMatchObject({ status: 'failed', lastError: 'Flight Tracker poll cleanup failed' });
  expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()).toEqual([]);
});
