import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
import { SecretLoader } from '@aviation/keystore';
import { gatewayConfiguration } from '../src/gateway-configuration';
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
it('reads one bounded token alias group on every request', () => {
  vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', '/synthetic/helper');
  vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ key: 'OPENCLAW_BASE_URL', found: true, revision: 1, value: 'https://gateway.invalid' });
  const resolve = vi.spyOn(SecretLoader.prototype, 'resolve').mockImplementation(key =>
    key === 'OPENCLAW_BASE_URL' ? { managed: true, value: 'https://gateway.invalid' } : { managed: true, value: 'first' });
  expect(gatewayConfiguration()).toEqual({ baseUrl: 'https://gateway.invalid', apiKey: 'first' });
  expect(resolve).toHaveBeenCalledWith('OPENCLAW_API_KEY', ['OPENCLAW_GATEWAY_TOKEN', 'OPENCLAW_GATEWAY_PASSWORD']);
  resolve.mockImplementation(key => key === 'OPENCLAW_BASE_URL'
    ? { managed: true, value: 'https://gateway.invalid' } : { managed: true });
  expect(gatewayConfiguration().apiKey).toBeUndefined();
});
it('refuses a revoked endpoint before legacy host composition or defaults', () => {
  vi.stubEnv('OPENCLAW_GATEWAY_HOST', 'stale.invalid');
  vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', '/synthetic/helper');
  const resolve = vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ key: 'OPENCLAW_GATEWAY_HOST', found: false, revision: 2 });
  expect(() => gatewayConfiguration()).toThrow('Gateway endpoint is unavailable');
  expect(resolve).toHaveBeenCalledTimes(1);
});
it('isolated runtimes never construct a normal credential reader', () => {
  vi.stubEnv('AVIATION_E2E_RUN_ID', 'e2e_' + 'a'.repeat(32));
  const resolve = vi.spyOn(SecretLoader.prototype, 'resolve');
  expect(gatewayConfiguration()).toEqual({ baseUrl: 'http://127.0.0.1', apiKey: undefined });
  expect(resolve).not.toHaveBeenCalled();
});

it('central host authority overrides a stale legacy URL', () => {
  vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', '/synthetic/helper');
  vi.stubEnv('OPENCLAW_BASE_URL', 'https://stale.invalid');
  const central = vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ key: 'OPENCLAW_GATEWAY_HOST', found: true, revision: 1, value: 'central.invalid' });
  vi.spyOn(SecretLoader.prototype, 'resolve').mockImplementation(key => key === 'OPENCLAW_GATEWAY_SCHEME'
    ? { managed: false } : { managed: true, value: 'synthetic-token' });
  expect(gatewayConfiguration().baseUrl).toBe('https://central.invalid');
  expect(central).toHaveBeenCalledExactlyOnceWith(['OPENCLAW_BASE_URL', 'OPENCLAW_GATEWAY_URL', 'OPENCLAW_GATEWAY_HOST']);
});

it('a revoked central scheme fences a legacy host and stale scheme', () => {
  const directory = mkdtempSync(join(tmpdir(), 'aviation-chat-scheme-'));
  try {
    const executable = join(directory, 'client');
    writeFileSync(executable, `#!${process.execPath}
let input='';process.stdin.on('data',chunk=>input+=chunk);process.stdin.on('end',()=>{
const request=JSON.parse(input),revoked=request.keys[0]==='OPENCLAW_GATEWAY_SCHEME';
console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{service:'aviation-chat',found:false,revision:revoked?1:0,...(revoked?{key:'OPENCLAW_GATEWAY_SCHEME'}:{})}}));});
`, { mode: 0o700 });
    vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', executable);
    vi.stubEnv('AVIATION_APP_ID', 'aviation-chat');
    vi.stubEnv('KEYSTORE_PATH', join(directory, 'legacy.keystore'));
    vi.stubEnv('KEYSTORE_ENCRYPTION_KEY', 'synthetic-chat-scheme-master-key-32-characters');
    vi.stubEnv('OPENCLAW_BASE_URL', undefined);
    vi.stubEnv('OPENCLAW_GATEWAY_URL', undefined);
    vi.stubEnv('OPENCLAW_GATEWAY_HOST', 'legacy.invalid');
    vi.stubEnv('OPENCLAW_GATEWAY_SCHEME', 'https');
    vi.stubEnv('OPENCLAW_API_KEY', 'synthetic-stale-token');
    expect(() => gatewayConfiguration()).toThrow('Credential has been revoked');
  } finally { rmSync(directory, { recursive: true, force: true }); }
});
