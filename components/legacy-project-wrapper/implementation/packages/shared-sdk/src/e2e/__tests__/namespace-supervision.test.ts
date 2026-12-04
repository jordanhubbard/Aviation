import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { describe, expect, it } from 'vitest';
import { e2eNamespaceDeadlineCommand, type E2ENamespaceExitRecord } from '../index.js';
function record(stderr: string): E2ENamespaceExitRecord {
  const rows = stderr.split('\n').filter(line => line.startsWith('{')).map(line => JSON.parse(line));
  expect(rows).toHaveLength(1);
  expect(rows[0].schema).toBe('aviation/e2e-namespace-exit@1');
  return rows[0];
}
function run(body: string, ttl = 4000, expires?: number) {
  const cmd = e2eNamespaceDeadlineCommand([process.execPath, '-e', body], ttl, 1000, expires);
  const result = spawnSync(cmd[0], cmd.slice(1), { encoding: 'utf8', timeout: 5500,
    maxBuffer: 65536, env: { PATH: '/usr/bin:/bin', PRIVATE_NAMESPACE_CANARY: 'not-diagnostic-data' } });
  expect(result.error).toBeUndefined(); expect(result.signal).toBeNull();
  expect(result.stderr).not.toContain('not-diagnostic-data');
  return { result, outcome: record(result.stderr) };
}
describe.skipIf(process.platform === 'win32')('namespace terminal outcomes', () => {
  it('preserves literal bytes and observes timer retirement on normal exit', () => {
    const cmd = e2eNamespaceDeadlineCommand([process.execPath, '-e',
      "process.stdout.write(require('node:fs').readFileSync(0));process.stderr.write('literal-child-stderr\\n')"], 4000);
    const p = spawnSync(cmd[0], cmd.slice(1), { input: 'literal $HOME and $(text)\n', encoding: 'utf8', timeout: 3000 });
    expect(p.status).toBe(0); expect(p.stdout).toBe('literal $HOME and $(text)\n');
    expect(p.stderr.startsWith('literal-child-stderr\n')).toBe(true);
    expect(record(p.stderr)).toMatchObject({ rawChildStatus: 0, childExitObserved: true,
      stopRequested: false, stopRequestedBeforeChildExit: false, timerRetired: true,
      expired: false, clockValid: true, exitCode: 0 });
  });
  it('retains a real nonzero child status', () => {
    const { result, outcome } = run('process.exit(23)');
    expect(result.status).toBe(23);
    expect(outcome).toMatchObject({ rawChildStatus: 23, childExitObserved: true, timerRetired: true, expired: false, exitCode: 23 });
  });
  it('does not accept expiry when the finite child handles TERM with zero', () => {
    const { result, outcome } = run("process.on('SIGTERM',()=>process.exit(0));setInterval(()=>{},1000);setTimeout(()=>process.exit(77),3000)", 1000);
    expect(result.status).toBe(124);
    expect(outcome).toMatchObject({ rawChildStatus: 0, childExitObserved: true, rawTimerStatus: 124,
      timerRetired: true, expired: true, stopRequested: false, exitCode: 124 });
  });
  it('retains expiry and forced raw status for a finite TERM-ignoring child', () => {
    const { result, outcome } = run("process.on('SIGTERM',()=>{});setInterval(()=>{},1000);setTimeout(()=>process.exit(77),4000)", 1000);
    expect(result.status).toBe(124);
    expect(outcome).toMatchObject({ rawChildStatus: 137, childExitObserved: true,
      rawTimerStatus: 124, timerRetired: true, expired: true, exitCode: 124 });
  });
  it('refuses an already expired absolute lease without starting its child', () => {
    const { result, outcome } = run("console.log('must-not-start')", 4000, Date.now() - 1);
    expect(result.status).toBe(124); expect(result.stdout).toBe('');
    expect(outcome).toMatchObject({ childPid: null, rawChildStatus: null, childExitObserved: false,
      expired: true, exitCode: 124 });
  });
  it('distinguishes a requested normal stop from namespace expiry', async () => {
    const cmd = e2eNamespaceDeadlineCommand([process.execPath, '-e',
      "process.on('SIGTERM',()=>process.exit(0));console.log('ready');setInterval(()=>{},1000);setTimeout(()=>process.exit(77),3500)"], 4000, 1000);
    const child = spawn(cmd[0], cmd.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = ''; child.stderr!.on('data', b => { stderr += b; });
    const closed = once(child, 'close');
    try {
      await once(child.stdout!, 'data');
      expect(child.kill('SIGTERM')).toBe(true);
      const [code, signal] = await closed;
      expect(code).toBe(0); expect(signal).toBeNull();
      expect(record(stderr)).toMatchObject({ rawChildStatus: 0, childExitObserved: true,
        stopRequested: true, stopRequestedBeforeChildExit: true, expired: false,
        timerRetired: true, clockValid: true, exitCode: 0 });
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
      await closed;
    }
  }, 6500);
});
