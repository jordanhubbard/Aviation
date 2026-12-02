// Private, leased actual Analyzer composition for navigation browser qualification.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const here = path.dirname(fileURLToPath(import.meta.url));
export const app = path.resolve(here, '..');
export const impl = path.resolve(app, '../../..');
const require = createRequire(impl + '/package.json');
const sdk = require('./packages/shared-sdk/dist/e2e/index.js');
const appId = 'flight-track-analyzer';
const output = (q, name, data) => fs.writeFileSync(path.join(q, name), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
async function bounded(action, ms, label) {
  let timer;
  try { return await Promise.race([action, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(label + ' deadline')), ms); })]); }
  finally { clearTimeout(timer); }
}
function processInfo(pid) {
  const fields = fs.readFileSync(`/proc/${pid}/stat`, 'utf8').split(') ').slice(1).join(') ').trim().split(/\s+/);
  return { pid, parent: Number(fields[1]), group: Number(fields[2]), start: fields[19], executable: fs.realpathSync(`/proc/${pid}/exe`) };
}

export async function withManagedAnalyzerFixture(q, exercise) {
  assert.equal(process.platform, 'linux', 'This fixture does not admit native Mac custody');
  fs.mkdirSync(q, { recursive: false, mode: 0o700 });
  const python = process.env.AVIATION_ANALYZER_PYTHON || path.join(impl, '_build/venv/flight-track-analyzer/bin/python');
  const secret = randomBytes(32).toString('hex'), lifecycle = [], traffic = [];
  const env = {
    PATH: path.dirname(process.execPath) + path.delimiter + '/usr/local/bin:/usr/bin:/bin',
    PYTHONPATH: [path.join(impl, 'packages/shared-sdk/python'), app].join(path.delimiter),
    PYTHONDONTWRITEBYTECODE: '1', PYTHONUNBUFFERED: '1',
    KMLAB_LLM_DISABLE: '1', AVIATION_AIRPORTS_DATA: path.join(impl, 'packages/shared-sdk/data/airports_cache.json'),
  };
  const generated = spawnSync(python, ['-c', `import json,base64,sys,importlib.metadata,importlib.util
from tests.synth import Sim,foreflight_kml,garmin_kml
a=Sim(wind_from=240,wind_kt=10,seed=1,gps_alt=1.5).run_standard()
b=Sim(wind_from=300,wind_kt=14,seed=2,gps_alt=1.5).run_standard()
print(json.dumps({"kml":[base64.b64encode(foreflight_kml(a,name="Synthetic navigation A")).decode(),base64.b64encode(garmin_kml(b)).decode()],"runtime":{"python":sys.version,"uvicorn":importlib.metadata.version("uvicorn"),"fastapi":importlib.metadata.version("fastapi"),"uvloopInstalled":importlib.util.find_spec("uvloop") is not None,"httptoolsInstalled":importlib.util.find_spec("httptools") is not None}}))`],
    { cwd: app, env, encoding: 'utf8', timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
  assert.equal(generated.status, 0, generated.stderr);
  const generatedData = JSON.parse(generated.stdout), kml = generatedData.kml; assert.equal(kml.length, 2);
  output(q, 'runtime.json', generatedData.runtime);
  for (const value of kml) assert(value.length < 3 * 1024 * 1024);
  let base, child, closed, backend, supervisor, logFd, logBytes = 0, logFailure, phase = 'setup';
  let ended = false, complete = false;
  const fetchOwned = async (url, options = {}) => {
    const u = new URL(url), method = options.method || 'GET';
    assert.equal(u.origin, base);
    if (phase === 'navigation') assert.equal(method, 'GET', 'Navigation cannot mutate fixture data');
    traffic.push({ phase, method, path: u.pathname + u.search });
    return fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(10000) });
  };
  try {
    const result = await sdk.withE2ERun(secret, async run => {
      const lease = sdk.createE2ELease(appId, run.id, Date.now(), 10 * 60 * 1000);
      output(q, 'lease.json', lease);
      run.onCleanup(async () => {
        phase = 'cleanup';
        let failure;
        try {
          if (base && child?.exitCode === null && child?.signalCode === null) {
            const response = await fetchOwned(base + '/api/flights'); assert(response.ok);
            assert.deepEqual((await response.json()).flights, [], 'Default private store must remain empty');
            output(q, 'private-default-residual.json', { count: 0 });
          }
        } catch (error) { failure = error; }
        if (child) {
          if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
          try {
            const exit = await bounded(closed, 10000, 'Owned Analyzer shutdown');
            lifecycle.push({ phase: 'managed-exit', ...exit });
            assert.deepEqual(exit, { code: 0, signal: null });
          } catch (error) {
            failure ||= error;
            if (child.exitCode === null && child.signalCode === null) {
              lifecycle.push({ phase: 'managed-forced-cleanup' }); child.kill('SIGKILL');
              await bounded(closed, 5000, 'Owned Analyzer forced cleanup');
            }
          }
          for (const owned of [backend, supervisor]) if (owned) {
            try { assert(!fs.existsSync(`/proc/${owned.pid}`), 'Owned backend/supervisor still present'); }
            catch (error) { failure ||= error; }
          }
        }
        if (failure) throw failure;
      });
      const backendCommand = sdk.e2eHostDeadlineCommand([python, path.join(app, 'run.py'), '--host', '127.0.0.1', '--port', '0', '--data-dir', path.join(q, 'data')], 5 * 60 * 1000, 3000, lease.expires_at_ms);
      env.AVIATION_E2E_RUN_ID = run.id; env.AVIATION_E2E_SECRET = secret;
      logFd = fs.openSync(path.join(q, 'managed-app.log'), 'wx', 0o600);
      let readyResolve, readyReject, recent = '';
      const ready = new Promise((resolve, reject) => { readyResolve = resolve; readyReject = reject; });
      child = spawn(process.execPath, [path.join(impl, 'packages/ai-explainer/dist/run.js'), '--app', appId, '--', ...backendCommand],
        { cwd: app, env, stdio: ['ignore', 'pipe', 'pipe'] });
      closed = new Promise(resolve => child.once('close', (code, signal) => { ended = true; resolve({ code, signal }); readyReject(Error('Managed app exited before readiness')); }));
      child.once('error', error => readyReject(error));
      lifecycle.push({ phase: 'managed-spawn', pid: child.pid });
      const observe = chunk => {
        logBytes += chunk.length;
        if (logBytes > 2 * 1024 * 1024) { logFailure ||= Error('Managed app output bound'); child.kill('SIGTERM'); readyReject(logFailure); return; }
        try {
          fs.writeSync(logFd, chunk); recent = (recent + chunk.toString('utf8')).slice(-16384);
          const pid = /Started server process \[(\d+)\]/.exec(recent);
          if (pid && !backend) backend = processInfo(Number(pid[1]));
          const address = /Uvicorn running on (http:\/\/127\.0\.0\.1:\d+)/.exec(recent);
          if (address) readyResolve(address[1]);
        } catch (error) { logFailure ||= error; readyReject(error); child.kill('SIGTERM'); }
      };
      child.stdout.on('data', observe); child.stderr.on('data', observe);
      base = await bounded(ready, 30000, 'Managed Analyzer startup');
      assert(!ended); assert(backend); assert.equal(backend.executable, fs.realpathSync(python));
      const children = fs.readFileSync(`/proc/${child.pid}/task/${child.pid}/children`, 'utf8').trim().split(/\s+/).map(Number);
      assert.equal(children.length, 1); supervisor = processInfo(children[0]);
      assert.equal(backend.parent, supervisor.pid); assert.equal(supervisor.parent, child.pid);
      assert.equal(supervisor.group, supervisor.pid);
      output(q, 'managed-owner.json', { managed: processInfo(child.pid), supervisor, backend, lease });
      const api = { appId, baseUrl: base, fetch: fetchOwned };
      const ids = [];
      for (const bytes of kml) {
        const seeded = await sdk.seedRemoteFixture(run, api, 'flight', run.tag({ aircraft: 'E2E', kml_base64: bytes }));
        assert(/^[a-f0-9]{12}-[0-9]+$/.test(seeded.id)); assert.equal(seeded.count, 1); ids.push(seeded.id);
      }
      assert.notEqual(ids[0], ids[1]);
      const changed = await fetchOwned(base + '/api/flights/' + ids[1] + '/meta', { method: 'PUT', headers: { ...run.headersFor(appId), 'content-type': 'application/json' },
        body: JSON.stringify({ aircraft: 'E2E2', oat_c: null, altimeter_inhg: null, weight_lb: null, wind_from_deg: null, wind_kt: null }) });
      assert(changed.ok, 'Private second-aircraft setup failed');
      for (const id of ids) {
        const response = await fetchOwned(base + '/api/flights/' + id, { headers: run.headersFor(appId) }); assert(response.ok);
        const detail = await response.json(); assert(detail.patterns.length > 0, 'Actual fixture must expose altitude control');
      }
      phase = 'navigation';
      try { return await exercise({ base, run, ids, appId, api }); }
      finally { phase = 'cleanup'; }
    });
    complete = true; return result;
  } finally {
    if (logFd !== undefined) fs.closeSync(logFd);
    output(q, 'managed-lifecycle.json', lifecycle); output(q, 'owner-api-traffic.json', traffic);
    output(q, 'result.json', { ok: complete && !logFailure, actualManagedEntrypoint: true, externalProviderOperations: 0, nativeMacAcceptance: false });
    if (logFailure) throw logFailure;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const q = process.env.AVIATION_ANALYZER_FIXTURE_OUTPUT;
  assert(q, 'Set a fresh private output directory');
  await withManagedAnalyzerFixture(q, async ({ base, ids, run, api }) => {
    const response = await api.fetch(base + '/api/flights', { headers: run.headersFor(appId) }); assert(response.ok);
    assert.equal((await response.json()).flights.length, 2);
    output(q, 'exercise.json', { seededFlights: ids.length, actualManagedEntrypoint: true, externalProviderOperations: 0 });
  });
  console.log(JSON.stringify({ fixturePreflight: true, output: q }));
}
