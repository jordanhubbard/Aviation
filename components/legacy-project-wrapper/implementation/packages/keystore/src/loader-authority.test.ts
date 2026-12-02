import { existsSync, mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
import { createE2ERunId } from '@aviation/shared-sdk/e2e';
import { SecretLoader } from './loader';
import { SecureKeyStore } from './keystore';

const names = ['AVIATION_CREDENTIAL_CLIENT', 'AVIATION_APP_ID', 'AVIATION_E2E_RUN_ID',
  'TEST_API_KEY', 'TEST_GATEWAY_TOKEN', 'KEYSTORE_ENCRYPTION_KEY',
  'AVIATION_CREDENTIAL_ENDPOINT', 'AVIATION_CREDENTIAL_SOCKET'];
let previous: Record<string, string | undefined>, directory: string, storePath: string;
beforeEach(() => {
  previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  process.env.AVIATION_CREDENTIAL_CLIENT = '/fixture/credential-client';
  process.env.AVIATION_APP_ID = 'service-test';
  delete process.env.AVIATION_E2E_RUN_ID;
  process.env.KEYSTORE_ENCRYPTION_KEY = 'disposable-authority-fixture';
  process.env.TEST_API_KEY = 'stale-env-key';
  process.env.TEST_GATEWAY_TOKEN = 'stale-env-alias';
  directory = mkdtempSync(join(tmpdir(), 'aviation-loader-authority-'));
  storePath = join(directory, 'store');
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const name of names) {
    if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name];
  }
  rmSync(directory, { recursive: true, force: true });
});
function loader() { return new SecretLoader({ serviceName: 'service-test', keystorePath: storePath }); }

it('central rotation overrides legacy storage and environment on each read', () => {
  new SecureKeyStore({ storePath }).setSecret('service-test', 'TEST_API_KEY', 'stale-store-key');
  const get = vi.spyOn(CredentialStoreClient.prototype, 'resolve');
  get.mockReturnValueOnce({ found: true, revision: 1, value: 'first-central' })
    .mockReturnValueOnce({ found: true, revision: 2, value: 'rotated-central' });
  const value = loader();
  expect(value.get('TEST_API_KEY')).toBe('first-central');
  expect(value.get('TEST_API_KEY')).toBe('rotated-central');
});
it('a canonical tombstone fences every legacy and central alias', () => {
  const get = vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ found: false, revision: 3 });
  expect(loader().resolve('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toEqual({ managed: true });
  expect(get).toHaveBeenCalledTimes(1);
});
it('a managed alias wins over a never-managed canonical legacy value', () => {
  new SecureKeyStore({ storePath }).setSecret('service-test', 'TEST_API_KEY', 'stale-store-key');
  vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ found: true, revision: 2, value: 'central-alias' });
  expect(loader().getWithAliases('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toBe('central-alias');
});
it('a tombstoned alias cannot fall back to either environment value', () => {
  vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ found: false, revision: 4 });
  expect(loader().resolve('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toEqual({ managed: true });
});
it('a central failure never opens a legacy credential fallback', () => {
  new SecureKeyStore({ storePath }).setSecret('service-test', 'TEST_API_KEY', 'stale-store-key');
  vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockImplementation(() => { throw new Error('credential service unavailable'); });
  const legacy = vi.spyOn(SecureKeyStore.prototype, 'getSecret');
  expect(() => loader().getWithAliases('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toThrow('credential service unavailable');
  expect(legacy).not.toHaveBeenCalled();
});
it('only an entirely never-managed group permits legacy compatibility', () => {
  vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ found: false, revision: 0 });
  expect(loader().resolve('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toEqual({ managed: false, value: 'stale-env-key' });
});
it('logical-service canonical keys compose with flat migrated aliases', () => {
  const get = vi.spyOn(CredentialStoreClient.prototype, 'resolve').mockReturnValue({ found: true, revision: 1, value: 'migrated-alias' });
  const value = new SecretLoader({ serviceName: 'rcc', keystorePath: storePath });
  expect(value.getWithAliases('api_token', ['TEST_GATEWAY_TOKEN'])).toBe('migrated-alias');
  expect(get.mock.calls).toEqual([[['rcc.api_token', 'TEST_GATEWAY_TOKEN']]]);
});
it('rejects unbounded or malformed alias groups before any provider call', () => {
  const get = vi.spyOn(CredentialStoreClient.prototype, 'resolve');
  expect(() => loader().resolve('TEST_API_KEY', Array(17).fill('TEST_GATEWAY_TOKEN'))).toThrow('alias group');
  expect(() => loader().resolve('TEST_API_KEY', ['../other'])).toThrow('alias group');
  expect(get).not.toHaveBeenCalled();
});

it('writes once with the observed revision and never redirects a CAS conflict', () => {
  vi.spyOn(CredentialStoreClient.prototype, 'get').mockReturnValue({ found: true, revision: 5, value: 'old-central' });
  const put = vi.spyOn(CredentialStoreClient.prototype, 'put').mockImplementation(() => { throw new Error('Credential revision conflict.'); });
  const legacy = vi.spyOn(SecureKeyStore.prototype, 'setSecret');
  expect(() => loader().set('TEST_API_KEY', 'new-central')).toThrow('revision conflict');
  expect(put).toHaveBeenCalledExactlyOnceWith('TEST_API_KEY', 'new-central', 5);
  expect(legacy).not.toHaveBeenCalled();
});
it('deletes a never-managed key through an authoritative revision-zero tombstone', () => {
  vi.spyOn(CredentialStoreClient.prototype, 'get').mockReturnValue({ found: false, revision: 0 });
  const remove = vi.spyOn(CredentialStoreClient.prototype, 'delete').mockReturnValue({ found: false, revision: 1 });
  expect(loader().delete('TEST_API_KEY')).toBe(false);
  expect(remove).toHaveBeenCalledExactlyOnceWith('TEST_API_KEY', 0);
});
it('enumerates central metadata without retrieving any secret values', () => {
  vi.spyOn(CredentialStoreClient.prototype, 'entries').mockReturnValue([{ key: 'TEST_API_KEY', found: true, revision: 3 }, { key: 'rcc.api_token', found: true, revision: 5 }, { key: 'deleted', found: false, revision: 6 }]);
  const get = vi.spyOn(CredentialStoreClient.prototype, 'get');
  expect(loader().entries()).toEqual([{ service: 'service-test', key: 'TEST_API_KEY', revision: 3 }, { service: 'service-test', key: 'rcc.api_token', revision: 5 }]);
  expect(get).not.toHaveBeenCalled();
});
it('keeps E2E reads in an explicit run-owned store and refuses inherited secrets', () => {
  new SecureKeyStore({ storePath }).setSecret('service-test', 'TEST_API_KEY', 'production-analog-fixture');
  const run = createE2ERunId();
  process.env.AVIATION_E2E_RUN_ID = run;
  const get = vi.spyOn(CredentialStoreClient.prototype, 'resolve');
  expect(() => loader().get('TEST_API_KEY')).toThrow('Keystore could not be loaded');
  expect(() => new SecretLoader({ serviceName: 'service-test' }).get('TEST_API_KEY')).toThrow('run-owned store');
  mkdirSync(join(directory, run));
  const isolated = new SecretLoader({ serviceName: 'service-test', keystorePath: join(directory, run, 'store') });
  expect(isolated.getWithAliases('TEST_API_KEY', ['TEST_GATEWAY_TOKEN'])).toBeUndefined();
  expect(get).not.toHaveBeenCalled();
});
it('uses only an explicitly injected legacy encryption environment', () => {
  new SecureKeyStore({ storePath, encryptionKey: 'default-key-change-in-production' })
    .setSecret('service-test', 'TEST_API_KEY', 'disposable-default-encrypted');
  const isolatedEnvironment = new SecretLoader({ serviceName: 'service-test', keystorePath: storePath, environment: {} });
  expect(isolatedEnvironment.get('TEST_API_KEY')).toBe('disposable-default-encrypted');
});
it('does not inherit ambient credential transport into an injected environment', () => {
  process.env.AVIATION_CREDENTIAL_ENDPOINT = 'http://127.0.0.1:1';
  process.env.AVIATION_CREDENTIAL_SOCKET = '/fixture/ambient.sock';
  const executable = join(directory, 'client');
  writeFileSync(executable, `#!/usr/bin/env node
process.stdin.resume();process.stdin.on('end',()=>console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{key:'TEST_API_KEY',service:'service-test',found:true,revision:1,value:JSON.stringify({endpoint:process.env.AVIATION_CREDENTIAL_ENDPOINT,socket:process.env.AVIATION_CREDENTIAL_SOCKET})}})));
`, { mode: 0o700 });
  const explicit = new SecretLoader({ serviceName: 'service-test', keystorePath: storePath,
    environment: { AVIATION_CREDENTIAL_CLIENT: executable, AVIATION_APP_ID: 'service-test' } });
  expect(explicit.get('TEST_API_KEY')).toBe(JSON.stringify({ endpoint: '', socket: '' }));
});

it('the enrolled bridge preserves its explicitly selected legacy store for never-managed keys', () => {
  new SecureKeyStore({ storePath }).setSecret('service-test', 'TEST_API_KEY', 'selected-store-fixture');
  const executable = join(directory, 'empty-client');
  writeFileSync(executable, `#!/usr/bin/env node
process.stdin.resume();process.stdin.on('end',()=>console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{service:'service-test',found:false,revision:0}})));
`, { mode: 0o700 });
  const result = spawnSync(process.execPath, [join(__dirname, '../dist/bridge.js')], {
    input: JSON.stringify({ schema: 'aviation/keystore-request@1', operation: 'get', service: 'service-test', key: 'TEST_API_KEY' }),
    encoding: 'utf8', timeout: 5000,
    env: { ...process.env, AVIATION_CREDENTIAL_CLIENT: executable, KEYSTORE_PATH: storePath },
  });
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, data: { value: 'selected-store-fixture' } });
});

it('rejects every isolated bridge operation without an explicitly selected store', () => {
  const environment = { ...process.env, AVIATION_E2E_RUN_ID: createE2ERunId(), KEYSTORE_PATH: '' };
  for (const operation of ['get', 'resolve', 'set', 'delete', 'keys', 'entries']) {
    const result = spawnSync(process.execPath, [join(__dirname, '../dist/bridge.js')], {
      cwd: directory, env: environment, encoding: 'utf8', input: JSON.stringify({
        schema: 'aviation/keystore-request@1', operation, service: 'service-test', key: 'TEST_API_KEY', value: 'fixture-value' }),
    });
    expect(result.status).toBe(1);
    expect(JSON.parse(result.stdout).ok).toBe(false);
    expect(existsSync(join(directory, '.keystore'))).toBe(false);
  }
});
