import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createE2ERunId } from '@aviation/shared-sdk/e2e';
import { afterEach, describe, expect, it } from 'vitest';

const owned: ChildProcess[] = [];
type Identity = { pid: number; group: number; parent: number; start: string; uid: number; state: string };
const ownedProcesses: Identity[] = [];
function identity(pid: number): Identity | undefined {
  if (process.platform !== 'linux' || !Number.isSafeInteger(pid) || pid <= 1) return;
  try {
    const fields = readFileSync('/proc/' + pid + '/stat', 'utf8').split(') ').slice(1).join(') ').trim().split(/\s+/);
    return { pid, group: Number(fields[2]), parent: Number(fields[1]), start: fields[19],
      uid: statSync('/proc/' + pid).uid, state: fields[0] };
  } catch { return; }
}
function sameOwned(value: Identity): boolean {
  const now = identity(value.pid);
  return !!now && now.start === value.start && now.group === value.group && now.uid === value.uid && now.state !== 'Z';
}
afterEach(async () => {
  for (const child of owned.splice(0)) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await new Promise<void>(resolve => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
  }
  // Linux qualification owns observed backend identities independently of broker success.
  const recovered = new Set<number>();
  for (const value of ownedProcesses.splice(0)) {
    if (!sameOwned(value)) continue;
    recovered.add(value.group);
    try { process.kill(-value.group, 'SIGTERM'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
    for (let n = 0; n < 15 && sameOwned(value); n++) await new Promise(resolve => setTimeout(resolve, 20));
    if (sameOwned(value)) {
      try { process.kill(-value.group, 'SIGKILL'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error; }
    }
    for (let n = 0; n < 15 && sameOwned(value); n++) await new Promise(resolve => setTimeout(resolve, 20));
    expect(sameOwned(value)).toBe(false);
  }
  expect([...recovered]).toEqual([]);
});
function launch(command: string[], options: { preload?: string } = {}) {
  const entry = process.env.AVIATION_SUPERVISOR_ENTRYPOINT ?? fileURLToPath(new URL('../dist/run.js', import.meta.url));
  // No normal credential configuration or provider environment crosses this boundary.
  const secret = randomBytes(32).toString('hex');
  const environment: NodeJS.ProcessEnv = { PATH: process.env.PATH, NODE_ENV: 'test',
    AVIATION_E2E_RUN_ID: createE2ERunId(), AVIATION_E2E_SECRET: secret };
  if (process.platform === 'win32') environment.SystemRoot = process.env.SystemRoot;
  const child = spawn(process.execPath, [...(options.preload ? ['--require', options.preload] : []), entry, '--app', 'flight-planner', '--', ...command], {
    env: environment, stdio: ['ignore', 'pipe', 'pipe'],
  });
  owned.push(child);
  let output = ''; let errors = '';
  child.stdout!.on('data', data => {
    output += data;
    const records = output.split('\n').flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
    const started = records.find(x => x.schema === 'aviation/explanation-child-started@1' && x.app_id === 'flight-planner');
    if (!started) return;
    for (const item of records.filter(x => x === started || x.schema === 'aviation/supervisor-fixture-descendant@1')) {
      const value = identity(item.pid);
      if (value && value.uid === process.getuid?.() && value.group === started.pid
        && (item === started ? value.parent === child.pid : value.parent === started.pid)
        && !ownedProcesses.some(x => x.pid === value.pid && x.start === value.start)) ownedProcesses.push(value);
    }
  });
  child.stderr!.on('data', data => { errors += data; });
  const closed = new Promise<number | null>(resolve => child.once('close', code => resolve(code)));
  const lines = () => output.split('\n').filter(value => value.startsWith('{')).flatMap(value => {
    try { return [JSON.parse(value)]; } catch { return []; }
  });
  const waitFor = async (value: string) => {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (output.includes(value)) return;
      if (child.exitCode !== null) throw new Error(errors || 'Supervisor exited before readiness');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    throw new Error('Supervisor did not report readiness');
  };
  const ready = async () => {
    await waitFor('{"schema":"aviation/explanation-broker-ready@1"');
    return lines().find(value => value.schema === 'aviation/explanation-broker-ready@1') as { url: string; app_id: string };
  };
  const outcome = () => {
    const values = lines().filter(value => value.schema === 'aviation/explanation-broker-exit@1');
    expect(values).toHaveLength(1);
    expect(output).not.toContain(secret);
    if (command.length && !values[0].spawnFailed) {
      const started = lines().filter(value => value.schema === 'aviation/explanation-child-started@1');
      expect(started).toHaveLength(1); expect(Number.isSafeInteger(started[0].pid) && started[0].pid > 1).toBe(true);
    }
    return values[0];
  };
  return { child, closed, ready, waitFor, outcome, lines, output: () => output };
}
const backend = (body: string) => [process.execPath, '-e',
  body + ';setTimeout(()=>process.exit(97),5000);console.log("backend-ready");'];
const widget = '/api/explain/widget.js';
describe('shared broker application launcher', () => {
  it('owns stop before publishing readiness', async () => {
    const preload = fileURLToPath(new URL('./ready-stop-hook.cjs', import.meta.url));
    const h = launch([], { preload });
    const ready = await h.ready();
    await h.waitFor('ready-stop-hook=');
    const line = h.output().split('\n').find(value => value.startsWith('ready-stop-hook='))!;
    expect(JSON.parse(line.slice('ready-stop-hook='.length)).handled).toBe(true);
    expect(await h.closed).toBe(0);
    expect(h.outcome()).toMatchObject({ stopping: true, normal: true, child: null,
      childExitObserved: true, adapterClosed: true, escalationRequested: false,
      deadlineExpired: false, groupRemaining: false });
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });

  it.skipIf(process.platform === 'win32')('accepts requested default SIGTERM without rewriting its raw child result', async () => {
    const h = launch(backend('')); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGTERM'); expect(await h.closed).toBe(0);
    expect(h.outcome()).toMatchObject({ normal: true, acceptedSoftStop: true,
      stopRequestedBeforeChildExit: true, stopSignalRequested: 'SIGTERM', forwardedSignal: 'SIGTERM',
      child: { code: null, signal: 'SIGTERM' }, escalationRequested: false, deadlineExpired: false });
  });
  it.skipIf(process.platform === 'win32')('accepts requested POSIX exit143 without rewriting its raw child result', async () => {
    const h = launch(backend("process.on('SIGTERM',()=>process.exit(143))")); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGTERM'); expect(await h.closed).toBe(0);
    expect(h.outcome()).toMatchObject({ normal: true, acceptedSoftStop: true,
      stopRequestedBeforeChildExit: true, child: { code: 143, signal: null },
      escalationRequested: false, deadlineExpired: false });
  });
  it('does not accept a spontaneous exit143 as a requested stop', async () => {
    const h = launch([process.execPath, '-e', 'process.exit(143)']); await h.ready();
    expect(await h.closed).toBe(143);
    expect(h.outcome()).toMatchObject({ normal: false, acceptedSoftStop: false,
      stopRequestedBeforeChildExit: false, child: { code: 143, signal: null } });
  });
  it.skipIf(process.platform === 'win32')('does not accept an unrelated signal during requested stop', async () => {
    const h = launch(backend("process.on('SIGTERM',()=>process.kill(process.pid,'SIGINT'))")); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGTERM'); expect(await h.closed).toBe(1);
    expect(h.outcome()).toMatchObject({ normal: false, acceptedSoftStop: false,
      stopRequestedBeforeChildExit: true, child: { code: null, signal: 'SIGINT' },
      escalationRequested: false, deadlineExpired: false });
  });
  it.skipIf(process.platform === 'win32')('does not accept SIGKILL without supervisor escalation', async () => {
    const h = launch(backend("process.on('SIGTERM',()=>process.kill(process.pid,'SIGKILL'))")); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGTERM'); expect(await h.closed).toBe(1);
    expect(h.outcome()).toMatchObject({ normal: false, acceptedSoftStop: false,
      child: { code: null, signal: 'SIGKILL' }, escalationRequested: false, deadlineExpired: false });
  });
  it('does not accept arbitrary signal-like exit codes during requested stop', async () => {
    const h = launch(backend("process.on('SIGTERM',()=>process.exit(130))")); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGTERM'); expect(await h.closed).toBe(130);
    expect(h.outcome()).toMatchObject({ normal: false, acceptedSoftStop: false,
      child: { code: 130, signal: null }, escalationRequested: false, deadlineExpired: false });
  });
  it.skipIf(process.platform === 'win32')('records broker SIGINT while forwarding only its ordinary SIGTERM', async () => {
    const h = launch(backend('')); await h.ready(); await h.waitFor('backend-ready');
    h.child.kill('SIGINT'); expect(await h.closed).toBe(0);
    expect(h.outcome()).toMatchObject({ normal: true, acceptedSoftStop: true,
      stopSignalRequested: 'SIGINT', forwardedSignal: 'SIGTERM', child: { code: null, signal: 'SIGTERM' } });
  });


  it('passes its owned loopback address to the backend and shuts both down', async () => {
    const handle = launch(backend("process.on('SIGTERM',()=>process.exit(0));console.log('backend-broker='+process.env.AVIATION_EXPLAIN_BROKER_URL)"));
    const ready = await handle.ready(); await handle.waitFor('backend-ready');
    expect(ready.app_id).toBe('flight-planner');
    expect(new URL(ready.url).hostname).toBe('127.0.0.1');
    expect((await fetch(ready.url + widget)).status).toBe(200);
    expect(handle.output()).toContain('backend-broker=' + ready.url);
    handle.child.kill('SIGTERM'); expect(await handle.closed).toBe(0);
    expect(handle.outcome()).toMatchObject({ stopping: true, normal: true,
      escalationRequested: false, deadlineExpired: false, groupRemaining: false,
      childExitObserved: true, child: { code: 0, signal: null }, adapterClosed: true });
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });
  it('propagates an application failure and closes the broker', async () => {
    const handle = launch([process.execPath, '-e', 'process.exit(7)']);
    const ready = await handle.ready();
    expect(await handle.closed).toBe(7);
    expect(handle.outcome()).toMatchObject({ stopping: false, normal: false,
      child: { code: 7, signal: null }, escalationRequested: false, adapterClosed: true });
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });
  it('closes the broker when the application executable is missing', async () => {
    const handle = launch(['/not/an/aviation-executable']);
    const ready = await handle.ready();
    expect(await handle.closed).toBe(1);
    expect(handle.outcome()).toMatchObject({ normal: false, spawnFailed: true, adapterClosed: true });
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });
  it('preserves a backend failure during requested stop', async () => {
    const handle = launch(backend("process.on('SIGTERM',()=>process.exit(9))"));
    await handle.ready(); await handle.waitFor('backend-ready');
    handle.child.kill('SIGTERM'); expect(await handle.closed).toBe(9);
    expect(handle.outcome()).toMatchObject({ stopping: true, normal: false,
      child: { code: 9, signal: null }, escalationRequested: false, deadlineExpired: false });
  });
  it.skipIf(process.platform === 'win32')('preserves an observed signaled exit', async () => {
    const handle = launch(backend("setTimeout(()=>process.kill(process.pid,'SIGTERM'),50)"));
    await handle.ready();
    expect(await handle.closed).toBe(1);
    expect(handle.outcome()).toMatchObject({ normal: false,
      child: { code: null, signal: 'SIGTERM' }, childExitObserved: true });
  });
  it.skipIf(process.platform === 'win32')('reports escalation instead of accepting a TERM-ignoring backend', async () => {
    const handle = launch(backend("process.on('SIGTERM',()=>{})"));
    const ready = await handle.ready(); await handle.waitFor('backend-ready');
    handle.child.kill('SIGTERM'); expect(await handle.closed).toBe(1);
    const outcome = handle.outcome();
    expect(outcome).toMatchObject({ stopping: true, normal: false,
      escalationRequested: true, deadlineExpired: true, adapterClosed: true });
    expect(handle.lines()).toContainEqual(expect.objectContaining({
      schema: 'aviation/explanation-child-exit@1', code: null, signal: 'SIGKILL' }));
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });
  it('settles repeated stop and concurrent child exit once', async () => {
    const handle = launch(backend("process.on('SIGTERM',()=>setTimeout(()=>process.exit(0),30))"));
    await handle.ready(); await handle.waitFor('backend-ready');
    handle.child.kill('SIGTERM'); handle.child.kill('SIGTERM'); handle.child.kill('SIGINT');
    expect(await handle.closed).toBe(0);
    expect(handle.outcome()).toMatchObject({ stopping: true, normal: true,
      escalationRequested: false, deadlineExpired: false, child: { code: 0, signal: null } });
  });
  it.skipIf(process.platform === 'win32')('does not hide a surviving TERM-ignoring descendant behind parent exit0', async () => {
    const descendant = "process.on('SIGTERM',()=>{});console.log(JSON.stringify({schema:'aviation/supervisor-fixture-descendant@1',pid:process.pid}));console.log('descendant-ready');setTimeout(()=>process.exit(98),5000)";
    const code = "require('node:child_process').spawn(process.execPath,['-e'," + JSON.stringify(descendant)
      + "],{stdio:'inherit'});process.on('SIGTERM',()=>process.exit(0))";
    const handle = launch(backend(code));
    await handle.ready(); await handle.waitFor('backend-ready'); await handle.waitFor('descendant-ready');
    handle.child.kill('SIGTERM'); expect(await handle.closed).toBe(1);
    expect(handle.outcome()).toMatchObject({ stopping: true, normal: false,
      child: { code: 0, signal: null }, escalationRequested: true, deadlineExpired: true });
  });
  it('supports an explicitly stopped broker without a backend', async () => {
    const handle = launch([]);
    const ready = await handle.ready();
    handle.child.kill('SIGTERM'); expect(await handle.closed).toBe(0);
    expect(handle.outcome()).toMatchObject({ stopping: true, normal: true,
      child: null, childExitObserved: true, groupRemaining: false, adapterClosed: true });
    await expect(fetch(ready.url + widget)).rejects.toThrow();
  });
});
