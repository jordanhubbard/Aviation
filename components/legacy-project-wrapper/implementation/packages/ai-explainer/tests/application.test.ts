import { describe, it, expect } from 'vitest';
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

// Actual finite HTTP owners: no provider, external service or normal application store.
async function fixture(mode: 'normal' | 'rejected' | 'overdue' | 'prior-failure') {
  const script = `
    const { createServer } = require('node:http');
    const { manageApplicationLifecycle } = require(${JSON.stringify(resolve('dist/application.js'))});
    const server = createServer((_req, res) => res.end('fixture'));
    const keeper = setTimeout(() => { server.close(); process.exitCode = 77; }, 4000);
    server.listen(0, '127.0.0.1', () => {
      if (${JSON.stringify(mode)} === 'prior-failure') process.exitCode = 23;
      const outcome = manageApplicationLifecycle('fixture-http', async () => {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
        if (${JSON.stringify(mode)} === 'rejected') throw Error('controlled-closure-failure');
        if (${JSON.stringify(mode)} === 'overdue') await new Promise(resolve => setTimeout(resolve, 1200));
      });
      outcome.then(() => clearTimeout(keeper));
      setImmediate(() => process.kill(process.pid, 'SIGTERM'));
    });
  `;
  const child = spawn(process.execPath, ['-e', script], { stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  const guard = setTimeout(() => child.kill('SIGKILL'), 6000);
  const result = await new Promise<{ code: number | null; signal: string | null }>((resolve, reject) => {
    child.once('error', reject); child.once('close', (code, signal) => resolve({ code, signal }));
  }).finally(() => clearTimeout(guard));
  return { ...result, stderr, records: stdout.trim().split('\n').map(line => JSON.parse(line)), pid: child.pid };
}

describe('private in-process lifecycle with real finite HTTP owners', () => {
  for (const mode of ['normal', 'rejected', 'overdue', 'prior-failure'] as const) {
    it(`retains ${mode} closure and actual process status`, async () => {
      const run = await fixture(mode);
      expect(run.signal).toBeNull(); expect(run.stderr).toBe('');
      expect(run.code).toBe(mode === 'prior-failure' ? 23 : mode === 'normal' ? 0 : 1);
      expect(run.records).toHaveLength(2);
      expect(run.records[0]).toEqual({ schema: 'aviation/application-ready@1', app_id: 'fixture-http', pid: run.pid });
      const exit = run.records[1];
      expect(exit.schema).toBe('aviation/application-exit@1');
      expect(exit.app_id).toBe('fixture-http'); expect(exit.pid).toBe(run.pid);
      expect(exit.stopping).toBe(true); expect(exit.stopSignalRequested).toBe('SIGTERM');
      expect(exit.normal).toBe(mode === 'normal' || mode === 'prior-failure');
      expect(exit.exitCode).toBe(mode === 'normal' || mode === 'prior-failure' ? 0 : 1);
      expect(exit.adapterClosed).toBe(mode === 'normal' || mode === 'prior-failure');
      expect(exit.adapterCloseFailed).toBe(mode === 'rejected');
      expect(exit.deadlineExpired).toBe(mode === 'overdue');
      expect(exit.elapsedMs).toBeGreaterThanOrEqual(0);
      // Timer dispatch may conservatively refuse just before the monotonic boundary.
      // Only successful closure must be strictly inside the authored budget.
      if (mode !== 'overdue') expect(exit.elapsedMs).toBeLessThan(1000);
      expect(exit).not.toHaveProperty('child');
    }, 8000);
  }
});
