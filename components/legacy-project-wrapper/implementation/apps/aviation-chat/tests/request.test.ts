import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { gzipSync } from 'node:zlib';
import { createServer, request, type Server } from 'node:http';
import { once } from 'node:events';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createE2ERunId, signE2EHeaders } from '@aviation/shared-sdk/e2e';

const f = vi.hoisted(() => ({ app: undefined as any, context: vi.fn(), history: vi.fn(), append: vi.fn(),
  configuration: vi.fn(), middleware: vi.fn(), client: vi.fn(), send: vi.fn(), bootListen: vi.fn() }));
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
vi.mock('../src/gateway-configuration', () => ({ gatewayConfiguration: f.configuration }));
vi.mock('@aviation/shared-sdk', () => ({ createOpenClawClient: f.client,
  createHealthReport: () => ({ status: 'ok' }) }));
vi.mock('@aviation/ai-explainer', () => ({ createExplanationRuntime: () => ({
  middleware: f.middleware, close: vi.fn(),
}) }));
vi.mock('../src/context', () => ({ loadAppContext: f.context }));
vi.mock('../src/memory', () => ({ getHistory: f.history, appendTurn: f.append }));
let server: Server | undefined, port: number;
const valid = () => ({ userId: 'fixture-user', appId: 'fixture-app', message: 'Fixture question' });
async function start(options: { run?: string; secret?: string; configured?: boolean } = {}) {
  vi.resetModules();
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('AVIATION_E2E_RUN_ID', options.run ?? '');
  vi.stubEnv('AVIATION_E2E_SECRET', options.secret ?? '');
  for (const key of ['OPENCLAW_API_KEY', 'OPENCLAW_GATEWAY_TOKEN', 'OPENCLAW_GATEWAY_PASSWORD']) vi.stubEnv(key, '');
  f.configuration.mockReturnValue({ baseUrl: 'https://fixture.invalid', apiKey: options.configured === false ? undefined : 'SYNTHETIC_FIXTURE_KEY' });
  await import('../src/index.ts');
  server = createServer(f.app); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  port = (server.address() as { port: number }).port;
}
beforeEach(() => {
  vi.clearAllMocks();
  f.context.mockReturnValue('Fixture context'); f.history.mockReturnValue([]);
  f.append.mockImplementation(() => {});
  f.middleware.mockImplementation((_req: unknown, _res: unknown, next: () => void) => next());
  f.send.mockResolvedValue({ content: 'Fixture reply', model: 'fixture', finishReason: 'stop' });
  f.client.mockReturnValue({ sendMessage: f.send }); f.bootListen.mockReturnValue({ once: vi.fn() });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(async () => {
  try { await closeEdge(); }
  finally {
    try {
      if (server) {
        const owned = server; server = undefined; owned.closeAllConnections();
        await new Promise<void>(resolve => owned.close(() => resolve()));
      }
    } finally { vi.unstubAllEnvs(); vi.restoreAllMocks(); }
  }
});
function post(body: unknown, headers: Record<string, string> = {}, raw = false) {
  const payload = raw ? (Buffer.isBuffer(body) ? body : String(body)) : JSON.stringify(body);
  return new Promise<{ status: number; type: string; text: string; headers: Record<string, unknown> }>((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path: '/chat', method: 'POST', agent: false,
      headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload), ...headers } }, res => {
      let text = ''; res.setEncoding('utf8'); res.on('data', chunk => { text += chunk; });
      res.on('end', () => resolve({ status: res.statusCode!, type: String(res.headers['content-type']), text, headers: res.headers })); res.on('error', reject);
    });
    req.setTimeout(2000, () => req.destroy(new Error('Fixture request deadline'))); req.on('error', reject); req.end(payload);
  });
}
function noEffects(allowConfiguration = false) {
  if (!allowConfiguration) expect(f.configuration).not.toHaveBeenCalled();
  for (const fn of [f.context, f.history, f.client, f.send, f.append]) expect(fn).not.toHaveBeenCalled();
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
  await start({ configured: false }); expect((await post(valid())).status).toBe(503); noEffects(true);
});
it('thrown values are never coerced and dependencies are never retried', async () => {
  await start(); const stringify = vi.fn(() => { throw Error('SYNTHETIC_PRIVATE_COERCION'); });
  f.send.mockRejectedValueOnce({ toString: stringify }); const r = await post(valid());
  expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'Chat request failed' });
  expect(stringify).not.toHaveBeenCalled(); expect(f.send).toHaveBeenCalledTimes(1); expect(f.append).not.toHaveBeenCalled();
});
it('context failure has fixed errors before gateway and append', async () => {
  await start(); f.context.mockImplementationOnce(() => { throw Error('SYNTHETIC_PRIVATE_CONTEXT_PATH'); });
  const r = await post(valid()); expect(r.status).toBe(500); expect(JSON.parse(r.text)).toEqual({ error: 'App context unavailable' });
  expect(console.error).toHaveBeenCalledWith('Aviation chat context unavailable');
  expect(f.history).not.toHaveBeenCalled(); expect(f.client).not.toHaveBeenCalled(); expect(f.append).not.toHaveBeenCalled();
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


it('consults current gateway configuration for each admitted normal request', async () => {
  await start();
  f.configuration.mockReturnValueOnce({ baseUrl: 'https://fixture.invalid', apiKey: 'synthetic-one' })
    .mockReturnValueOnce({ baseUrl: 'https://fixture.invalid', apiKey: 'synthetic-two' })
    .mockReturnValueOnce({ baseUrl: 'https://fixture.invalid', apiKey: undefined });
  expect((await post(valid())).status).toBe(200);
  expect((await post(valid())).status).toBe(200);
  expect((await post(valid())).status).toBe(503);
  expect(f.configuration).toHaveBeenCalledTimes(3);
  expect(f.client.mock.calls.map(call => call[0].apiKey)).toEqual(['synthetic-one', 'synthetic-two']);
  expect(f.send).toHaveBeenCalledTimes(2);
});
it('discovery publishes actual limits and fixed errors without application effects', async () => {
  await start();
  const response = await fetch(`http://127.0.0.1:${port}/api/chat/openapi.json`, { signal: AbortSignal.timeout(3000) });
  expect(response.status).toBe(200); const schema = await response.json();
  expect(schema.paths['/chat'].post.security).toEqual([]);
  expect(Object.keys(schema.paths['/chat'].post.responses).sort()).toEqual(['200', '400', '403', '413', '415', '500', '503']);
  expect(schema.components.schemas.ChatRequest.properties.userId['x-maxUtf16CodeUnits']).toBe(256);
  expect(schema.components.schemas.ChatRequest.properties.message['x-maxUtf16CodeUnits']).toBe(32768);
  const forbidden = new RegExp(schema.components.schemas.ChatRequest.properties.userId.not.pattern);
  for (const value of ['bad\n', 'bad\r', 'bad\u0000', 'bad\u007f']) expect(forbidden.test(value)).toBe(true);
  for (const value of [' fixture ', '🐈', 'punctuation:|']) expect(forbidden.test(value)).toBe(false);
  noEffects();
});
it('compressed decoded JSON still observes the 100KiB parser boundary', async () => {
  await start(); const bytes = gzipSync(Buffer.from(JSON.stringify({ ...valid(), ignored: 'x'.repeat(110000) })));
  expect(bytes.length).toBeLessThan(1000);
  const response = await post(bytes, { 'content-encoding': 'gzip' }, true);
  expect(response.status).toBe(413); expect(JSON.parse(response.text)).toEqual({ error: 'JSON body too large' }); noEffects();
});
it('uninspectable middleware errors cannot invoke getters or expose diagnostics', async () => {
  await start(); const getter = vi.fn(() => { throw Error('SYNTHETIC_PRIVATE_GETTER'); });
  f.middleware.mockImplementationOnce((_req: unknown, _res: unknown, next: (error?: unknown) => void) => next(Object.defineProperty({}, 'type', { get: getter })));
  const response = await post(valid()); expect(response.status).toBe(500);
  expect(JSON.parse(response.text)).toEqual({ error: 'Chat request failed' }); expect(getter).not.toHaveBeenCalled(); noEffects();
});
for (const field of ['userId', 'appId', 'conversationId']) it('bounds astral UTF16 units for ' + field, async () => {
  await start(); const response = await post({ ...valid(), [field]: '🐈'.repeat(129) });
  expect(response.status).toBe(400); noEffects();
});

let edgeServer: Server | undefined;
let edgeGateway: { close: () => unknown } | undefined;
async function closeEdge() {
  try { if (edgeGateway) await edgeGateway.close(); }
  finally {
    edgeGateway = undefined;
    if (edgeServer) {
      edgeServer.closeAllConnections();
      await new Promise<void>(resolve => edgeServer!.close(() => resolve())); edgeServer = undefined;
    }
  }
}
async function edge() {
  const { createGateway, contract } = await import('../../meta-app/gateway.mjs');
  const service = contract.services.find((item: { namespace: string }) => item.namespace === 'chat')!;
  expect(service.openapi).toEqual({ path: '/api/chat/openapi.json', http: '/api/v1/chat/api/chat/openapi.json',
    resource: 'aviation://v1/chat/openapi', describeTool: 'v1.chat.describe' });
  const gateway = createGateway({ services: [service], bindings: { chat: { origin: `http://127.0.0.1:${port}` } }, appHosts: false, timeoutMs: 3000 });
  edgeGateway = gateway;
  edgeServer = createServer((req, res) => { void gateway.handle(req, res).then((handled: boolean) => { if (!handled) { res.statusCode = 404; res.end(); } }); });
  edgeServer.listen(0, '127.0.0.1'); await once(edgeServer, 'listening');
  const base = `http://127.0.0.1:${(edgeServer.address() as { port: number }).port}`;
  let serial = 0, protocol: string | undefined, session: string | undefined;
  async function rpc(method: string, params: unknown = {}, notification = false): Promise<any> {
    const id = ++serial;
    const response = await fetch(base + '/mcp', { method: 'POST', signal: AbortSignal.timeout(5000),
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream',
        ...(protocol ? { 'MCP-Protocol-Version': protocol } : {}), ...(session ? { 'Mcp-Session-Id': session } : {}) },
      body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, params }) });
    session = response.headers.get('mcp-session-id') ?? session;
    if (notification) { expect([200, 202]).toContain(response.status); await response.arrayBuffer(); return; }
    expect(response.status).toBe(200);
    const text = await response.text();
    const frames = response.headers.get('content-type')?.includes('text/event-stream')
      ? text.split(/\r?\n\r?\n/).map(event => event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trimStart()).join('\n')).filter(Boolean).map(value => JSON.parse(value))
      : [JSON.parse(text)];
    const envelope = frames.find(value => value.id === id);
    expect(envelope?.id).toBe(id); expect(envelope.error).toBeUndefined(); return envelope.result;
  }
  const initialized = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'chat-boundary-fixture', version: '1.0' } });
  expect(typeof initialized.protocolVersion).toBe('string'); protocol = initialized.protocolVersion;
  await rpc('notifications/initialized', {}, true);
  async function http(body: string, headers: Record<string, string> = {}) {
    const response = await fetch(base + '/api/v1/chat/chat', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body, signal: AbortSignal.timeout(5000) });
    return { status: response.status, value: await response.json() };
  }
  async function mcp(body: string, headers: Record<string, string> = {}) {
    const result = await rpc('tools/call', { name: 'v1.chat.request', arguments: { method: 'POST', path: '/chat', headers: { 'content-type': 'application/json', ...headers }, body } });
    const response = result.structuredContent ?? JSON.parse(result.content[0].text);
    expect(Boolean(result.isError)).toBe(response.status >= 400);
    expect(response.bodyEncoding).toBe('utf8');
    return { status: response.status, value: JSON.parse(response.body) };
  }
  return { base, rpc, http, mcp };
}

it('actual Chat discovery and valid replies agree through direct HTTP, gateway and MCP', async () => {
  await start(); const e = await edge();
  const catalog = await (await fetch(e.base + '/api/v1/services', { signal: AbortSignal.timeout(5000) })).json();
  expect(catalog.services.map((service: { namespace: string }) => service.namespace)).toEqual(['chat']);
  const directSchema = await (await fetch(`http://127.0.0.1:${port}/api/chat/openapi.json`, { signal: AbortSignal.timeout(5000) })).json();
  const viaHttp = await (await fetch(e.base + catalog.services[0].openapi.http, { signal: AbortSignal.timeout(5000) })).json();
  expect(viaHttp).toEqual(directSchema);
  const tools = await e.rpc('tools/list');
  expect(tools.tools.map((tool: { name: string }) => tool.name).sort()).toEqual(['v1.chat.describe', 'v1.chat.request']);
  const resources = await e.rpc('resources/list');
  expect(resources.resources.some((resource: { uri: string }) => resource.uri === 'aviation://v1/chat/openapi')).toBe(true);
  const resource = await e.rpc('resources/read', { uri: 'aviation://v1/chat/openapi' });
  expect(JSON.parse(resource.contents[0].text)).toEqual(directSchema);
  const described = await e.rpc('tools/call', { name: 'v1.chat.describe', arguments: {} });
  expect(described.isError).not.toBe(true); expect(JSON.parse(described.content[0].text)).toEqual(directSchema); noEffects();
  const direct = await post(valid()); const expected = { content: 'Fixture reply', model: 'fixture', finishReason: 'stop' };
  expect(direct.status).toBe(200); expect(JSON.parse(direct.text)).toEqual(expected);
  expect(await e.http(JSON.stringify(valid()))).toEqual({ status: 200, value: expected });
  expect(await e.mcp(JSON.stringify(valid()))).toEqual({ status: 200, value: expected });
  expect(f.configuration).toHaveBeenCalledTimes(3); expect(f.send).toHaveBeenCalledTimes(3);
}, 15000);

it('actual HTTP and MCP preserve request/parser and dependency failures without diagnostic values', async () => {
  await start(); const e = await edge();
  const cases = [
    { body: JSON.stringify({ ...valid(), userId: 17 }), status: 400, error: 'Invalid chat request' },
    { body: '{"message":"SYNTHETIC_PRIVATE_BODY"', status: 400, error: 'Invalid JSON body' },
    { body: JSON.stringify({ ...valid(), ignored: 'x'.repeat(110000) }), status: 413, error: 'JSON body too large' },
    { body: JSON.stringify(valid()), status: 415, error: 'Unsupported JSON encoding', headers: { 'content-encoding': 'unsupported-fixture-encoding' } },
  ];
  for (const entry of cases) {
    const direct = await post(entry.body, entry.headers ?? {}, true);
    const expected = { status: entry.status, value: { error: entry.error } };
    expect({ status: direct.status, value: JSON.parse(direct.text) }).toEqual(expected);
    expect(await e.http(entry.body, entry.headers ?? {})).toEqual(expected);
    expect(await e.mcp(entry.body, entry.headers ?? {})).toEqual(expected); noEffects();
  }
  f.send.mockRejectedValue(new Error('SYNTHETIC_PRIVATE_PROVIDER_DETAIL'));
  const direct = await post(valid()); const expected = { status: 500, value: { error: 'Chat request failed' } };
  expect({ status: direct.status, value: JSON.parse(direct.text) }).toEqual(expected);
  expect(await e.http(JSON.stringify(valid()))).toEqual(expected);
  expect(await e.mcp(JSON.stringify(valid()))).toEqual(expected);
  expect(f.send).toHaveBeenCalledTimes(3); expect(f.append).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledTimes(3);
  for (const args of vi.mocked(console.error).mock.calls) expect(args).toEqual(['Aviation chat request failed']);
}, 15000);

it('actual gateway and MCP retain signed isolation access failures and synthetic admission', async () => {
  const run = createE2ERunId(), secret = 'SYNTHETIC_COMPOSED_'.repeat(3); await start({ run, secret }); const e = await edge();
  const expected = { status: 403, value: { error: 'E2E credential rejected' } };
  const direct = await post(valid()); expect({ status: direct.status, value: JSON.parse(direct.text) }).toEqual(expected);
  expect(await e.http(JSON.stringify(valid()))).toEqual(expected);
  expect(await e.mcp(JSON.stringify(valid()))).toEqual(expected); noEffects();
  const headers = signE2EHeaders('aviation-chat', run, secret);
  const first = await post(valid(), headers); expect(first.status).toBe(200);
  for (const response of [await e.http(JSON.stringify(valid()), headers), await e.mcp(JSON.stringify(valid()), headers)]) {
    expect(response.status).toBe(200); expect(response.value).toMatchObject({ content: 'Synthetic Aviation chat response for fixture-app', model: 'e2e-mock', test_run_id: run });
  }
  noEffects();
}, 15000);

it('642 actual helper forwards only admitted inert context before a synthetic reply',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'chat-642-http-')),root=path.join(base,'apps');
 try{
  fs.mkdirSync(path.join(root,'fixture-app'),{recursive:true});const text='SYNTHETIC_INERT_CONTEXT\nthrow new Error("NEVER_EXECUTE_CONTEXT");';
  fs.writeFileSync(path.join(root,'fixture-app','CLAUDE.md'),text);vi.stubEnv('APPS_ROOT',root);await start();
  const actual=await vi.importActual<typeof import('../src/context')>('../src/context');f.context.mockImplementation(actual.loadAppContext);
  const response=await post(valid());expect(response.status).toBe(200);expect(f.send).toHaveBeenCalledTimes(1);
  expect(f.send.mock.calls[0][0].appContextPrefix).toBe(text);
 }finally{fs.rmSync(base,{recursive:true,force:true});}
});
it('642 actual unsafe context refuses before history and gateway over direct HTTP and MCP',async()=>{
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'chat-642-http-')),root=path.join(base,'apps');
 try{
  fs.mkdirSync(path.join(root,'fixture-app'),{recursive:true});const outside=path.join(base,'outside');fs.writeFileSync(outside,'SYNTHETIC_PRIVATE_OUTSIDE');
  fs.symlinkSync(outside,path.join(root,'fixture-app','CLAUDE.md'));vi.stubEnv('APPS_ROOT',root);await start();
  const actual=await vi.importActual<typeof import('../src/context')>('../src/context');f.context.mockImplementation(actual.loadAppContext);
  const e=await edge();const direct=await post(valid()),expected={error:'App context unavailable'};
  expect(direct.status).toBe(500);expect(JSON.parse(direct.text)).toEqual(expected);
  expect(await e.http(JSON.stringify(valid()))).toEqual({status:500,value:expected});
  expect(await e.mcp(JSON.stringify(valid()))).toEqual({status:500,value:expected});
  expect(f.history).not.toHaveBeenCalled();expect(f.client).not.toHaveBeenCalled();expect(f.append).not.toHaveBeenCalled();
  expect(console.error).toHaveBeenCalledTimes(3);expect(console.error).toHaveBeenCalledWith('Aviation chat context unavailable');
 }finally{fs.rmSync(base,{recursive:true,force:true});}
},15000);
