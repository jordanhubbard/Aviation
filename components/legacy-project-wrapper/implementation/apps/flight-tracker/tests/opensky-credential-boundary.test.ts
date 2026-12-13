import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';

const resolveCredential = vi.hoisted(() => vi.fn());
vi.mock('@aviation/keystore', () => ({
  createSecretLoader: () => ({
    get: (key: string) => resolveCredential(key).value,
    resolve: resolveCredential,
  }),
}));

const tokenEndpoint = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
const stateEndpoint = 'https://opensky-network.org/api/states/all';
const fetchFixture = vi.fn<typeof fetch>();

async function readStates() {
  const service = new FlightTrackerService({ name: 'credential-boundary-fixture', enabled: true });
  try {
    return await (service as unknown as { fetchOpenSkyStates(): Promise<unknown> }).fetchOpenSkyStates();
  } finally {
    service.clearTracking();
  }
}

beforeEach(() => {
  resolveCredential.mockReset().mockReturnValue({ managed: false });
  fetchFixture.mockReset().mockResolvedValue(new Response(JSON.stringify({ states: [] })));
  vi.stubGlobal('fetch', fetchFixture);
  for (const key of ['OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET', 'OPENSKY_USERNAME', 'OPENSKY_PASSWORD']) {
    vi.stubEnv(key, undefined);
  }
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it('sends managed client credentials only to the token endpoint and Bearer only to the state endpoint', async () => {
  resolveCredential.mockImplementation((key: string) => {
    if (key === 'OPENSKY_CLIENT_ID') return { managed: true, value: 'fixture-client' };
    if (key === 'OPENSKY_CLIENT_SECRET') return { managed: true, value: 'fixture-secret' };
    return { managed: false };
  });
  fetchFixture.mockImplementation(async url => String(url) === tokenEndpoint
    ? new Response(JSON.stringify({ access_token: 'fixture.token', token_type: 'Bearer', expires_in: 1800 }))
    : new Response(JSON.stringify({ states: [] })));

  await expect(readStates()).resolves.toEqual([]);
  expect(fetchFixture).toHaveBeenCalledTimes(2);
  const [exchange, stateRead] = fetchFixture.mock.calls;
  expect(exchange[0]).toBe(tokenEndpoint);
  expect(exchange[1]).toMatchObject({ method: 'POST', redirect: 'error' });
  expect(new URLSearchParams(String(exchange[1]?.body)).get('client_secret')).toBe('fixture-secret');
  expect(stateRead[0]).toBe(stateEndpoint);
  expect(new Headers(stateRead[1]?.headers).get('Authorization')).toBe('Bearer fixture.token');
  expect(stateRead[1]?.body).toBeUndefined();
});

it('leaves the transport untouched when a managed OpenSky credential is revoked', async () => {
  resolveCredential.mockImplementation((key: string) => ({ managed: key === 'OPENSKY_CLIENT_SECRET' }));
  vi.stubEnv('OPENSKY_CLIENT_ID', 'stale-fixture-client');
  vi.stubEnv('OPENSKY_CLIENT_SECRET', 'stale-fixture-secret');
  vi.stubEnv('OPENSKY_USERNAME', 'stale-fixture-username');
  vi.stubEnv('OPENSKY_PASSWORD', 'stale-fixture-password');

  await expect(readStates()).rejects.toThrow(/OpenSky OAuth/);
  expect(fetchFixture).not.toHaveBeenCalled();
});

it('retains the last authenticated snapshot when a renewed token meets a provider cooldown', async () => {
  resolveCredential.mockImplementation((key: string) => {
    if (key === 'OPENSKY_CLIENT_ID') return { managed: true, value: 'fixture-client' };
    if (key === 'OPENSKY_CLIENT_SECRET') return { managed: true, value: 'fixture-secret' };
    return { managed: false };
  });
  const token = (value: string) => new Response(JSON.stringify({
    access_token: value, token_type: 'Bearer', expires_in: 1800,
  }));
  fetchFixture.mockResolvedValueOnce(token('fixture.first'))
    .mockResolvedValueOnce(new Response('{"states":[]}'))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(token('fixture.renewed'))
    .mockResolvedValueOnce(new Response(null, {
      status: 429, headers: { 'X-Rate-Limit-Retry-After-Seconds': '300' },
    }));
  const service = new FlightTrackerService({ name: 'authenticated-cooldown-fixture', enabled: true });
  const poll = service as unknown as { refreshLiveFlights(): Promise<void> };
  try {
    await poll.refreshLiveFlights();
    const receipt = service.getLiveSnapshotReceipt();
    expect(receipt?.source).toBe('opensky');
    await poll.refreshLiveFlights();
    expect(service.getLiveSnapshotReceipt()).toEqual(receipt);
    await poll.refreshLiveFlights();
    expect(fetchFixture.mock.calls.map(([url]) => url)).toEqual([
      tokenEndpoint, stateEndpoint, stateEndpoint, tokenEndpoint, stateEndpoint,
    ]);
    expect(new Headers(fetchFixture.mock.calls[4][1]?.headers).get('Authorization')).toBe('Bearer fixture.renewed');
  } finally {
    service.clearTracking();
  }
});
