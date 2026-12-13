/** Application-owned OpenSky auth; cached tokens stay in memory and go only to OpenSky. */
import type { SecretResolution } from '@aviation/keystore';

const TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token';
type Credentials = { id: string; secret: string };
type CachedToken = Credentials & { token: string; issuedAt: number; renewAt: number };
const accepted = { Accept: 'application/json' };

export class OpenSkyAuth {
  #cached: CachedToken | undefined;
  #lifetime = {};
  readonly #read: (name: string) => SecretResolution;
  constructor(read: (name: string) => SecretResolution) { this.#read = read; }

  reset(): void {
    this.#lifetime = {};
    this.#cached = undefined;
  }

  private credentials(): Credentials | undefined {
    try {
      const id = this.#read('OPENSKY_CLIENT_ID');
      const secret = this.#read('OPENSKY_CLIENT_SECRET');
      if (id.value?.trim() && secret.value?.trim()) return { id: id.value, secret: secret.value };
      const configured = (credential: SecretResolution) => credential.managed || Boolean(credential.value);
      if (![id, secret].some(configured)
          && ![this.#read('OPENSKY_USERNAME'), this.#read('OPENSKY_PASSWORD')].some(configured)) return undefined;
    } catch {
      throw new Error('OpenSky OAuth configuration unavailable');
    }
    throw new Error('OpenSky OAuth credentials required');
  }

  async headers(signal?: AbortSignal): Promise<Record<string, string>> {
    let config: Credentials | undefined;
    try { config = this.credentials(); }
    catch (error) { this.reset(); throw error; }
    if (!config) { this.reset(); return { ...accepted }; }
    const now = performance.now();
    if (this.#cached?.id === config.id && this.#cached.secret === config.secret
      && now >= this.#cached.issuedAt && now < this.#cached.renewAt && !signal?.aborted) {
      return { ...accepted, Authorization: `Bearer ${this.#cached.token}` };
    }
    this.#cached = undefined;
    const lifetime = this.#lifetime;
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) abort();
    signal?.addEventListener('abort', abort, { once: true });
    const deadline = setTimeout(abort, 15000);
    try {
      if (controller.signal.aborted) throw new Error();
      const response = await fetch(TOKEN_URL, {
        method: 'POST', redirect: 'error', signal: controller.signal,
        headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'client_credentials', client_id: config.id, client_secret: config.secret }).toString(),
      });
      if (!response.ok || !response.body) {
        void response.body?.cancel().catch(() => {});
        throw new Error();
      }
      const reader = response.body.getReader();
      const bytes = new Uint8Array(65536);
      let size = 0, complete = false;
      try {
        for (let read = 0; read < 8192; read++) {
          if (controller.signal.aborted || lifetime !== this.#lifetime) throw new Error();
          const chunk = await reader.read();
          if (chunk.done) { complete = true; break; }
          if (size + chunk.value.byteLength > bytes.length) throw new Error();
          bytes.set(chunk.value, size); size += chunk.value.byteLength;
        }
      } finally {
        if (!complete) void reader.cancel().catch(() => {});
        reader.releaseLock();
      }
      if (!complete) throw new Error();
      const data: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
      if (data === null || typeof data !== 'object' || !('access_token' in data)
        || typeof data.access_token !== 'string' || data.access_token.length > 16384
        || !/^[A-Za-z0-9._~+/-]+=*$/.test(data.access_token)
        || !('token_type' in data) || typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer'
        || !('expires_in' in data) || typeof data.expires_in !== 'number'
        || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new Error();
      const ttl = Math.min(data.expires_in, 1800) * 1000;
      const renewAt = now + ttl - Math.min(30000, ttl / 2);
      const current = this.credentials();
      if (controller.signal.aborted || lifetime !== this.#lifetime || performance.now() >= renewAt
        || current?.id !== config.id || current.secret !== config.secret) throw new Error();
      this.#cached = { ...config, token: data.access_token, issuedAt: now, renewAt };
      return { ...accepted, Authorization: `Bearer ${data.access_token}` };
    } catch { throw new Error('OpenSky OAuth request unavailable'); }
    finally { clearTimeout(deadline); signal?.removeEventListener('abort', abort); }
  }
}
