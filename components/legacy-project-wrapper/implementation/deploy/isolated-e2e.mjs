#!/usr/bin/env node
/** Run an exact persistent-app image with a throwaway tagged store, then destroy it. */
import { ensureBrowserRuntime } from './browser-runtime.mjs';
import { admitIsolatedShutdown, validateIsolatedContainer, admitIsolatedTunnel, isolatedRecords, admitIsolatedCompletion, observeIsolatedHostExit, admitIsolatedDaemonExit } from './isolated-outcome.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createE2ERunId, parseE2ERunId, createE2ELease, classifyE2ELease, e2eNamespaceDeadlineCommand, e2eHostDeadlineCommand, E2E_MAX_AGE_MS } from '@aviation/shared-sdk/e2e';


const appId = process.argv[2];
const runtimes = {
  'preflight-check': { processModel: 'broker-static', port: 8080, readyPath: '/', readyStatus: 200 },
  'flight-tracker': { processModel: 'in-process', port: 3001 },
  'g1000-simulator': { processModel: 'broker-child', port: 8000, readyPath: '/api/health', readyStatus: 200,
    environment: runId => [`KEYSTORE_PATH=/tmp/aviation-e2e/${runId}/settings.keystore`,
      `KEYSTORE_ENCRYPTION_KEY=synthetic-settings-fixture-${runId}`] },
  'aviation-chat': { processModel: 'in-process', port: 31416, readyStatus: 200 },
  'meta-app': { processModel: 'in-process', port: 8080, readyPath: '/', readyStatus: 200 },
  'weather-briefing': { processModel: 'in-process', port: 3003, readyPath: '/health', readyStatus: 200,
    environment: () => ['AVIATION_E2E_OFFLINE=true'] },
  'foreflight-dashboard': { processModel: 'broker-child', port: 5051, readyPath: '/health', readyStatus: 200 },
  'aviation-accident-tracker': { processModel: 'in-process', port: 3002, readyStatus: 200,
    environment: runId => [`DATABASE_PATH=/tmp/aviation-e2e/${runId}/events.db`,
      'ENABLE_CRON=false', 'PORT=3002'] },
  flightschool: { processModel: 'broker-child', port: 5000,
    environment: runId => [`KEYSTORE_PATH=/tmp/aviation-e2e/${runId}/settings.keystore`,
      `KEYSTORE_ENCRYPTION_KEY=synthetic-settings-fixture-${runId}`],
    command: `python -m scripts.seed_e2e && exec gunicorn --bind 0.0.0.0:5000 --workers 1 'app:create_app("e2e")'` },
  'flight-planner': { processModel: 'broker-child', port: 8000, command: 'exec uvicorn main:app --host 0.0.0.0 --port 8000 --workers 1' },
  'aviation-missions-app': { processModel: 'broker-child', port: 3000, command: 'exec java -jar /app/aviation-missions.jar',
    environment: runId => ['ADMIN_USERNAME=E2E Admin', `ADMIN_PASSWORD=${runId}`,
      `ADMINS_FILE=/tmp/aviation-e2e/${runId}/admins.json`,
      `MISSIONS_JSON_PATH=/tmp/aviation-e2e/${runId}/missions.json`] },
};
const launch = Object.hasOwn(runtimes, appId) ? runtimes[appId] : undefined;
if (!launch) throw new Error(`No isolated E2E runtime for ${appId || '(missing app)'}`);
const image = process.env.AVIATION_E2E_IMAGE;
const revision = process.env.AVIATION_E2E_REVISION;
const sshHost = process.env.AVIATION_E2E_SSH_HOST;
if (!image || !/^[a-z0-9./:_-]+$/.test(image)) throw new Error('AVIATION_E2E_IMAGE is required');
if (revision && !/^[0-9a-f]{40}$/.test(revision)) throw Error('Invalid exact E2E revision');
if (sshHost && !revision) {
  throw new Error('Remote isolated E2E requires the exact Git revision');
}
if (sshHost && (!/^[a-zA-Z0-9_.@-]+$/.test(sshHost) || sshHost.startsWith('-'))) throw new Error('Invalid E2E SSH host');
const suppliedRun = process.env.AVIATION_E2E_RUN_ID;
const suppliedSecret = process.env.AVIATION_E2E_SECRET;
if (Boolean(suppliedRun) !== Boolean(suppliedSecret) || (suppliedSecret && suppliedSecret.length < 32)) {
  throw new Error('Caller-supplied E2E identity and secret must be provided together');
}
const runId = suppliedRun ? parseE2ERunId(suppliedRun) : createE2ERunId();
const secret = suppliedSecret || randomBytes(32).toString('hex');
const lifetimeMs = process.env.AVIATION_E2E_LIFETIME_MS === undefined ? E2E_MAX_AGE_MS : Number(process.env.AVIATION_E2E_LIFETIME_MS);
let lease = createE2ELease(appId, runId, Date.now(), lifetimeMs);
const hold = process.env.AVIATION_E2E_HOLD_AFTER_READY === '1';
if (hold && !suppliedRun) throw new Error('Holding a test instance requires caller-owned run credentials');
const ownerToken = randomBytes(16).toString('hex');
const name = `aviation-e2e-${appId}-${runId.slice(-12)}`;
const dockerTarget = sshHost ? ['-H', `ssh://${sshHost}`] : [];
const dockerResult = (...args) => {
  const result = spawnSync('docker', [...dockerTarget, ...args], {
    encoding: 'utf8', timeout: 120000, maxBuffer: 1024 * 1024,
  });
  if (result.status !== 0 || result.error || result.signal) {
    throw new Error(`Docker ${args[0]} refused: status=${result.status}; signal=${result.signal}; code=${result.error?.code || 'none'}`);
  }
  return result;
};
const docker = (...args) => dockerResult(...args).stdout.trim();
const readJSON = text => { try { return JSON.parse(text); } catch { throw Error('Isolated JSON inspection refused'); } };
/** Labels alone do not authorize deletion: validate the complete lease, name and immutable ID. */
const sweepExpired = () => {
  const ids = docker('ps', '-a', '--no-trunc', '--filter', `label=aviation.e2e.app=${appId}`, '--format', '{{.ID}}').split('\n').filter(Boolean);
  for (const id of ids) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Unexpected E2E container identity');
    let info;
    try {
      info = JSON.parse(docker('inspect', id, '--format',
        '{"id":{{json .Id}},"name":{{json .Name}},"labels":{{json .Config.Labels}}}'));
    } catch (error) {
      if (!docker('ps', '-a', '--filter', `id=${id}`, '--format', '{{.ID}}')) continue;
      throw error;
    }
    const labels = info.labels || {};
    let candidate;
    try { candidate = JSON.parse(labels['aviation.e2e.lease']); } catch { continue; }
    if (info.id !== id || labels['aviation.e2e.app'] !== appId
      || classifyE2ELease(candidate, appId) !== 'expired'
      || labels['aviation.e2e.run'] !== candidate.test_run_id
      || info.name !== `/aviation-e2e-${appId}-${candidate.test_run_id.slice(-12)}`) continue;
    try { docker('rm', '-f', id); } catch (error) {
      if (docker('ps', '-a', '--filter', `id=${id}`, '--format', '{{.ID}}')) throw error;
    }
    console.log(JSON.stringify({ schema: 'aviation/e2e-expired-resource@1', app: appId,
      test_run_id: candidate.test_run_id, container_id: id, removed: true }));
  }
};
const freePort = async () => {
  for (let port = 18880; port < 19000; port++) {
    const available = await new Promise(resolve => {
      const server = createServer();
      server.once('error', () => resolve(false));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
    if (available) return port;
  }
  throw new Error('No free local E2E port in 18880-18999');
};
const waitForHttp = async port => {
  for (let attempt = 0; attempt < 120; attempt++) {
    if (classifyE2ELease(lease, appId) !== 'active') throw Error('Isolated readiness lease expired');
    if (attachment?.overflow) throw Error('Attached fixture output exceeded its bound');
    if (attachment && (attachment.child.exitCode !== null || attachment.child.signalCode !== null)) throw Error('Attached fixture exited before readiness');
    if (tunnel && (tunnel.exitCode !== null || tunnel.signalCode !== null)) throw Error('Isolated readiness tunnel exited');
    try {
      const response = await fetch(`http://127.0.0.1:${port}${launch.readyPath || '/health'}`, {
        signal: AbortSignal.timeout(1000),
      });
      // The isolated instance requires signed headers. Its 403 proves the
      // application worker has booted, unlike Docker's early TCP listener.
      if (response.status === (launch.readyStatus ?? 403)) return;
    } catch { /* the image may still be seeding its database */ }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('Isolated E2E application did not become ready');
};

/** Independent SDK owner plus bounded asynchronous IO; never block an app's terminal writes. */
const observeCommand = (command, lifetime, expiresAt, options = {}) => {
  const managed = e2eHostDeadlineCommand(command, lifetime, 2000, expiresAt);
  const child = spawn(managed[0], managed.slice(1), { stdio: ['ignore', 'pipe', 'pipe'], cwd: options.cwd,
    env: { ...process.env, ...options.environment, AVIATION_E2E_RUN_ID: runId } });
  let bytes = 0, overflow = false, error = null;
  const stdout = [], stderr = [];
  const collect = target => chunk => {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) overflow = true;
    if (!overflow) target.push(chunk);
  };
  child.stdout.on('data', collect(stdout)); child.stderr.on('data', collect(stderr));
  child.once('error', value => { error = value.code || 'SPAWN_ERROR'; });
  const snapshot = () => ({ stdout: Buffer.concat(stdout).toString('utf8'),
    stderr: Buffer.concat(stderr).toString('utf8'), overflow, error, pid: child.pid });
  const closed = new Promise(resolve => child.once('close', (code, signal) => resolve({ ...snapshot(), code, signal })));
  return { child, closed, snapshot, get overflow() { return overflow; } };
};
const dockerObserved = async (...args) => {
  const lifetime = 120000;
  const owner = observeCommand(['docker', ...dockerTarget, ...args], lifetime, Date.now() + lifetime);
  const result = await owner.closed;
  if (result.code !== 0 || result.signal || result.error || result.overflow) throw Error(`Docker ${args[0]} observed completion refused`);
  admitIsolatedCompletion(result.stdout, result.stderr, owner.child.pid, runId);
  return result.stdout.trim();
};

let tunnel, tunnelClosed, attachment, attachedResult, createdAt;
let tunnelStderr = '', tunnelOverflow = false;
let attempted = false, containerId, imageId;
let failed = false, recoveryUsed = false, normalShutdown = false, containerAbsent = false;
let tunnelSettled = !sshHost, browserExit = null, browserPerformed = false, terminalCaptured = false;
const sweepOnly = process.env.AVIATION_E2E_SWEEP_ONLY === '1';
const expected = () => ({ id: containerId, imageId, name, appId, runId, owner: ownerToken, lease });
const ownContainer = () => validateIsolatedContainer(readJSON(docker('inspect', containerId))[0], expected());
const present = () => docker('ps', '-a', '--no-trunc', '--filter', `id=${containerId}`, '--format', '{{.ID}}');
const collision = () => docker('ps', '-a', '--no-trunc', '--filter', `name=^/${name}$`, '--format', '{{.ID}}');
// Diagnostics never echo unknown producer fields or arbitrary application strings.
const safeRecords = records => {
  const fields = {
    'aviation/explanation-broker-ready@1': ['schema', 'app_id', 'url'],
    'aviation/explanation-child-started@1': ['schema', 'app_id', 'pid'],
    'aviation/explanation-child-exit@1': ['schema', 'app_id', 'pid', 'code', 'signal'],
    'aviation/explanation-broker-exit@1': ['schema', 'app_id', 'stopping', 'stopRequestedBeforeChildExit',
      'acceptedSoftStop', 'stopSignalRequested', 'forwardedSignal', 'child', 'childExitObserved', 'spawnFailed',
      'escalationRequested', 'deadlineExpired', 'groupRemaining', 'groupCheckFailed', 'groupTermRequested',
      'adapterClosed', 'adapterCloseFailed', 'elapsedMs', 'normal', 'exitCode'],
    'aviation/application-ready@1': ['schema', 'app_id', 'pid'],
    'aviation/application-exit@1': ['schema', 'app_id', 'pid', 'stopping', 'stopSignalRequested',
      'adapterClosed', 'adapterCloseFailed', 'deadlineExpired', 'elapsedMs', 'normal', 'exitCode'],
    'aviation/e2e-namespace-exit@1': ['schema', 'pid', 'childPid', 'rawChildStatus', 'childExitObserved',
      'stopRequested', 'stopRequestedBeforeChildExit', 'rawTimerStatus', 'timerRetired', 'expired', 'clockValid', 'exitCode'],
  };
  const scalar = (key, value) => {
    if (key === 'app_id') return value === appId;
    if (key === 'url') return typeof value === 'string' && /^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/?$/.test(value);
    if (['signal', 'stopSignalRequested', 'forwardedSignal'].includes(key)) return value === null
      || typeof value === 'string' && /^SIG[A-Z0-9]{1,16}$/.test(value);
    return value === null || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value);
  };
  return records.filter(record => {
    const allowed = typeof record.schema === 'string' && Object.hasOwn(fields, record.schema) ? fields[record.schema] : undefined;
    if (!allowed || Object.keys(record).length !== allowed.length || !allowed.every(key => Object.hasOwn(record, key))) return false;
    return allowed.every(key => key === 'schema' || (key === 'child' && record.child !== null
      ? typeof record.child === 'object' && !Array.isArray(record.child)
        && Object.keys(record.child).length === 3 && ['pid', 'code', 'signal'].every(k => Object.hasOwn(record.child, k) && scalar(k, record.child[k]))
      : scalar(key, record[key])));
  });
};
const captureTerminal = (daemon = null) => {
  if (terminalCaptured || !attachment) return;
  const logs = attachedResult || attachment.snapshot();
  let records = [], host = null;
  if (!logs.overflow) {
    records = safeRecords(isolatedRecords(logs.stdout, logs.stderr));
    try { host = observeIsolatedHostExit(logs.stdout, logs.stderr, attachment.child.pid, runId); } catch { /* Unknown remains unknown. */ }
  }
  console.log(JSON.stringify({ schema: 'aviation/isolated-e2e-terminal@1', app_id: appId,
    test_run_id: runId, container_id: containerId, image_id: imageId,
    dockerExitCode: daemon?.exitCode ?? null, oom: daemon?.oom ?? null,
    running: daemon ? false : null, removed: daemon?.removed ?? null,
    captureOverflow: logs.overflow, attachment: host, records }));
  terminalCaptured = true;
};
const boundedClose = async promise => {
  let timer;
  try { return await Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Owned tunnel close deadline')), 5000); })]); }
  finally { clearTimeout(timer); }
};
// A delegated LTS worker must take over before any fixture or observer is created.
if (!hold && !sweepOnly) await ensureBrowserRuntime();
try {
  const imageInfo = readJSON(docker('image', 'inspect', image))[0];
  imageId = imageInfo.Id;
  if (!/^sha256:[a-f0-9]{64}$/.test(imageId)) throw Error('Invalid resolved E2E image identity');
  if (revision && imageInfo.Config?.Labels?.['org.opencontainers.image.revision'] !== revision) throw Error('Exact image revision mismatch');
  sweepExpired();
  if (!sweepOnly) {
    const command = [...(imageInfo.Config.Entrypoint || []),
      ...(launch.command ? ['sh', '-c', launch.command] : (imageInfo.Config.Cmd || []))];
    lease = createE2ELease(appId, runId, Date.now(), lifetimeMs);
    const deadline = e2eNamespaceDeadlineCommand(command, lifetimeMs, 2000, lease.expires_at_ms);
    if (collision()) throw Error('Isolated instance belongs to another controller owner');
    attempted = true;
    // Independent lease expiry must remove fixtures even if this controller is killed.
    containerId = docker('create', '--rm', '--name', name, '--label', `aviation.e2e.run=${runId}`,
      '--label', `aviation.e2e.owner=${ownerToken}`, '--label', `aviation.e2e.app=${appId}`, '--label', `aviation.e2e.lease=${JSON.stringify(lease)}`,
      '--entrypoint', deadline[0], '--tmpfs', '/tmp/aviation-e2e:rw,size=64m',
      '-p', `127.0.0.1::${launch.port}`, '-e', `AVIATION_E2E_RUN_ID=${runId}`,
      '-e', appId === 'flightschool' ? `AVIATION_E2E_DB=/tmp/aviation-e2e/${runId}.db` : `AVIATION_E2E_DATA_DIR=/tmp/aviation-e2e/${runId}`,
      '-e', `AVIATION_E2E_SECRET=${secret}`,
      ...(launch.environment?.(runId) ?? []).flatMap(value => ['-e', value]), imageId, ...deadline.slice(1));
    const created = ownContainer(); createdAt = created.Created;
    if (typeof createdAt !== 'string' || createdAt.length > 64 || !Number.isFinite(Date.parse(createdAt))) throw Error('Daemon creation clock unavailable');
    attachment = observeCommand(['docker', ...dockerTarget, 'start', '-a', containerId],
      Math.max(1, lease.expires_at_ms - Date.now()), lease.expires_at_ms);

    let published = '';
    const startBy = performance.now() + 120000;
    while (performance.now() < startBy) {
      if (attachment.child.exitCode !== null || attachment.child.signalCode !== null) throw Error('Attachment exited before readiness');
      const state = ownContainer();
      if (state.State.Running) {
        published = docker('port', containerId, `${launch.port}/tcp`);
        if (published) break;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    const remotePort = Number(published.match(/^127\.0\.0\.1:(\d+)$/)?.[1]);
    if (!Number.isInteger(remotePort) || remotePort < 1 || remotePort > 65535) throw Error('Invalid isolated loopback port');
    let localPort = remotePort;
    if (sshHost) {
      localPort = await freePort();
      const tunnelCommand = e2eHostDeadlineCommand(['ssh', '-N', '-o', 'BatchMode=yes', '-o', 'ControlPath=none',
        '-o', 'ControlMaster=no', '-o', 'ControlPersist=no', '-o', 'ExitOnForwardFailure=yes', '-L',
        `127.0.0.1:${localPort}:127.0.0.1:${remotePort}`, sshHost], lease.expires_at_ms - Date.now(), 2000, lease.expires_at_ms);
      tunnel = spawn(tunnelCommand[0], tunnelCommand.slice(1), { stdio: ['ignore', 'ignore', 'pipe'],
        env: { ...process.env, AVIATION_E2E_RUN_ID: runId } });
      tunnel.stderr.on('data', chunk => {
        if (Buffer.byteLength(tunnelStderr) + chunk.length > 1024 * 1024) tunnelOverflow = true;
        else tunnelStderr += chunk.toString();
      });
      tunnelClosed = new Promise((resolve, reject) => {
        tunnel.once('error', () => reject(Error('Owned tunnel spawn failed')));
        tunnel.once('close', (code, signal) => resolve({ code, signal }));
      });
      // Attach a rejection observer immediately, while retaining failure for cleanup.
      tunnelClosed.catch(() => {});
    }
    await waitForHttp(localPort);
    if (hold) {
      console.log(JSON.stringify({ schema: 'aviation/e2e-instance-ready@1', app: appId,
        test_run_id: runId, base_url: `http://127.0.0.1:${localPort}`, expires_at_ms: lease.expires_at_ms }));
      await new Promise(resolve => setTimeout(resolve, Math.max(1, lease.expires_at_ms - Date.now()) + 3000));
      throw Error('Held E2E instance reached its lease deadline');
    }
    const browserLifetime = Math.min(180000, Math.max(1, lease.expires_at_ms - Date.now()));
    const browser = observeCommand([process.execPath, 'deploy/remote-e2e.mjs', appId], browserLifetime,
      Math.min(lease.expires_at_ms, Date.now() + browserLifetime), {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        environment: { AVIATION_E2E_BASE_URL: `http://127.0.0.1:${localPort}`, AVIATION_E2E_SECRET: secret },
      });
    const result = await browser.closed;
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    let raw = null;
    if (!result.overflow) {
      try { raw = observeIsolatedHostExit(result.stdout, result.stderr, browser.child.pid, runId); } catch { /* Refuse unknown browser outcome. */ }
    }
    browserPerformed = Boolean(raw?.child && raw.child.pid !== null && !raw.spawnFailed);
    browserExit = { code: raw?.child?.code ?? null, signal: raw?.child?.signal ?? null,
      error: result.error || (result.overflow ? 'ENOBUFS' : raw ? null : 'E2E_HOST_OUTCOME_UNKNOWN') };
    if (raw?.expired || raw?.graceExpired || raw?.escalationRequested) recoveryUsed = true;
    if (result.code !== 0 || result.signal || result.error || result.overflow) throw Error('Isolated browser child failed');
    try { admitIsolatedCompletion(result.stdout, result.stderr, browser.child.pid, runId); }
    catch { browserExit.error = 'E2E_HOST_REFUSED'; throw Error('Isolated browser owner refused'); }

  }
} catch (error) {
  failed = true; console.error(error);
} finally {
  if (tunnel) {
    try {
      if (tunnel.exitCode !== null || tunnel.signalCode !== null) throw Error('Owned tunnel exited before requested stop');
      if (!tunnel.kill('SIGTERM')) throw Error('Owned tunnel stop not delivered');
      const closed = await boundedClose(tunnelClosed);
      if (closed.code !== 0 || closed.signal !== null || tunnelOverflow) throw Error('Owned tunnel outcome refused');
      admitIsolatedTunnel(tunnelStderr, tunnel.pid, runId); tunnelSettled = true;
    } catch (error) {
      failed = true; recoveryUsed = true; console.error(error);
      if (tunnel.exitCode === null && tunnel.signalCode === null) {
        tunnel.kill('SIGKILL');
        try { await boundedClose(tunnelClosed); } catch { /* The independent lease remains; failure is retained. */ }
      }
    }
  }
  if (attempted) {
    try {
      if (!containerId || !attachment) throw Error('Fixture creation outcome unknown');
      const initial = ownContainer();
      if (!initial.State.Running || classifyE2ELease(lease, appId) !== 'active') throw Error('Fixture not live under its active lease');
      const began = performance.now(); await dockerObserved('stop', '-t', '10', containerId);
      attachedResult = await boundedClose(attachment.closed);
      if (attachedResult.code !== 0 || attachedResult.signal || attachedResult.error || attachedResult.overflow) throw Error('Attached fixture process refused');
      const attachmentExit = admitIsolatedCompletion(attachedResult.stdout, attachedResult.stderr, attachment.child.pid, runId);
      const absentBy = performance.now() + 10000;
      while (present() && performance.now() < absentBy) await new Promise(resolve => setTimeout(resolve, 100));
      if (present()) throw Error('Automatic fixture removal unobserved');
      containerAbsent = true;
      const until = readJSON(docker('info', '--format', '{{json .SystemTime}}'));
      if (typeof until !== 'string' || until.length > 64 || !Number.isFinite(Date.parse(until))) throw Error('Daemon observation clock unavailable');
      const events = docker('events', '--since', createdAt, '--until', until,
        '--filter', `container=${containerId}`, '--format', '{{json .}}');
      const daemon = admitIsolatedDaemonExit(events, expected());
      const dockerObservationMs = performance.now() - began;
      captureTerminal(daemon);
      if (classifyE2ELease(lease, appId) !== 'active') throw Error('Fixture lease expired before admission');
      const outcome = admitIsolatedShutdown(attachedResult.stdout, attachedResult.stderr, appId, launch.processModel);
      normalShutdown = true;
      console.log(JSON.stringify({ schema: 'aviation/isolated-e2e-shutdown@1', app_id: appId,
        test_run_id: runId, container_id: containerId, image_id: imageId,
        processModel: launch.processModel, ...outcome, attachment: attachmentExit, daemon,
        dockerObservationMs, externalObservationUsedAsOwnerClock: false }));
      console.log(`Observed automatic removal of isolated ${appId} fixture ${name}`);
    } catch (error) {
      failed = true; recoveryUsed = true; console.error(error);
      try {
        if (containerId && present()) {
          ownContainer(); await dockerObserved('rm', '-f', containerId);
        }
        if (containerId) containerAbsent = !present();
      } catch (recoveryError) { console.error(recoveryError); }
      if (attachment) {
        try {
          if (attachment.child.exitCode === null && attachment.child.signalCode === null) attachment.child.kill('SIGTERM');
          attachedResult = await boundedClose(attachment.closed);
        } catch (observerError) {
          console.error(observerError);
          if (attachment.child.exitCode === null && attachment.child.signalCode === null) attachment.child.kill('SIGKILL');
          try { attachedResult = await boundedClose(attachment.closed); } catch { /* The namespace lease remains independently active. */ }
        }
        try { captureTerminal(); } catch (captureError) { console.error(captureError); }
      }
    }
  }

}
const ok = !failed && (sweepOnly || attempted && normalShutdown && containerAbsent && tunnelSettled && !recoveryUsed);
console.log(JSON.stringify({ schema: 'aviation/isolated-e2e-result@1', app_id: appId, test_run_id: runId,
  image_id: imageId || null, container_id: containerId || null, qualificationPerformed: browserPerformed, fixtureAttempted: attempted,
  browserExit, normalShutdown, containerAbsent, tunnelSettled, recoveryUsed, ok }));
if (!ok) process.exitCode = 1;
