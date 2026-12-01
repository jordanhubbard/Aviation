
import { describe, it, expect, vi } from 'vitest';
import { RegistrationTrackingClient, validateTrackingResult } from '../tracking';
const checkedAt = '2026-11-30T12:00:00.000Z';
const point = { observedAt: '2026-11-30T11:59:10.000Z', ageSeconds: 50, freshness: 'recent',
  positionSource: 'ADS-B', latitude: 0, longitude: -45.25 };
const report = { registration: 'N123ZZ', status: 'reported', reason: null,
  source: 'FlightAware AeroAPI', coverage: 'Fixture coverage', checkedAt, observation: point };
const reply = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
describe('registration tracking SDK', () => {
  it('normalizes registration and uses the gateway path and private bearer once', async () => {
    const fetchFn = vi.fn().mockResolvedValue(reply(report));
    const client = new RegistrationTrackingClient({ baseUrl: 'https://service.invalid/api/v1/tracking/',
      bearer: 'gateway-token', fetchFn });
    expect(await client.getPosition(' n123zz ')).toEqual(report);
    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0];
    expect(String(url)).toBe('https://service.invalid/api/v1/tracking/api/registration/N123ZZ/position');
    expect(init).toMatchObject({ redirect: 'error', cache: 'no-store', headers: { authorization: 'Bearer gateway-token' } });
  });
  it.each(['../N1', 'N1?x=y', '', 'N123456789', 'N1/position'])('rejects invalid input %s without a request', async input => {
    const fetchFn = vi.fn();
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition(input)).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it.each([
    { ...report, registration: 'N999ZZ' },
    { ...report, observation: { ...point, latitude: null } },
    { ...report, observation: { ...point, longitude: 181 } },
    { ...report, observation: { ...point, positionSource: 'projected' } },
    { ...report, observation: { ...point, observedAt: '2026-12-01T00:00:00Z' } },
    { ...report, observation: { ...point, ageSeconds: 400 } },
    { ...report, status: 'no_report', reason: 'no_flight' },
  ])('refuses mismatched or unusable observations', data => {
    expect(() => validateTrackingResult(data, 'N123ZZ')).toThrow();
  });
  it.each([
    [200, 'no_report', 'no_flight'], [200, 'no_report', 'no_observed_position'],
    [503, 'unavailable', 'restricted'], [503, 'unavailable', 'access_not_configured'],
    [429, 'unavailable', 'rate_limited'],
  ])('preserves HTTP %s %s %s', async (http, status, reason) => {
    const data = { ...report, status, reason, observation: null };
    const fetchFn = vi.fn().mockResolvedValue(reply(data, http as number));
    expect(await new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition('N123ZZ')).toEqual(data);
  });
  it('rejects a successful observation carried by an error response', async () => {
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid',
      fetchFn: vi.fn().mockResolvedValue(reply(report, 503)) }).getPosition('N123ZZ')).rejects.toThrow('Inconsistent');
  });
  it('does not leak upstream error bodies or retry', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('secret-provider-details', { status: 401 }));
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition('N123ZZ')).rejects.toThrow('Tracking access is required.');
    expect(fetchFn).toHaveBeenCalledOnce();
  });
  it('rejects insecure credentials, query-bearing bases and non-JSON responses', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('<html>wrong route</html>'));
    for (const baseUrl of ['http://remote.invalid', 'https://service.invalid/?token=secret']) {
      await expect(new RegistrationTrackingClient({ baseUrl, bearer: 'token', fetchFn }).getPosition('N123ZZ')).rejects.toThrow();
    }
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition('N123ZZ')).rejects.toThrow('content type');
  });
  it('bounds response bytes without trusting Content-Length', async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response(' '.repeat(16385), { headers: { 'content-type': 'application/json' } }));
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition('N123ZZ')).rejects.toThrow('too large');
  });
  it('forwards cancellation and makes one request', async () => {
    const controller = new AbortController(); controller.abort();
    const fetchFn = vi.fn(async (_url, init) => { init.signal.throwIfAborted(); return reply(report); });
    await expect(new RegistrationTrackingClient({ baseUrl: 'https://service.invalid', fetchFn }).getPosition('N123ZZ', { signal: controller.signal })).rejects.toThrow();
    expect(fetchFn).toHaveBeenCalledOnce();
  });
});
