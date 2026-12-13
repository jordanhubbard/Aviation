import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { FlightTrackerService } from '../src/service';
vi.mock('@aviation/keystore', () => ({ createSecretLoader: () => ({ get: () => undefined, resolve: (key: string) => ({ managed: false, value: process.env[key] }) }) }));
let service: FlightTrackerService;
const token = (value = 'synthetic.token', seconds = 1800) => new Response(JSON.stringify({ access_token: value, token_type: 'Bearer', expires_in: seconds }));
const states = () => new Response(JSON.stringify({ states: [] }));
beforeEach(() => {
  for (const key of ['OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET', 'OPENSKY_USERNAME', 'OPENSKY_PASSWORD']) vi.stubEnv(key, '');
  vi.stubEnv('OPENSKY_CLIENT_ID', 'synthetic-client');
  vi.stubEnv('OPENSKY_CLIENT_SECRET', 'synthetic-secret');
  service = new FlightTrackerService({ name: 'opensky-oauth-fixture', enabled: true });
});
afterEach(() => { service.clearTracking(); vi.unstubAllEnvs(); vi.useRealTimers(); });
it('preceding: exchanges client credentials then sends Bearer only to the state endpoint', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(token()).mockResolvedValueOnce(states());
  await (service as any).fetchOpenSkyStates();
  const calls = vi.mocked(global.fetch).mock.calls;
  expect(calls).toHaveLength(2);
  expect(calls[0][0]).toBe('https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token');
  expect(calls[0][1]).toMatchObject({ method: 'POST', redirect: 'error' });
  expect(new URLSearchParams(calls[0][1]!.body as string).get('client_secret')).toBe('synthetic-secret');
  expect(calls[1][0]).toBe('https://opensky-network.org/api/states/all');
  expect(calls[1][1]!.headers).toMatchObject({ Authorization: 'Bearer synthetic.token' });
});
it('preceding: refuses legacy-only credentials without silently going anonymous', async () => {
  vi.stubEnv('OPENSKY_CLIENT_ID', ''); vi.stubEnv('OPENSKY_CLIENT_SECRET', '');
  vi.stubEnv('OPENSKY_USERNAME', 'synthetic-legacy'); vi.stubEnv('OPENSKY_PASSWORD', 'synthetic-old-password');
  await expect((service as any).fetchOpenSkyStates()).rejects.toThrow('OpenSky OAuth credentials required');
  expect(global.fetch).not.toHaveBeenCalled();
});
it('reuses a valid token across feed requests', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(token()).mockResolvedValueOnce(states()).mockResolvedValueOnce(states());
  await (service as any).fetchOpenSkyStates(); await (service as any).fetchOpenSkyStates();
  expect(global.fetch).toHaveBeenCalledTimes(3);
});
it('refreshes once after confirmed 401 and retries only the feed GET', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(token('old.token'))
    .mockResolvedValueOnce(new Response('', { status: 401 })).mockResolvedValueOnce(token('new.token')).mockResolvedValueOnce(states());
  await (service as any).fetchOpenSkyStates();
  expect(global.fetch).toHaveBeenCalledTimes(4);
  expect(vi.mocked(global.fetch).mock.calls[3][1]!.headers).toMatchObject({ Authorization: 'Bearer new.token' });
});
it('does not loop on a second 401 or switch to anonymous', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(token()).mockResolvedValueOnce(new Response('', { status: 401 }))
    .mockResolvedValueOnce(token('new.token')).mockResolvedValueOnce(new Response('', { status: 401 }));
  await expect((service as any).fetchOpenSkyStates()).rejects.toThrow('401');
  expect(global.fetch).toHaveBeenCalledTimes(4);
  vi.mocked(global.fetch).mockResolvedValueOnce(token('later.token')).mockResolvedValueOnce(states());
  await (service as any).fetchOpenSkyStates();
  expect(String(vi.mocked(global.fetch).mock.calls[4][0])).toContain('/openid-connect/token');
});
it('keeps explicit anonymous access when no credentials are configured', async () => {
  vi.stubEnv('OPENSKY_CLIENT_ID', ''); vi.stubEnv('OPENSKY_CLIENT_SECRET', '');
  vi.mocked(global.fetch).mockResolvedValueOnce(states());
  await (service as any).fetchOpenSkyStates();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(vi.mocked(global.fetch).mock.calls[0][1]!.headers).not.toHaveProperty('Authorization');
});
it('does not send a feed request when an ignored-abort token result arrives after clear', async () => {
  let resolve!: (value: Response) => void;
  vi.mocked(global.fetch).mockReturnValueOnce(new Promise<Response>(settle => { resolve = settle; }));
  const poll = (service as any).pollLiveFlights();
  service.clearTracking();
  resolve(token());
  await poll;
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(service.getLiveFlights()).toEqual([]);
});
