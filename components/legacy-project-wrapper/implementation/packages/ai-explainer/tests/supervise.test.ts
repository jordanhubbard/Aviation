import { EventEmitter } from 'node:events';
import type { ChildProcess, spawn } from 'node:child_process';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { superviseApplication } from '../src/supervise.js';

afterEach(() => vi.useRealTimers());
function fixture(close: () => Promise<void>, behavior: (signal: NodeJS.Signals | number) => true, now?: () => number) {
  const child = Object.assign(new EventEmitter(), { pid: 12345, kill: vi.fn() }) as unknown as ChildProcess;
  const signals = new EventEmitter();
  const kill = vi.fn((_pid: number, signal: NodeJS.Signals | number = 0) => behavior(signal));
  const exits: unknown[] = [];
  const result = superviseApplication(['synthetic-not-executed'], {
    environment: {}, close, childExit: value => exits.push(value),
    operations: { now, spawn: (() => child) as unknown as typeof spawn, kill: kill as typeof process.kill,
      signals: signals as unknown as Pick<NodeJS.Process, 'on' | 'removeListener'> },
  });
  return { child, signals, kill, exits, result };
}
function absent(): never { throw Object.assign(new Error('controlled absence'), { code: 'ESRCH' }); }
describe('private process-supervision fault boundaries', () => {
  it('does not retrofit an already observed failure after a late stop request', async () => {
    vi.useFakeTimers(); let alive = true;
    const f = fixture(async () => {}, () => alive ? true : absent());
    f.child.emit('exit', 143, null); f.signals.emit('SIGTERM'); alive = false;
    await vi.advanceTimersByTimeAsync(10);
    expect(await f.result).toMatchObject({ normal: false, acceptedSoftStop: false,
      stopping: true, stopRequestedBeforeChildExit: false, child: { code: 143, signal: null } });
  });
  it('accepts a manager-delivered soft stop only after its own stop request is observed', async () => {
    const f = fixture(async () => {}, absent);
    f.signals.emit('SIGTERM'); f.child.emit('exit', null, 'SIGTERM');
    expect(await f.result).toMatchObject({ normal: true, acceptedSoftStop: true,
      stopRequestedBeforeChildExit: true, groupTermRequested: false, forwardedSignal: null,
      child: { code: null, signal: 'SIGTERM' } });
  });


  it('rejects an overdue close before its timer callback can dispatch', async () => {
    vi.useFakeTimers(); let time = 0;
    const f = fixture(async () => { time = 1001; }, absent, () => time);
    f.child.emit('exit', 0, null);
    const outcome = await f.result;
    expect(outcome.normal).toBe(false);
    expect(outcome).toMatchObject({ deadlineExpired: true, escalationRequested: false,
      elapsedMs: 1001, adapterClosed: true });
  });
  it('counts signal delivery time inside the original stop deadline', async () => {
    vi.useFakeTimers(); let time = 0;
    const f = fixture(async () => {}, signal => {
      if (signal === 0) return true;
      time = 1001; return absent();
    }, () => time);
    f.signals.emit('SIGTERM'); f.child.emit('exit', 0, null);
    const outcome = await f.result;
    expect(outcome.normal).toBe(false);
    expect(outcome).toMatchObject({ deadlineExpired: true, escalationRequested: false, elapsedMs: 1001 });
  });

  it('permanently retires a group that disappears between probe and TERM', async () => {
    vi.useFakeTimers();
    const f = fixture(async () => {}, signal => signal === 0 ? true : absent());
    f.signals.emit('SIGTERM');
    f.child.emit('exit', 0, null);
    const outcome = await f.result;
    expect(outcome).toMatchObject({ normal: true, groupRemaining: false, escalationRequested: false });
    expect(f.kill.mock.calls.map(call => call[1])).toEqual([0, 'SIGTERM']);
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.kill).toHaveBeenCalledTimes(2);
    expect(f.signals.listenerCount('SIGTERM')).toBe(0);
    expect(f.signals.listenerCount('SIGINT')).toBe(0);
  });
  it('does not reprobe an absent group while adapter closure stalls', async () => {
    vi.useFakeTimers();
    const f = fixture(() => new Promise(() => {}), absent);
    f.child.emit('exit', 0, null);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await f.result).toMatchObject({ normal: false, child: { code: 0, signal: null },
      childExitObserved: true, deadlineExpired: true, escalationRequested: false,
      adapterClosed: false, adapterCloseFailed: false, groupRemaining: false });
    expect(f.kill).toHaveBeenCalledTimes(1);
  });
  it('reports adapter closure rejection without leaking the exception', async () => {
    const f = fixture(async () => { throw new Error('synthetic-private-detail'); }, absent);
    f.child.emit('exit', 0, null);
    const outcome = await f.result;
    expect(outcome).toMatchObject({ normal: false, adapterClosed: false,
      adapterCloseFailed: true, deadlineExpired: false, escalationRequested: false });
    expect(JSON.stringify(outcome)).not.toContain('synthetic-private-detail');
  });
  it('waits for the child exit event before probing group settlement', async () => {
    vi.useFakeTimers();
    let termSent = false;
    let exitObserved = false;
    const f = fixture(async () => {}, signal => {
      if (signal === 'SIGTERM') {
        termSent = true;
        return true;
      }
      if (exitObserved) return absent();
      if (!termSent) return true;
      throw Object.assign(new Error('controlled pre-exit denial'), { code: 'EPERM' });
    });
    f.signals.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(30);
    const preExitSignals = f.kill.mock.calls.map(call => call[1]);
    exitObserved = true;
    f.child.emit('exit', null, 'SIGTERM');
    expect(await f.result).toMatchObject({
      normal: true, acceptedSoftStop: true, childExitObserved: true,
      groupCheckFailed: false, groupRemaining: false, escalationRequested: false,
      child: { code: null, signal: 'SIGTERM' },
    });
    expect(preExitSignals).toEqual([0, 'SIGTERM']);
    expect(f.kill.mock.calls.map(call => call[1])).toEqual([0, 'SIGTERM', 0]);
  });
  it('retains a permission refusal from a required post-exit group probe', async () => {
    vi.useFakeTimers();
    let stage: 'live' | 'denied' | 'absent' = 'live';
    const f = fixture(async () => {}, () => {
      if (stage === 'live') return true;
      if (stage === 'absent') return absent();
      throw Object.assign(new Error('controlled post-exit denial'), { code: 'EPERM' });
    });
    f.signals.emit('SIGTERM');
    stage = 'denied';
    f.child.emit('exit', null, 'SIGTERM');
    stage = 'absent';
    await vi.advanceTimersByTimeAsync(10);
    expect(await f.result).toMatchObject({
      normal: false, acceptedSoftStop: false, childExitObserved: true,
      groupCheckFailed: true, groupRemaining: false, escalationRequested: false,
    });
  });
  it('refuses a process-group permission error and does not invent a child exit', async () => {
    vi.useFakeTimers();
    const f = fixture(async () => {}, () => { throw Object.assign(new Error('controlled denial'), { code: 'EPERM' }); });
    f.signals.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(1000);
    const outcome = await f.result;
    expect(outcome).toMatchObject({ normal: false, groupCheckFailed: true,
      child: null, childExitObserved: false, deadlineExpired: true,
      escalationRequested: true, groupRemaining: true, exitCode: 1 });
    f.child.emit('exit', null, 'SIGKILL');
    expect(f.exits).toEqual([{ pid: 12345, code: null, signal: 'SIGKILL' }]);
    expect(outcome.child).toBeNull();
    const calls = f.kill.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect(f.kill).toHaveBeenCalledTimes(calls);
  });
  it('does not reset the deadline when stop repeats', async () => {
    vi.useFakeTimers();
    const f = fixture(async () => {}, () => true);
    f.signals.emit('SIGTERM');
    await vi.advanceTimersByTimeAsync(900);
    f.signals.emit('SIGTERM'); f.signals.emit('SIGINT');
    await vi.advanceTimersByTimeAsync(100);
    expect(await f.result).toMatchObject({ normal: false, stopping: true,
      deadlineExpired: true, escalationRequested: true, childExitObserved: false });
    expect(f.kill.mock.calls.filter(call => call[1] === 'SIGTERM')).toHaveLength(1);
    expect(f.kill.mock.calls.filter(call => call[1] === 'SIGKILL')).toHaveLength(1);
  });
});
