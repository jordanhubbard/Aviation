/** Application-private page-lifetime state, not authenticated ownership or disk persistence. */
export const CHAT_LIMITS = Object.freeze({ scopes: 32, bytes: 8 * 1024 * 1024,
  turns: 20, historyBytes: 512 * 1024, draftUnits: 32768, replyBytes: 65536,
  responseBytes: 262144, requestBytes: 102400, reads: 8192, timeoutMs: 30000 });
export interface ChatScope { readonly key: string; readonly group: string; readonly url: string;
  readonly userId: string; readonly appId: string; readonly conversationId?: string }
export interface LocalMessage { readonly role: 'user' | 'assistant'; readonly content: string }
export interface ChatView { readonly version: number; readonly draft: string; readonly uncertain: string; readonly messages: readonly LocalMessage[];
  readonly pending: boolean; readonly note: string; readonly memory: 'unknown' | 'empty' | 'retained'; readonly trimmed: boolean }
const EMPTY: ChatView = Object.freeze({ version: 0, draft: '', uncertain: '', messages: Object.freeze([]), pending: false,
  note: '', memory: 'unknown', trimmed: false });
const utf8 = (value: string): number => new TextEncoder().encode(value).byteLength;
const messageBytes = (messages: readonly LocalMessage[]): number => messages.reduce((n, m) => n + 64 + utf8(m.content), 0);
const label = (value: unknown, max: number, empty = false): value is string => typeof value === 'string'
  && value.length <= max && !/[\u0000-\u001f\u007f]/u.test(value) && (!!value.trim() || (empty && value === ''));
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
export function chatScope(userId: string, appId: string, apiBaseUrl: string, conversationId?: string): ChatScope {
  if (!label(userId, 256) || !label(appId, 256) || (conversationId !== undefined && !label(conversationId, 256, true))
    || !label(apiBaseUrl, 2048)) throw Error('Invalid chat configuration');
  let parsed: URL;
  try { parsed = new URL(apiBaseUrl); } catch { throw Error('Invalid chat configuration'); }
  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password || parsed.href.includes('?') || parsed.href.includes('#')) throw Error('Invalid chat configuration');
  const url = parsed.href.replace(/\/$/, '');
  return Object.freeze({ key: JSON.stringify([url, userId, appId, conversationId || 'default']),
    group: JSON.stringify([url, userId, appId]), url, userId, appId, conversationId });
}
interface Active { token: symbol; owner: symbol; text: string; controller: AbortController }
interface Entry { scope: ChatScope; view: ChatView; active?: Active; charged: number }
const CAPACITY = 'This page’s conversation storage is full. Save drafts in other chats, then clear their local conversations.';
const UNCERTAIN = 'Delivery is uncertain. Your draft is kept; sending again may duplicate a reply.';
export function createChatStore(fetcher: typeof fetch = (...args) => fetch(...args)) {
  const entries = new Map<string, Entry>(), listeners = new Set<() => void>(); let charged = 0, revision = 0;
  const cost = (scope: ChatScope, view: ChatView, active?: Active): number => 256 + utf8(scope.key)
    + utf8(view.draft) + utf8(view.uncertain) + messageBytes(view.messages)
    + (active ? utf8(active.text) + CHAT_LIMITS.replyBytes + 128 : 0);
  function write(scope: ChatScope, view: ChatView, active?: Active): boolean {
    const previous = entries.get(scope.key), size = cost(scope, view, active);
    if ((!previous && entries.size >= CHAT_LIMITS.scopes) || charged - (previous?.charged ?? 0) + size > CHAT_LIMITS.bytes) return false;
    charged -= previous?.charged ?? 0;
    if (!active && !view.draft && !view.uncertain && !view.messages.length) entries.delete(scope.key);
    else {
      const snapshot = Object.freeze({ ...view, version: revision + 1, messages: Object.freeze(view.messages.map(m => Object.freeze({ ...m }))), pending: !!active });
      entries.set(scope.key, { scope, view: snapshot, active, charged: size }); charged += size;
    }
    revision++;
    for (const fn of listeners) { try { fn(); } catch { /* one view cannot change state settlement */ } }
    return true;
  }
  const peek = (scope: ChatScope): ChatView => entries.get(scope.key)?.view ?? EMPTY;
  const current = (scope: ChatScope, token: symbol): Entry | undefined => {
    const e = entries.get(scope.key); return e?.active?.token === token ? e : undefined;
  };
  function edit(scope: ChatScope, draft: string): string | undefined {
    if (typeof draft !== 'string' || draft.length > CHAT_LIMITS.draftUnits) return 'Message limit reached. Your previous draft is kept.';
    const e = entries.get(scope.key); if (e?.active) return 'This conversation is still sending.';
    if (!write(scope, { ...peek(scope), draft })) return CAPACITY;
  }
  function clear(scope: ChatScope, key = scope.key, expectedVersion?: number): boolean {
    const e = entries.get(key); if (!e) return true;
    if (e.scope.group !== scope.group || e.active || (expectedVersion !== undefined && expectedVersion !== e.view.version)) return false;
    charged -= e.charged; entries.delete(key);
    revision++;
    for (const fn of listeners) { try { fn(); } catch { /* isolated view notification */ } } return true;
  }
  function resolve(scope: ChatScope, restore: boolean): string | undefined {
    const e = entries.get(scope.key); if (!e || !e.view.uncertain) return;
    if (e.active) return 'This conversation is still sending.';
    if (restore && e.view.draft && e.view.draft !== e.view.uncertain) return 'Save or clear the current draft before restoring the uncertain message.';
    const next = { ...e.view, draft: restore ? e.view.uncertain : e.view.draft, uncertain: '',
      note: 'Previous delivery is uncertain. A new send may duplicate a reply.' };
    if (!write(scope, next)) return CAPACITY;
  }
  function stop(scope: ChatScope, owner?: symbol): void {
    const e = entries.get(scope.key); if (!e?.active || (owner !== undefined && e.active.owner !== owner)) return;
    e.active.controller.abort(); write(scope, { ...e.view, note: 'Stop requested; waiting for delivery outcome.' }, e.active);
  }
  function send(scope: ChatScope, owner: symbol): { status: 'started'; settled: Promise<void> } | { status: 'refused'; message: string } {
    const before = peek(scope);
    if (before.pending) return { status: 'refused', message: 'This conversation is still sending.' };
    if (before.uncertain) return { status: 'refused', message: 'Restore or discard the uncertain copy before a new send.' };
    if (!before.draft.trim()) return { status: 'refused', message: 'Enter a message before sending.' };
    const payload = JSON.stringify({ userId: scope.userId, appId: scope.appId, message: before.draft,
      ...(scope.conversationId !== undefined ? { conversationId: scope.conversationId } : {}) });
    if (utf8(payload) > CHAT_LIMITS.requestBytes) return { status: 'refused', message: 'Message is too large to send. Save a copy before shortening it; your draft is kept and no request was sent.' };
    const active: Active = { token: Symbol(), owner, text: before.draft, controller: new AbortController() };
    if (!write(scope, { ...before, note: 'Sending…' }, active)) return { status: 'refused', message: CAPACITY };
    return { status: 'started', settled: run() };
    async function run(): Promise<void> {
      const deadline = performance.now() + CHAT_LIMITS.timeoutMs;
      const timer = setTimeout(() => active.controller.abort(), CHAT_LIMITS.timeoutMs);
      let reader: ReadableStreamDefaultReader<Uint8Array> | undefined, done = false, success = false, content = '';
      let feedback = UNCERTAIN, memory: ChatView['memory'] = 'unknown';
      const check = () => { if (active.controller.signal.aborted || performance.now() >= deadline) { active.controller.abort(); throw Error(); } };
      try {
        const response = await fetcher(`${scope.url}/chat`, { method: 'POST', redirect: 'error', signal: active.controller.signal,
          headers: { 'Content-Type': 'application/json' }, body: payload });
        reader = response.body?.getReader(); check();
        if (response.redirected) throw Error();
        if (!response.ok) {
          feedback = response.status === 409 ? 'Conversation busy. ' + UNCERTAIN
            : response.status === 503 || response.status === 429 ? 'Chat unavailable. ' + UNCERTAIN : 'Request refused. ' + UNCERTAIN;
          throw Error();
        }
        const type = response.headers.get('content-type') ?? '', length = response.headers.get('content-length');
        if (type.length > 256 || !/^application\/(?:json|[a-z0-9!#$&^_.+-]+\+json)(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8)\s*)?$/i.test(type)
          || (length !== null && (!/^\d{1,16}$/.test(length) || Number(length) > CHAT_LIMITS.responseBytes)) || !reader) throw Error();
        const buffer = new Uint8Array(CHAT_LIMITS.responseBytes); let total = 0, reads = 0;
        while (true) {
          if (++reads > CHAT_LIMITS.reads) throw Error(); const part = await reader.read(); check();
          if (part.done) { done = true; break; }
          if ((!ArrayBuffer.isView(part.value) || part.value.BYTES_PER_ELEMENT !== 1) || part.value.byteLength > buffer.byteLength - total) throw Error();
          buffer.set(part.value, total); total += part.value.byteLength;
        }
        const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, total)));
        if (!object(value) || !Object.prototype.hasOwnProperty.call(value, 'content') || typeof value.content !== 'string' || utf8(value.content) > CHAT_LIMITS.replyBytes
          || (Object.prototype.hasOwnProperty.call(value, 'model') && !label(value.model, 256))
          || (Object.prototype.hasOwnProperty.call(value, 'finishReason') && !label(value.finishReason, 64))) throw Error();
        content = value.content;
        if (response.headers.get('x-aviation-history-policy') === 'ephemeral; idle-seconds=1800') {
          const state = response.headers.get('x-aviation-history-state'); if (state === 'empty' || state === 'retained') memory = state;
        }
        check(); success = true;
      } catch { /* fixed feedback only; never inspect thrown values */ }
      finally {
        if (!done) { active.controller.abort(); try { await reader?.cancel(); } catch { /* cancellation settled */ } }
        try { reader?.releaseLock(); } catch { /* read/cancel already settled */ } clearTimeout(timer);
      }
      const e = current(scope, active.token); if (!e) return;
      let next: ChatView;
      if (success) {
        const messages: LocalMessage[] = [...e.view.messages, { role: 'user', content: active.text }, { role: 'assistant', content }];
        let trimmed = e.view.trimmed;
        while (messages.length > CHAT_LIMITS.turns || messageBytes(messages) > CHAT_LIMITS.historyBytes) { messages.shift(); trimmed = true; }
        next = { ...e.view, draft: '', uncertain: '', messages, pending: false, note: '', memory, trimmed };
      } else next = { ...e.view, uncertain: active.text, pending: false, note: feedback };
      // Worst-case settlement was reserved before the first fetch.
      if (!write(scope, next)) throw Error('Chat settlement reservation failed');
    }
  }
  return { peek, edit, clear, resolve, stop, send,
    revision: () => revision,
    availability(scope: ChatScope): string | undefined {
      if (entries.has(scope.key)) return;
      if (entries.size >= CHAT_LIMITS.scopes || charged + cost(scope, EMPTY) + 1 > CHAT_LIMITS.bytes) return CAPACITY;
    },
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    saved(scope: ChatScope) { return [...entries.values()].filter(e => e.scope.group === scope.group).map(e => Object.freeze({
      key: e.scope.key, version: e.view.version, conversationId: e.scope.conversationId || 'default', draft: e.view.draft, uncertain: e.view.uncertain, pending: !!e.active })); },
  };
}
export const chatStore = createChatStore();
