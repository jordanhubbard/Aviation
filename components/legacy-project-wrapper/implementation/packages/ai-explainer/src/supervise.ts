import { spawn, type ChildProcess } from 'node:child_process';

export type ChildExit = { pid: number | null; code: number | null; signal: NodeJS.Signals | null };
export type SupervisionOutcome = {
  stopping: boolean; stopRequestedBeforeChildExit: boolean; acceptedSoftStop: boolean;
  stopSignalRequested: 'SIGTERM' | 'SIGINT' | null; forwardedSignal: 'SIGTERM' | null; child: ChildExit | null; childExitObserved: boolean; spawnFailed: boolean;
  escalationRequested: boolean; deadlineExpired: boolean; groupRemaining: boolean;
  groupCheckFailed: boolean; groupTermRequested: boolean; adapterClosed: boolean;
  adapterCloseFailed: boolean; elapsedMs: number; normal: boolean; exitCode: number;
};

/** Private runtime adapter. One existing 1000ms deadline; no command or environment diagnostics. */
export function superviseApplication(command: readonly string[], options: {
  close(): Promise<void>; environment: NodeJS.ProcessEnv; childExit(record: ChildExit): void;
  childStarted?(pid: number): void;
  operations?: { now?: () => number; spawn?: typeof spawn; kill?: typeof process.kill; signals?: Pick<NodeJS.Process, 'on' | 'removeListener'> };
}): Promise<SupervisionOutcome> {
  return new Promise(resolve => {
    const grouped = process.platform !== 'win32';
    const createChild = options.operations?.spawn ?? spawn;
    const kill = options.operations?.kill ?? process.kill;
    const signals = options.operations?.signals ?? process;
    const now = options.operations?.now ?? (() => performance.now());
    let child: ChildProcess | undefined;
    let exit: ChildExit | null = null;
    let childExitObserved = command.length === 0;
    let spawnFailed = false, stopping = false, started = false, settled = false;
    let escalationRequested = false, deadlineExpired = false, groupCheckFailed = false;
    let groupTermRequested = false, adapterClosed = false, adapterCloseFailed = false;
    let groupRetired = false;
    let stopRequestedBeforeChildExit = false;
    let stopSignalRequested: 'SIGTERM' | 'SIGINT' | null = null;
    let forwardedSignal: 'SIGTERM' | null = null;
    let began = 0; let deadlineAt = Infinity;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setTimeout> | undefined;
    const groupAlive = () => {
      if (!child?.pid || groupRetired) return false;
      if (!grouped) return !childExitObserved;
      try { kill(-child.pid, 0); return true; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') groupRetired = true;
        else groupCheckFailed = true;
        return !groupRetired;
      }
    };
    const signal = (value: NodeJS.Signals) => {
      if (!child?.pid || groupRetired) return;
      try {
        const delivered = grouped ? kill(-child.pid, value) : child.kill(value);
        if (delivered && value === 'SIGTERM') forwardedSignal = value;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH') groupRetired = true;
        else groupCheckFailed = true;
      }
    };
    const finish = (expired = false) => {
      if (settled) return;
      // Before the leader is reaped, only the deadline needs a settlement probe.
      if (!expired && !childExitObserved && now() < deadlineAt) return;
      let groupRemaining = groupAlive();
      const at = now();
      if (expired || started && at >= deadlineAt) {
        deadlineExpired = true; expired = true;
        if (groupRemaining && !escalationRequested) {
          escalationRequested = true; signal('SIGKILL'); groupRemaining = groupAlive();
        }
      }
      if (!expired && (groupRemaining || !adapterClosed && !adapterCloseFailed)) {
        if (groupRemaining && !poll) {
          poll = setTimeout(() => {
            poll = undefined;
            finish();
          }, 10);
        }
        return;
      }
      settled = true;
      if (deadline) clearTimeout(deadline);
      if (poll) clearTimeout(poll);
      signals.removeListener('SIGTERM', stopTerm);
      signals.removeListener('SIGINT', stopInt);
      const expectedSoftStop = grouped && stopping && stopRequestedBeforeChildExit && exit !== null
        && (exit.code === null && exit.signal === 'SIGTERM' || exit.code === 143 && exit.signal === null);
      const normal = childExitObserved && (command.length === 0 || exit?.code === 0 && exit.signal === null || expectedSoftStop)
        && !spawnFailed && !escalationRequested && !deadlineExpired && !groupRemaining
        && !groupCheckFailed && adapterClosed && !adapterCloseFailed;
      resolve({ stopping, stopRequestedBeforeChildExit, stopSignalRequested, forwardedSignal,
        acceptedSoftStop: normal && expectedSoftStop, child: exit, childExitObserved, spawnFailed, escalationRequested,
        deadlineExpired, groupRemaining, groupCheckFailed, groupTermRequested, adapterClosed,
        adapterCloseFailed, elapsedMs: Math.max(0, at - began), normal,
        exitCode: normal ? 0 : exit?.code !== null && exit?.code !== undefined && exit.code !== 0 ? exit.code : 1 });
    };
    const begin = (at = now()) => {
      if (started) return;
      started = true; began = at; deadlineAt = began + 1000;
      deadline = setTimeout(() => {
        // Timer dispatch can be late; finish also checks the monotonic deadline itself.
        finish(true);
      }, Math.ceil(Math.max(0, deadlineAt - now())));
      void Promise.resolve().then(options.close).then(() => { adapterClosed = true; finish(); },
        () => { adapterCloseFailed = true; finish(); });
    };
    function stop(received: 'SIGTERM' | 'SIGINT') {
      if (stopping || settled) return;
      const at = now(); stopping = true; stopSignalRequested = received;
      stopRequestedBeforeChildExit = !childExitObserved;
      if (groupAlive()) { groupTermRequested = true; signal('SIGTERM'); }
      begin(at);
    }
    const stopTerm = () => stop('SIGTERM');
    const stopInt = () => stop('SIGINT');
    signals.on('SIGTERM', stopTerm);
    signals.on('SIGINT', stopInt);
    if (command.length) {
      try {
        child = createChild(command[0], command.slice(1), { stdio: 'inherit', detached: grouped,
          windowsHide: true, env: options.environment });
        child.once('spawn', () => { if (child?.pid) options.childStarted?.(child.pid); });
        child.once('error', () => { spawnFailed = true; childExitObserved = true; begin(); finish(); });
        child.once('exit', (code, childSignal) => {
          const at = now();
          childExitObserved = true;
          exit = { pid: child?.pid ?? null, code, signal: childSignal };
          // Also report a reaping event arriving after an expired outcome; never invent its result.
          options.childExit(exit);
          if (!started && groupAlive()) { groupTermRequested = true; signal('SIGTERM'); }
          begin(at); finish();
        });
      } catch { spawnFailed = true; childExitObserved = true; begin(); finish(); }
    }
  });
}
