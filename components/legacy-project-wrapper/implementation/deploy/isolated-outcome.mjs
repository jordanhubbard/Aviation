/** Private qualification diagnostics, never resource-cleanup credentials. */
import { isDeepStrictEqual } from 'node:util';
import { classifyE2ELease } from '@aviation/shared-sdk/e2e';
const need = value => { if (!value) throw Error('isolated_outcome.refused'); };
const integer = (value, min) => Number.isSafeInteger(value) && value >= min;
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = (value, names) => { need(object(value) && Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k))); };
export function isolatedRecords(stdout, stderr) {
  need(typeof stdout === 'string' && typeof stderr === 'string'
    && Buffer.byteLength(stdout) + Buffer.byteLength(stderr) <= 1024 * 1024);
  const lines = (stdout + '\n' + stderr).split('\n'); need(lines.length <= 8192);
  const records = [];
  for (const line of lines) {
    if (!line.startsWith('{')) {
      need(!(line.includes('aviation/explanation-') || line.includes('aviation/application-')) && !line.includes('aviation/e2e-namespace-exit@1') && !(line.includes('aviation/e2e-host-exit@1') || line.includes('aviation/native-e2e-worker-exit@1')));
      continue;
    }
    try {
      const value = JSON.parse(line);
      if ((line.includes('aviation/explanation-') || line.includes('aviation/application-')) || line.includes('aviation/e2e-namespace-exit@1') || (line.includes('aviation/e2e-host-exit@1') || line.includes('aviation/native-e2e-worker-exit@1'))) {
        need(line === JSON.stringify(value));
      }
      if (object(value)) records.push(value);
    }
    catch { need(!(line.includes('aviation/explanation-') || line.includes('aviation/application-')) && !line.includes('aviation/e2e-namespace-exit@1') && !(line.includes('aviation/e2e-host-exit@1') || line.includes('aviation/native-e2e-worker-exit@1'))); }
  }
  return records;
}
function one(records, schema) {
  const rows = records.filter(x => x.schema === schema); need(rows.length === 1); return rows[0];
}
export function admitIsolatedShutdown(stdout, stderr, appId, processModel) {
  need(['broker-child', 'broker-static', 'in-process'].includes(processModel));
  need(typeof appId === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(appId));
  const records = isolatedRecords(stdout, stderr);
  const namespace = one(records, 'aviation/e2e-namespace-exit@1');
  fields(namespace, ['schema', 'pid', 'childPid', 'rawChildStatus', 'childExitObserved', 'stopRequested',
    'stopRequestedBeforeChildExit', 'rawTimerStatus', 'timerRetired', 'expired', 'clockValid', 'exitCode']);
  need(integer(namespace.pid, 1) && integer(namespace.childPid, 2) && namespace.pid !== namespace.childPid);
  for (const key of ['childExitObserved', 'stopRequested', 'stopRequestedBeforeChildExit', 'timerRetired', 'clockValid']) need(namespace[key] === true);
  need(namespace.expired === false && namespace.exitCode === 0 && namespace.rawChildStatus === 0
    && [0, 143].includes(namespace.rawTimerStatus));
  return { namespace, ...admitProcessRecords(records, appId, processModel, namespace.childPid) };
}
function admitProcessRecords(records, appId, processModel, namespaceChildPid) {
  const reserved = records.filter(x => typeof x.schema === 'string' &&
    (x.schema.startsWith('aviation/application-') || x.schema.startsWith('aviation/explanation-')));
  if (processModel === 'in-process') {
    const ready = one(records, 'aviation/application-ready@1');
    const application = one(records, 'aviation/application-exit@1');
    need(reserved.length === 2 && reserved[0] === ready && reserved[1] === application);
    fields(ready, ['schema', 'app_id', 'pid']);
    fields(application, ['schema', 'app_id', 'pid', 'stopping', 'stopSignalRequested', 'adapterClosed',
      'adapterCloseFailed', 'deadlineExpired', 'elapsedMs', 'normal', 'exitCode']);
    need(ready.app_id === appId && application.app_id === appId && ready.pid === namespaceChildPid
      && application.pid === ready.pid && application.stopping === true && application.adapterClosed === true
      && application.adapterCloseFailed === false && application.deadlineExpired === false
      && application.normal === true && application.exitCode === 0
      && ['SIGTERM', 'SIGINT'].includes(application.stopSignalRequested)
      && typeof application.elapsedMs === 'number' && Number.isFinite(application.elapsedMs)
      && application.elapsedMs >= 0 && application.elapsedMs < 1000);
    return { application };
  }
  const ready = one(records, 'aviation/explanation-broker-ready@1');
  const started = processModel === 'broker-child' ? one(records, 'aviation/explanation-child-started@1') : null;
  const exited = processModel === 'broker-child' ? one(records, 'aviation/explanation-child-exit@1') : null;
  const broker = one(records, 'aviation/explanation-broker-exit@1');
  need([ready, started, exited, broker].filter(Boolean).every(x => x.app_id === appId));
  need(reserved.length === (processModel === 'broker-child' ? 4 : 2) && reserved[0] === ready
    && reserved.at(-1) === broker);
  if (started) need(reserved[1] === started && reserved[2] === exited);
  fields(ready, ['schema', 'app_id', 'url']);
  if (started) { fields(started, ['schema', 'app_id', 'pid']); fields(exited, ['schema', 'app_id', 'pid', 'code', 'signal']); }
  fields(broker, ['schema', 'app_id', 'stopping', 'stopRequestedBeforeChildExit', 'acceptedSoftStop',
    'stopSignalRequested', 'forwardedSignal', 'child', 'childExitObserved', 'spawnFailed', 'escalationRequested',
    'deadlineExpired', 'groupRemaining', 'groupCheckFailed', 'groupTermRequested', 'adapterClosed',
    'adapterCloseFailed', 'elapsedMs', 'normal', 'exitCode']);
  let url; try { need(typeof ready.url === 'string' && ready.url.length <= 256); url = new URL(ready.url); } catch { need(false); }
  need(url.protocol === 'http:' && url.hostname === '127.0.0.1' && integer(Number(url.port), 1)
    && Number(url.port) <= 65535 && !url.username && !url.password && !url.search && !url.hash && url.pathname === '/');
  const child = broker.child;
  if (processModel === 'broker-static') {
    need(child === null && broker.stopping === true && broker.stopRequestedBeforeChildExit === false
      && broker.acceptedSoftStop === false && ['SIGTERM', 'SIGINT'].includes(broker.stopSignalRequested)
      && broker.forwardedSignal === null && broker.childExitObserved === true
      && broker.spawnFailed === false && broker.escalationRequested === false && broker.deadlineExpired === false
      && broker.groupRemaining === false && broker.groupCheckFailed === false && broker.groupTermRequested === false
      && broker.adapterClosed === true && broker.adapterCloseFailed === false && broker.normal === true
      && broker.exitCode === 0 && typeof broker.elapsedMs === 'number' && Number.isFinite(broker.elapsedMs)
      && broker.elapsedMs >= 0 && broker.elapsedMs < 1000);
    return { broker, child: null };
  }
  fields(child, ['pid', 'code', 'signal']);
  need(integer(started.pid, 2) && started.pid === exited.pid && exited.pid === child.pid);
  need(Object.hasOwn(child, 'code') && Object.hasOwn(child, 'signal')
    && Object.hasOwn(exited, 'code') && Object.hasOwn(exited, 'signal')
    && child.code === exited.code && child.signal === exited.signal);
  for (const key of ['stopping', 'stopRequestedBeforeChildExit', 'acceptedSoftStop', 'childExitObserved',
    'spawnFailed', 'escalationRequested', 'deadlineExpired', 'groupRemaining', 'groupCheckFailed',
    'groupTermRequested', 'adapterClosed', 'adapterCloseFailed', 'normal']) need(typeof broker[key] === 'boolean');
  for (const key of ['stopping', 'stopRequestedBeforeChildExit', 'childExitObserved', 'adapterClosed', 'normal']) need(broker[key]);
  for (const key of ['spawnFailed', 'escalationRequested', 'deadlineExpired', 'groupRemaining', 'groupCheckFailed', 'adapterCloseFailed']) need(!broker[key]);
  need(['SIGTERM', 'SIGINT'].includes(broker.stopSignalRequested) && broker.forwardedSignal === 'SIGTERM');
  need(typeof broker.elapsedMs === 'number' && Number.isFinite(broker.elapsedMs)
    && broker.elapsedMs >= 0 && broker.elapsedMs < 1000 && broker.exitCode === 0);
  const zero = child.code === 0 && child.signal === null;
  const soft = child.code === null && child.signal === 'SIGTERM' || child.code === 143 && child.signal === null;
  need((zero || soft) && broker.acceptedSoftStop === Boolean(soft));
  return { broker, child };
}
function validateIdentity(id, name, image, labels, expected) {
  need(object(expected) && /^[a-f0-9]{64}$/.test(expected.id)
    && /^sha256:[a-f0-9]{64}$/.test(expected.imageId) && /^[a-f0-9]{32}$/.test(expected.owner));
  need(typeof expected.runId === 'string' && classifyE2ELease(expected.lease, expected.appId) !== 'unowned'
    && expected.lease.test_run_id === expected.runId
    && expected.name === `aviation-e2e-${expected.appId}-${expected.runId.slice(-12)}`);
  need(id === expected.id && name === '/' + expected.name && image === expected.imageId && object(labels));
  need(labels['aviation.e2e.app'] === expected.appId && labels['aviation.e2e.run'] === expected.runId
    && labels['aviation.e2e.owner'] === expected.owner);
  let lease; try { lease = JSON.parse(labels['aviation.e2e.lease']); } catch { need(false); }
  need(isDeepStrictEqual(lease, expected.lease));
}
export function validateIsolatedContainer(info, expected) {
  need(object(info));
  validateIdentity(info.Id, info.Name, info.Image, info.Config?.Labels, expected);
  need(object(info.State)); return info;
}
/** Docker-native JSON is not the compact SDK protocol; ignore evolving extra daemon fields. */
export function admitIsolatedDaemonExit(events, expected) {
  need(typeof events === 'string' && Buffer.byteLength(events) <= 1024 * 1024);
  const lines = events.trim().split('\n'); need(lines.length >= 4 && lines.length <= 8192);
  const actions = [];
  for (const line of lines) {
    let row; try { row = JSON.parse(line); } catch { need(false); }
    need(object(row) && row.Type === 'container' && object(row.Actor)
      && typeof row.Action === 'string' && row.Action.length <= 4096);
    const a = row.Actor.Attributes;
    validateIdentity(row.Actor.ID, '/' + a?.name, a?.image, a, expected);
    need(row.Action !== 'oom');
    if (row.Action === 'kill') need(typeof a.signal === 'string'
      && /^(?:0|[1-9][0-9]?|(?:SIG)?[A-Z][A-Z0-9]{0,15})$/.test(a.signal)
      && !['9', 'SIGKILL', 'KILL'].includes(a.signal));
    if (row.Action === 'die') need(a.exitCode === '0');
    actions.push(row.Action);
  }
  const required = ['create', 'start', 'die', 'destroy'];
  for (const action of required) need(actions.filter(x => x === action).length === 1);
  need(required.every((action, n) => n === 0 || actions.indexOf(required[n - 1]) < actions.indexOf(action)));
  return { exitCode: 0, oom: false, removed: true, eventCount: actions.length };
}
export function observeIsolatedHostExit(stdout, stderr, pid, runId) {
  const rows = isolatedRecords(stdout, stderr).filter(x => x.schema === 'aviation/e2e-host-exit@1' && x.pid === pid);
  need(rows.length === 1); const x = rows[0];
  fields(x, ['schema', 'pid', 'child', 'childExitObserved', 'stopRequestedBeforeExit', 'expired', 'graceExpired', 'escalationRequested', 'spawnFailed', 'acceptedSoftStop', 'exitCode', 'is_test_data', 'test_run_id']);
  need(x.test_run_id === runId && x.is_test_data === true && integer(pid, 2)
    && integer(x.exitCode, 0) && x.exitCode <= 255);
  for (const k of ['childExitObserved', 'stopRequestedBeforeExit', 'expired', 'graceExpired',
    'escalationRequested', 'spawnFailed', 'acceptedSoftStop']) need(typeof x[k] === 'boolean');
  need(x.childExitObserved === (x.child !== null));
  if (x.child !== null) {
    fields(x.child, ['pid', 'code', 'signal']);
    need(x.child.pid === null || integer(x.child.pid, 2));
    need(x.child.code === null || integer(x.child.code, 0) && x.child.code <= 255);
    need(x.child.signal === null || typeof x.child.signal === 'string' && /^SIG[A-Z0-9]{1,16}$/.test(x.child.signal));
    need(x.child.code === null || x.child.signal === null);
  }
  return x;
}
export function admitIsolatedCompletion(stdout, stderr, pid, runId) {
  const x = observeIsolatedHostExit(stdout, stderr, pid, runId);
  for (const k of ['expired', 'graceExpired', 'escalationRequested', 'spawnFailed', 'stopRequestedBeforeExit', 'acceptedSoftStop']) need(x[k] === false);
  need(x.childExitObserved && x.exitCode === 0 && object(x.child)
    && integer(x.child.pid, 2) && x.child.code === 0 && x.child.signal === null);
  return x;
}
export function admitIsolatedTunnel(stderr, pid, runId) {
  const x = observeIsolatedHostExit('', stderr, pid, runId);
  for (const k of ['childExitObserved', 'stopRequestedBeforeExit']) need(x[k] === true);
  for (const k of ['expired', 'graceExpired', 'escalationRequested', 'spawnFailed']) need(x[k] === false);
  need(x.exitCode === 0 && object(x.child) && integer(x.child.pid, 2));
  const zero = x.child.code === 0 && x.child.signal === null;
  const soft = x.child.code === null && x.child.signal === 'SIGTERM' || x.child.code === 143 && x.child.signal === null;
  need((zero || soft) && x.acceptedSoftStop === Boolean(soft)); return x;
}

/** Private native process admission; no fabricated container namespace or authority. */
export function admitNativeIsolatedShutdown(stdout, stderr, expected) {
  need(object(expected) && expected.appId === 'flight-track-analyzer'
    && typeof expected.runId === 'string' && /^e2e_[a-f0-9]{32}$/.test(expected.runId)
    && typeof expected.revision === 'string' && /^[a-f0-9]{40}$/.test(expected.revision)
    && integer(expected.expiresAtMs, 1) && Date.now() < expected.expiresAtMs);
  const records = isolatedRecords(stdout, stderr);
  need(!records.some(x => x.schema === 'aviation/e2e-namespace-exit@1'));
  const worker = one(records, 'aviation/native-e2e-worker-exit@1');
  fields(worker, ['schema', 'app_id', 'runId', 'revision', 'expiresAtMs', 'pid', 'brokerPid',
    'stopRequestedBeforeExit', 'rawBrokerStatus', 'childExitObserved', 'forced',
    'expired', 'directoryRemoved', 'normal', 'exitCode']);
  need(worker.app_id === expected.appId && worker.runId === expected.runId
    && worker.revision === expected.revision && worker.expiresAtMs === expected.expiresAtMs
    && integer(worker.pid, 2) && integer(worker.brokerPid, 2) && worker.pid !== worker.brokerPid);
  for (const key of ['stopRequestedBeforeExit', 'childExitObserved', 'directoryRemoved', 'normal']) need(worker[key] === true);
  need(worker.rawBrokerStatus === 0 && worker.exitCode === 0 && worker.forced === false && worker.expired === false);
  const process = admitProcessRecords(records, expected.appId, 'broker-child', worker.brokerPid);
  need(records.indexOf(worker) > records.indexOf(process.broker));
  return { worker, ...process };
}
