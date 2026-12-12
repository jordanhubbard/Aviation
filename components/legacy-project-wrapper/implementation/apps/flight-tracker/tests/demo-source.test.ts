import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';
import { DataPublisher } from '../src/data-publisher';
import type { FlightWebSocketServer } from '../src/websocket-server';
import { convert, speedConvert } from '@aviation/shared-sdk/aviation/navigation';

vi.mock('@aviation/keystore', () => ({
  createSecretLoader: () => ({ get: () => undefined, resolve: () => ({ managed: false }) }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('FLIGHT_TRACK_DEMO', undefined);
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200,
    headers: { get: () => null }, json: async () => ({ states: [] }) }));
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// Execute the real entry-point control flow with all process/network owners stubbed.
// No listener, credential store, error reporter or provider is activated.
async function entry(environment: NodeJS.ProcessEnv) {
  const calls = { service: 0, started: 0, listener: 0, publisher: 0, publishing: 0, reporting: 0, http: 0 };
  const source = readFileSync(new URL('../src/index.ts', import.meta.url), 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } }).outputText;
  const serviceModule = await import('../src/service');
  const processFixture = { env: environment, argv: [], on: vi.fn(), exit: vi.fn() };
  const diagnostics = { log: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const server = { once: vi.fn(), listen: vi.fn(() => { calls.http++; }), close: vi.fn() };
  const modules: Record<string, unknown> = {
    http: { createServer: () => server },
    'node:fs': {},
    'node:path': {},
    '@aviation/shared-sdk/credentials': {},
    './aero-key': { loadAeroKey: () => undefined },
    './registration-tracking': { createRegistrationTracking: () => ({ close() {} }) },
    '@aviation/ai-explainer': {
      createExplanationRuntime: () => ({ close() {} }),
      manageApplicationLifecycle: () => undefined,
    },
    '@aviation/shared-sdk': { GitHubIssueCreator: class {},
      installNodeProcessErrorReporting: () => { calls.reporting++; } },
    '@aviation/shared-sdk/e2e': { parseE2ERunId: (id: string) => id },
    '@aviation/shared-sdk/aviation/navigation': { convert, speedConvert },
    './service': { ...serviceModule, FlightTrackerService: class {
      constructor() { calls.service++; }
      async start() { calls.started++; }
    } },
    './websocket-server': { FlightWebSocketServer: class { constructor() { calls.listener++; } } },
    './data-publisher': { DataPublisher: class {
      constructor() { calls.publisher++; }
      startPublishing() { calls.publishing++; }
    } },
  };
  const module = { exports: {} };
  const requireFixture = Object.assign((name: string) => {
    if (!(name in modules)) throw new Error('Unexpected entry-point dependency');
    return modules[name];
  }, { main: module });
  runInNewContext(output, { require: requireFixture, module, exports: module.exports,
    process: processFixture, console: diagnostics }, { timeout: 1000 });
  // main contains one awaited start and a catch; drain its finite microtask chain.
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return { calls, processFixture, diagnostics };
}

it.each([undefined, '0'])('ordinary entry point creates no demo owners with %s', async (value) => {
  const { calls, processFixture } = await entry(value === undefined ? {} : { FLIGHT_TRACK_DEMO: value });
  expect(calls).toEqual({ service: 1, started: 1, listener: 0, publisher: 0, publishing: 0, reporting: 1, http: 1 });
  expect(processFixture.exit).not.toHaveBeenCalled();
});
it('explicit entry-point opt-in starts one demo stream alongside the service', async () => {
  const { calls, diagnostics } = await entry({ FLIGHT_TRACK_DEMO: '1' });
  expect(calls).toEqual({ service: 1, started: 1, listener: 1, publisher: 1, publishing: 1, reporting: 1, http: 1 });
  expect(JSON.stringify(diagnostics.warn.mock.calls)).toContain('DEMO');
});
it('signed fixture entry points never start demo or provider owners', async () => {
  const { calls } = await entry({ FLIGHT_TRACK_DEMO: '1', AVIATION_E2E_RUN_ID: 'fixture', AVIATION_E2E_SECRET: 's'.repeat(32) });
  expect(calls.started).toBe(0); expect(calls.listener).toBe(0); expect(calls.publishing).toBe(0);
});
it.each(['', 'true', '2', ' 1 ', 'private-invalid-value'])('refuses ambiguous demo setting before startup (%s)', async (value) => {
  const { calls, processFixture, diagnostics } = await entry({ FLIGHT_TRACK_DEMO: value });
  expect(calls).toEqual({ service: 0, started: 0, listener: 0, publisher: 0, publishing: 0, reporting: 0, http: 0 });
  expect(processFixture.exit).toHaveBeenCalledWith(1);
  const error = diagnostics.error.mock.calls[0]?.[1];
  expect(error?.message).toBe('Invalid Flight Tracker demo configuration');
});
it.each([undefined, '0'])('service startup seeds no routes without explicit demo opt-in (%s)', async value => {
  vi.stubEnv('FLIGHT_TRACK_DEMO', value);
  const service = new FlightTrackerService({ name: 'no-demo', enabled: true });
  try {
    await service.start();
    expect(service.getTrackedFlights()).toEqual([]);
    expect(service.getLiveFlights()).toEqual([]);
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain('demo mode');
  } finally { await service.stop(); }
});
it('labels opted-in routes/logs and leaves provider snapshots/tracking separate', async () => {
  vi.stubEnv('FLIGHT_TRACK_DEMO', '1');
  const service = new FlightTrackerService({ name: 'demo', enabled: true });
  try {
    await service.start();
    const flights = service.getTrackedFlights();
    expect(flights).toHaveLength(2);
    expect(flights.every(flight => 'source' in flight && flight.source === 'demo')).toBe(true);
    const lines = vi.mocked(console.log).mock.calls.flat().filter(value => typeof value === 'string' && /UAL123|DAL456/.test(value));
    expect(lines).toHaveLength(2); expect(lines.every(line => line.includes('[DEMO]'))).toBe(true);
    expect(service.getLiveFlights()).toEqual([]); expect(service.getTrackedAircraft()).toEqual([]);
    expect(fetch).toHaveBeenCalled();
  } finally { await service.stop(); }
});
it('labels every emitted demo frame, including status', () => {
  const broadcast = vi.fn();
  const publisher = new DataPublisher({ broadcast } as unknown as FlightWebSocketServer);
  try {
    publisher.startPublishing(); vi.advanceTimersByTime(1000);
    const frames = broadcast.mock.calls.map(([frame]) => frame);
    expect(new Set(frames.map(frame => frame.type)).size).toBe(5);
    expect(frames.every(frame => frame.source === 'demo' && frame.synthetic === true)).toBe(true);
  } finally { publisher.stopPublishing(); }
});
