import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitHubIssueCreator, type GitHubIssueCreatorOptions } from '../issueCreator.js';
import { installNodeProcessErrorReporting } from '../nodeErrorReporting.js';

const service = 'reporter-fixture';
let directory: string, state: string, counter: string, input: string, failure: string;
let send: ReturnType<typeof vi.fn>;
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'aviation-github-authority-'));
  state = join(directory, 'state'); counter = join(directory, 'calls');
  input = join(directory, 'input'); failure = join(directory, 'failure');
  const executable = join(directory, 'client');
  writeFileSync(executable, `#!${process.execPath}
const fs=require('node:fs');let input='';process.stdin.on('data',c=>input+=c);process.stdin.on('end',()=>{
 fs.writeFileSync(${JSON.stringify(input)},input);fs.appendFileSync(${JSON.stringify(counter)},'x');
 const request=JSON.parse(input);
 if(request.operation!=='resolve'||JSON.stringify(request.keys)!=='["GITHUB_ISSUES_TOKEN"]')process.exit(1);
 if(fs.existsSync(${JSON.stringify(failure)})){console.error('synthetic-private-provider');process.exit(1);}
 console.log(fs.readFileSync(${JSON.stringify(state)},'utf8'));});
`, { mode: 0o700 });
  vi.stubEnv('AVIATION_CREDENTIAL_CLIENT', executable);
  vi.stubEnv('AVIATION_APP_ID', service);
  vi.stubEnv('AVIATION_E2E_RUN_ID', undefined);
  vi.stubEnv('GITHUB_ISSUES_AUTOREPORT', '1');
  vi.stubEnv('GITHUB_ISSUES_AUTOREPORT_FORCE', '1');
  vi.stubEnv('GITHUB_ISSUES_TOKEN', 'synthetic-stale-environment');
  record({ found: true, revision: 1, value: 'synthetic-central-first' });
  send = vi.fn(async () => new Response(JSON.stringify({ number: 42,
    html_url: 'https://github.com/fixture/repo/issues/42' }), { status: 201 }));
  vi.stubGlobal('fetch', send);
});
afterEach(() => {
  vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  rmSync(directory, { recursive: true, force: true });
});
function record(data: Record<string, unknown>) {
  const full: Record<string, unknown> = { service, ...data };
  if (Number(data.revision) > 0 && !Object.hasOwn(full, 'key')) full['key'] = 'GITHUB_ISSUES_TOKEN';
  writeFileSync(state, JSON.stringify({ schema: 'aviation/credential-response@1', data: full }));
}
function creator(options: Partial<GitHubIssueCreatorOptions> = {}) {
  return new GitHubIssueCreator({ serviceId: service, repository: 'fixture/repo',
    token: 'synthetic-stale-explicit', ...options });
}
const issue = (value: GitHubIssueCreator, title: string) => value.createIssue({ title, body: 'Synthetic report' });
const authorization = () => send.mock.calls.map(([, init]) => new Headers(init.headers).get('authorization'));

it('one instance observes central rotation and revocation over stale inputs', async () => {
  const value = creator();
  expect((await issue(value, 'first')).created).toBe(true);
  record({ found: true, revision: 2, value: 'synthetic-central-second' });
  expect((await issue(value, 'second')).created).toBe(true);
  record({ found: false, revision: 3 });
  expect(value.enabled()).toBe(false);
  expect((await issue(value, 'revoked')).created).toBe(false);
  expect(authorization()).toEqual(['Bearer synthetic-central-first', 'Bearer synthetic-central-second']);
  expect(JSON.parse(readFileSync(input, 'utf8'))).toEqual({ operation: 'resolve', keys: ['GITHUB_ISSUES_TOKEN'] });
});

it('terminal newlines and other malformed managed values never reach HTTP', async () => {
  const value = creator();
  for (const token of ['', ' ', 'synthetic-central\n', 'synthetic-central\r\n', 'synthetic\ttoken', '\x00', 'a'.repeat(16385), 42, null]) {
    record({ found: true, revision: 2, value: token });
    expect((await issue(value, 'malformed')).created).toBe(false);
  }
  expect(send).not.toHaveBeenCalled();
});

it('malformed authority and outage deny rather than use constructor or environment values', async () => {
  const value = creator();
  for (const data of [
    { service: 'foreign', found: true, revision: 1, value: 'synthetic-private-provider' },
    { found: false, revision: 0, value: 'synthetic-private-provider' },
    { found: false, revision: 0, key: 'GITHUB_ISSUES_TOKEN' },
    { found: false, revision: 1, key: 'FOREIGN' },
    { found: false, revision: 1, value: 'synthetic-private-provider' },
    { found: true, revision: 1, value: 'synthetic-private-provider', error: false },
    { found: true, revision: -1, value: 'synthetic-private-provider' },
  ]) {
    record(data);
    const result = await issue(value, 'invalid');
    expect(result.created).toBe(false);
    expect(JSON.stringify(result)).not.toContain('synthetic-private-provider');
  }
  writeFileSync(failure, 'failure');
  expect(value.enabled()).toBe(false);
  expect((await issue(value, 'outage')).created).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it('never-managed compatibility reads current environment and preserves explicit options', async () => {
  record({ found: false, revision: 0 });
  expect((await issue(creator(), 'explicit')).created).toBe(true);
  const value = creator({ token: undefined });
  expect((await issue(value, 'environment-first')).created).toBe(true);
  vi.stubEnv('GITHUB_ISSUES_TOKEN', 'synthetic-current-environment');
  expect((await issue(value, 'environment-second')).created).toBe(true);
  expect(authorization()).toEqual(['Bearer synthetic-stale-explicit', 'Bearer synthetic-stale-environment', 'Bearer synthetic-current-environment']);
  record({ found: false, revision: 1 });
  expect((await issue(value, 'managed-absence')).created).toBe(false);
  expect(send).toHaveBeenCalledTimes(3);
});

it('an existing unconfigured instance sees its first central credential', async () => {
  record({ found: false, revision: 0 });
  vi.stubEnv('GITHUB_ISSUES_TOKEN', undefined);
  const value = creator({ token: undefined });
  expect(value.enabled()).toBe(false);
  record({ found: true, revision: 1, value: 'synthetic-created-later' });
  expect((await issue(value, 'created-later')).created).toBe(true);
  expect(authorization()).toEqual(['Bearer synthetic-created-later']);
});

it('E2E including FORCE, disabled flags and invalid service IDs deny before the helper', async () => {
  for (const run of ['', 'e2e_' + 'a'.repeat(32)]) {
    vi.stubEnv('AVIATION_E2E_RUN_ID', run);
    expect((await issue(creator(), 'isolated')).created).toBe(false);
  }
  vi.stubEnv('AVIATION_E2E_RUN_ID', undefined);
  vi.stubEnv('GITHUB_ISSUES_AUTOREPORT', '0');
  expect((await issue(creator(), 'disabled')).created).toBe(false);
  vi.stubEnv('GITHUB_ISSUES_AUTOREPORT', '1');
  expect((await issue(creator({ requireDebug: true, debug: false }), 'no-debug')).created).toBe(false);
  expect((await issue(creator({ serviceId: service + '\n' }), 'invalid-service')).created).toBe(false);
  expect(existsSync(counter)).toBe(false);
  expect(send).not.toHaveBeenCalled();
});

it('dedupe, five HTTP attempts and no retry remain in force', async () => {
  const value = creator();
  const first = issue(value, 'duplicate');
  expect((await issue(value, 'duplicate')).reason).toBe('deduped');
  await first;
  for (let index = 1; index < 5; index++) expect((await issue(value, 'unique-' + index)).created).toBe(true);
  expect((await issue(value, 'limited')).reason).toContain('rate limited');
  expect(send).toHaveBeenCalledTimes(5);
  send.mockResolvedValue(new Response('{}', { status: 503 }));
  expect((await issue(creator(), 'upstream-error')).created).toBe(false);
  expect(send).toHaveBeenCalledTimes(6);
});

it('hook startup policy is preserved while installed hooks observe current authority', async () => {
  record({ found: false, revision: 0 });
  vi.stubEnv('GITHUB_ISSUES_TOKEN', undefined);
  const value = creator({ token: undefined });
  const callbacks = new Map<string, (error: unknown) => void>();
  vi.spyOn(process, 'on').mockImplementation((event: any, callback: any) => { callbacks.set(event, callback); return process; });
  installNodeProcessErrorReporting({ service: 'fixture', issueCreator: value });
  expect(callbacks.has('unhandledRejection')).toBe(false);
  record({ found: true, revision: 1, value: 'synthetic-first-hook-token' });
  installNodeProcessErrorReporting({ service: 'fixture', issueCreator: value });
  expect(callbacks.has('unhandledRejection')).toBe(true);
  record({ found: false, revision: 2 });
  callbacks.get('unhandledRejection')!(new Error('synthetic-first-event'));
  await new Promise(setImmediate);
  expect(send).not.toHaveBeenCalled();
  record({ found: true, revision: 3, value: 'synthetic-current-hook-token' });
  callbacks.get('unhandledRejection')!(new Error('synthetic-second-event'));
  await vi.waitFor(() => expect(send).toHaveBeenCalledOnce());
  expect(authorization()).toEqual(['Bearer synthetic-current-hook-token']);
});
