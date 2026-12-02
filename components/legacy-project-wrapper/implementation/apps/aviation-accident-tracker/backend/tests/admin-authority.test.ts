import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SecureKeyStore } from '@aviation/keystore';
import { withE2ERun } from '@aviation/shared-sdk/e2e';
import { authorizeAdminHeader, createAdminAuth } from '../src/middleware/adminAuth.js';
import { createRouter } from '../src/api/routes.js';
import { createHttpGraphQLContext } from '../src/graphql/server.js';
import { AccidentE2EManager } from '../src/e2e/manager.js';
import type { EventRepository } from '../src/db/repository.js';
import { runRecentIngest } from '../src/ingest/ingestService.js';
vi.mock('../src/ingest/ingestService.js', () => ({ runRecentIngest: vi.fn() }));

const service = 'aviation-accident-tracker';
const master = 'synthetic-admin-test-encryption-key-32-characters';
let directory: string, state: string, counter: string, store: SecureKeyStore;
const repository = {} as EventRepository;
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AVIATION_E2E_RUN_ID', undefined);
  directory = mkdtempSync(join(tmpdir(), 'aviation-admin-authority-'));
  state = join(directory, 'state.json'); counter = join(directory, 'calls');
  const executable = join(directory, 'client');
  writeFileSync(executable, `#!${process.execPath}
const fs=require('node:fs');let input='';process.stdin.on('data',chunk=>input+=chunk);process.stdin.on('end',()=>{
 const request=JSON.parse(input),data=JSON.parse(fs.readFileSync(${JSON.stringify(state)},'utf8'));
 fs.appendFileSync(${JSON.stringify(counter)},'x');
 if(request.operation!=='resolve'||JSON.stringify(request.keys)!=='["ADMIN_TOKEN"]')process.exit(1);
 if(data.fail){process.stderr.write('synthetic-private-provider-value');process.exit(1);}
 console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{service:${JSON.stringify(service)},...data,...(data.revision>0?{key:'ADMIN_TOKEN'}:{})}}));});
`, { mode: 0o700 });
  vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', executable);
  vi.stubEnv('AVIATION_APP_ID', service);
  vi.stubEnv('KEYSTORE_PATH', join(directory, 'legacy.keystore'));
  vi.stubEnv('KEYSTORE_ENCRYPTION_KEY', master);
  vi.stubEnv('ADMIN_TOKEN', 'synthetic-stale-env');
  store = new SecureKeyStore({ storePath: join(directory, 'legacy.keystore'), encryptionKey: master });
  store.setSecret(service, 'ADMIN_TOKEN', 'synthetic-stale-store');
  writeState({ found: true, revision: 1, value: 'synthetic-central-A' });
  vi.mocked(runRecentIngest).mockResolvedValue({} as Awaited<ReturnType<typeof runRecentIngest>>);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); rmSync(directory, { recursive: true, force: true }); });
function writeState(record: object) { writeFileSync(state, JSON.stringify(record)); }
function app(manager?: AccidentE2EManager) {
  const instance = express(); instance.use(express.json()); instance.use('/api', createRouter(repository, manager)); return instance;
}
function ingest(instance: ReturnType<typeof app>, token?: string) {
  const req = request(instance).post('/api/ingest/run');
  return token === undefined ? req : req.set('Authorization', `Bearer ${token}`);
}

describe('administrator authority before the actual ingestion effect', () => {
  it('rejects missing, raw, Basic and malformed headers before credential or ingest calls', async () => {
    const instance = app();
    for (const header of [undefined, '', 'synthetic-central-A', 'Basic synthetic-central-A', 'Bearer ', 'Bearer  synthetic-central-A']) {
      const req = request(instance).post('/api/ingest/run');
      if (header !== undefined) req.set('Authorization', header);
      expect((await req).status).toBe(401);
    }
    expect(existsSync(counter)).toBe(false);
    expect(runRecentIngest).not.toHaveBeenCalled();
  });
  it('one router observes central rotation, revocation and outage without stale fallback', async () => {
    const instance = app();
    expect((await ingest(instance, 'synthetic-stale-env')).status).toBe(403);
    expect((await ingest(instance, 'synthetic-stale-store')).status).toBe(403);
    expect((await ingest(instance, 'synthetic-central-A')).status).toBe(200);
    expect(runRecentIngest).toHaveBeenCalledExactlyOnceWith(repository);
    writeState({ found: true, revision: 2, value: 'synthetic-central-B' });
    expect((await ingest(instance, 'synthetic-central-A')).status).toBe(403);
    expect((await ingest(instance, 'synthetic-central-B')).status).toBe(200);
    writeState({ found: false, revision: 3 });
    expect((await ingest(instance, 'synthetic-central-B')).status).toBe(503);
    writeState({ found: true, revision: 4, value: '' });
    expect((await ingest(instance, 'synthetic-stale-env')).status).toBe(503);
    writeState({ found: true, revision: 5, value: 42 });
    expect((await ingest(instance, 'synthetic-stale-env')).status).toBe(503);
    writeState({ fail: true });
    const failed = await ingest(instance, 'synthetic-submitted-private-value');
    expect(failed.status).toBe(503);
    expect(failed.text).not.toMatch(/synthetic-(?:private-provider|submitted-private)-value/);
    expect(runRecentIngest).toHaveBeenCalledTimes(2);
  });
  it('permits explicit never-managed compatibility but supplies no implicit admin token', async () => {
    const instance = app();
    writeState({ found: false, revision: 0 });
    expect((await ingest(instance, 'synthetic-stale-store')).status).toBe(200);
    store.deleteSecret(service, 'ADMIN_TOKEN');
    vi.stubEnv('ADMIN_TOKEN', undefined);
    expect((await ingest(instance, 'admin-secret-token')).status).toBe(503);
    expect(runRecentIngest).toHaveBeenCalledTimes(1);
  });
  it('signed isolated traffic never reaches normal credentials or ingestion', async () => {
    const secret = 'synthetic-accident-admin-e2e-signing-secret';
    const manager = new AccidentE2EManager(secret, join(directory, 'runs'));
    const instance = app(manager);
    await withE2ERun(secret, async run => {
      const headers = run.headersFor(service);
      expect(manager.authenticate(headers)).toBe(run.id);
      expect((await request(instance).post('/api/ingest/run').set(headers)
        .set('Authorization', 'Bearer synthetic-central-A')).status).toBe(403);
    });
    expect(existsSync(counter)).toBe(false);
    expect(runRecentIngest).not.toHaveBeenCalled();
  });
});

it('the standalone guard refuses an isolated repository before its normal provider', async () => {
  const read = vi.fn(() => { throw new Error('normal provider reached'); });
  const instance = express();
  instance.use((_req, res, next) => { res.locals.e2eRepository = {}; next(); });
  instance.get('/', createAdminAuth(read), (_req, res) => res.json({ mutated: true }));
  expect((await request(instance).get('/').set('Authorization', 'Bearer fixture')).status).toBe(403);
  expect(read).not.toHaveBeenCalled();
});

it('retained GraphQL HTTP context uses the same decision without starting a server', () => {
  const read = vi.fn(() => 'fixture-current');
  expect(createHttpGraphQLContext(repository, {}, read).isAdmin).toBe(false);
  expect(read).not.toHaveBeenCalled();
  expect(createHttpGraphQLContext(repository, { authorization: 'Bearer fixture-current' }, read).isAdmin).toBe(true);
  expect(createHttpGraphQLContext(repository, { authorization: 'Bearer stale' }, read).isAdmin).toBe(false);
  expect(() => createHttpGraphQLContext(repository, { authorization: 'Bearer stale' }, () => undefined))
    .toThrow('Administrator authentication unavailable.');
  const bad = vi.fn(() => { throw new Error('synthetic-private-provider-value'); });
  expect(() => createHttpGraphQLContext(repository, { authorization: 'Bearer stale' }, bad))
    .toThrow('Administrator authentication unavailable.');
});

it('missing configuration and missing input cannot produce an administrator', () => {
  const read = vi.fn(() => undefined);
  expect(authorizeAdminHeader(undefined, read).authorized).toBe(false);
  expect(read).not.toHaveBeenCalled();
  expect(authorizeAdminHeader('Bearer fixture', read).authorized).toBe(false);
  expect(authorizeAdminHeader(['Bearer fixture'], read).authorized).toBe(false);
});
