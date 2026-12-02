import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ChatPanel } from '../ChatPanel.js';
import { chatScope, chatStore } from '../state.js';
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let node: HTMLDivElement, root: Root; const fetchMock = vi.fn(); let serial = 0;
const props = () => ({ userId: 'fixture-user-' + serial, appId: 'fixture-app', apiBaseUrl: 'http://fixture.invalid', conversationId: 'one' });
let current: ReturnType<typeof props>;
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
beforeEach(async () => { Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() }); serial++; current = props(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock);
  node = document.createElement('div'); document.body.append(node); root = createRoot(node); await act(async () => root.render(<ChatPanel {...current} />)); });
afterEach(async () => { await act(async () => root.unmount()); node.remove(); const s = chatScope(current.userId, current.appId, current.apiBaseUrl, current.conversationId); for (const saved of chatStore.saved(s)) chatStore.clear(s, saved.key); vi.unstubAllGlobals(); if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollDescriptor); else delete (HTMLElement.prototype as any).scrollTo; });
const input = () => node.querySelector<HTMLTextAreaElement | HTMLInputElement>('textarea[aria-label="Message"],input')!;
async function type(text: string) { await act(async () => {
  const el = input(); const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true }));
}); }
async function submit() { await act(async () => { node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); }
const reply = () => new Response(JSON.stringify({ content: 'Fixture reply' }), { headers: { 'content-type': 'application/json' } });
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
it('645 preceding: failed send keeps the draft without displaying dependency diagnostics', async () => {
  fetchMock.mockRejectedValueOnce(Error('SYNTHETIC_PRIVATE_FAILURE')); await type('Keep my draft'); await submit();
  expect(input().value).toBe('Keep my draft'); expect(node.textContent).not.toContain('SYNTHETIC_PRIVATE_FAILURE');
});
it('645 preceding: conversation props switch immediately isolates drafts and restores the original on return', async () => {
  await type('First conversation draft'); await act(async () => root.render(<ChatPanel {...current} conversationId="two" />));
  expect(input().value).toBe(''); await type('Second conversation draft'); await act(async () => root.render(<ChatPanel {...current} />));
  expect(input().value).toBe('First conversation draft');
});
it('645 preceding: panel remount preserves the page-lifetime draft', async () => {
  await type('Remount draft'); await act(async () => root.unmount()); root = createRoot(node);
  await act(async () => root.render(<ChatPanel {...current} />)); expect(input().value).toBe('Remount draft');
});
it('645 preceding: a late abort-ignoring reply never renders into a new conversation', async () => {
  const pending = deferred<Response>(); fetchMock.mockReturnValueOnce(pending.promise); await type('Origin question'); await submit();
  try { await act(async () => root.render(<ChatPanel {...current} conversationId="two" />)); }
  finally { await act(async () => pending.resolve(reply())); }
  expect(node.querySelector('[aria-label="Conversation messages"]')!.textContent).not.toContain('Fixture reply');
  expect(node.querySelector('[aria-label="Conversation messages"]')!.textContent).not.toContain('Origin question'); expect(input().value).toBe('');
});

const button = (text: string) => [...node.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === text)!;
async function click(text: string) { await act(async () => button(text).click()); }
it('successful DOM send renders literal text, clears only the draft and exposes unknown memory policy', async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: '<img src=x onerror=alert(1)>雪' }), { headers: { 'content-type': 'application/json' } }));
  await type('Exact question'); await submit(); expect(input().value).toBe('');
  expect(node.querySelector('[aria-label="Conversation messages"]')!.textContent).toContain('<img src=x onerror=alert(1)>雪');
  expect(node.querySelector('img')).toBeNull(); expect(node.textContent).toContain('Server memory policy is unavailable');
});
it('fixed failure controls require explicit uncertainty resolution before another send', async () => {
  fetchMock.mockRejectedValueOnce(Error('SYNTHETIC_PRIVATE')); await type('Kept draft'); await submit();
  expect(button('Send').disabled).toBe(true); expect(node.querySelector<HTMLTextAreaElement>('[aria-label="Uncertain message"]')!.value).toBe('Kept draft');
  await click('Restore uncertain message'); expect(input().value).toBe('Kept draft'); expect(button('Send').disabled).toBe(false);
  expect(fetchMock).toHaveBeenCalledTimes(1); expect(node.textContent).toContain('may duplicate');
});
it('restoring uncertainty refuses to overwrite another draft and discard preserves the new draft', async () => {
  fetchMock.mockRejectedValueOnce(Error('PRIVATE')); await type('Original'); await submit(); await type('Replacement');
  await click('Restore uncertain message'); expect(input().value).toBe('Replacement'); expect(node.textContent).toContain('Save or clear');
  await click('Discard uncertain copy'); expect(input().value).toBe('Replacement'); expect(node.querySelector('[aria-label="Uncertain message"]')).toBeNull();
});
for (const patch of [{ userId: 'another-user' }, { appId: 'another-app' }, { apiBaseUrl: 'http://another.invalid' }]) it('late reply remains fenced when ' + Object.keys(patch)[0] + ' changes', async () => {
  const pending = deferred<Response>(); fetchMock.mockReturnValueOnce(pending.promise); await type('Origin private question'); await submit();
  await act(async () => root.render(<ChatPanel {...current} {...patch} />));
  await act(async () => pending.resolve(reply())); expect(node.textContent).not.toContain('Origin private question'); expect(node.textContent).not.toContain('Fixture reply'); expect(input().value).toBe('');
});
it('saved origin operation status refreshes after settlement while viewing another conversation', async () => {
  const pending = deferred<Response>(); fetchMock.mockReturnValueOnce(pending.promise); await type('Protected origin'); await submit();
  await act(async () => root.render(<ChatPanel {...current} conversationId="two" />));
  expect(button('Clear saved conversation: one').disabled).toBe(true);
  await act(async () => pending.resolve(reply())); expect(button('Clear saved conversation: one').disabled).toBe(false);
  expect(node.querySelector<HTMLTextAreaElement>('[aria-label="Saved uncertain message: one"]')!.value).toBe('Protected origin');
  expect(node.querySelector('[aria-label="Conversation messages"]')!.textContent).not.toContain('Protected origin');
});
it('explicit stop keeps the draft pending until abort-ignoring fetch settlement', async () => {
  const pending = deferred<Response>(); fetchMock.mockReturnValueOnce(pending.promise); await type('Kept'); await submit(); await click('Request stop');
  expect(input().disabled).toBe(true); expect(button('Clear local conversation').disabled).toBe(true);
  await act(async () => pending.resolve(reply())); expect(input().disabled).toBe(false); expect(input().value).toBe('Kept'); expect(node.textContent).not.toContain('Fixture reply');
});
it('local clear requires explicit confirmation and does not send a server mutation', async () => {
  await type('Copy first'); await click('Clear local conversation'); expect(input().value).toBe('Copy first');
  await click('Keep local conversation'); expect(input().value).toBe('Copy first'); await click('Clear local conversation'); await click('Confirm clear local conversation');
  expect(input().value).toBe(''); expect(fetchMock).not.toHaveBeenCalled();
});
for (const state of ['empty', 'retained']) it('recognized server policy is visible without claiming durable memory: ' + state, async () => {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ content: 'Reply' }), { headers: { 'content-type': 'application/json', 'x-aviation-history-policy': 'ephemeral; idle-seconds=1800', 'x-aviation-history-state': state } }));
  await type('Q'); await submit(); expect(node.textContent).toContain('30 idle minutes'); expect(node.textContent).toContain(state === 'empty' ? 'server had no earlier context' : 'server retained earlier context');
  expect(node.textContent).toContain('not automatically sent again');
});

it('stale clear confirmation cannot discard a draft edited after review', async () => {
  await type('Original'); await click('Clear local conversation'); await type('New protected draft'); await click('Confirm clear local conversation');
  expect(input().value).toBe('New protected draft'); expect(node.textContent).toContain('Review its current copies before clearing'); expect(fetchMock).not.toHaveBeenCalled();
});
