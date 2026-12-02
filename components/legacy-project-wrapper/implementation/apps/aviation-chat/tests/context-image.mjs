// Exercise the production image with disposable context and a loopback SDK peer.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
assert(Object.values(os.networkInterfaces()).flat().every(item => item.internal), 'Run this fixture with external networking disabled');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-image-context-'));
const apps = path.join(root, 'apps'), app = path.join(apps, 'fixture-app');
fs.mkdirSync(app, { recursive: true }); fs.mkdirSync(path.join(root, 'home'));
const primary = path.join(app, 'CLAUDE.md'), text = 'SYNTHETIC_INERT_CONTEXT\nthrow new Error("NEVER_EXECUTE_CONTEXT");';
fs.writeFileSync(primary, text);
const calls = []; let gatewayFailure = false, child;
const peer = createServer(async (req, res) => {
  try {
    assert.equal(req.method, 'POST'); assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer SYNTHETIC_IMAGE_TOKEN');
    let raw = ''; for await (const chunk of req) { raw += chunk; assert(Buffer.byteLength(raw) <= 1024 * 1024); }
    calls.push(JSON.parse(raw));
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ model: 'synthetic-image-peer', choices: [{ message: { content: 'Synthetic fixture reply' }, finish_reason: 'stop' }] }));
  } catch { gatewayFailure = true; res.writeHead(500); res.end(); }
});
let closed;
try {
  peer.listen(0, '127.0.0.1'); await once(peer, 'listening');
  const output = fs.openSync(path.join(root, 'child.log'), 'w');
  try {
    child = spawn(process.execPath, ['apps/aviation-chat/dist/index.js'], {
      detached: true, stdio: ['ignore', output, output],
      env: { PATH: process.env.PATH, HOME: path.join(root, 'home'), NODE_ENV: 'production', PORT: '31416', APPS_ROOT: apps,
        KEYSTORE_PATH: path.join(root, 'synthetic.keystore'), KEYSTORE_ENCRYPTION_KEY: 'synthetic-image-master-key-at-least-32-bytes',
        OPENCLAW_BASE_URL: `http://127.0.0.1:${peer.address().port}`, OPENCLAW_API_KEY: 'SYNTHETIC_IMAGE_TOKEN',
        GITHUB_ISSUES_AUTOREPORT: '0', GITHUB_ISSUES_AUTOREPORT_FORCE: '0' },
    });
    closed = new Promise(resolve => { child.once('error', () => resolve({ error: true })); child.once('close', (code, signal) => resolve({ code, signal })); });
  } finally { fs.closeSync(output); }
  let ready = false; const deadline = Date.now() + 10000;
  while (Date.now() < deadline && child.exitCode === null) {
    try { const r = await fetch('http://127.0.0.1:31416/health', { signal: AbortSignal.timeout(500) }); await r.arrayBuffer(); if (r.status === 200) { ready = true; break; } } catch { /* bounded owned startup probe */ }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  assert(ready, 'Owned production fixture did not start');
  async function request(userId) {
    const response = await fetch('http://127.0.0.1:31416/chat', { method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId, appId: 'fixture-app', message: 'Synthetic context check' }) });
    return { status: response.status, body: await response.json() };
  }
  assert.equal((await request('fixture-loaded')).status, 200);
  assert.equal(calls.length, 1); assert(calls[0].messages[0].content.includes(text));
  fs.unlinkSync(primary); const outside = path.join(root, 'outside'); fs.writeFileSync(outside, 'SYNTHETIC_OUTSIDE_CONTEXT'); fs.symlinkSync(outside, primary);
  assert.deepEqual(await request('fixture-refused'), { status: 500, body: { error: 'App context unavailable' } });
  assert.equal(calls.length, 1);
  fs.unlinkSync(primary); fs.writeFileSync(primary, ''); fs.writeFileSync(path.join(app, 'AI_CONTEXT.md'), 'MUST_NOT_USE_FALLBACK');
  assert.equal((await request('fixture-empty-primary')).status, 200);
  assert.equal(calls.length, 2); assert(!calls[1].messages[0].content.includes('MUST_NOT_USE_FALLBACK')); assert(!gatewayFailure);
  console.log(JSON.stringify({ productionImage: true, actualSDKLoopbackPeer: true, contextLoaded: true, unsafeContextRefused: true, emptyPrimaryPriority: true, externalProviderOperations: 0 }));
} finally {
  try {
    if (child?.pid) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
      async function waitClosed(milliseconds) {
        let timer;
        try { return await Promise.race([closed, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Owned child close deadline')), milliseconds); })]); }
        finally { clearTimeout(timer); }
      }
      try { await waitClosed(5000); }
      finally {
        try { process.kill(-child.pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; }
        await waitClosed(2000);
      }
    }
  } finally {
    try { peer.closeAllConnections(); await new Promise(resolve => peer.close(() => resolve())); }
    finally { fs.rmSync(root, { recursive: true, force: true }); }
  }
}
