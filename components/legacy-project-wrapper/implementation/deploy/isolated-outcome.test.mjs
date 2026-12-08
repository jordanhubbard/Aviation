import test from 'node:test';
import assert from 'node:assert/strict';
import { admitNativeIsolatedShutdown, admitIsolatedShutdown, validateIsolatedContainer, admitIsolatedTunnel, admitIsolatedDaemonExit, admitIsolatedCompletion, observeIsolatedHostExit } from './isolated-outcome.mjs';
const appId = 'weather-briefing';
const fixture = () => [
  { schema: 'aviation/explanation-broker-ready@1', app_id: appId, url: 'http://127.0.0.1:42123/' },
  { schema: 'aviation/explanation-child-started@1', app_id: appId, pid: 17 },
  { schema: 'aviation/explanation-child-exit@1', app_id: appId, pid: 17, code: 0, signal: null },
  { schema: 'aviation/explanation-broker-exit@1', app_id: appId, stopping: true,
    stopRequestedBeforeChildExit: true, acceptedSoftStop: false, stopSignalRequested: 'SIGTERM', forwardedSignal: 'SIGTERM',
    child: { pid: 17, code: 0, signal: null }, childExitObserved: true, spawnFailed: false,
    escalationRequested: false, deadlineExpired: false, groupRemaining: false, groupCheckFailed: false,
    groupTermRequested: false, adapterClosed: true, adapterCloseFailed: false, elapsedMs: 250, normal: true, exitCode: 0 },
  { schema: 'aviation/e2e-namespace-exit@1', pid: 1, childPid: 8, rawChildStatus: 0,
    childExitObserved: true, stopRequested: true, stopRequestedBeforeChildExit: true,
    rawTimerStatus: 0, timerRetired: true, expired: false, clockValid: true, exitCode: 0 },
];
const text = rows => rows.map(x => JSON.stringify(x)).join('\n');
const admit = rows => admitIsolatedShutdown(text(rows), '', appId, 'broker-child');
test('accepts linked actual producer shapes without inferring an external timing bound', () => {
  const x = admitIsolatedShutdown(text(fixture().slice(0, 4)), text(fixture().slice(4)), appId, 'broker-child');
  assert.equal(x.child.code, 0); assert.equal(x.broker.elapsedMs, 250); assert.equal(x.namespace.rawChildStatus, 0);
  const rows = fixture(); rows[4].rawTimerStatus = 143; assert.equal(admit(rows).namespace.timerRetired, true);
});
test('admits only the ordered expected POSIX backend soft-stop convention', () => {
  for (const [code, signal] of [[null, 'SIGTERM'], [143, null]]) {
    const rows = fixture(); Object.assign(rows[2], { code, signal }); Object.assign(rows[3].child, { code, signal });
    rows[3].acceptedSoftStop = true; assert.equal(admit(rows).broker.acceptedSoftStop, true);
    for (const key of ['stopping', 'stopRequestedBeforeChildExit']) {
      const bad = structuredClone(rows); bad[3][key] = false; assert.throws(() => admit(bad));
    }
  }
});
test('rejects namespace expiry even with zero child status and every unknown timer/clock/stop result', () => {
  for (const [key, value] of Object.entries({ expired: true, rawChildStatus: 124, exitCode: 124,
    rawTimerStatus: 124, timerRetired: false, clockValid: false, childExitObserved: false,
    stopRequested: false, stopRequestedBeforeChildExit: false, childPid: null, pid: 0 })) {
    const rows = fixture(); rows[4][key] = value; assert.throws(() => admit(rows), key);
  }
});
test('rejects broker force, deadline, group, closure, identity and raw child failures', () => {
  const changes = { spawnFailed: true, escalationRequested: true, deadlineExpired: true, groupRemaining: true,
    groupCheckFailed: true, adapterCloseFailed: true, adapterClosed: false, childExitObserved: false,
    normal: false, exitCode: 125, elapsedMs: 1000, forwardedSignal: null, stopSignalRequested: null, acceptedSoftStop: true };
  for (const [key, value] of Object.entries(changes)) {
    const rows = fixture(); rows[3][key] = value; assert.throws(() => admit(rows), key);
  }
  for (const value of [-1, 1001, true, null, 1e400]) {
    const rows = fixture(); rows[3].elapsedMs = value; assert.throws(() => admit(rows));
  }
  for (const child of [{ pid: 18, code: 0, signal: null }, { pid: 17, code: 1, signal: null },
    { pid: 17, code: null, signal: 'SIGKILL' }, { pid: 17, code: 0 }]) {
    const rows = fixture(); rows[3].child = child; assert.throws(() => admit(rows));
  }
});
test('rejects missing, duplicate, foreign, extra, malformed and duplicate-key producer records', () => {
  for (let n = 0; n < 5; n++) {
    assert.throws(() => admit(fixture().filter((_, i) => i !== n)));
    const rows = fixture(); rows.push(rows[n]); assert.throws(() => admit(rows));
  }
  const extra = fixture(); extra[4].unknown = true; assert.throws(() => admit(extra));
  const foreign = fixture(); foreign[1].app_id = 'meta-app'; assert.throws(() => admit(foreign));
  const malformed = text(fixture()) + '\n{"schema":"aviation/explanation-broker-exit@1",';
  assert.throws(() => admitIsolatedShutdown(malformed, '', appId, 'broker-child'));
  const duplicateKey = text(fixture()).replace('"normal":true', '"normal":false,"normal":true');
  assert.throws(() => admitIsolatedShutdown(duplicateKey, '', appId, 'broker-child'));
  assert.throws(() => admitIsolatedShutdown('x'.repeat(1024 * 1024 + 1), '', appId, 'broker-child'));
});
function resource() {
  const runId = 'e2e_' + 'a'.repeat(32), now = Date.now();
  const lease = { schema: 'aviation/e2e-lease@1', app_id: appId, test_run_id: runId, is_test_data: true,
    issued_at_ms: now - 1000, expires_at_ms: now + 60000 };
  const expected = { id: 'c'.repeat(64), imageId: 'sha256:' + 'd'.repeat(64), appId, runId,
    owner: 'e'.repeat(32), name: 'aviation-e2e-weather-briefing-' + runId.slice(-12), lease };
  const info = { Id: expected.id, Image: expected.imageId, Name: '/' + expected.name, State: { Running: true },
    Config: { Labels: { 'aviation.e2e.app': appId, 'aviation.e2e.run': runId, 'aviation.e2e.owner': expected.owner,
      'aviation.e2e.lease': JSON.stringify(lease) } } };
  return { expected, info };
}
test('revalidates the exact immutable resource identity and full SDK lease', () => {
  const { expected, info } = resource(); assert.equal(validateIsolatedContainer(info, expected), info);
  for (const key of ['Id', 'Name', 'Image']) {
    const changed = structuredClone(info); changed[key] += 'x'; assert.throws(() => validateIsolatedContainer(changed, expected));
  }
  for (const key of Object.keys(info.Config.Labels)) {
    const changed = structuredClone(info); changed.Config.Labels[key] += 'x'; assert.throws(() => validateIsolatedContainer(changed, expected));
  }
  const invalid = structuredClone(expected); invalid.lease.expires_at_ms = invalid.lease.issued_at_ms;
  const copied = structuredClone(info); copied.Config.Labels['aviation.e2e.lease'] = JSON.stringify(invalid.lease);
  assert.throws(() => validateIsolatedContainer(copied, invalid));
});
test('requires normal run-bound tunnel outcome from the actual owned supervisor handle', () => {
  const row = { schema: 'aviation/e2e-host-exit@1', pid: 31, child: { pid: 32, code: null, signal: 'SIGTERM' },
    childExitObserved: true, stopRequestedBeforeExit: true, expired: false, graceExpired: false,
    escalationRequested: false, spawnFailed: false, acceptedSoftStop: true, exitCode: 0,
    is_test_data: true, test_run_id: 'e2e_' + 'a'.repeat(32) };
  assert.equal(admitIsolatedTunnel(text([row]), 31, row.test_run_id).child.pid, 32);
  for (const key of ['expired', 'graceExpired', 'escalationRequested', 'spawnFailed']) {
    const bad = structuredClone(row); bad[key] = true; assert.throws(() => admitIsolatedTunnel(text([bad]), 31, row.test_run_id));
  }
  assert.throws(() => admitIsolatedTunnel(text([row]), 30, row.test_run_id));
  assert.throws(() => admitIsolatedTunnel(text([row, row]), 31, row.test_run_id));
});

test('requires the declared process model, explicit childless broker closure and no invented child', () => {
  const rows = fixture().filter(x => !['aviation/explanation-child-started@1', 'aviation/explanation-child-exit@1'].includes(x.schema));
  Object.assign(rows[1], { child: null, stopRequestedBeforeChildExit: false, acceptedSoftStop: false,
    forwardedSignal: null, groupTermRequested: false });
  const admitStatic = value => admitIsolatedShutdown(text(value), '', appId, 'broker-static');
  assert.equal(admitStatic(rows).child, null);
  assert.throws(() => admit(rows));
  for (const [key, value] of Object.entries({ child: { pid: 17, code: 0, signal: null }, groupTermRequested: true,
    adapterClosed: false, normal: false, deadlineExpired: true, elapsedMs: 1000, forwardedSignal: 'SIGTERM' })) {
    const bad = structuredClone(rows); bad[1][key] = value; assert.throws(() => admitStatic(bad), key);
  }
  assert.throws(() => admitStatic([...rows, fixture()[1]]));
  assert.throws(() => admitIsolatedShutdown(text(rows), '', appId));
});
test('requires actual namespace-linked in-process PID and observed bounded resource closure', () => {
  const rows = [
    { schema: 'aviation/application-ready@1', app_id: appId, pid: 8 },
    { schema: 'aviation/application-exit@1', app_id: appId, pid: 8, stopping: true,
      stopSignalRequested: 'SIGTERM', adapterClosed: true, adapterCloseFailed: false,
      deadlineExpired: false, elapsedMs: 5, normal: true, exitCode: 0 }, fixture()[4],
  ];
  const direct = value => admitIsolatedShutdown(text(value), '', appId, 'in-process');
  assert.equal(direct(rows).application.pid, 8);
  for (const [key, value] of Object.entries({ pid: 9, stopping: false, stopSignalRequested: null,
    adapterClosed: false, adapterCloseFailed: true, deadlineExpired: true, elapsedMs: 1000, normal: false, exitCode: 1 })) {
    const bad = structuredClone(rows); bad[1][key] = value; assert.throws(() => direct(bad), key);
  }
  for (let i = 0; i < rows.length; i++) {
    assert.throws(() => direct(rows.filter((_, j) => i !== j)));
    assert.throws(() => direct([...rows, rows[i]]));
  }
  assert.throws(() => direct([rows[1], rows[0], rows[2]]));
  assert.throws(() => direct([...rows, fixture()[0]]));
  assert.throws(() => admitIsolatedShutdown(text(rows).replace('"normal":true', '"normal":false,"normal":true'), '', appId, 'in-process'));
  assert.throws(() => admitIsolatedShutdown(text(rows), '', appId, 'broker-static'));
});

test('requires complete identity-bound daemon history, zero exit, automatic removal and no OOM/force', () => {
  const { expected, info } = resource();
  const row = action => ({ Type: 'container', Action: action, Actor: { ID: expected.id,
    Attributes: { ...info.Config.Labels, name: expected.name, image: expected.imageId,
      ...(action === 'die' ? { exitCode: '0' } : {}) } }, timeNano: 1796333000000000000 });
  const events = ['create', 'start', 'die', 'destroy'].map(row);
  const admit = value => admitIsolatedDaemonExit(text(value), expected);
  assert.equal(admit(events).removed, true);
  for (let n = 0; n < events.length; n++) {
    assert.throws(() => admit(events.filter((_, i) => i !== n)));
    assert.throws(() => admit([...events, events[n]]));
  }
  assert.throws(() => admit([events[1], events[0], ...events.slice(2)]));
  for (const action of ['oom', 'kill']) {
    const bad = row(action); bad.Actor.Attributes.signal = '9';
    assert.throws(() => admit([...events.slice(0, 2), bad, ...events.slice(2)]));
  }
  const stop = row('kill'); stop.Actor.Attributes.signal = '15';
  assert.equal(admit([...events.slice(0, 2), stop, ...events.slice(2)]).exitCode, 0);
  for (const [key, value] of Object.entries({ image: 'sha256:' + 'f'.repeat(64), name: 'foreign',
    'aviation.e2e.owner': 'f'.repeat(32), 'aviation.e2e.lease': '{}', exitCode: '137' })) {
    const bad = structuredClone(events); bad[2].Actor.Attributes[key] = value; assert.throws(() => admit(bad), key);
  }
  const foreign = structuredClone(events); foreign[2].Actor.ID = 'f'.repeat(64); assert.throws(() => admit(foreign));
  const malformed = text(events) + '\n{'; assert.throws(() => admitIsolatedDaemonExit(malformed, expected));
  assert.throws(() => admitIsolatedDaemonExit('x'.repeat(1024 * 1024 + 1), expected));
});
test('separates observed host failure from admitted natural completion and requested tunnel stop', () => {
  const row = { schema: 'aviation/e2e-host-exit@1', pid: 31, child: { pid: 32, code: 0, signal: null },
    childExitObserved: true, stopRequestedBeforeExit: false, expired: false, graceExpired: false,
    escalationRequested: false, spawnFailed: false, acceptedSoftStop: false, exitCode: 0,
    is_test_data: true, test_run_id: 'e2e_' + 'a'.repeat(32) };
  const complete = value => admitIsolatedCompletion('', text([value]), 31, row.test_run_id);
  const observe = value => observeIsolatedHostExit('', text([value]), 31, row.test_run_id);
  assert.equal(complete(row).child.code, 0);
  assert.throws(() => admitIsolatedTunnel(text([row]), 31, row.test_run_id));
  for (const key of ['expired', 'graceExpired', 'escalationRequested', 'spawnFailed', 'stopRequestedBeforeExit', 'acceptedSoftStop']) {
    const bad = structuredClone(row); bad[key] = true; assert.equal(observe(bad)[key], true); assert.throws(() => complete(bad));
  }
  const failed = structuredClone(row); failed.child.code = 23; failed.exitCode = 23;
  assert.equal(observe(failed).child.code, 23); assert.throws(() => complete(failed));
  const unknown = { ...row, child: null, childExitObserved: false, spawnFailed: true, exitCode: 125 };
  assert.equal(observe(unknown).child, null); assert.throws(() => complete(unknown));
  assert.throws(() => observe({ ...row, childExitObserved: false }));
  assert.throws(() => observe({ ...row, test_run_id: 'e2e_' + 'b'.repeat(32) }));
  assert.throws(() => observe({ ...row, extra: true }));
});


test('native admission links the real worker lease/result to the unchanged broker contract', () => {
  const expected = { appId: 'flight-track-analyzer', runId: 'e2e_' + 'c'.repeat(32),
    revision: 'a'.repeat(40), expiresAtMs: Date.now() + 60000 };
  const rows = fixture().slice(0, 4).map(row => ({ ...row, app_id: expected.appId }));
  rows.push({ schema: 'aviation/native-e2e-worker-exit@1', app_id: expected.appId,
    runId: expected.runId, revision: expected.revision, expiresAtMs: expected.expiresAtMs,
    pid: 10, brokerPid: 11, stopRequestedBeforeExit: true, rawBrokerStatus: 0,
    childExitObserved: true, forced: false, expired: false, directoryRemoved: true,
    normal: true, exitCode: 0 });
  const admitNative = value => admitNativeIsolatedShutdown(text(value), '', expected);
  assert.equal(admitNative(rows).child.code, 0);
  for (const [key, value] of Object.entries({ runId: 'e2e_' + 'd'.repeat(32), revision: 'b'.repeat(40),
    expiresAtMs: expected.expiresAtMs - 1, pid: 11, brokerPid: null, stopRequestedBeforeExit: false,
    rawBrokerStatus: 23, childExitObserved: false, forced: true, expired: true,
    directoryRemoved: false, normal: false, exitCode: 1, extra: true })) {
    const bad = structuredClone(rows); bad[4][key] = value; assert.throws(() => admitNative(bad), key);
  }
  assert.throws(() => admitNative(rows.slice(0, 4)));
  assert.throws(() => admitNative([...rows, rows[4]]));
  assert.throws(() => admitNative([rows[4], ...rows.slice(0, 4)]));
  for (const [key, value] of Object.entries({ escalationRequested: true, deadlineExpired: true,
    groupRemaining: true, adapterClosed: false, elapsedMs: 1000 })) {
    const bad = structuredClone(rows); bad[3][key] = value; assert.throws(() => admitNative(bad));
  }
  assert.throws(() => admitNativeIsolatedShutdown(text(rows).replace('"normal":true', '"normal":false,"normal":true'), '', expected));
});
