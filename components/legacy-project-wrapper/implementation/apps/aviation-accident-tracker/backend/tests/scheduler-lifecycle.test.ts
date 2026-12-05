import { beforeEach, expect, it, vi } from 'vitest';
const control = vi.hoisted(() => ({ callback: undefined as undefined | (() => Promise<void>),
  destroy: vi.fn(async () => {}), ingest: vi.fn() }));
vi.mock('node-cron', () => ({ default: { validate: () => true,
  schedule: (_expression: string, callback: () => Promise<void>) => {
    control.callback = callback; return { destroy: control.destroy };
  } } }));
vi.mock('../src/config.js', () => ({ config: { ingestion: { enabled: true, cron: '* * * * *' } } }));
vi.mock('../src/logger.js', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../src/ingest/ingestService.js', () => ({ runRecentIngest: control.ingest }));
beforeEach(() => { vi.resetModules(); vi.clearAllMocks(); });
it('retires scheduling and awaits active ingestion before reporting closure', async () => {
  let finish!: (value: { inserted: number; updated: number }) => void;
  control.ingest.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  const { startScheduler, stopScheduler } = await import('../src/scheduler.js');
  startScheduler();
  const running = control.callback!();
  let settled = false;
  const stopped = stopScheduler().then(() => { settled = true; });
  await Promise.resolve(); await Promise.resolve();
  expect(control.destroy).toHaveBeenCalledTimes(1); expect(settled).toBe(false);
  finish({ inserted: 0, updated: 0 });
  await Promise.all([running, stopped]); expect(settled).toBe(true);
});
it('preserves a scheduled-task retirement rejection', async () => {
  const { startScheduler, stopScheduler } = await import('../src/scheduler.js');
  startScheduler(); control.destroy.mockRejectedValueOnce(Error('controlled retirement failure'));
  await expect(stopScheduler()).rejects.toThrow('controlled retirement failure');
});
