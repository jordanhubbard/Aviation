import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createOpenClawClient } from '../client.js';
const fetchMock = vi.fn();
const params = { message: 'Question', userId: 'fixture-user', appId: 'fixture-app' };
const completion = (extra: Record<string, unknown> = {}) => ({ choices: [{ message: { content: 'Reply', role: 'assistant' }, finish_reason: 'stop' }], ...extra });
const response = (data: unknown) => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const send = () => createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'SYNTHETIC_KEY' }).sendMessage(params);
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
it('644 preceding: missing completion content is not a successful empty reply', async () => {
  fetchMock.mockResolvedValueOnce(response({})); await expect(send()).rejects.toThrow('OpenClaw response invalid');
});
it('644 preceding: unchecked model metadata cannot reach the result', async () => {
  fetchMock.mockResolvedValueOnce(response(completion({ model: { private: 'SYNTHETIC_PRIVATE_VALUE' } })));
  await expect(send()).rejects.toThrow('OpenClaw response invalid');
});
it('644 preceding: HTTP failure never embeds a private body', async () => {
  fetchMock.mockResolvedValueOnce(new Response('SYNTHETIC_PRIVATE_PROVIDER_DETAIL', { status: 401 }));
  await expect(send()).rejects.toThrow(/^OpenClaw API error 401$/);
});
it('644 preceding: decoded streamed body cap is independent of selected content', async () => {
  fetchMock.mockResolvedValueOnce(response(completion({ ignored: 'x'.repeat(262144) })));
  await expect(send()).rejects.toThrow('OpenClaw response invalid');
});
it('644 preceding: credentialed fetch disables redirects explicitly', async () => {
  fetchMock.mockResolvedValueOnce(response(completion())); await send();
  expect(fetchMock.mock.calls[0][1].redirect).toBe('error');
});

const bytesResponse = (bytes: Uint8Array, headers: Record<string, string> = {}) =>
  new Response(bytes, { headers: { 'content-type': 'application/json', ...headers } });
function deferred<T>() { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; }
for (const value of [null, [], 12, {}, { choices: [] }, { choices: [null] }, { choices: [{ message: null }] },
  { choices: [{ message: {} }] }, { choices: [{ message: { content: 3 } }] },
  { choices: [{ message: { content: 'reply', role: 'user' } }] },
  { choices: [{ message: { content: 'x' } }, { message: { content: 'y' } }] },
  completion({ model: null }), completion({ model: '' }), completion({ model: 'x'.repeat(257) }), completion({ model: 'bad\n' }),
  { choices: [{ message: { content: 'x' }, finish_reason: null }] },
  { choices: [{ message: { content: 'x' }, finish_reason: {} }] },
  { choices: [{ message: { content: 'x' }, finish_reason: 'x'.repeat(65) }] },
  { choices: [{ message: { content: 'x' }, finish_reason: 'bad\n' }] },
  { choices: [{ message: { content: '雪'.repeat(21846) } }] }]) it('refuses malformed consumed schema: ' + JSON.stringify(value).slice(0, 80), async () => {
  fetchMock.mockResolvedValueOnce(response(value)); await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('admits exact multibyte content/metadata bounds and strips unknown fields', async () => {
  const content = '雪'.repeat(21845) + 'x';
  fetchMock.mockResolvedValueOnce(response({ choices: [{ message: { content, role: 'assistant', private: 'ignored' }, finish_reason: 'f'.repeat(64) }], model: '雪'.repeat(256), private: 'ignored' }));
  expect(await send()).toEqual({ content, model: '雪'.repeat(256), finishReason: 'f'.repeat(64) });
});
it('accepts actual empty content and optional missing metadata/role without inventing fields', async () => {
  fetchMock.mockResolvedValueOnce(response({ choices: [{ message: { content: '' } }] })); expect(await send()).toEqual({ content: '' });
});
for (const type of ['', 'text/html', 'application/json; charset=iso-8859-1', 'application/json; unknown=x', 'application/json; charset="utf-8', 'application/json; charset=utf-8"']) it('refuses unsupported media: ' + type, async () => {
  fetchMock.mockResolvedValueOnce(bytesResponse(Buffer.from(JSON.stringify(completion())), { 'content-type': type }));
  await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
});
it('admits JSON suffix/UTF8 media and split multibyte streamed text', async () => {
  const raw = Buffer.from(JSON.stringify({ choices: [{ message: { content: '雪' } }] })); const at = raw.indexOf(Buffer.from('雪'));
  const body = new ReadableStream({ start(c) { c.enqueue(raw.subarray(0, at + 1)); c.enqueue(raw.subarray(at + 1)); c.close(); } });
  fetchMock.mockResolvedValueOnce(new Response(body, { headers: { 'content-type': 'application/problem+json; charset="UTF-8"' } }));
  expect(await send()).toEqual({ content: '雪' });
});
for (const raw of [Buffer.from('{'), Buffer.from([0xc0, 0x80]), Buffer.from([0xef, 0xbf])]) it('refuses malformed UTF8/JSON without decoder text', async () => {
  fetchMock.mockResolvedValueOnce(bytesResponse(raw)); await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
});
it('admits exactly256KiB, then refuses the extra byte despite a small declared length', async () => {
  const baseline = JSON.stringify(completion({ ignored: '' }));
  const raw = Buffer.from(JSON.stringify(completion({ ignored: 'x'.repeat(262144 - Buffer.byteLength(baseline)) })));
  expect(raw.byteLength).toBe(262144); fetchMock.mockResolvedValueOnce(bytesResponse(raw)); expect((await send()).content).toBe('Reply');
  fetchMock.mockResolvedValueOnce(bytesResponse(Buffer.concat([raw, Buffer.from(' ')]), { 'content-length': '1' }));
  await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
});
for (const length of ['262145', '-1', 'not-a-length', '99999999999999999999999']) it('declared unsafe lengths refuse before reads: ' + length, async () => {
  const read = vi.fn(), cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  fetchMock.mockResolvedValueOnce({ ok: true, body: { getReader: () => ({ read, cancel, releaseLock }) },
    headers: new Headers({ 'content-type': 'application/json', 'content-length': length }) });
  await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/); expect(read).not.toHaveBeenCalled();
  expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1);
});
it('too many empty reads refuse with bounded storage and cancel/release the owned reader', async () => {
  const read = vi.fn().mockResolvedValue({ done: false, value: new Uint8Array() });
  const cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  fetchMock.mockResolvedValueOnce({ ok: true, body: { getReader: () => ({ read, cancel, releaseLock }) }, headers: new Headers({ 'content-type': 'application/json' }) });
  await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/); expect(read).toHaveBeenCalledTimes(8192);
  expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1);
});
it('stream failures cancel and release without diagnostic coercion or retry', async () => {
  const stringify = vi.fn(() => { throw Error('SYNTHETIC_PRIVATE_COERCION'); });
  const read = vi.fn().mockRejectedValue({ toString: stringify }); const cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  fetchMock.mockResolvedValueOnce({ ok: true, body: { getReader: () => ({ read, cancel, releaseLock }) }, headers: new Headers({ 'content-type': 'application/json' }) });
  await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
  expect(stringify).not.toHaveBeenCalled(); expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1); expect(fetchMock).toHaveBeenCalledTimes(1);
});
it('HTTP failure cancels without reading, parsing or exposing the provider body', async () => {
  const read = vi.fn(), cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  fetchMock.mockResolvedValueOnce({ ok: false, status: 503, body: { getReader: () => ({ read, cancel, releaseLock }) } });
  await expect(send()).rejects.toThrow(/^OpenClaw API error 503$/); expect(read).not.toHaveBeenCalled(); expect(cancel).toHaveBeenCalledTimes(1);
});
it('a redirected response refuses even for an abort/redirect-ignoring carrier', async () => {
  fetchMock.mockResolvedValueOnce({ ok: true, redirected: true }); await expect(send()).rejects.toThrow(/^OpenClaw response invalid$/);
});
for (const patch of [{ userId: null }, { userId: 'x'.repeat(257) }, { appId: '' }, { conversationId: null }, { conversationId: 'bad\n' },
  { message: {} }, { message: '雪'.repeat(43691) }, { appContextPrefix: 'x'.repeat(65537) },
  { history: Array.from({ length: 21 }, () => ({ role: 'user', content: 'x' })) },
  { history: [{ role: 'system', content: 'x' }] }, { history: [{ role: 'user', content: null }] }]) it('refuses invalid bounded request before fetch: ' + Object.keys(patch)[0], async () => {
  await expect(createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'key' }).sendMessage({ ...params, ...patch } as any)).rejects.toThrow(/^Invalid OpenClaw input$/);
  expect(fetchMock).not.toHaveBeenCalled();
});
it('serialized request ceiling includes escaped controls before fetch', async () => {
  await expect(createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'key' }).sendMessage({ ...params,
    history: Array.from({ length: 20 }, () => ({ role: 'user', content: '\u0000'.repeat(131072) })) })).rejects.toThrow(/^Invalid OpenClaw input$/);
  expect(fetchMock).not.toHaveBeenCalled();
});
for (const patch of [{ baseUrl: 'file:///private' }, { baseUrl: 'http://user:pass@fixture.invalid' }, { baseUrl: 'http://fixture.invalid?q=x' },
  { baseUrl: 'http://fixture.invalid#x' }, { baseUrl: 'http://fixture.invalid?' }, { baseUrl: 'http://fixture.invalid#' }, { model: '' }, { model: 3 }, { apiKey: 'bad\n' },
  { timeoutMs: 0 }, { timeoutMs: 30001 }, { timeoutMs: 1.5 }, { timeoutMs: '1' }]) it('invalid configuration has fixed diagnostics: ' + Object.keys(patch)[0], () => {
  expect(() => createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'key', ...patch } as any)).toThrow(/^Invalid OpenClaw configuration$/);
  expect(fetchMock).not.toHaveBeenCalled();
});
it('module-wide active admission covers distinct clients and retains abort-ignoring fetches until settlement', async () => {
  vi.useFakeTimers(); const pending = Array.from({ length: 32 }, () => deferred<Response>());
  let index = 0; fetchMock.mockImplementation(() => pending[index++].promise);
  const calls = pending.map(() => send().then(value => ({ value }), error => ({ error })));
  try {
    expect(fetchMock).toHaveBeenCalledTimes(32); await expect(send()).rejects.toThrow(/^OpenClaw capacity unavailable$/);
    await vi.advanceTimersByTimeAsync(30000);
    for (const [, options] of fetchMock.mock.calls) expect(options.signal.aborted).toBe(true);
    await expect(send()).rejects.toThrow(/^OpenClaw capacity unavailable$/); expect(fetchMock).toHaveBeenCalledTimes(32);
  } finally { for (const p of pending) p.resolve(response(completion())); }
  const results = await Promise.all(calls); for (const result of results) expect('error' in result).toBe(true);
  fetchMock.mockResolvedValueOnce(response(completion())); expect((await send()).content).toBe('Reply');
  expect(vi.getTimerCount()).toBe(0);
});
it('cancellation settlement retains the slot and prevents success while cleanup is pending', async () => {
  const entered = deferred<void>(), release = deferred<void>(); const read = vi.fn(), releaseLock = vi.fn();
  const first = createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'key' });
  fetchMock.mockResolvedValueOnce({ ok: false, status: 401, body: { getReader: () => ({ read, releaseLock,
    cancel: () => { entered.resolve(); return release.promise; } }) } });
  const result = first.sendMessage(params).catch(error => error); await entered.promise;
  const pending = Array.from({ length: 31 }, () => deferred<Response>()); let index = 0;
  fetchMock.mockImplementation(() => pending[index++].promise); const calls = pending.map(() => send());
  try { await expect(send()).rejects.toThrow(/^OpenClaw capacity unavailable$/); expect(fetchMock).toHaveBeenCalledTimes(32); }
  finally { release.resolve(); for (const p of pending) p.resolve(response(completion())); }
  expect((await result).message).toBe('OpenClaw API error 401'); await Promise.all(calls);
  expect(read).not.toHaveBeenCalled(); expect(releaseLock).toHaveBeenCalledTimes(1);
});
it('deadline stays active through an uncertain read and late bytes never publish', async () => {
  vi.useFakeTimers(); const entered = deferred<void>(), reading = deferred<any>();
  const cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  fetchMock.mockResolvedValueOnce({ ok: true, headers: new Headers({ 'content-type': 'application/json' }), body: { getReader: () => ({
    read: () => { entered.resolve(); return reading.promise; }, cancel, releaseLock }) } });
  const call = createOpenClawClient({ baseUrl: 'http://fixture.invalid', apiKey: 'key', timeoutMs: 1 }).sendMessage(params).catch(error => error);
  await entered.promise; await vi.advanceTimersByTimeAsync(1); expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  reading.resolve({ done: true }); expect((await call).message).toBe('OpenClaw response invalid');
  expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1); expect(vi.getTimerCount()).toBe(0);
});
