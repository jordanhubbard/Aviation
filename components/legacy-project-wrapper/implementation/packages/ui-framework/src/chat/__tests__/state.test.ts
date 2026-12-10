import { afterEach, expect, it, vi } from 'vitest';
import { chatScope, createChatStore, CHAT_LIMITS } from '../state.js';
const scope = (c = 'default', u = 'fixture-user', a = 'fixture-app', url = 'http://fixture.invalid') => chatScope(u, a, url, c);
const response = (content: unknown = 'Reply', headers: Record<string, string> = {}) => new Response(JSON.stringify({ content }), { headers: { 'content-type': 'application/json', ...headers } });
const deferred = <T,>() => { let resolve!: (v: T) => void; const promise = new Promise<T>(yes => { resolve = yes; }); return { promise, resolve }; };
function started(result: ReturnType<ReturnType<typeof createChatStore>['send']>) { expect(result.status).toBe('started'); if (result.status !== 'started') throw Error('Fixture admission refused'); return result.settled; }
afterEach(() => vi.useRealTimers());
it('tuple/default/proxy identities are unambiguous and validation never coerces', () => {
  expect(chatScope('u', 'a', 'http://fixture.invalid').key).toBe(scope('', 'u', 'a').key); expect(scope('').key).toBe(scope().key);
  expect(scope('c', 'u:a', 'b').key).not.toBe(scope('b:c', 'u', 'a').key);
  expect(scope('雪', ' u ', 'a').key).not.toBe(scope('雪', 'u', 'a').key);
  expect(scope('c', 'u', 'a', 'http://fixture.invalid/path').key).not.toBe(scope('c', 'u', 'a').key);
  for (const value of [null, 4, '', 'bad\n', 'x'.repeat(257)]) expect(() => chatScope(value as string, 'a', 'http://fixture.invalid')).toThrow('Invalid chat configuration');
  for (const url of ['file:///private', 'http://x?', 'http://x#', 'http://u:p@x', 'x', 'x'.repeat(2049)]) expect(() => scope('c', 'u', 'a', url)).toThrow('Invalid chat configuration');
});
it('immutable snapshots and scoped saved copies cannot cross user/app/proxy boundaries', () => {
  const store = createChatStore(), a = scope('one'); store.edit(a, 'original'); const view = store.peek(a);
  expect(() => { (view as any).draft = 'injected'; }).toThrow();
  store.edit(scope('two'), 'second'); store.edit(scope('x', 'other-user'), 'private-other');
  store.edit(scope('x', 'fixture-user', 'other-app'), 'private-app');
  store.edit(scope('x', 'fixture-user', 'fixture-app', 'http://other.invalid'), 'private-proxy');
  expect(store.saved(a).map(s => s.draft)).toEqual(['original', 'second']);
  expect(store.clear(a, scope('x', 'other-user').key)).toBe(false); expect(store.peek(a).draft).toBe('original');
});
it('draft length refuses growth atomically and scope capacity cannot evict protected work', () => {
  const store = createChatStore(); for (let i = 0; i < 32; i++) expect(store.edit(scope(String(i)), 'kept')).toBeUndefined();
  expect(store.edit(scope('new'), 'refused')).toMatch(/storage is full/); expect(store.availability(scope('new'))).toMatch(/storage is full/);
  expect(store.peek(scope('0')).draft).toBe('kept'); expect(store.peek(scope('new')).draft).toBe('');
  expect(store.edit(scope('0'), 'x'.repeat(32769))).toMatch(/limit/); expect(store.peek(scope('0')).draft).toBe('kept');
  store.clear(scope('0')); expect(store.edit(scope('new'), 'admitted')).toBeUndefined();
});
it('successful publication is one exact-text pair and only then clears the draft', async () => {
  const pending = deferred<Response>(), fetcher = vi.fn(() => pending.promise), store = createChatStore(fetcher), s = scope();
  store.edit(s, ' Question 雪\n'); const done = started(store.send(s, Symbol()));
  expect(store.peek(s).draft).toBe(' Question 雪\n'); expect(store.peek(s).messages).toEqual([]);
  expect(store.send(s, Symbol()).status).toBe('refused'); expect(store.edit(s, 'overwrite')).toMatch(/still sending/); expect(store.clear(s)).toBe(false);
  pending.resolve(response('Reply')); await done;
  expect(store.peek(s).messages).toEqual([{ role: 'user', content: ' Question 雪\n' }, { role: 'assistant', content: 'Reply' }]);
  expect(store.peek(s).draft).toBe(''); expect(store.peek(s).pending).toBe(false);
  const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit]; expect(url).toBe('http://fixture.invalid/chat');
  expect(options.redirect).toBe('error'); expect(JSON.parse(options.body as string)).toEqual({ userId: s.userId, appId: s.appId, conversationId: 'default', message: ' Question 雪\n' });
});
it('failed delivery protects original text separately from a newer draft and never replays', async () => {
  const stringify = vi.fn(() => { throw Error('PRIVATE'); }), fetcher = vi.fn().mockRejectedValue({ toString: stringify });
  const store = createChatStore(fetcher), s = scope(); store.edit(s, 'Original'); await started(store.send(s, Symbol()));
  expect(store.peek(s).draft).toBe('Original'); expect(store.peek(s).uncertain).toBe('Original');
  store.edit(s, 'New draft'); expect(store.resolve(s, true)).toMatch(/Save or clear/); expect(store.peek(s).uncertain).toBe('Original');
  expect(store.send(s, Symbol()).status).toBe('refused'); expect(fetcher).toHaveBeenCalledTimes(1); expect(stringify).not.toHaveBeenCalled();
  store.edit(s, ''); expect(store.resolve(s, true)).toBeUndefined(); expect(store.peek(s).draft).toBe('Original'); expect(store.peek(s).uncertain).toBe('');
});
it('discarding an uncertain copy never clears a different current draft', async () => {
  const store = createChatStore(vi.fn().mockRejectedValue(Error('PRIVATE'))), s = scope(); store.edit(s, 'Original'); await started(store.send(s, Symbol()));
  store.edit(s, 'Replacement'); store.resolve(s, false); expect(store.peek(s).draft).toBe('Replacement'); expect(store.peek(s).note).toMatch(/may duplicate/);
});
it('owner abort only affects its current operation and ignores late successful bytes', async () => {
  const pending = deferred<Response>(), store = createChatStore(vi.fn(() => pending.promise)), s = scope(), owner = Symbol();
  store.edit(s, 'Original'); const done = started(store.send(s, owner)); store.stop(s, Symbol()); expect(store.peek(s).note).toBe('Sending…');
  store.stop(s, owner); expect(store.peek(s).pending).toBe(true); pending.resolve(response('Late private reply')); await done;
  expect(store.peek(s).messages).toEqual([]); expect(store.peek(s).uncertain).toBe('Original');
});
it('deadline requests cancellation but a pending transport stays active until actual settlement', async () => {
  vi.useFakeTimers(); const pending = deferred<Response>(), fetcher = vi.fn(() => pending.promise), store = createChatStore(fetcher), s = scope();
  store.edit(s, 'Original'); const done = started(store.send(s, Symbol())); await vi.advanceTimersByTimeAsync(30000);
  expect((fetcher.mock.calls[0] as any)[1].signal.aborted).toBe(true); expect(store.peek(s).pending).toBe(true);
  expect(store.send(s, Symbol()).status).toBe('refused'); expect(store.clear(s)).toBe(false);
  pending.resolve(response()); await done; expect(store.peek(s).uncertain).toBe('Original'); expect(vi.getTimerCount()).toBe(0);
});
it('cancellation cleanup retains pending state, reader lock and reserved capacity until settlement', async () => {
  const entered = deferred<void>(), release = deferred<void>(), read = vi.fn(), releaseLock = vi.fn();
  const store = createChatStore(vi.fn().mockResolvedValue({ ok: false, status: 409, body: { getReader: () => ({ read, releaseLock,
    cancel: () => { entered.resolve(); return release.promise; } }) } })), s = scope();
  store.edit(s, 'Original'); const done = started(store.send(s, Symbol())); await entered.promise;
  expect(store.peek(s).pending).toBe(true); expect(store.clear(s)).toBe(false); expect(read).not.toHaveBeenCalled(); expect(releaseLock).not.toHaveBeenCalled();
  release.resolve(); await done; expect(releaseLock).toHaveBeenCalledTimes(1); expect(store.peek(s).note).toMatch(/Conversation busy/);
});
for (const content of [null, 12, {}, '雪'.repeat(21846)]) it('invalid response content keeps uncertainty and never publishes a partial pair: ' + typeof content, async () => {
  const store = createChatStore(vi.fn().mockResolvedValue(response(content))), s = scope(); store.edit(s, 'Original'); await started(store.send(s, Symbol()));
  expect(store.peek(s).messages).toEqual([]); expect(store.peek(s).draft).toBe('Original'); expect(store.peek(s).uncertain).toBe('Original');
});
for (const patch of [{ model: null }, { model: {} }, { model: 'x'.repeat(257) }, { finishReason: null }, { finishReason: 'bad\n' }, { finishReason: 'x'.repeat(65) }]) it('invalid metadata is never rendered: ' + Object.keys(patch)[0], async () => {
  const store = createChatStore(vi.fn().mockResolvedValue(new Response(JSON.stringify({ content: 'Reply', ...patch }), { headers: { 'content-type': 'application/json' } }))), s = scope();
  store.edit(s, 'Original'); await started(store.send(s, Symbol())); expect(store.peek(s).messages).toEqual([]); expect(store.peek(s).uncertain).toBe('Original');
});
for (const state of ['empty', 'retained', 'wrong']) it('memory headers expose only known ephemeral policy/state: ' + state, async () => {
  const store = createChatStore(vi.fn().mockResolvedValue(response('Reply', { 'x-aviation-history-policy': 'ephemeral; idle-seconds=1800', 'x-aviation-history-state': state }))), s = scope();
  store.edit(s, 'Q'); await started(store.send(s, Symbol())); expect(store.peek(s).memory).toBe(state === 'wrong' ? 'unknown' : state);
});
it('visible history trims oldest turns/bytes without erasing a separately protected draft', async () => {
  const store = createChatStore(vi.fn().mockImplementation(() => Promise.resolve(response('x'.repeat(65536))))), s = scope();
  for (let i = 0; i < 12; i++) { store.edit(s, 'Question ' + i); await started(store.send(s, Symbol())); }
  expect(store.peek(s).trimmed).toBe(true); expect(store.peek(s).messages.length).toBeLessThanOrEqual(20);
  expect(store.peek(s).messages.slice(-1)[0]?.content.length).toBe(65536); store.edit(s, 'Protected'); expect(store.peek(s).draft).toBe('Protected');
});
it('global byte admission across existing scopes refuses before fetch and preserves every prior draft', async () => {
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(response('x'.repeat(65536)))), store = createChatStore(fetcher), scopes = Array.from({ length: 32 }, (_, i) => scope(String(i)));
  const draft = '雪'.repeat(32768); for (const s of scopes) store.edit(s, draft);
  let refused = false;
  outer: for (let round = 0; round < 8; round++) for (const s of scopes) {
    const before = fetcher.mock.calls.length, result = store.send(s, Symbol());
    if (result.status === 'refused') { expect(result.message).toMatch(/storage is full/); expect(fetcher.mock.calls.length).toBe(before); expect(store.peek(s).draft).toBe(draft); refused = true; break outer; }
    await result.settled; expect(store.peek(s).uncertain).toBe(''); expect(store.edit(s, draft)).toBeUndefined();
  }
  expect(refused).toBe(true);
}, 15000);
it('empty chunks have a bounded read count and errors are canceled unread', async () => {
  const read = vi.fn().mockResolvedValue({ done: false, value: new Uint8Array() }), cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  const store = createChatStore(vi.fn().mockResolvedValue({ ok: true, body: { getReader: () => ({ read, cancel, releaseLock }) }, headers: new Headers({ 'content-type': 'application/json' }) })), s = scope();
  store.edit(s, 'Original'); await started(store.send(s, Symbol())); expect(read).toHaveBeenCalledTimes(CHAT_LIMITS.reads);
  expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1); expect(store.peek(s).uncertain).toBe('Original');
});

it('native Response byte views are admitted across realms without instanceof identity', async () => {
  const reader = response().body!.getReader();
  try { const part = await reader.read(); expect(ArrayBuffer.isView(part.value)).toBe(true);
    expect(part.value!.BYTES_PER_ELEMENT).toBe(1); expect(Object.prototype.toString.call(part.value)).toBe('[object Uint8Array]');
  } finally { await reader.cancel(); reader.releaseLock(); }
  const store = createChatStore(vi.fn().mockResolvedValue(response('Cross-realm reply'))), s = scope(); store.edit(s, 'Q');
  await started(store.send(s, Symbol())); expect(store.peek(s).messages.slice(-1)[0]?.content).toBe('Cross-realm reply');
});
it('exact streamed response byte limit is independent of headers, and overflow protects the draft', async () => {
  const base = JSON.stringify({ content: 'Reply', ignored: '' }), raw = JSON.stringify({ content: 'Reply', ignored: 'x'.repeat(262144 - new TextEncoder().encode(base).length) });
  const fetcher = vi.fn().mockResolvedValueOnce(new Response(raw, { headers: { 'content-type': 'application/json' } }))
    .mockResolvedValueOnce(new Response(raw + ' ', { headers: { 'content-type': 'application/json', 'content-length': '1' } }));
  const store = createChatStore(fetcher), s = scope(); store.edit(s, 'Q'); await started(store.send(s, Symbol())); expect(store.peek(s).messages.length).toBe(2);
  store.edit(s, 'Kept'); await started(store.send(s, Symbol())); expect(store.peek(s).draft).toBe('Kept'); expect(store.peek(s).uncertain).toBe('Kept'); expect(store.peek(s).messages.length).toBe(2);
});
for (const headers of [{ 'content-type': 'text/html' }, { 'content-type': 'application/json; charset="utf-8' }, { 'content-type': 'application/json', 'content-length': '262145' }] as Array<Record<string, string>>) it('unsupported media/declared size refuses before reading and cancels owned stream', async () => {
  const read = vi.fn(), cancel = vi.fn().mockResolvedValue(undefined), releaseLock = vi.fn();
  const store = createChatStore(vi.fn().mockResolvedValue({ ok: true, headers: new Headers(headers), body: { getReader: () => ({ read, cancel, releaseLock }) } })), s = scope();
  store.edit(s, 'Kept'); await started(store.send(s, Symbol())); expect(read).not.toHaveBeenCalled(); expect(cancel).toHaveBeenCalledTimes(1); expect(releaseLock).toHaveBeenCalledTimes(1);
});
it('malformed UTF8 is fixed uncertainty and never renders a partial reply', async () => {
  const store = createChatStore(vi.fn().mockResolvedValue(new Response(new Uint8Array([0xc0, 0x80]), { headers: { 'content-type': 'application/json' } }))), s = scope();
  store.edit(s, 'Kept'); await started(store.send(s, Symbol())); expect(store.peek(s).messages).toEqual([]); expect(store.peek(s).uncertain).toBe('Kept');
});

it('escaped JSON beyond proxy body admission refuses locally without creating delivery uncertainty', () => {
  const fetcher = vi.fn(), store = createChatStore(fetcher), s = scope(); const draft = '\u0000'.repeat(32768);
  store.edit(s, draft); const result = store.send(s, Symbol()); expect(result.status).toBe('refused');
  if (result.status === 'refused') expect(result.message).toMatch(/no request was sent/);
  expect(store.peek(s).draft === draft).toBe(true); expect(store.peek(s).uncertain).toBe(''); expect(fetcher).not.toHaveBeenCalled();
});

it('clear requires the observed entry version when protected work changed after confirmation', () => {
  const store = createChatStore(), s = scope(); store.edit(s, 'Original'); const version = store.peek(s).version;
  store.edit(s, 'New protected draft'); expect(store.clear(s, s.key, version)).toBe(false); expect(store.peek(s).draft).toBe('New protected draft');
  expect(store.clear(s, s.key, store.peek(s).version)).toBe(true); expect(store.peek(s).draft).toBe('');
});

it('a missing own content field cannot inherit a completion from a polluted prototype', async () => {
  const prior = Object.getOwnPropertyDescriptor(Object.prototype, 'content');
  Object.defineProperty(Object.prototype, 'content', { configurable: true, writable: true, value: 'SYNTHETIC_INHERITED' });
  try {
    const store = createChatStore(vi.fn().mockResolvedValue(new Response('{}', { headers: { 'content-type': 'application/json' } }))), s = scope();
    store.edit(s, 'Protected'); await started(store.send(s, Symbol())); expect(store.peek(s).messages).toEqual([]); expect(store.peek(s).uncertain).toBe('Protected');
  } finally { if (prior) Object.defineProperty(Object.prototype, 'content', prior); else delete (Object.prototype as any).content; }
});
