import { beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request } from 'node:http';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handler } from './server.mjs';

const originalEnv = { ...process.env }, originalFetch = globalThis.fetch, originalError = console.error;
let directory, state, counter, failure, server, port, posts;
let requester = 0;
beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'aviation-feedback-authority-'));
  state = join(directory, 'state'); counter = join(directory, 'calls'); failure = join(directory, 'failure');
  const executable = join(directory, 'client');
  writeFileSync(executable, `#!${process.execPath}
const fs=require('node:fs');let input='';process.stdin.on('data',c=>input+=c);process.stdin.on('end',()=>{
 const request=JSON.parse(input);fs.appendFileSync(${JSON.stringify(counter)},'x');
 if(request.operation!=='resolve'||JSON.stringify(request.keys)!=='["GITHUB_ISSUES_TOKEN"]')process.exit(1);
 if(fs.existsSync(${JSON.stringify(failure)})){console.error('synthetic-private-provider');process.exit(1);}
 console.log(fs.readFileSync(${JSON.stringify(state)},'utf8'));});
`, { mode: 0o700 });
  process.env.AVIATION_CREDENTIAL_CLIENT = executable;
  process.env.AVIATION_APP_ID = 'meta-app';
  delete process.env.AVIATION_E2E_RUN_ID;
  process.env.GITHUB_ISSUES_TOKEN = 'synthetic-stale-environment';
  record({ found: true, revision: 1, value: 'synthetic-central-first' });
  posts = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://api.github.com/repos/jordanhubbard/Aviation/issues');
    posts.push({ authorization: init.headers.Authorization, payload: JSON.parse(init.body) });
    return new Response(JSON.stringify({ number: 42, html_url: 'https://github.com/fixture/repo/issues/42' }), { status: 201 });
  };
  console.error = () => {};
  server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
});
afterEach(async () => {
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
  process.env = { ...originalEnv }; globalThis.fetch = originalFetch; console.error = originalError;
  rmSync(directory, { recursive: true, force: true });
});
function record(data) {
  const full = { service: 'meta-app', ...data };
  if (Number(data.revision) > 0 && !Object.hasOwn(full, 'key')) full.key = 'GITHUB_ISSUES_TOKEN';
  writeFileSync(state, JSON.stringify({ schema: 'aviation/credential-response@1', data: full }));
}
function submit() {
  const body = JSON.stringify({ app: 'flight-tracker', message: 'Synthetic feedback', page: '/track', title: 'Synthetic' });
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, method: 'POST', path: '/api/feedback', headers: {
      origin: 'https://flight-tracker.jordanhubbard.net', 'content-type': 'application/json',
      'content-length': Buffer.byteLength(body), 'x-forwarded-for': `192.0.2.${++requester}`,
    } }, res => {
      let value = ''; res.on('data', chunk => value += chunk);
      res.on('end', () => resolve({ status: res.statusCode, text: value }));
    });
    req.on('error', reject); req.end(body);
  });
}

test('actual feedback handler observes central rotation and revocation without an autoreport flag', async () => {
  delete process.env.GITHUB_ISSUES_AUTOREPORT;
  assert.equal((await submit()).status, 201);
  record({ found: true, revision: 2, value: 'synthetic-central-second' });
  assert.equal((await submit()).status, 201);
  record({ found: false, revision: 3 });
  assert.equal((await submit()).status, 503);
  assert.deepEqual(posts.map(post => post.authorization), ['Bearer synthetic-central-first', 'Bearer synthetic-central-second']);
});

test('terminal newlines and invalid managed values cannot reach feedback transport', async () => {
  for (const token of ['synthetic-token\n', 'synthetic-token\r\n', '', ' ', 42, null]) {
    record({ found: true, revision: 2, value: token });
    assert.notEqual((await submit()).status, 201);
  }
  assert.equal(posts.length, 0);
});

test('feedback denies wrong identity and outages without stale environment fallback or value echo', async () => {
  record({ service: 'foreign', found: true, revision: 1, value: 'synthetic-private-provider' });
  let result = await submit();
  assert.equal(result.status, 502); assert(!result.text.includes('synthetic-private-provider'));
  writeFileSync(failure, 'failure');
  result = await submit();
  assert.equal(result.status, 502); assert(!result.text.includes('synthetic-private-provider'));
  assert.equal(posts.length, 0);
});

test('never-managed feedback compatibility is explicit and signed-run mode never consults normal credentials', async () => {
  record({ found: false, revision: 0 });
  assert.equal((await submit()).status, 201);
  assert.equal(posts[0].authorization, 'Bearer synthetic-stale-environment');
  rmSync(counter);
  process.env.AVIATION_E2E_RUN_ID = 'e2e_' + 'a'.repeat(32);
  process.env.GITHUB_ISSUES_AUTOREPORT_FORCE = '1';
  assert.equal((await submit()).status, 503);
  assert.equal(existsSync(counter), false);
  assert.equal(posts.length, 1);
});
