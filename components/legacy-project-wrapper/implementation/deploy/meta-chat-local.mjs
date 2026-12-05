// Private zero-send qualifier shared by maintained and packaged browser checks.
import { expect } from '@playwright/test';

export async function exerciseMetaChatLocal(page, draft) {
  const origin = new URL(page.url()).origin;
  const matches = url => url.origin === origin && /^\/api\/v1\/chat\/chat\/*$/.test(url.pathname);
  const attempts = [], pending = new Set();
  const block = route => {
    const url = new URL(route.request().url());
    const observation = { method: route.request().method(), path: url.pathname + url.search, aborted: false };
    attempts.push(observation);
    const task = (async () => {
      try { await route.abort('blockedbyclient'); observation.aborted = true; }
      catch { observation.abortFailed = true; }
    })();
    pending.add(task); task.finally(() => pending.delete(task)); return task;
  };
  await page.route(matches, block);
  try {
    const open = page.getByRole('button', { name: 'Open chat', exact: true });
    const close = page.getByRole('button', { name: 'Close chat', exact: true });
    await open.click();
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill(draft); await close.click(); await open.click();
    await expect(input).toHaveValue(draft);
    await page.getByRole('button', { name: 'Clear local conversation', exact: true }).click();
    await page.getByRole('button', { name: 'Confirm clear local conversation', exact: true }).click();
    await expect(input).toHaveValue(''); await close.click();
  } finally {
    await Promise.all([...pending]);
    await page.unroute(matches, block);
  }
  if (attempts.length) {
    const error = new Error('Local Meta App chat qualification attempted a blocked chat request');
    error.chatAttempts = attempts; throw error;
  }
  return { schema: 'aviation/meta-chat-local@1', draftRecovered: true, confirmedLocalClear: true, chatRequests: 0, guardInstalledBeforeInteraction: true };
}
