import { inspect } from 'node:util';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { OpenSkyAuth } from '../src/opensky-auth';
let config: Record<string, string>;
let auth: OpenSkyAuth;
const good = (token = 'fixture.token', expires = 1800) => new Response(JSON.stringify({ access_token: token, token_type: 'Bearer', expires_in: expires }));
beforeEach(() => {
  config = { OPENSKY_CLIENT_ID: 'fixture.id', OPENSKY_CLIENT_SECRET: 'fixture.secret' };
  auth = new OpenSkyAuth(key => ({ managed: false, value: config[key] }));
});
afterEach(() => { auth.reset(); vi.useRealTimers(); vi.restoreAllMocks(); });
it.each(['OPENSKY_CLIENT_ID', 'OPENSKY_CLIENT_SECRET'])('refuses partial %s configuration before I/O', async key => {
  delete config[key];
  await expect(auth.headers()).rejects.toThrow('OpenSky OAuth credentials required');
  expect(global.fetch).not.toHaveBeenCalled();
});
it('form-encodes credentials and never puts them in the URL', async () => {
  config.OPENSKY_CLIENT_SECRET = 'fixture&secret=with+symbols';
  vi.mocked(global.fetch).mockResolvedValueOnce(good());
  await auth.headers();
  const [url, options] = vi.mocked(global.fetch).mock.calls[0];
  expect(String(url)).not.toContain('fixture');
  expect(new URLSearchParams(options!.body as string).get('client_secret')).toBe(config.OPENSKY_CLIENT_SECRET);
  expect(options).toMatchObject({ redirect: 'error', method: 'POST' });
});
it('refreshes before expiry using a monotonic clock', async () => {
  vi.useFakeTimers();
  vi.mocked(global.fetch).mockResolvedValueOnce(good('first.token', 120));
  expect((await auth.headers()).Authorization).toBe('Bearer first.token');
  await vi.advanceTimersByTimeAsync(89000);
  expect((await auth.headers()).Authorization).toBe('Bearer first.token');
  await vi.advanceTimersByTimeAsync(1000);
  vi.mocked(global.fetch).mockResolvedValueOnce(good('second.token', 120));
  expect((await auth.headers()).Authorization).toBe('Bearer second.token');
  expect(global.fetch).toHaveBeenCalledTimes(2);
});
it('does not reuse a cached token for changed credentials', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(good('old.token'));
  await auth.headers();
  config.OPENSKY_CLIENT_SECRET = 'replacement.secret';
  vi.mocked(global.fetch).mockResolvedValueOnce(good('new.token'));
  expect((await auth.headers()).Authorization).toBe('Bearer new.token');
  expect(global.fetch).toHaveBeenCalledTimes(2);
});
it.each([
  {}, { access_token: '' }, { access_token: 'raw\r\nheader', token_type: 'Bearer', expires_in: 1800 },
  { access_token: 'fixture.token', token_type: 'Basic', expires_in: 1800 },
  { access_token: 'fixture.token', token_type: 'Bearer', expires_in: 0 },
  { access_token: 'fixture.token', token_type: 'Bearer', expires_in: '1800' },
])('refuses invalid token responses without returning their contents (%j)', async payload => {
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify(payload)));
  await expect(auth.headers()).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
it('bounds token-response bytes and does not cache an oversized response', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response(JSON.stringify({ padding: 'x'.repeat(65536) })));
  await expect(auth.headers()).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  vi.mocked(global.fetch).mockResolvedValueOnce(good());
  expect((await auth.headers()).Authorization).toBe('Bearer fixture.token');
});
it.each([401, 429, 503])('does not retry or disclose provider error body for HTTP %s', async status => {
  vi.mocked(global.fetch).mockResolvedValueOnce(new Response('private.synthetic-provider-error', { status }));
  await expect(auth.headers()).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});
it('signals a token-request deadline and refuses a provider that completes afterward', async () => {
  vi.useFakeTimers();
  let resolve!: (response: Response) => void;
  vi.mocked(global.fetch).mockReturnValueOnce(new Promise<Response>(settle => { resolve = settle; }));
  const pending = auth.headers();
  const rejected = expect(pending).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  await vi.advanceTimersByTimeAsync(15000);
  expect(vi.mocked(global.fetch).mock.calls[0][1]!.signal!.aborted).toBe(true);
  resolve(good());
  await rejected;
  expect(vi.getTimerCount()).toBe(0);
});
it.each(['reset', 'credentials'])('refuses late token/cache publication after %s changes', async change => {
  let resolve!: (response: Response) => void;
  vi.mocked(global.fetch).mockReturnValueOnce(new Promise<Response>(settle => { resolve = settle; }));
  const pending = auth.headers();
  if (change === 'reset') auth.reset(); else config.OPENSKY_CLIENT_ID = 'new-client';
  resolve(good('old.token'));
  await expect(pending).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  vi.mocked(global.fetch).mockResolvedValueOnce(good('new.token'));
  expect((await auth.headers()).Authorization).toBe('Bearer new.token');
});
it('cancels before dispatch when the caller is already aborted', async () => {
  const controller = new AbortController(); controller.abort();
  await expect(auth.headers(controller.signal)).rejects.toThrow(/^OpenSky OAuth request unavailable$/);
  expect(global.fetch).not.toHaveBeenCalled();
});

it('keeps cached credentials and tokens out of ordinary diagnostics and serialization', async () => {
  vi.mocked(global.fetch).mockResolvedValueOnce(good('private.fixture.token'));
  await auth.headers();
  const diagnostic = JSON.stringify(auth) + inspect(auth, { depth: null, showHidden: true });
  for (const marker of ['fixture.id', 'fixture.secret', 'private.fixture.token']) expect(diagnostic).not.toContain(marker);
});
