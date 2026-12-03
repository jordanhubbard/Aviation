import { superviseApplication } from './supervise.js';

export type ApplicationLifecycleOutcome = {
  stopping: boolean; stopSignalRequested: 'SIGTERM' | 'SIGINT' | null;
  adapterClosed: boolean; adapterCloseFailed: boolean; deadlineExpired: boolean;
  elapsedMs: number; normal: boolean; exitCode: number;
};

/** Private current-process resource owner; HTTP readiness is separate. */
export async function manageApplicationLifecycle(appId: string,
  close: () => Promise<void>): Promise<ApplicationLifecycleOutcome> {
  if (typeof appId !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(appId) || typeof close !== 'function') {
    throw new Error('application-lifecycle-invalid');
  }
  const pending = superviseApplication([], { close, environment: process.env, childExit: () => {} });
  console.log(JSON.stringify({ schema: 'aviation/application-ready@1', app_id: appId, pid: process.pid }));
  const observed = await pending;
  const outcome: ApplicationLifecycleOutcome = {
    stopping: observed.stopping, stopSignalRequested: observed.stopSignalRequested,
    adapterClosed: observed.adapterClosed, adapterCloseFailed: observed.adapterCloseFailed,
    deadlineExpired: observed.deadlineExpired, elapsedMs: observed.elapsedMs,
    normal: observed.normal, exitCode: observed.exitCode,
  };
  console.log(JSON.stringify({ schema: 'aviation/application-exit@1', app_id: appId, pid: process.pid, ...outcome }));
  // Resource closure must never erase an unrelated failure already recorded by the application.
  if (!process.exitCode || outcome.exitCode !== 0) process.exitCode = outcome.exitCode;
  return outcome;
}
