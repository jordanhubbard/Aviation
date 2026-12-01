/** Browser-safe registration tracking through an Aviation service or v1 gateway. */
export interface TrackingObservation {
  observedAt: string; ageSeconds: number; freshness: 'recent' | 'last_seen';
  positionSource: string; latitude: number; longitude: number;
}
export interface RegistrationTrackingResult {
  registration: string; status: 'reported' | 'no_report' | 'unavailable';
  reason: string | null; source: string; coverage: string; checkedAt: string;
  observation: TrackingObservation | null;
}
export function normalizeTrackingRegistration(input: string): string {
  const value = input.trim().toUpperCase();
  if (!/^[A-Z0-9]{1,8}(?:-[A-Z0-9]{1,8})?$/.test(value)) throw new Error('Enter a valid tail number.');
  return value;
}
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown, limit: number): value is string => typeof value === 'string' && value.length <= limit;
const date = (value: unknown): value is string => text(value, 64) && Number.isFinite(Date.parse(value));
const sources = ['ADS-B', 'space-based', 'radar', 'multilateration', 'datalink', 'surface receiver'];
export function validateTrackingResult(data: unknown, registration: string): RegistrationTrackingResult {
  if (!object(data) || data.registration !== registration || data.source !== 'FlightAware AeroAPI'
    || !text(data.coverage, 4096) || !date(data.checkedAt)) throw new Error('Invalid tracking response.');
  if (data.status === 'reported') {
    const point = data.observation;
    if (data.reason !== null || !object(point) || !date(point.observedAt)
      || !Number.isInteger(point.ageSeconds) || (point.ageSeconds as number) < 0
      || !sources.includes(point.positionSource as string)
      || typeof point.latitude !== 'number' || !Number.isFinite(point.latitude) || Math.abs(point.latitude) > 90
      || typeof point.longitude !== 'number' || !Number.isFinite(point.longitude) || Math.abs(point.longitude) > 180
      || !['recent', 'last_seen'].includes(point.freshness as string)
      || (point.freshness === 'recent') !== ((point.ageSeconds as number) <= 120)
      || Date.parse(point.observedAt) > Date.parse(data.checkedAt)
      || Math.abs(Math.ceil((Date.parse(data.checkedAt) - Date.parse(point.observedAt)) / 1000) - (point.ageSeconds as number)) > 1)
      throw new Error('Invalid tracking observation.');
  } else if ((data.status === 'no_report' && ['no_flight', 'no_observed_position'].includes(data.reason as string))
    || (data.status === 'unavailable' && ['access_not_configured', 'restricted', 'rate_limited',
      'upstream_unavailable', 'invalid_upstream_response'].includes(data.reason as string))) {
    if (data.observation !== null) throw new Error('Unexpected tracking observation.');
  } else throw new Error('Invalid tracking response.');
  return data as unknown as RegistrationTrackingResult;
}
export class RegistrationTrackingClient {
  constructor(private options: { baseUrl: string; bearer?: string; fetchFn?: typeof fetch }) {}
  async getPosition(input: string, options: { signal?: AbortSignal } = {}): Promise<RegistrationTrackingResult> {
    const registration = normalizeTrackingRegistration(input);
    const base = new URL(this.options.baseUrl);
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash)
      throw new Error('Invalid tracking service URL.');
    if (this.options.bearer && base.protocol !== 'https:' && !['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))
      throw new Error('Tracking credentials require HTTPS.');
    base.pathname = base.pathname.replace(/\/$/, '') + '/api/registration/' + registration + '/position';
    const headers: Record<string, string> = { accept: 'application/json' };
    if (this.options.bearer) headers.authorization = 'Bearer ' + this.options.bearer;
    const response = await (this.options.fetchFn ?? fetch)(base, {
      headers, signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000), redirect: 'error', cache: 'no-store',
    });
    if (![200, 429, 503].includes(response.status)) {
      await response.body?.cancel();
      throw new Error(response.status === 401 ? 'Tracking access is required.' : 'Tracking request failed (HTTP ' + response.status + ').');
    }
    if (!/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) {
      await response.body?.cancel(); throw new Error('Invalid tracking content type.');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('Missing tracking response.');
    const chunks: Uint8Array[] = []; let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 16384) throw new Error('Tracking response too large.');
        chunks.push(value);
      }
    } finally { await reader.cancel().catch(() => {}); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    let data: unknown;
    try { data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
    catch { throw new Error('Invalid tracking response.'); }
    const result = validateTrackingResult(data, registration);
    if ((response.status === 200) === (result.status === 'unavailable')
      || (response.status === 429 && result.reason !== 'rate_limited')) throw new Error('Inconsistent tracking status.');
    return result;
  }
}
