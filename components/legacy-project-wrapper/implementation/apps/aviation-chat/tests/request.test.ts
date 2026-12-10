import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { createServer, request, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createE2ERunId, signE2EHeaders } from '@aviation/shared-sdk/e2e';

const f = vi.hoisted(() => ({ app: undefined as any, context: vi.fn(), history: vi.fn(), append: vi.fn(),
  begin: vi.fn(), cancel: vi.fn(), client: vi.fn(), send: vi.fn(), secret: vi.fn(), bootListen: vi.fn() }));
vi.mock('express', async importOriginal => {
  const real = await importOriginal<typeof import('express')>();
  const factory = Object.assign(() => {
    const app = real.default(); f.app = app;
    // Capture registration; importing the actual module never starts its service.
    app.listen = f.bootListen as any;
    return app;
  }, real.default);
  return { ...real, default: factory };
});
vi.mock('@aviation/keystore', () => ({ createSecretLoader: f.secret }));
vi.mock('@aviation/shared-sdk', () => ({ createOpenClawClient: f.client,
  createHealthReport: () => ({ status: 'ok' }) }));
vi.mock('@aviation/ai-explainer', () => ({ createExplanationRuntime: () => ({
  middleware: (_req: unknown, _res: unknown, next: () => void) => next(), close: vi.fn(),
}) }));
vi.mock('../src/context', () => ({ loadAppContext: f.context }));
vi.mock('../src/memory', () => ({ beginHistory: f.begin, HISTORY_LIMITS: { replyBytes: 65536 } }));
let server: Server | undefined, port: number;
const valid = () => ({ userId: 'fixture-user', appId: 'fixture-app', message: 'Fixture question' });
async function start(options: { run?: string; secret?: string; configured?: boolean } = {}) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('AVIATION_E2E_RUN_ID', options.run ?? '');
  vi.stubEnv('AVIATION_E2E_SECRET', options.secret ?? '');
  for (const key of ['OPENCLAW_API_KEY', 'OPENCLAW_GATEWAY_TOKEN', 'OPENCLAW_GATEWAY_PASSWORD']) vi.stubEnv(key, '');
  if (options.configured !== false) vi.stubEnv('OPENCLAW_API_KEY', 'SYNTHETIC_FIXTURE_KEY');
  await import('../src/index.ts');
  server = createServer(f.app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  port = (server.address() as { port: number }).port;
}
beforeEach(() => {
  vi.clearAllMocks();
  f.context.mockReturnValue('Fixture context'); f.history.mockReturnValue([]);
  f.begin.mockImplementation((userId, appId, message, conversationId) => ({ status: 'ready', operation: {
    history: f.history(userId, appId, conversationId), cancel: f.cancel,
    commit: (content: string) => { f.append(userId, appId, 'user', message, conversationId); f.append(userId, appId, 'assistant', content, conversationId); },
  } }));
  f.append.mockImplementation(() => {}); f.secret.mockReturnValue({ get: () => undefined });
  f.send.mockResolvedValue({ content: 'Fixture reply', model: 'fixture', finishReason: 'stop' });
  f.client.mockReturnValue({ sendMessage: f.send }); f.bootListen.mockReturnValue({ once: vi.fn() });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); server = undefined; }
  vi.unstubAllEnvs(); vi.restoreAllMocks();
});
function post(body: unknown, headers: Record<string, string> = {}, raw = false) {
  const payload = raw ? String(body) : JSON.stringify(body);
  return new Promise<{ status: number; type: string; text: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path: '/chat', method: 'POST', agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode!, type: String(res.headers['content-type']), text, headers: res.headers })); res.on('error', reject);
    });
    req.setTimeout(2000, () => req.destroy(new Error('Fixture request deadline'))); req.on('error', reject); req.end(payload);
  });
}
function noEffects() {
  for (const fn of [f.context, f.begin, f.history, f.client, f.send, f.append]) expect(fn).not.toHaveBeenCalled();
}
it('641 preceding: truthy non-string identity is refused before dependencies', async () => {
  await start(); const r = await post({ ...valid(), userId: 17 }); expect(r.status).toBe(400); noEffects();
});
it('641 preceding: a null root is an input error, not a caught server exception', async () => {
  await start(); const r = await post(null); expect(r.status).toBe(400); expect(r.type).toMatch(/json/); noEffects();
});
it('641 preceding: gateway exception detail never enters the response or diagnostic', async () => {
  await start(); f.send.mockRejectedValueOnce(new Error('SYNTHETIC_PRIVATE_PROVIDER_DETAIL'));
  const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
  expect(console.error).toHaveBeenCalledWith('Aviation chat request failed'); expect(f.send).toHaveBeenCalledTimes(1); expect(f.append).not.toHaveBeenCalled();
});
it('641 preceding: malformed JSON has fixed JSON diagnostics', async () => {
  await start(); const r = await post('{"message":"SYNTHETIC_PRIVATE_BODY_DETAIL"', {}, true);
  expect(r.status).toBe(400); expect(r.type).toMatch(/json/); expect(JSON.parse(r.text)).toEqual({ error: 'Invalid JSON body' }); noEffects();
});
for (const field of ['userId', 'appId']) for (const value of [true, {}, [], '', '   ', 'x'.repeat(257), 'bad\nidentity']) {
  it(`rejects invalid ${field}: ${JSON.stringify(value).slice(0, 32)}`, async () => {
    await start(); const r = await post({ ...valid(), [field]: value }); expect(r.status).toBe(400); expect(r.type).toMatch(/json/); noEffects();
  });
}
for (const value of [null, 1, true, {}, [], 'x'.repeat(257), '\u007f']) it(`rejects explicit invalid conversationId: ${JSON.stringify(value).slice(0, 24)}`, async () => {
  await start(); expect((await post({ ...valid(), conversationId: value })).status).toBe(400); noEffects();
});
for (const value of [null, 1, [], '', ' \n ', 'x'.repeat(32769)]) it('rejects missing/invalid/beyond-limit message ' + String(typeof value) + ':' + String(value).length, async () => {
  await start(); expect((await post({ ...valid(), message: value })).status).toBe(400); noEffects();
});
it('preserves admitted identity bytes, empty/default conversation and multiline message', async () => {
  await start(); const body = { userId: ' u:雪 " ', appId: ' app:雪 ', message: 'Line one\nLine two', conversationId: '', ignored: 'not forwarded' };
  const r = await post(body); expect(r.status).toBe(200);
  expect(f.context).toHaveBeenCalledWith(body.appId); expect(f.history).toHaveBeenCalledWith(body.userId, body.appId, '');
  expect(f.send).toHaveBeenCalledWith({ message: body.message, userId: body.userId, appId: body.appId,
    conversationId: '', appContextPrefix: 'Fixture context', history: undefined });
  expect(f.append.mock.calls).toEqual([[body.userId, body.appId, 'user', body.message, ''], [body.userId, body.appId, 'assistant', 'Fixture reply', '']]);
});
it('accepts inclusive field bounds and preserves an omitted conversation', async () => {
  await start(); const body = { userId: 'u'.repeat(256), appId: 'a'.repeat(256), message: 'm'.repeat(32768) };
  expect((await post(body)).status).toBe(200); expect(f.history).toHaveBeenCalledWith(body.userId, body.appId, undefined);
});
it('oversized decoded JSON gets fixed413 without dependencies', async () => {
  await start(); const r = await post({ ...valid(), ignored: 'SYNTHETIC_PRIVATE_'.repeat(7000) });
  expect(r.status).toBe(413); expect(JSON.parse(r.text)).toEqual({ error: 'JSON body too large' }); noEffects();
});
it('unsupported charset gets fixed415 without dependencies', async () => {
  await start(); const r = await post(valid(), { 'content-type': 'application/json; charset=iso-8859-1' });
  expect(r.status).toBe(415); expect(JSON.parse(r.text)).toEqual({ error: 'Unsupported JSON encoding' }); noEffects();
});
it('unconfigured gateway remains503 after valid admission with no application effects', async () => {
  await start({ configured: false }); expect((await post(valid())).status).toBe(503); noEffects();
});
it('thrown values are never coerced and dependencies are never retried', async () => {
  await start(); const stringify = vi.fn(() => { throw Error('SYNTHETIC_PRIVATE_COERCION'); });
  f.send.mockRejectedValueOnce({ toString: stringify }); const r = await post(valid());
  expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
  expect(stringify).not.toHaveBeenCalled(); expect(f.send).toHaveBeenCalledTimes(1); expect(f.append).not.toHaveBeenCalled();
});
it('context failure has fixed errors before gateway and append', async () => {
  await start(); f.context.mockImplementationOnce(() => { throw Error('SYNTHETIC_PRIVATE_CONTEXT_PATH'); });
  const r = await post(valid()); expect(JSON.parse(r.text)).toEqual({ error: 'App context unavailable' });
  expect(console.error).toHaveBeenCalledWith('Aviation chat context unavailable');
  expect(f.client).not.toHaveBeenCalled(); expect(f.append).not.toHaveBeenCalled();
});
it('actual signed isolation gates remain mandatory and valid synthetic requests avoid dependencies', async () => {
  const run = createE2ERunId(), secret = 'SYNTHETIC_ONLY_'.repeat(3); await start({ run, secret });
  expect((await post(valid())).status).toBe(403);
  const headers = signE2EHeaders('aviation-chat', run, secret);
  const r = await post(valid(), headers); expect(r.status).toBe(200); expect(JSON.parse(r.text).test_run_id).toBe(run); noEffects();
  expect((await post({ ...valid(), conversationId: 3 }, headers)).status).toBe(400); noEffects();
  expect((await post(valid(), { ...headers, 'x-aviation-test-signature': '0'.repeat(64) })).status).toBe(403); noEffects();
});
for (const body of [[], {}]) it('rejects an array or object missing its own required fields: ' + JSON.stringify(body), async () => {
  await start(); const r = await post(body); expect(r.status).toBe(400); expect(JSON.parse(r.text)).toEqual({ error: 'Invalid chat request' }); noEffects();
});
it('rejects an explicitly whitespace-only conversation without silently choosing default', async () => {
  await start(); expect((await post({ ...valid(), conversationId: '  ' })).status).toBe(400); noEffects();
});
it('accepts the inclusive conversation bound without canonicalizing it', async () => {
  await start(); const conversationId = '雪'.repeat(256); expect((await post({ ...valid(), conversationId })).status).toBe(200);
  expect(f.history).toHaveBeenCalledWith(valid().userId, valid().appId, conversationId);
});
it('unsupported content encoding has fixed415 diagnostics', async () => {
  await start(); const r = await post(valid(), { 'content-encoding': 'unsupported-fixture-encoding' });
  expect(r.status).toBe(415); expect(JSON.parse(r.text)).toEqual({ error: 'Unsupported JSON encoding' }); noEffects();
});
it('an uncertain history append failure is sanitized without retrying or claiming rollback', async () => {
  await start(); f.append.mockImplementationOnce(() => { throw Error('SYNTHETIC_PRIVATE_HISTORY_FAILURE'); });
  const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
  expect(f.send).toHaveBeenCalledTimes(1); expect(f.append).toHaveBeenCalledTimes(1);
  expect(console.error).toHaveBeenCalledWith('Aviation chat request failed');
});

it('real context helper refusal reaches fixed HTTP failure without gateway effects', async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chat-context-http-')));
  try {
    const root = path.join(base, 'apps'); fs.mkdirSync(root);
    const outside = path.join(base, 'outside'); fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, 'CLAUDE.md'), 'OUTSIDE_SYNTHETIC');
    fs.symlinkSync(outside, path.join(root, 'fixture-app'));
    await start(); vi.stubEnv('APPS_ROOT', root);
    const actual = await vi.importActual<typeof import('../src/context')>('../src/context'); f.context.mockImplementation(actual.loadAppContext);
    const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'App context unavailable' });
    expect(console.error).toHaveBeenCalledWith('Aviation chat context unavailable');
    expect(f.history).not.toHaveBeenCalled(); expect(f.client).not.toHaveBeenCalled(); expect(f.append).not.toHaveBeenCalled();
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});
it('real context helper supplies admitted inert text to the controlled gateway', async () => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'chat-context-http-')));
  try {
    const root = path.join(base, 'apps'); const app = path.join(root, 'fixture-app'); fs.mkdirSync(app, { recursive: true });
    const text = 'Inert fixture context 雪\n'; fs.writeFileSync(path.join(app, 'CLAUDE.md'), text);
    await start(); vi.stubEnv('APPS_ROOT', root);
    const actual = await vi.importActual<typeof import('../src/context')>('../src/context'); f.context.mockImplementation(actual.loadAppContext);
    const r = await post(valid()); expect(r.status).toBe(200); expect(f.send).toHaveBeenCalledWith(expect.objectContaining({ appContextPrefix: text }));
  } finally { fs.rmSync(base, { recursive: true, force: true }); }
});

async function actualMemory(now?: () => number) {
  const actual = await vi.importActual<typeof import('../src/memory')>('../src/memory');
  const store = actual.createHistoryStore(now); f.begin.mockImplementation(store.beginHistory); return store;
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (value: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject };
}
it('643 HTTP: same-scope overlap returns409; independent scope can settle first', async () => {
  await start(); const memory = await actualMemory();
  const entered = deferred<void>(), reply = deferred<any>();
  f.send.mockImplementationOnce(() => { entered.resolve(); return reply.promise; });
  const first = post(valid()); await entered.promise;
  try {
    const busy = await post(valid()); expect(busy.status).toBe(409); expect(JSON.parse(busy.text)).toEqual({ error: 'Chat conversation busy' });
    expect(f.send).toHaveBeenCalledTimes(1);
    expect((await post({ ...valid(), conversationId: 'other' })).status).toBe(200);
    expect(memory.getHistory(valid().userId, valid().appId)).toEqual([]);
  } finally { reply.resolve({ content: 'First reply' }); }
  expect((await first).status).toBe(200);
  expect(memory.getHistory(valid().userId, valid().appId)).toEqual([
    { role: 'user', content: valid().message }, { role: 'assistant', content: 'First reply' }]);
  expect(f.send).toHaveBeenCalledTimes(2);
});
it('643 HTTP: uncertain active operation survives idle TTL and a gateway rejection releases it without replay', async () => {
  await start(); let time = 0; const memory = await actualMemory(() => time);
  memory.appendTurn(valid().userId, valid().appId, 'assistant', 'prior');
  const entered = deferred<void>(), reply = deferred<any>();
  f.send.mockImplementationOnce(() => { entered.resolve(); return reply.promise; });
  const first = post(valid()); await entered.promise; time = 1800001;
  try { expect((await post(valid())).status).toBe(409); expect(f.send).toHaveBeenCalledTimes(1); }
  finally { reply.reject(Error('SYNTHETIC_PRIVATE_FAILURE')); }
  expect((await first).status).toBe(500); expect(f.send).toHaveBeenCalledTimes(1);
  expect(memory.getHistory(valid().userId, valid().appId)).toEqual([{ role: 'assistant', content: 'prior' }]);
  expect((await post(valid())).status).toBe(200); expect(f.send).toHaveBeenCalledTimes(2);
});
for (const content of [null, 17, {}, '雪'.repeat(21846)]) it('643 HTTP: invalid reply content cannot partially publish a pair: ' + typeof content, async () => {
  await start(); const memory = await actualMemory(); memory.appendTurn(valid().userId, valid().appId, 'assistant', 'prior');
  f.send.mockResolvedValueOnce({ content }); const r = await post(valid());
  expect(r.status).toBe(502); expect(JSON.parse(r.text)).toEqual({ error: 'Invalid chat response' });
  expect(memory.getHistory(valid().userId, valid().appId)).toEqual([{ role: 'assistant', content: 'prior' }]);
  expect(f.send).toHaveBeenCalledTimes(1); expect((await post(valid())).status).toBe(200);
});
it('643 HTTP: inclusive UTF8 reply bound commits one intact pair', async () => {
  await start(); const memory = await actualMemory(); const content = '雪'.repeat(21845) + 'x';
  f.send.mockResolvedValueOnce({ content }); expect((await post(valid())).status).toBe(200);
  expect(memory.getHistory(valid().userId, valid().appId).map(t => t.content)).toEqual([valid().message, content]);
});
it('643 HTTP: scope capacity gives fixed503 without constructing a gateway or evicting history', async () => {
  await start(); const memory = await actualMemory();
  for (let i = 0; i < 128; i++) memory.appendTurn('scope-' + i, 'chat', 'user', 'prior');
  const r = await post(valid()); expect(r.status).toBe(503); expect(JSON.parse(r.text)).toEqual({ error: 'Chat history capacity unavailable' });
  expect(f.client).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
  expect(memory.getHistory('scope-0', 'chat')[0].content).toBe('prior');
});
it('643 HTTP: memory policy and input state remain explicit across expiry', async () => {
  await start(); let time = 0; await actualMemory(() => time);
  const first = await post(valid()); expect(first.headers['x-aviation-history-policy']).toBe('ephemeral; idle-seconds=1800');
  expect(first.headers['x-aviation-history-state']).toBe('empty');
  expect(first.headers['access-control-expose-headers']).toBe('X-Aviation-History-Policy,X-Aviation-History-State');
  expect((await post(valid())).headers['x-aviation-history-state']).toBe('retained');
  time = 1800000; expect((await post(valid())).headers['x-aviation-history-state']).toBe('empty');
  expect(f.send.mock.calls[2][0].history).toBeUndefined();
});
it('643 HTTP: client mutation of a gateway history snapshot cannot poison retained turns', async () => {
  await start(); const memory = await actualMemory(); memory.appendTurn(valid().userId, valid().appId, 'assistant', 'prior');
  f.send.mockImplementationOnce(async ({ history }) => { history[0].content = 'injected'; history.push({ role: 'user', content: 'injected' }); return { content: 'reply' }; });
  expect((await post(valid())).status).toBe(200);
  expect(memory.getHistory(valid().userId, valid().appId).map(t => t.content)).toEqual(['prior', valid().message, 'reply']);
});

it('643 HTTP: disconnect keeps the uncertain scope reserved until its gateway settles', async () => {
  await start(); const memory = await actualMemory(); const entered = deferred<void>(), reply = deferred<any>();
  f.send.mockImplementationOnce(() => { entered.resolve(); return reply.promise; });
  const payload = JSON.stringify(valid());
  const req = request({ hostname: '127.0.0.1', port, path: '/chat', method: 'POST', agent: false,
    headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } });
  req.on('error', () => {}); req.end(payload); await entered.promise;
  const closed = new Promise<void>(resolve => req.once('close', () => resolve())); req.destroy(); await closed;
  try { expect((await post(valid())).status).toBe(409); expect(f.send).toHaveBeenCalledTimes(1); }
  finally { reply.resolve({ content: 'settled reply' }); }
  // Promise continuation precedes the next loopback admission; no elapsed-time guess.
  await reply.promise;
  expect((await post(valid())).status).toBe(200);
  expect(memory.getHistory(valid().userId, valid().appId).map(t => t.content)).toEqual([
    valid().message, 'settled reply', valid().message, 'Fixture reply']);
  expect(f.send).toHaveBeenCalledTimes(2);
});

async function withGateway(handler: (req: any, res: any) => void, action: () => Promise<void>, timeoutMs = 30000) {
  const gateway = createServer(handler); gateway.listen(0, '127.0.0.1'); await once(gateway, 'listening');
  try {
    const sdk = await vi.importActual<typeof import('@aviation/shared-sdk')>('@aviation/shared-sdk');
    const baseUrl = `http://127.0.0.1:${(gateway.address() as { port: number }).port}`;
    f.client.mockImplementation(config => sdk.createOpenClawClient({ ...config, baseUrl, timeoutMs }));
    await action();
  } finally { gateway.closeAllConnections(); await new Promise<void>(resolve => gateway.close(() => resolve())); }
}
const wireReply = () => ({ choices: [{ message: { content: 'Wire reply', role: 'assistant' }, finish_reason: 'stop' }], model: 'wire-fixture' });
it('644 HTTP: actual emitted SDK and memory compose through an owned native-fetch gateway', async () => {
  await start(); const memory = await actualMemory(); let calls = 0;
  await withGateway((req, res) => { calls++; expect(req.url).toBe('/v1/chat/completions');
    expect(req.headers.authorization).toBe('Bearer SYNTHETIC_FIXTURE_KEY');
    res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(wireReply()));
  }, async () => {
    const r = await post(valid()); expect(r.status).toBe(200); expect(JSON.parse(r.text)).toEqual({ content: 'Wire reply', model: 'wire-fixture', finishReason: 'stop' });
    expect(memory.getHistory(valid().userId, valid().appId).map(t => t.content)).toEqual([valid().message, 'Wire reply']);
  }); expect(calls).toBe(1);
});
for (const data of [{}, { ...wireReply(), model: { private: 'SYNTHETIC_PRIVATE_METADATA' } },
  { ...wireReply(), ignored: 'SYNTHETIC_PRIVATE_'.repeat(20000) }]) it('644 HTTP: actual SDK refuses malformed/oversized wire data without publishing history', async () => {
  await start(); const memory = await actualMemory(); memory.appendTurn(valid().userId, valid().appId, 'assistant', 'prior'); let calls = 0;
  await withGateway((_req, res) => { calls++; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)); }, async () => {
    const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
    expect(console.error).toHaveBeenCalledWith('Aviation chat request failed');
    expect(memory.getHistory(valid().userId, valid().appId)).toEqual([{ role: 'assistant', content: 'prior' }]);
  }); expect(calls).toBe(1);
});
it('644 HTTP: native fetch refuses redirect without following the credentialed target', async () => {
  await start(); const memory = await actualMemory(); let calls = 0, redirected = 0;
  await withGateway((req, res) => { calls++;
    if (req.url === '/redirect-target') { redirected++; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(wireReply())); }
    else { res.writeHead(302, { location: '/redirect-target' }); res.end('SYNTHETIC_PRIVATE_REDIRECT'); }
  }, async () => { expect((await post(valid())).status).toBe(500); expect(memory.getHistory(valid().userId, valid().appId)).toEqual([]); });
  expect(calls).toBe(1); expect(redirected).toBe(0);
});
it('644 HTTP: native upstream error body stays outside fixed caller/diagnostic responses', async () => {
  await start(); const memory = await actualMemory(); let calls = 0;
  await withGateway((_req, res) => { calls++; res.writeHead(503); res.end('SYNTHETIC_PRIVATE_PROVIDER_DETAIL'); }, async () => {
    const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
    expect(console.error).toHaveBeenCalledWith('Aviation chat request failed'); expect(memory.getHistory(valid().userId, valid().appId)).toEqual([]);
  }); expect(calls).toBe(1);
});
for (const stall of ['headers', 'body']) it('644 HTTP: native deadline cancellation settles an owned stalled ' + stall + ' transport without committing/replaying', async () => {
  await start(); const memory = await actualMemory(); memory.appendTurn(valid().userId, valid().appId, 'assistant', 'prior'); let calls = 0;
  const closed = deferred<void>();
  await withGateway((_req, res) => { calls++; res.once('close', () => closed.resolve());
    if (stall === 'body') { res.setHeader('content-type', 'application/json'); res.write('{'); }
  }, async () => {
    expect((await post(valid())).status).toBe(500); await closed.promise;
    expect(memory.getHistory(valid().userId, valid().appId)).toEqual([{ role: 'assistant', content: 'prior' }]);
  }, 50); expect(calls).toBe(1);
});
