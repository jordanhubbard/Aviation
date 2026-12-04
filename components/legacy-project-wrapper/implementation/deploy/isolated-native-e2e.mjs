#!/usr/bin/env node
/** Exercise the exact deployed KMLab tree through a throwaway remote process. */
import { ensureBrowserRuntime } from './browser-runtime.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { admitNativeIsolatedShutdown, admitIsolatedCompletion, observeIsolatedHostExit } from './isolated-outcome.mjs';
import { createE2ERunId, createE2ELease, e2eHostDeadlineCommand, E2E_MAX_AGE_MS } from '@aviation/shared-sdk/e2e';

await ensureBrowserRuntime();

const appId = process.argv[2];
if (appId !== 'flight-track-analyzer') throw new Error(`No native E2E runtime for ${appId || '(missing app)'}`);
const host = process.env.AVIATION_E2E_SSH_HOST;
const revision = process.env.AVIATION_E2E_REVISION;
if (!host || !/^[a-zA-Z0-9_.@-]+$/.test(host) || host.startsWith('-')) throw new Error('AVIATION_E2E_SSH_HOST is required');
if (!revision || !/^[0-9a-f]{40}$/.test(revision)) throw new Error('AVIATION_E2E_REVISION is required');

const runId = createE2ERunId();
const secret = randomBytes(32).toString('hex');
const lifetimeMs = process.env.AVIATION_E2E_LIFETIME_MS === undefined ? E2E_MAX_AGE_MS : Number(process.env.AVIATION_E2E_LIFETIME_MS);
createE2ELease(appId, runId, Date.now(), lifetimeMs);
const dedicatedSsh = ['-o', 'ControlPath=none', '-o', 'ControlMaster=no', '-o', 'ControlPersist=no'];
const ssh = (...args) => {
  const result = spawnSync('ssh', [...dedicatedSsh, '-o', 'BatchMode=yes', host, ...args], {
    encoding: 'utf8', timeout: 15000,
  });
  if (result.status !== 0) throw new Error(`Remote KMLab check failed: ${(result.stderr || '').slice(0, 500)}`);
  return result.stdout.trim();
};
const freeLocalPort = () => new Promise((resolve, reject) => {
  const server = createServer();
  server.once('error', reject);
  server.listen(0, '127.0.0.1', () => {
    const address = server.address();
    server.close(() => resolve(address.port));
  });
});
const remotePort = Number(ssh('python3 -c \'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()\''));
if (!Number.isInteger(remotePort) || remotePort < 1024 || remotePort > 65535) {
  throw new Error(`Invalid remote KMLab test port: ${remotePort}`);
}
const localPort = await freeLocalPort();
const lease = createE2ELease(appId, runId, Date.now(), lifetimeMs);
const remoteCommand = `/opt/kmlab/venv/bin/python /opt/kmlab/e2e_instance.py --run-id ${runId} --revision ${revision} --port ${remotePort} --lifetime-ms ${lifetimeMs} --expires-at-ms ${lease.expires_at_ms}`;
// SDK owns each process deadline; capture never silently truncates terminal proof.
const observe = (command, lifetime, expiresAt, options = {}) => {
  const managed = e2eHostDeadlineCommand(command, lifetime, 2000, expiresAt);
  const child = spawn(managed[0], managed.slice(1), {
    stdio: [options.input ? 'pipe' : 'ignore', 'pipe', 'pipe'], cwd: options.cwd,
    env: { ...process.env, ...options.environment, AVIATION_E2E_RUN_ID: runId },
  });
  let bytes = 0, overflow = false, error = null;
  const stdout = [], stderr = [];
  const collect = target => chunk => {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) overflow = true;
    if (!overflow) target.push(chunk);
  };
  child.stdout.on('data', collect(stdout)); child.stderr.on('data', collect(stderr));
  child.once('error', value => { error = value.code || 'SPAWN_ERROR'; });
  child.stdin?.on('error', () => { error = 'STDIN_ERROR'; });
  const snapshot = () => ({ stdout: Buffer.concat(stdout).toString('utf8'),
    stderr: Buffer.concat(stderr).toString('utf8'), overflow, error });
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ ...snapshot(), code, signal })));
  return { child, closed, snapshot };
};
const boundedClose = async promise => {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('Native observation deadline')), 12000);
  })]); } finally { clearTimeout(timer); }
};
const requireNatural = (result, owner) => {
  if (result.code !== 0 || result.signal || result.error || result.overflow) throw Error('Native process completion refused');
  return admitIsolatedCompletion(result.stdout, result.stderr, owner.child.pid, runId);
};
const remote = observe(['ssh', ...dedicatedSsh, '-T', '-o', 'BatchMode=yes', '-o', 'ExitOnForwardFailure=yes',
  '-L', `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`, host, remoteCommand],
  lifetimeMs, lease.expires_at_ms, { input: true });
remote.child.stdin.write(`${secret}\n`);
let failed = false, browserExit = null, browserPerformed = false;
let normalShutdown = false, fixtureAbsent = false, remoteSettled = false, recoveryUsed = false;
try {
  let ready = false;
  for (let attempt = 0; attempt < 120; attempt++) {
    if (remote.child.exitCode !== null || remote.child.signalCode !== null || remote.snapshot().overflow) throw Error('Native fixture exited or overflowed before readiness');
    try {
      const response = await fetch(`http://127.0.0.1:${localPort}/api/health`, { signal: AbortSignal.timeout(1000) });
      if (response.status === 200) { ready = true; break; }
    } catch { /* fixture may still be starting */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  if (!ready) throw Error('Native fixture did not become ready');
  const browserLifetime = Math.min(180000, Math.max(1, lease.expires_at_ms - Date.now()));
  const browser = observe([process.execPath, 'deploy/remote-e2e.mjs', appId], browserLifetime,
    Math.min(lease.expires_at_ms, Date.now() + browserLifetime), {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      environment: { AVIATION_E2E_SECRET: secret, AVIATION_E2E_BASE_URL: `http://127.0.0.1:${localPort}` },
    });
  const result = await browser.closed;
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  let raw = null;
  if (!result.overflow) {
    try { raw = observeIsolatedHostExit(result.stdout, result.stderr, browser.child.pid, runId); } catch { /* unknown stays failed */ }
  }
  browserPerformed = Boolean(raw?.child && raw.child.pid !== null && !raw.spawnFailed);
  browserExit = { code: raw?.child?.code ?? null, signal: raw?.child?.signal ?? null,
    error: result.error || (result.overflow ? 'ENOBUFS' : raw ? null : 'E2E_HOST_OUTCOME_UNKNOWN') };
  requireNatural(result, browser);
} catch (error) {
  failed = true; console.error(error);
} finally {
  try {
    if (remote.child.exitCode !== null || remote.child.signalCode !== null) throw Error('Native fixture exited before caller stop');
    remote.child.stdin.end();
    const result = await boundedClose(remote.closed);
    const owner = requireNatural(result, remote); remoteSettled = true;
    const admitted = admitNativeIsolatedShutdown(result.stdout, result.stderr,
      { appId, runId, revision, expiresAtMs: lease.expires_at_ms });
    normalShutdown = true;
    console.log(JSON.stringify({ schema: 'aviation/native-isolated-e2e-shutdown@1', appId, runId, revision,
      worker: admitted.worker, broker: admitted.broker, child: admitted.child, owner }));
  } catch (error) {
    failed = true; console.error(error);
    if (remote.child.exitCode === null && remote.child.signalCode === null) {
      recoveryUsed = true; remote.child.kill('SIGTERM');
      try { await boundedClose(remote.closed); } catch { remote.child.kill('SIGKILL'); }
    }
  }
  try {
    let remaining;
    for (let attempt = 0; attempt < 10; attempt++) {
      try { remaining = ssh(`test ! -e /run/user/$(id -u)/aviation-e2e-kmlab-${runId} && ! systemctl --user is-active --quiet aviation-e2e-kmlab-${runId}.service && printf cleared`); }
      catch { await new Promise(resolve => setTimeout(resolve, 500)); }
      if (remaining === 'cleared') break;
    }
    if (remaining !== 'cleared') throw Error('Native fixture resource absence not observed');
    fixtureAbsent = true;
  } catch (error) { failed = true; console.error(error); }
}
const ok = !failed && browserPerformed && browserExit?.code === 0 && browserExit.signal === null
  && normalShutdown && fixtureAbsent && remoteSettled && !recoveryUsed;
console.log(JSON.stringify({ schema: 'aviation/native-isolated-e2e-result@1', appId, runId, revision,
  browserExit, qualificationPerformed: browserPerformed, normalShutdown, fixtureAbsent, remoteSettled, recoveryUsed, ok }));
if (!ok) process.exitCode = 1;
