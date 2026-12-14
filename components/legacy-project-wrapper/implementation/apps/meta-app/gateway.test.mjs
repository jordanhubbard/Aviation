import { assertGatewayCatalog, assertGatewayTools } from '../../deploy/gateway-qualification.mjs';
import test from 'node:test';
import WebSocket from 'ws';
import { gzipSync, gunzipSync } from 'node:zlib';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { createHash } from 'node:crypto';
import { connect } from 'node:net';
import { once } from 'node:events';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createGateway, contract, sendJson } from './gateway.mjs';
async function listen(t, handler) {
  const server = createServer(handler); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}
const domainPaths = {
  '/api/chat/openapi.json': '/chat',
  '/api/openapi.json': '/api/aircraft/{identifier}',
  '/openapi.json': '/api/navigation/{airport}',
  '/api/registration/openapi.json': '/api/registration/{registration}/position',
};
const domainNamespaces = ['planning', 'avionics', 'tracking', 'chat', 'analysis'];
async function fixture(t, options = {}) {
  const calls = [];
  const origin = await listen(t, async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks); calls.push({ url: req.url, method: req.method, headers: req.headers, body });
    if (Object.hasOwn(domainPaths, req.url)) {
      if (options.schemaMode === 'unavailable') { sendJson(res, 503, { error: 'provider unavailable' }); return; }
      if (options.schemaMode === 'html') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>not a schema</html>'); return; }
      const path = domainPaths[req.url];
      const name = path.match(/\{([^}]+)\}/)?.[1];
      const schema = { openapi: '3.1.0', info: { title: path, version: '1' },
        paths: { [path]: { get: { parameters: name ? [{ name, in: 'path', required: true, schema: { type: 'string' } }] : [] } } } };
      const schemaText = options.schemaText ?? JSON.stringify(schema);
      const compressed = options.schemaMode === 'gzip';
      res.writeHead(200, { 'content-type': 'application/json', ...(compressed ? { 'content-encoding': 'gzip' } : {}) });
      res.end(compressed ? gzipSync(schemaText) : schemaText); return;
    }
    if (req.url === '/api/auth-html') { res.writeHead(401, { 'content-type': 'text/html' }); res.end('<html>Authentication required</html>'); return; }
    if (req.url === '/api/login-redirect') { res.writeHead(302, { 'content-type': 'text/html', location: '/login' }); res.end('<html>Sign in</html>'); return; }
    if (req.url === '/api/spa-miss') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>launcher</html>'); return; }
    if (req.url === '/slow') { setTimeout(() => res.end('late'), 150).unref(); return; }
    if (req.url === '/compressed') { res.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip' }); res.end(gzipSync(JSON.stringify({ value: 42 }))); return; }
    if (req.url === '/legacy-text') { res.writeHead(200, { 'content-type': 'text/plain; charset=iso-8859-1' }); res.end(Buffer.from([0xe9])); return; }
    if (req.url === '/binary') { res.writeHead(200, { 'content-type': 'application/octet-stream' }); res.end(body.length ? body : Buffer.from([0, 255, 17])); return; }
    if (req.url === '/redirect') { res.writeHead(302, { location: '/api/items?x=1' }); res.end(); return; }
    if (req.url === '/cookie') { res.writeHead(200, { 'set-cookie': ['session=private; Domain=upstream.invalid; Path=/; Secure; HttpOnly'] }); res.end(); return; }
    if (req.url === '/stream') { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: first\n\n'); setTimeout(() => res.end('data: last\n\n'), 30); return; }
    if (req.url === '/protected' && req.headers.authorization !== 'Bearer child') { sendJson(res, 401, { error: 'unauthorized' }); return; }
    if (req.url === '/large') { res.writeHead(200); res.end(Buffer.alloc(4 * 1024 * 1024 + 1)); return; }
    if (req.url === '/new/v2/items') { sendJson(res, 200, { renamed: req.method === 'POST' ? JSON.parse(body).newField : 42 }); return; }
    if (req.url.startsWith('/api/aircraft-library/')) res.setHeader('cache-control', 'private, no-store');
    sendJson(res, 200, { path: req.url, method: req.method, body: body.toString(), auth: req.headers.authorization || null, cookie: req.headers.cookie || null });
  });
  const gateway = createGateway({ bindings: { planning: { origin }, weather: { origin }, avionics: { origin }, tracking: { origin }, chat: { origin }, analysis: { origin } }, ...options });
  t.after(() => gateway.close());
  const edge = await listen(t, async (req, res) => {
    if (!(await gateway.handle(req, res))) sendJson(res, 404, { error: { code: 'unknown_api_route' } });
  });
  return { origin, edge, calls, gateway };
}
test('HTTP discovery owns versioned namespaces and structured API misses', async t => {
  const { edge } = await fixture(t);
  assert.deepEqual(await (await fetch(edge + '/api/v1/services')).json(), contract);
  const api = await (await fetch(edge + '/api/v1/openapi.json')).json();
  assert.deepEqual(api.components.schemas.ServiceRequest, contract.requestSchema);
  assert.equal(Object.keys(api.paths).length, contract.services.length);
  assert.equal(contract.services.filter(service => service.nativeHost !== false).length, 12);
  for (const path of ['/api/v2/planning/api/plan', '/api/v1/missing/api/items']) {
    const response = await fetch(edge + path); assert.equal(response.status, 404); assert.match(response.headers.get('content-type'), /json/);
  }
});
test('HTTP retains verbs, query, JSON, binary, upstream status and streaming', async t => {
  const { edge, calls } = await fixture(t);
  const nativeHtml = await fetch(edge + '/api/v1/planning/api/spa-miss'); assert.equal(nativeHtml.status, 200); assert.match(await nativeHtml.text(), /launcher/);
  assert.equal((await fetch(edge + '/api/v1/planning/api/auth-html')).status, 401);
  const login = await fetch(edge + '/api/v1/planning/api/login-redirect', { redirect: 'manual' }); assert.equal(login.status, 302); assert.equal(login.headers.get('location'), '/api/v1/planning/login');
  const response = await fetch(edge + '/api/v1/planning/api/items?a=1&a=2', { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: 'Bearer child', 'x-forwarded-for': 'spoof' }, body: '{"x":1}' });
  assert.deepEqual(await response.json(), { path: '/api/items?a=1&a=2', method: 'PATCH', body: '{"x":1}', auth: 'Bearer child', cookie: null });
  assert.equal(calls.at(-1).headers['x-forwarded-for'], undefined);
  const bytes = Buffer.from([0, 255, 17]);
  const binary = await fetch(edge + '/api/v1/planning/binary', { method: 'POST', body: bytes });
  assert.deepEqual(Buffer.from(await binary.arrayBuffer()), bytes);
  assert.equal((await fetch(edge + '/api/v1/planning/protected')).status, 401);
  const stream = await fetch(edge + '/api/v1/planning/stream');
  const reader = stream.body.getReader(); const first = await reader.read();
  assert.match(Buffer.from(first.value).toString(), /first/); assert.doesNotMatch(Buffer.from(first.value).toString(), /last/);
  let tail = ''; for (;;) { const next = await reader.read(); if (next.done) break; tail += Buffer.from(next.value); } assert.match(tail, /last/);
});
test('gateway isolates cookies and rewrites redirects without following them', async t => {
  const { edge, calls } = await fixture(t);
  const cookie = (await fetch(edge + '/api/v1/planning/cookie')).headers.get('set-cookie');
  assert.match(cookie, /^aviation_planning_session=private/); assert.match(cookie, /Path=\/api\/v1\/planning/); assert.doesNotMatch(cookie, /Domain=/i); assert.match(cookie, /HttpOnly/);
  const response = await fetch(edge + '/api/v1/planning/echo', { headers: { cookie: 'meta=secret; aviation_weather_session=other; aviation_planning_session=private' } });
  assert.equal((await response.json()).cookie, 'session=private');
  const redirect = await fetch(edge + '/api/v1/planning/redirect', { redirect: 'manual' });
  assert.equal(redirect.status, 302); assert.equal(redirect.headers.get('location'), '/api/v1/planning/api/items?x=1'); assert.equal(calls.length, 3);
});
test('unsafe paths and destinations fail before any upstream request; timeouts bounded', async t => {
  const { edge, calls, gateway } = await fixture(t, { timeoutMs: 40 });
  for (const path of ['//evil.test', '/%2e%2e/secret', '/%252e%252e/secret', '/%5csecret', '/a/../secret']) {
    assert.equal((await gateway.invoke('planning', { path })).status, 400);
  }
  assert.equal(calls.length, 0);
  assert.throws(() => createGateway({ bindings: { planning: { origin: 'https://user:password@example.com' } } }));
  assert.throws(() => createGateway({ bindings: { missing: {} } }));
  assert.throws(() => createGateway({ bindings: { planning: { adapter: 'unknown' } } }));
  assert.equal((await fetch(edge + '/api/v1/planning/slow')).status, 504);
});
test('MCP rejects oversized responses independently of the short timeout fixture', async t => {
  const { gateway } = await fixture(t);
  const oversized = await gateway.invoke('planning', { path: '/large' }); assert.equal(oversized.status, 502); assert.match(oversized.body, /response_too_large/);
});
test('public v1 stays stable across relocated/versioned upstream and response adaptation', async t => {
  const oldOrigin = await listen(t, async (req, res) => {
    assert.equal(req.url, '/api/items');
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    sendJson(res, 200, { value: req.method === 'POST' ? JSON.parse(Buffer.concat(chunks)).value : 42 });
  });
  const oldGateway = createGateway({ bindings: { planning: { origin: oldOrigin } } }); t.after(() => oldGateway.close());
  const oldEdge = await listen(t, (req, res) => oldGateway.handle(req, res));
  const baselineGet = await (await fetch(oldEdge + '/api/v1/planning/api/items')).json();
  const baselinePost = await (await fetch(oldEdge + '/api/v1/planning/api/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 81 }) })).json();
  const { origin } = await fixture(t);
  assert.notEqual(origin, oldOrigin);
  const gateway = createGateway({ bindings: { planning: { origin, basePath: '/new', adapter: 'provider-v2' } }, adapters: {
    'provider-v2': { request: async request => {
      let body = request.body;
      if (request.method === 'POST') {
        if (body?.pipe) { const chunks = []; for await (const chunk of body) chunks.push(chunk); body = Buffer.concat(chunks); }
        body = JSON.stringify({ newField: JSON.parse(body).value });
      }
      return { ...request, body, path: request.path.replace('/api/', '/v2/') };
    }, response: bytes => JSON.stringify({ value: JSON.parse(bytes).renamed }) },
  } }); t.after(() => gateway.close());
  const edge = await listen(t, async (req, res) => gateway.handle(req, res));
  const response = await fetch(edge + '/api/v1/planning/api/items'); assert.deepEqual(await response.json(), baselineGet);
  const post = await fetch(edge + '/api/v1/planning/api/items', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ value: 81 }) }); assert.deepEqual(await post.json(), baselinePost);
  const client = new Client({ name: 'adapter-conformance', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'))); t.after(() => client.close());
  const tool = await client.callTool({ name: 'v1.planning.request', arguments: { path: '/api/items', method: 'POST', body: JSON.stringify({ value: 42 }), headers: { 'content-type': 'application/json' } } }); assert.equal(tool.structuredContent.status, 200); assert.deepEqual(JSON.parse(tool.structuredContent.body), { value: 42 });
});
test('real MCP client discovers matching schemas/resources and invokes same service without inheriting transport auth', async t => {
  const { edge, calls } = await fixture(t);
  const client = new Client({ name: 'gateway-conformance', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), { requestInit: { headers: { authorization: 'Bearer gateway-only', cookie: 'meta=private' } } }));
  t.after(() => client.close());
  const { tools } = await client.listTools(); assertGatewayTools(tools);
  const tool = tools.find(x => x.name === 'v1.planning.request'); assert.deepEqual(tool.inputSchema, contract.requestSchema);
  const resources = await client.listResources(); assert.deepEqual(resources.resources.map(resource => resource.uri).sort(),
    ['aviation://v1/services', 'aviation://v1/openapi', ...contract.services.flatMap(service =>
      service.openapi ? [service.openapi.resource] : [])].sort());
  const catalog = await client.readResource({ uri: 'aviation://v1/services' }); assert.deepEqual(JSON.parse(catalog.contents[0].text), contract);
  const result = await client.callTool({ name: tool.name, arguments: { path: '/protected' } });
  assert.equal(result.isError, true); assert.equal(result.structuredContent.status, 401); assert.equal(calls.at(-1).headers.authorization, undefined);
  const authorized = await client.callTool({ name: tool.name, arguments: { path: '/protected', headers: { authorization: 'Bearer child', cookie: 'session=explicit-child' } } });
  assert.equal(calls.at(-1).headers.cookie, 'session=explicit-child');
  assert.equal(authorized.isError, false); assert.equal(authorized.structuredContent.status, 200);
  const htmlError = await client.callTool({ name: tool.name, arguments: { path: '/api/auth-html' } });
  assert.equal(htmlError.isError, true); assert.equal(htmlError.structuredContent.status, 401); assert.match(htmlError.structuredContent.body, /Authentication required/);
  const htmlRedirect = await client.callTool({ name: tool.name, arguments: { path: '/api/login-redirect' } });
  assert.equal(htmlRedirect.structuredContent.status, 302); assert.equal(htmlRedirect.structuredContent.headers.location, '/api/v1/planning/login');
  const count = calls.length;
  try { const invalid = await client.callTool({ name: tool.name, arguments: { path: '/echo', method: 'INVALID' } }); assert.equal(invalid.isError, true); } catch (error) { assert.match(error.message, /valid|schema|method|enum/i); }
  assert.equal(calls.length, count);
  const binary = await client.callTool({ name: tool.name, arguments: { path: '/binary' } });
  assert.equal(binary.structuredContent.bodyEncoding, 'base64'); assert.deepEqual(Buffer.from(binary.structuredContent.body, 'base64'), Buffer.from([0, 255, 17]));
  const compressed = await client.callTool({ name: tool.name, arguments: { path: '/compressed', headers: { 'accept-encoding': 'gzip' } } });
  assert.equal(compressed.structuredContent.bodyEncoding, 'base64'); assert.deepEqual(JSON.parse(gunzipSync(Buffer.from(compressed.structuredContent.body, 'base64'))), { value: 42 });
  const legacyText = await client.callTool({ name: tool.name, arguments: { path: '/legacy-text' } });
  assert.equal(legacyText.structuredContent.bodyEncoding, 'base64'); assert.deepEqual(Buffer.from(legacyText.structuredContent.body, 'base64'), Buffer.from([0xe9]));
  assert.equal((await fetch(edge + '/mcp', { method: 'POST', headers: { origin: 'https://attacker.invalid' }, body: '{}' })).status, 403);
});


test('real Meta App handler keeps HTML separate from unknown APIs', async t => {
  const dist = await mkdtemp(join(tmpdir(), 'aviation-meta-html-'));
  await writeFile(join(dist, 'index.html'), '<!doctype html><div id="root"></div>');
  t.after(() => rm(dist, { recursive: true, force: true }));
  process.env.META_APP_DIST = dist;
  const { handler } = await import('./server.mjs');
  const edge = await listen(t, handler);
  for (const path of ['/api/v99/services', '/api/unknown', '/mcp/missing']) {
    const response = await fetch(edge + path); assert.equal(response.status, 404); assert.equal((await response.json()).error.code, 'unknown_api_route');
  }
  const response = await fetch(edge + '/'); assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /text\/html/);
  assert.match(await response.text(), /<div id="root">/);
});

test('client cancellation closes the upstream response stream', async t => {
  let closed;
  const upstreamClosed = new Promise(resolve => { closed = resolve; });
  const origin = await listen(t, (req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('data: ready\n\n');
    res.once('close', closed);
  });
  const gateway = createGateway({ bindings: { planning: { origin } }, timeoutMs: 2000 }); t.after(() => gateway.close());
  const edge = await listen(t, (req, res) => gateway.handle(req, res));
  const controller = new AbortController();
  const response = await fetch(edge + '/api/v1/planning/stream', { signal: controller.signal });
  await response.body.getReader().read(); controller.abort();
  let timer;
  try { await Promise.race([upstreamClosed, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Upstream stream was not cancelled')), 1000); })]); }
  finally { clearTimeout(timer); }
});


function requestAs(origin, host, path, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest(new URL(path, origin), { headers: { ...headers, host } }, async res => {
      const chunks = []; for await (const chunk of res) chunks.push(chunk);
      resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() });
    });
    req.on('error', reject); req.end();
  });
}

test('every app host uses its own binding while preserving native sessions, paths and redirects', async t => {
  const seen = [];
  const provider = await listen(t, (req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    res.writeHead(302, { location: '/login?next=/account', 'set-cookie': 'session=native; Path=/; HttpOnly; SameSite=Lax' });
    res.end('app login');
  });
  const bindings = Object.fromEntries(contract.services.map(service => [service.namespace, { origin: provider }]));
  const gateway = createGateway({ bindings, appHosts: true }); t.after(() => gateway.close());
  const edge = await listen(t, (req, res) => gateway.handle(req, res));
  for (const service of contract.services.filter(service => service.nativeHost !== false)) {
    const result = await requestAs(edge, new URL(service.direct).host, '/account?tab=profile', {
      cookie: 'session=existing; csrf=token', 'x-forwarded-for': '203.0.113.99, 192.0.2.5', 'x-forwarded-host': 'evil.test', 'x-forwarded-proto': 'http',
    });
    assert.equal(result.status, 302); assert.equal(result.body, 'app login');
    assert.equal(result.headers['x-aviation-namespace'], service.namespace);
    assert.equal(result.headers['x-aviation-gateway'], 'v1');
    assert.deepEqual(result.headers['set-cookie'], ['session=native; Path=/; HttpOnly; SameSite=Lax']);
    assert.equal(result.headers.location, '/login?next=/account');
    const last = seen.at(-1);
    assert.equal(last.url, '/account?tab=profile'); assert.equal(last.headers.cookie, 'session=existing; csrf=token');
    assert.equal(last.headers.host, new URL(service.direct).host);
    assert.equal(last.headers['x-forwarded-host'], new URL(service.direct).host);
    assert.equal(last.headers['x-forwarded-proto'], 'https');
    assert.equal(last.headers['x-forwarded-for'], '192.0.2.5');
  }
  const versioned = await fetch(edge + '/api/v1/planning/account', { redirect: 'manual', headers: { cookie: 'session=native; aviation_planning_session=scoped; aviation_weather_session=foreign' } });
  assert.equal(seen.at(-1).headers.cookie, 'session=scoped');
  assert.match(versioned.headers.get('set-cookie'), /^aviation_planning_session=/);
  assert.equal(versioned.headers.get('location'), '/api/v1/planning/login?next=/account');
  await fetch(edge + '/api/v1/planning?root=yes', { redirect: 'manual' });
  assert.equal(seen.at(-1).url, '/?root=yes');
  const beforeRetired = seen.length;
  assert.equal((await requestAs(edge, 'flightschool.jordanhubbard.net', '/mcp')).status, 410);
  assert.equal(seen.length, beforeRetired);
  assert.throws(() => createGateway({ appHosts: true }), /explicit private bindings/);
  assert.throws(() => createGateway({ appHosts: true, bindings: { ...bindings, planning: { origin: contract.services[0].direct } } }), /explicit private bindings/);
});

test('WebSocket uses shared bindings, preserves protocol and frames, and closes peers', { timeout: 5000 }, async t => {
  const connections = new Set();
  const calls = [];
  const provider = createServer((_req, res) => { res.writeHead(426); res.end(); });
  provider.on('upgrade', (req, peer, head) => {
    connections.add(peer); peer.on('close', () => connections.delete(peer)); peer.on('error', () => {});
    calls.push(req);
    const accept = createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    peer.write(`HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: telemetry\r\n\r\n`);
    peer.write(Buffer.from([0x81, 5, ...Buffer.from('ready')]));
    let buffered = head;
    const receive = chunk => {
      buffered = Buffer.concat([buffered, chunk]);
      if (buffered.length < 6 || buffered.length < 6 + (buffered[1] & 127)) return;
      const length = buffered[1] & 127;
      const payload = Buffer.from(buffered.subarray(6, 6 + length));
      for (let i = 0; i < payload.length; i++) payload[i] ^= buffered[2 + i % 4];
      peer.write(Buffer.from([0x81, payload.length, ...payload]));
      buffered = buffered.subarray(6 + length);
    };
    peer.on('data', receive);
    if (head.length) receive(Buffer.alloc(0));
  });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  t.after(() => { for (const peer of connections) peer.destroy(); provider.close(); });
  const httpProvider = await listen(t, (_req, res) => { res.end('http-only'); });
  const bindings = Object.fromEntries(contract.services.map(service => [service.namespace, { origin: httpProvider, websocketOrigin: `http://127.0.0.1:${provider.address().port}`, basePath: service.upstreamBasePath || '/provider-v2' }]));
  const gateway = createGateway({ bindings, appHosts: true });
  t.after(() => gateway.close());
  const server = createServer((req, res) => gateway.handle(req, res));
  server.on('upgrade', (req, socket, head) => gateway.upgrade(req, socket, head));
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  const client = new WebSocket(`ws://127.0.0.1:${server.address().port}/api/v1/avionics/ws?rate=10`, 'telemetry');
  const messages = [];
  client.addEventListener('message', event => messages.push(event.data));
  await once(client, 'open'); assert.equal(client.protocol, 'telemetry');
  client.send('control');
  while (messages.length < 2) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(messages, ['ready', 'control']);
  assert.equal(calls[0].url, '/provider-v2/ws?rate=10');
  assert.equal(await (await fetch(`http://127.0.0.1:${server.address().port}/api/v1/avionics/api/health`)).text(), 'http-only');
  // Send the handshake and first masked frame in one write to exercise upgrade head bytes.
  const raw = connect(server.address().port, '127.0.0.1'); t.after(() => raw.destroy());
  raw.on('error', () => {});
  await once(raw, 'connect');
  const payload = Buffer.from('first'); const mask = Buffer.from([1, 2, 3, 4]);
  const frame = Buffer.from([0x81, 0x80 | payload.length, ...mask, ...payload.map((byte, i) => byte ^ mask[i % 4])]);
  const handshake = Buffer.from('GET /ws/native?rate=20 HTTP/1.1\r\nHost: g1000-simulator.jordanhubbard.net\r\nOrigin: https://g1000-simulator.jordanhubbard.net\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Protocol: telemetry\r\nCookie: session=native\r\n\r\n');
  let received = Buffer.alloc(0);
  raw.on('data', chunk => { received = Buffer.concat([received, chunk]); });
  raw.write(Buffer.concat([handshake, frame]));
  while (!received.includes(Buffer.from('first'))) await new Promise(resolve => setTimeout(resolve, 10));
  assert.match(received.toString(), /^HTTP\/1.1 101/);
  assert.equal(calls[1].url, '/provider-v2/ws/native?rate=20');
  assert.equal(calls[1].headers.cookie, 'session=native');
  assert.equal(calls[1].headers.host, 'g1000-simulator.jordanhubbard.net');
  const closed = once(client, 'close'); await gateway.close(); await closed;
});

test('private Flight Tracker demo upgrades never reach configured origins', { timeout: 5000 }, async t => {
  const { origin, calls } = await fixture(t);
  const upgrades = [];
  const demo = createServer((_req, res) => { res.writeHead(426); res.end(); });
  demo.on('upgrade', (req, socket) => {
    upgrades.push(req.url);
    socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  });
  demo.listen(0, '127.0.0.1'); await once(demo, 'listening'); t.after(() => demo.close());
  const bindings = Object.fromEntries(contract.services.map(service => [service.namespace, { origin }]));
  // A stale configuration must not restore exposure during a rolling deployment.
  bindings.tracking.websocketOrigin = `http://127.0.0.1:${demo.address().port}`;
  const gateway = createGateway({ bindings, appHosts: true });
  t.after(() => gateway.close());
  const server = createServer((req, res) => gateway.handle(req, res));
  server.on('upgrade', (req, socket, head) => gateway.upgrade(req, socket, head));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => server.close());
  const edge = `http://127.0.0.1:${server.address().port}`;
  for (const [host, path] of [
    ['flight-tracker.jordanhubbard.net', '/ws'],
    ['meta-app.jordanhubbard.net', '/api/v1/tracking/ws'],
  ]) await t.test(host, async () => {
    const response = await new Promise((resolve, reject) => {
      const req = httpRequest(edge + path, { headers: { host, connection: 'Upgrade', upgrade: 'websocket' } }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject); req.end();
    });
    assert.equal(response.status, 404);
    assert.deepEqual(JSON.parse(response.body), { error: { code: 'websocket_unavailable' } });
  });
  assert.deepEqual(upgrades, []);
  assert.deepEqual(calls, []);
  assert.equal((await fetch(edge + '/api/v1/tracking/api/registration/openapi.json')).status, 200);
  assert.deepEqual(calls.map(call => call.url), ['/api/registration/openapi.json']);
});

test('WebSocket rejects unknown namespaces, unsafe paths, foreign origins and provider failures', { timeout: 5000 }, async t => {
  const { origin, calls } = await fixture(t);
  const gateway = createGateway({ bindings: { avionics: { origin } }, timeoutMs: 40 });
  t.after(() => gateway.close());
  const server = createServer(); server.on('upgrade', (req, socket, head) => gateway.upgrade(req, socket, head));
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  async function rejected(path, originHeader) {
    return new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port: server.address().port, path,
        headers: { connection: 'Upgrade', upgrade: 'websocket', ...(originHeader ? { origin: originHeader } : {}) } }, res => {
        res.resume(); resolve(res.statusCode);
      });
      req.on('error', reject); req.end();
    });
  }
  assert.equal(await rejected('/api/v1/unknown/ws'), 404);
  assert.equal(await rejected('/api/v1/avionics/%252e%252e/private'), 400);
  assert.equal(await rejected('/api/v1/avionics/ws', 'https://evil.test'), 403);
  assert.equal(calls.length, 0);
  assert.equal(await rejected('/api/v1/avionics/echo', 'https://meta-app.jordanhubbard.net'), 200);
  assert.equal(await rejected('/api/v1/avionics/slow'), 504);
});


test('MCP exposes domain OpenAPI as a resource and discoverable tool, including compressed schemas', async t => {
  for (const schemaMode of ['plain', 'gzip']) {
    await t.test(schemaMode, async t => {
      const { edge } = await fixture(t, { schemaMode });
      const client = new Client({ name: 'domain-discovery', version: '1.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
      t.after(() => client.close());
      for (const namespace of domainNamespaces) {
        const service = contract.services.find(value => value.namespace === namespace);
        const resource = await client.readResource({ uri: service.openapi.resource });
        const schema = JSON.parse(resource.contents[0].text);
        const operation = domainPaths[service.openapi.path];
        if (operation.includes('{')) assert.ok(schema.paths[operation].get.parameters[0].required);
        else assert.deepEqual(schema.paths[operation].get.parameters, []);
        const result = await client.callTool({ name: service.openapi.describeTool, arguments: {} });
        assert.deepEqual(JSON.parse(result.content[0].text), schema);
        const viaHttp = await (await fetch(edge + service.openapi.http)).json();
        assert.deepEqual(viaHttp, schema);
      }
    });
  }
});

test('MCP discovery preserves upstream OpenAPI numbers and formatting', async t => {
  const schemaText = '{"openapi":"3.1.0","paths":{},"components":{"schemas":{"Revision":{"type":"integer", "maximum":9223372036854775807,"minimum":-9223372036854775808},"Rate":{"type":"number","multipleOf":1.234567890123456789e-12}}}}\n';
  const service = contract.services.find(value => value.namespace === 'planning');
  for (const schemaMode of ['plain', 'gzip']) {
    await t.test(schemaMode, async t => {
      const { edge, origin } = await fixture(t, { schemaMode, schemaText });
      const client = new Client({ name: 'domain-precision', version: '1.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
      t.after(() => client.close());

      const direct = await fetch(origin + service.openapi.path);
      assert.equal(await direct.text(), schemaText);
      const proxied = await fetch(edge + service.openapi.http);
      assert.equal(await proxied.text(), schemaText);
      const request = await client.callTool({ name: service.mcpTool, arguments: { path: service.openapi.path } });
      assert.equal(request.structuredContent.status, 200);
      const { body, bodyEncoding } = request.structuredContent;
      assert.equal(bodyEncoding, schemaMode === 'gzip' ? 'base64' : 'utf8');
      assert.equal(schemaMode === 'gzip' ? gunzipSync(Buffer.from(body, 'base64')).toString('utf8') : body, schemaText);

      const resource = await client.readResource({ uri: service.openapi.resource });
      const describe = await client.callTool({ name: service.openapi.describeTool, arguments: {} });
      assert.equal(resource.contents[0].text, schemaText);
      assert.equal(describe.content[0].text, schemaText);
    });
  }
});

test('MCP discovery rejects malformed, incomplete and oversized schema text', async t => {
  const service = contract.services.find(value => value.namespace === 'planning');
  const cases = {
    malformed: { schemaText: '{"openapi":"3.1.0","paths":' },
    incomplete: { schemaText: '{"openapi":"3.1.0"}' },
    oversizedCompressed: {
      schemaMode: 'gzip',
      schemaText: '{"openapi":"3.1.0","paths":{},"description":"' + 'a'.repeat(4 * 1024 * 1024) + '"}',
    },
  };
  for (const [name, options] of Object.entries(cases)) {
    await t.test(name, async t => {
      const { edge } = await fixture(t, options);
      const client = new Client({ name: 'domain-precision-errors', version: '1.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
      t.after(() => client.close());
      await assert.rejects(client.readResource({ uri: service.openapi.resource }));
      const describe = await client.callTool({ name: service.openapi.describeTool, arguments: {} });
      assert.equal(describe.isError, true);
    });
  }
});

test('MCP domain discovery reports unavailable and invalid schemas as errors', async t => {
  for (const schemaMode of ['unavailable', 'html']) {
    await t.test(schemaMode, async t => {
      const { edge } = await fixture(t, { schemaMode });
      const client = new Client({ name: 'domain-discovery-error', version: '1.0' });
      await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
      t.after(() => client.close());
      for (const namespace of domainNamespaces) {
        const service = contract.services.find(value => value.namespace === namespace);
        await assert.rejects(client.readResource({ uri: service.openapi.resource }));
        const result = await client.callTool({ name: service.openapi.describeTool, arguments: {} });
        assert.equal(result.isError, true);
      }
    });
  }
});


test('deployment discovery admits current additive tools and rejects stale catalogs, missing tools and schema drift', async t => {
  const { edge } = await fixture(t);
  const client = new Client({ name: 'deployment-contract', version: '1.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  const catalog = await (await fetch(edge + '/api/v1/services')).json();
  assertGatewayCatalog(catalog);
  assertGatewayTools(tools);
  assert.throws(() => assertGatewayCatalog({ ...catalog, version: '0.0.0' }));
  assert.throws(() => assertGatewayTools(tools.filter(tool => tool.name !== 'v1.planning.describe')));
  assert.throws(() => assertGatewayTools(tools.filter(tool => tool.name !== 'v1.avionics.describe')));
  assert.throws(() => assertGatewayTools(tools.filter(tool => tool.name !== 'v1.tracking.describe')));
  assert.throws(() => assertGatewayTools(tools.filter(tool => tool.name !== 'v1.chat.describe')));
  assert.throws(() => assertGatewayTools(tools.filter(tool => tool.name !== 'v1.planning.describe')));
  const drifted = structuredClone(tools);
  drifted.find(tool => tool.name === 'v1.planning.request').inputSchema = { type: 'object' };
  assert.throws(() => assertGatewayTools(drifted));
  const missingMetadata = structuredClone(catalog);
  delete missingMetadata.services.find(service => service.namespace === 'planning').openapi;
  assert.throws(() => assertGatewayCatalog(missingMetadata));
});

test('aviation browser CORS scopes origins, read methods and headers without service credentials', async t => {
  const { edge, calls } = await fixture(t);
  const path = '/api/v1/planning/api/aviation-weather/route';
  const origin = 'https://preflight-check.jordanhubbard.net';
  const preflight = await fetch(edge + path, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } });
  assert.equal(preflight.status, 204); assert.equal(calls.length, 0);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  const response = await fetch(edge + path, { method: 'POST', headers: { origin, 'content-type': 'application/json', authorization: 'Bearer private', cookie: 'aviation_planning_session=private' }, body: '{"airports":["KOAK","KSFO"]}' });
  assert.equal(response.status, 200); assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.match(response.headers.get('vary'), /Origin/);
  assert.equal(calls.at(-1).headers.authorization, undefined); assert.equal(calls.at(-1).headers.cookie, undefined);
  assert.equal(calls.at(-1).body.toString(), '{"airports":["KOAK","KSFO"]}');
  for (const app of ['flight-planner', 'weather-briefing', 'aviation-missions-app']) {
    const get = await fetch(edge + '/api/v1/planning/api/aviation-data/sources', { headers: { origin: `https://${app}.jordanhubbard.net` } });
    assert.equal(get.headers.get('access-control-allow-origin'), `https://${app}.jordanhubbard.net`);
  }
  const sameOrigin = await fetch(edge + path, { method: 'POST', headers: { origin: 'https://meta-app.jordanhubbard.net' }, body: '{}' });
  assert.equal(sameOrigin.status, 200);
  const count = calls.length;
  for (const headers of [
    { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    { origin: 'https://flightschool.jordanhubbard.net', 'access-control-request-method': 'POST' },
    { origin, 'access-control-request-method': 'DELETE' },
    { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' },
  ]) assert.equal((await fetch(edge + path, { method: 'OPTIONS', headers })).status, 403);
  assert.equal(calls.length, count);
  const other = await fetch(edge + '/api/v1/planning/api/plan', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
  assert.equal(other.headers.get('access-control-allow-origin'), null);
});

test('aviation CORS makes upstream and gateway errors readable from admitted app origins', async t => {
  const server = await listen(t, (_req, res) => { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"detail":"Provider unavailable"}'); });
  const gateway = createGateway({ bindings: { planning: { origin: server } } }); t.after(() => gateway.close());
  const edge = await listen(t, (req, res) => gateway.handle(req, res));
  const origin = 'https://weather-briefing.jordanhubbard.net';
  const response = await fetch(edge + '/api/v1/planning/api/aviation-data/nws/alerts', { headers: { origin } });
  assert.equal(response.status, 503); assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.deepEqual(await response.json(), { detail: 'Provider unavailable' });
  const wrong = await fetch(edge + '/api/v1/planning/api/aviation-data/sources', { method: 'POST', headers: { origin } });
  assert.equal(wrong.status, 405); assert.equal(wrong.headers.get('access-control-allow-origin'), origin);
});

test('route assessment CORS admits only public read-only POST and strips credentials', async t => {
  const { edge, calls } = await fixture(t);
  const path = '/api/v1/planning/api/route-assessment';
  const origin = 'https://preflight-check.jordanhubbard.net';
  const preflight = await fetch(edge + path, { method: 'OPTIONS', headers: {
    origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type',
  } });
  assert.equal(preflight.status, 204);
  assert.equal(calls.length, 0);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.equal(preflight.headers.get('access-control-allow-methods'), 'POST');
  assert.equal(preflight.headers.get('access-control-allow-credentials'), null);
  const body = JSON.stringify({ waypoints: [{ lat: 0, lon: 0, altitude_ft_msl: 4500, at: '2026-11-16T10:00:00Z' }, { lat: 0, lon: 1, altitude_ft_msl: 4500, at: '2026-11-16T11:00:00Z' }] });
  const response = await fetch(edge + path, { method: 'POST', headers: {
    origin, 'content-type': 'application/json', authorization: 'Bearer private', cookie: 'aviation_planning_session=private',
  }, body });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('access-control-allow-origin'), origin);
  assert.equal(calls.at(-1).headers.authorization, undefined);
  assert.equal(calls.at(-1).headers.cookie, undefined);
  assert.equal(calls.at(-1).body.toString(), body);
  const count = calls.length;
  for (const headers of [
    { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    { origin, 'access-control-request-method': 'GET' },
    { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization' },
  ]) assert.equal((await fetch(edge + path, { method: 'OPTIONS', headers })).status, 403);
  assert.equal(calls.length, count);
});

test('cached NMS CORS admits only the three public GET operations and strips credentials', async t => {
  const { edge, calls } = await fixture(t);
  const origin = 'https://preflight-check.jordanhubbard.net';
  for (const path of ['/api/notams?airport=KPAO', '/api/notams/capabilities', '/api/notams/detail?id=synthetic']) {
    const url = edge + '/api/v1/planning' + path;
    const before = calls.length;
    const options = await fetch(url, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET' } });
    assert.equal(options.status, 204); assert.equal(calls.length, before); assert.equal(options.headers.get('access-control-allow-methods'), 'GET');
    for (const app of ['flight-planner', 'weather-briefing', 'preflight-check', 'aviation-missions-app']) {
      const allowed = `https://${app}.jordanhubbard.net`;
      const response = await fetch(url, { headers: { origin: allowed, authorization: 'Bearer synthetic-private', cookie: 'aviation_planning_session=synthetic-private' } });
      assert.equal(response.status, 200); assert.equal(response.headers.get('access-control-allow-origin'), allowed);
      assert.equal(response.headers.get('access-control-allow-credentials'), null); assert.equal(response.headers.get('set-cookie'), null);
      assert.equal(calls.at(-1).headers.authorization, undefined); assert.equal(calls.at(-1).headers.cookie, undefined);
    }
    const count = calls.length;
    assert.equal((await fetch(url, { headers: { origin: 'https://foreign.invalid' } })).status, 403);
    for (const method of ['POST', 'PUT', 'DELETE']) assert.equal((await fetch(url, { method, headers: { origin } })).status, 405);
    assert.equal((await fetch(url, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET', 'access-control-request-headers': 'authorization' } })).status, 403);
    assert.equal(calls.length, count);
  }
  for (const path of ['/api/notams/admin', '/api/notams/other/detail']) {
    const response = await fetch(edge + '/api/v1/planning' + path, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'GET' } });
    assert.equal(response.headers.get('access-control-allow-origin'), null);
  }
});

test('reviewed literal presentation survives private HTTP and real MCP forwarding unchanged', async t => {
  const { edge, calls } = await fixture(t);
  const path = '/api/aircraft-library/documents/doc_test/transcriptions';
  const body = {
    expected_sha256: 'a'.repeat(64), expected_index_identity: 'b'.repeat(64),
    preview_id: 'ocr_preview_test', preview_integrity_sha256: 'c'.repeat(64),
    page: 1, image_sha256: 'd'.repeat(64), text: '1. Throttle -- IDLE.\n2. Flaps -- RETRACT.',
    presentation: { bold_spans: [{ start: 3, end: 20, text: 'Throttle -- IDLE.' }], attest_matches_image: true },
    reviewer: 'Fixture image reviewer', attest_matches_image: true,
  };
  const headers = { 'content-type': 'application/json', authorization: 'Bearer child' };
  const http = await fetch(edge + '/api/v1/planning' + path, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal(http.status, 200);
  assert.match(http.headers.get('cache-control'), /no-store/);
  const viaHttp = await http.json();
  assert.deepEqual(JSON.parse(viaHttp.body), body);
  const client = new Client({ name: 'reviewed-presentation-forwarding', version: '1.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  t.after(() => client.close());
  const result = await client.callTool({ name: 'v1.planning.request', arguments: { path, method: 'POST', headers, body: JSON.stringify(body) } });
  assert.equal(result.isError, false);
  assert.equal(result.structuredContent.status, 200);
  assert.match(result.structuredContent.headers['cache-control'], /no-store/);
  const raw = result.structuredContent.bodyEncoding === 'base64'
    ? Buffer.from(result.structuredContent.body, 'base64').toString() : result.structuredContent.body;
  assert.deepEqual(JSON.parse(raw), viaHttp);
  for (const call of calls.filter(value => value.url === path)) {
    assert.deepEqual(JSON.parse(call.body), body);
    assert.equal(call.headers.authorization, 'Bearer child');
  }
});


test('METAR consistency is identical through public HTTP and real MCP with no-store preserved', async t => {
  const payload={status:'suspicious',station_id:'KFST',target:{original:{rawOb:'SOURCE METAR'}},flags:[{code:'regional_disagreement'}]};
  const origin=await listen(t,(_req,res)=>{res.setHeader('cache-control','no-store');sendJson(res,200,payload);});
  const gateway=createGateway({bindings:{planning:{origin}}});t.after(()=>gateway.close());
  const edge=await listen(t,(req,res)=>gateway.handle(req,res)),path='/api/aviation-weather/metar-consistency?airport=KFST';
  const response=await fetch(edge+'/api/v1/planning'+path,{headers:{origin:'https://weather-briefing.jordanhubbard.net'}});
  assert.equal(response.headers.get('cache-control'),'no-store');assert.equal(response.headers.get('access-control-allow-origin'),'https://weather-briefing.jordanhubbard.net');assert.deepEqual(await response.json(),payload);
  const client=new Client({name:'metar-consistency-parity',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(edge+'/mcp')));t.after(()=>client.close());
  const result=await client.callTool({name:'v1.planning.request',arguments:{path}});
  assert.equal(result.structuredContent.status,200);assert.deepEqual(JSON.parse(result.structuredContent.body),payload);assert.equal(result.structuredContent.headers['cache-control'],'no-store');
});

test('tracking missing-position result agrees across direct HTTP, v1 HTTP and actual MCP', async t => {
  const path = '/api/registration/N123ZZ/position';
  const body = { registration: 'N123ZZ', status: 'no_report', reason: 'no_observed_position', observation: null,
    source: 'FlightAware AeroAPI', checkedAt: '2026-11-30T12:00:00Z', coverage: 'Synthetic selected-flight position is unavailable.' };
  const origin = await listen(t, (req, res) => { assert.equal(req.url, path); assert.equal(req.method, 'GET');
    assert.equal(req.headers.authorization, undefined); res.setHeader('cache-control', 'no-store'); sendJson(res, 200, body); });
  const gateway = createGateway({ bindings: { tracking: { origin } } }); t.after(() => gateway.close());
  const edge = await listen(t, async (req, res) => { if (!(await gateway.handle(req, res))) sendJson(res, 404, {}); });
  const direct = await fetch(origin + path), http = await fetch(edge + '/api/v1/tracking' + path);
  assert.equal(direct.status, 200); assert.equal(http.status, 200);
  assert.deepEqual(await direct.json(), body); assert.deepEqual(await http.json(), body);
  assert.equal(http.headers.get('cache-control'), 'no-store');
  const client = new Client({ name: 'tracking-no-data-test', version: '1' }); t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  const tool = await client.callTool({ name: 'v1.tracking.request', arguments: { path } });
  assert.equal(tool.structuredContent.status, 200); assert.deepEqual(JSON.parse(tool.structuredContent.body), body);
});


test('retired School is absent from HTTP and MCP discovery and cannot reach an upstream', async t => {
  const { edge, calls } = await fixture(t);
  const catalog = await (await fetch(edge + '/api/v1/services')).json();
  assert(!catalog.services.some(service => service.app === 'flightschool'));
  const schema = await (await fetch(edge + '/api/v1/openapi.json')).json();
  assert(!Object.keys(schema.paths).some(path => /^\/api\/v[12]\/school(?:\/|-|$)/.test(path)));
  for (const prefix of ['/api/v1/school', '/api/v2/school-forms']) {
    for (const method of ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS']) {
      const response = await fetch(edge + prefix + '/admin/users?retirement=1', {
        method, ...(method === 'POST' ? { body: 'invalid%form', headers: { 'content-type': 'application/x-www-form-urlencoded' } } : {}),
      });
      assert.equal(response.status, 410);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      if (method !== 'HEAD') assert.deepEqual(await response.json(), { error: { code: 'service_retired' } });
    }
    assert.equal((await fetch(edge + prefix + '?root=yes')).status, 410);
  }
  assert.equal((await requestAs(edge, 'flightschool.jordanhubbard.net', '/auth/login')).status, 410);
  assert.equal((await fetch(edge + '/api/v1/schoolish/health')).status, 404);
  const client = new Client({ name: 'retirement-qualification', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  t.after(() => client.close());
  assert(!(await client.listTools()).tools.some(tool => /school/.test(tool.name)));
  assert(!(await client.listResources()).resources.some(resource => /school/.test(resource.uri)));
  for (const name of ['v1.school.request', 'v1.school.describe', 'v2.school-forms.request', 'v2.school-forms.describe']) {
    let refused = false;
    try { refused = (await client.callTool({ name, arguments: {} })).isError === true; }
    catch (error) { assert(error instanceof Error); refused = true; }
    assert(refused, `Retired tool was accepted: ${name}`);
  }
  for (const uri of ['aviation://v1/school/openapi', 'aviation://v2/school-forms/openapi']) {
    await assert.rejects(client.readResource({ uri }));
  }
  assert((await client.listTools()).tools.some(tool => tool.name === 'v1.planning.request'));
  assert.equal(calls.length, 0);
  assert.equal((await fetch(edge + '/api/v1/planning/health')).status, 200);
  assert.equal(calls.length, 1);
});

test('retired mutation refuses before receiving its declared request body', async t => {
  const { edge, calls } = await fixture(t);
  const result = await new Promise((resolve, reject) => {
    const request = httpRequest(new URL('/api/v1/school/admin/user/create', edge), {
      method: 'POST', headers: { 'content-length': String(32 * 1024 * 1024), 'content-type': 'application/x-www-form-urlencoded' },
    }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body, headers: response.headers }));
      response.on('error', reject);
    });
    const timer = setTimeout(() => { request.destroy(); reject(new Error('Retired request waited for a body')); }, 5000);
    t.after(() => { clearTimeout(timer); request.destroy(); });
    request.on('error', reject);
    request.flushHeaders();
  });
  assert.equal(result.status, 410);
  assert.equal(result.headers.connection, 'close');
  assert.deepEqual(JSON.parse(result.body), { error: { code: 'service_retired' } });
  assert.equal(calls.length, 0);
});

test('tracking cached projection discovery and transport parity preserve v1 and registration', async t => {
  const schema = JSON.parse(readFileSync(new URL('../flight-tracker/tracking-openapi.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(schema.paths).sort(), ['/api/flights', '/api/registration/{registration}/position', '/api/tracked', '/api/tracked/{icao24}']);
  assert.deepEqual(schema.paths['/api/registration/{registration}/position'].get.security, [{ registrationTrackingBearer: [] }]);
  const row = { icao24: 'fixture', geoAltitude: 0, baroAltitude: -10, velocity: 0, display: { altitudeFt: 0, speedKnots: 0 } };
  const missing = { icao24: 'unknown', position: null, display: { altitudeFt: null, speedKnots: null } };
  const values = [
    { path: '/api/flights', status: 200, body: { flights: [row], total: 1, updatedAt: '2026-12-04T00:00:00.000Z' } },
    { path: '/api/flights?lamin=-1&lomin=-1&lamax=1&lomax=1', status: 200, body: { flights: [row], total: 1, updatedAt: '2026-12-04T00:00:00.000Z' } },
    { path: '/api/flights?lamin=20', status: 200, body: { flights: [row], total: 1, updatedAt: '2026-12-04T00:00:00.000Z' } },
    { path: '/api/tracked', status: 200, body: { tracked: [missing], total: 1 } },
    { path: '/api/flights', method: 'PATCH', status: 200, type: 'text/html; charset=utf-8', body: '<h1>Flight Tracker</h1>' },
    { path: '/api/tracked', method: 'PATCH', status: 200, type: 'text/html; charset=utf-8', body: '<h1>Flight Tracker</h1>' },
    { path: '/api/registration/N123ZZ/position', status: 401, body: { error: 'unauthorized' } },
    { path: '/api/flights', status: 429, body: { error: 'synthetic upstream limit' }, headers: { 'retry-after': '7' } },
    { path: '/api/tracked', status: 503, body: { error: 'synthetic upstream failure' } },
  ];
  let selected; let calls = 0;
  const origin = await listen(t, (req, res) => {
    if (req.url === '/api/registration/openapi.json') { sendJson(res, 200, schema); return; }
    calls++;
    assert.equal(req.headers.authorization, undefined, 'MCP transport identity never becomes downstream identity');
    if (selected) {
      assert.equal(req.url, selected.path); assert.equal(req.method, selected.method || 'GET');
      for (const [name, value] of Object.entries(selected.headers || {})) res.setHeader(name, value);
      if (selected.type) { res.writeHead(selected.status, { 'content-type': selected.type }); res.end(selected.body); }
      else sendJson(res, selected.status, selected.body);
    } else sendJson(res, 200, { legacy: req.url });
  });
  const gateway = createGateway({ bindings: { tracking: { origin } } }); t.after(() => gateway.close());
  const edge = await listen(t, async (req, res) => { if (!(await gateway.handle(req, res))) sendJson(res, 404, {}); });
  const service = (await (await fetch(edge + '/api/v1/services')).json()).services.find(value => value.namespace === 'tracking');
  assert.equal(service.openapi.path, '/api/registration/openapi.json');
  assert.equal(service.openapi.resource, 'aviation://v1/tracking/openapi');
  assert.deepEqual(await (await fetch(edge + service.openapi.http)).json(), schema);
  const transportSchema = await (await fetch(edge + '/api/v1/openapi.json')).json();
  assert.ok(transportSchema.paths);
  const client = new Client({ name: 'tracking-cached-projection', version: '1' }); t.after(() => client.close());
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), { requestInit: { headers: { authorization: 'Bearer transport-only' } } }));
  const tools = await client.listTools();
  for (const name of ['v1.tracking.describe', 'v1.tracking.request']) assert.ok(tools.tools.some(tool => tool.name === name));
  assert.deepEqual(JSON.parse((await client.readResource({ uri: service.openapi.resource })).contents[0].text), schema);
  assert.deepEqual(JSON.parse((await client.callTool({ name: service.openapi.describeTool, arguments: {} })).content[0].text), schema);
  for (const value of values) {
    selected = value;
    const direct = await fetch(origin + value.path, { method: value.method || 'GET' });
    const http = await fetch(edge + '/api/v1/tracking' + value.path, { method: value.method || 'GET' });
    const mcp = (await client.callTool({ name: 'v1.tracking.request', arguments: { path: value.path, method: value.method || 'GET' } })).structuredContent;
    assert.equal(direct.status, value.status); assert.equal(http.status, direct.status); assert.equal(mcp.status, direct.status);
    const expectedBody = value.type ? value.body : JSON.stringify(value.body);
    assert.equal(await direct.text(), expectedBody); assert.equal(await http.text(), expectedBody); assert.equal(mcp.body, expectedBody);
    assert.equal(http.headers.get('content-type'), direct.headers.get('content-type'));
    assert.equal(mcp.headers['content-type'], direct.headers.get('content-type'));
    assert.equal(http.headers.get('retry-after'), value.headers?.['retry-after'] || null);
    assert.equal(mcp.headers['retry-after'] || null, value.headers?.['retry-after'] || null);
  }
  selected = undefined;
  assert.deepEqual(await (await fetch(edge + '/api/v1/tracking/legacy-unlisted')).json(), { legacy: '/legacy-unlisted' });
  const legacy = await client.callTool({ name: 'v1.tracking.request', arguments: { path: '/legacy-unlisted' } });
  assert.deepEqual(JSON.parse(legacy.structuredContent.body), { legacy: '/legacy-unlisted' });
  assert.equal(calls, values.length * 3 + 2);
});

test('retired prefixes and hostname reject WebSocket upgrades before any upstream', { timeout: 5000 }, async t => {
  const calls = [];
  const provider = createServer((_req, res) => { calls.push('http'); res.writeHead(426); res.end(); });
  provider.on('upgrade', (_req, socket) => { calls.push('upgrade'); socket.end('HTTP/1.1 426 Upgrade Required\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); });
  provider.listen(0, '127.0.0.1'); await once(provider, 'listening');
  t.after(() => provider.close());
  const origin = `http://127.0.0.1:${provider.address().port}`;
  const bindings = Object.fromEntries(contract.services.map(service => [service.namespace, { origin, websocketOrigin: origin, basePath: service.upstreamBasePath || '' }]));
  const gateway = createGateway({ bindings, appHosts: true });
  t.after(() => gateway.close());
  const server = createServer();
  server.on('upgrade', (req, socket, head) => gateway.upgrade(req, socket, head));
  server.listen(0, '127.0.0.1'); await once(server, 'listening'); t.after(() => server.close());
  for (const [host, path] of [
    ['flightschool.jordanhubbard.net', '/api/v1/avionics/ws'],
    ['meta-app.jordanhubbard.net', '/api/v1/school/ws'],
    ['meta-app.jordanhubbard.net', '/api/v2/school-forms/ws'],
  ]) await t.test(host + path, async () => {
    const response = await new Promise((resolve, reject) => {
      const req = httpRequest({ hostname: '127.0.0.1', port: server.address().port, path,
        headers: { host, connection: 'Upgrade', upgrade: 'websocket' } }, res => {
        const chunks = []; res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
      });
      req.on('error', reject); req.end();
    });
    assert.equal(response.status, 410);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.equal(response.headers.connection, 'close');
    assert.deepEqual(JSON.parse(response.body), { error: { code: 'service_retired' } });
    assert.equal(calls.length, 0);
  });
});

test('standalone W&B facade preserves private HTTP/MCP and signed explanation broker ownership', async t => {
  const { createWeightBalanceApp } = await import('../weight-balance/server.mjs');
  const { createExplanationRuntime } = await import('@aviation/ai-explainer');
  const { withE2ERun, seedRemoteFixture } = await import('@aviation/shared-sdk/e2e');
  const secret = 'isolated-weight-balance-broker-fixture-secret';
  const declared = contract.services.find(service => service.namespace === 'weight-balance');
  await withE2ERun(secret, async run => {
    const runtime = createExplanationRuntime('weight-balance', { environment: { AVIATION_E2E_RUN_ID: run.id, AVIATION_E2E_SECRET: secret } });
    t.after(() => runtime.close());
    const brokerCalls = [];
    const brokerOrigin = await listen(t, (request, response) => {
      brokerCalls.push({ path: request.url, headers: { ...request.headers } });
      if (!runtime.handle(request, response)) sendJson(response, 404, { error: 'fixture-only' });
    });
    const provider = await listen(t, (request, response) => {
      if (request.url === '/api/openapi.json') {
        const paths = {};
        for (const operation of declared.operations.filter(operation => operation.path.startsWith('/api/aircraft-library/weight-balance/'))) {
          (paths[operation.path] ||= {})[operation.method.toLowerCase()] = { operationId: operation.operationId, security: [{ HTTPBearer: [] }], responses: { 200: { description: 'isolated fixture' } } };
        }
        sendJson(response, 200, { openapi: '3.1.0', info: { title: 'isolated canonical library', version: '1' }, paths, components: { schemas: {}, securitySchemes: { HTTPBearer: { type: 'http', scheme: 'bearer' } } } }); return;
      }
      if (request.headers.authorization !== 'Bearer isolated-library') { sendJson(response, 401, { detail: 'authentication required' }); return; }
      sendJson(response, 200, { items: [], next_offset: null, catalog_revision: 1 });
    });
    assert.throws(() => createWeightBalanceApp({ upstreamOrigin: provider, brokerOrigin: 'https://example.com' }), /loopback/);
    const app = createWeightBalanceApp({ upstreamOrigin: provider, brokerOrigin, revision: 'isolated' });
    app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
    t.after(() => app.close());
    const origin = `http://127.0.0.1:${app.server.address().port}`;
    const headers = run.headersFor('weight-balance');
    assert.equal((await fetch(origin + '/api/explain/__e2e/status')).status, 403);
    await seedRemoteFixture(run, { appId: 'weight-balance', baseUrl: origin, fetch }, 'explanation', run.tag({ app_id: 'weight-balance' }), '/api/explain');
    const config = await fetch(origin + '/api/explain/config', { headers: { ...headers, authorization: 'Bearer must-not-reach-broker' } });
    assert.equal(config.status, 200); assert.equal((await config.json()).available, true);
    const observed = brokerCalls.findLast(call => call.path === '/api/explain/config');
    assert.equal(observed.headers.authorization, undefined);
    assert.equal(observed.headers['x-aviation-test-run'], run.id);
    const submitted = await fetch(origin + '/api/explain', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ context: 'Private aircraft records are excluded from general explanations.', question: 'Explain the loading concepts.' }) });
    assert.equal(submitted.status, 202); const ticket = await submitted.json();
    assert.ok((await fetch(origin + '/api/explain/requests/' + ticket.requestId, { headers })).status >= 400);
    const ownedHeaders = { ...headers, 'X-Aviation-Explain-Token': ticket.accessToken };
    const state = await fetch(origin + '/api/explain/requests/' + ticket.requestId, { headers: ownedHeaders });
    assert.equal(state.status, 200); assert.match((await state.json()).explanation, /SDK fixture explanation/);
    assert.equal((await fetch(origin + '/api/explain/requests/' + ticket.requestId, { method: 'DELETE', headers: ownedHeaders })).status, 200);
    const gateway = createGateway({ services: [declared], bindings: { 'weight-balance': { origin } }, appHosts: false });
    const edge = await listen(t, async (request, response) => { if (!await gateway.handle(request, response)) sendJson(response, 404, {}); });
    const client = new Client({ name: 'standalone-wb-fixture', version: '1' });
    await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), { requestInit: { headers: { authorization: 'Bearer transport-only' } } }));
    try {
      const { tools } = await client.listTools();
      assert.ok(tools.some(tool => tool.name === 'v1.weight-balance.describe'));
      const path = '/api/aircraft-library/weight-balance/records?kind=tail';
      const denied = await client.callTool({ name: 'v1.weight-balance.request', arguments: { path } });
      assert.equal(denied.structuredContent.status, 401);
      const authorized = { path, headers: { authorization: 'Bearer isolated-library' } };
      const tool = await client.callTool({ name: 'v1.weight-balance.request', arguments: authorized });
      const http = await fetch(edge + '/api/v1/weight-balance' + path, { headers: authorized.headers });
      assert.equal(http.status, tool.structuredContent.status);
      assert.deepEqual(await http.json(), JSON.parse(tool.structuredContent.body));
      const resource = await client.readResource({ uri: 'aviation://v1/weight-balance/openapi' });
      const schema = JSON.parse(resource.contents[0].text);
      assert.ok(schema.paths['/api/explain'].post);
      assert.ok(schema.components.securitySchemes.WBExplanationToken);
      assert.ok(schema.paths['/api/aircraft-library/weight-balance/records'].get);
    } finally { await client.close(); await gateway.close(); }
  });
});

test('planning equipment GET and PUT keep authorization, privacy and MCP parity', async t => {
  const resourcePath = '/api/aircraft-library/equipment/{registration}';
  const path = '/api/aircraft-library/equipment/N100AB';
  const planning = contract.services.find(service => service.namespace === 'planning');
  const schema = { openapi: '3.1.0', paths: { [resourcePath]: { get: {}, put: {} } } };
  const synthetic = { registration: 'N100AB', revision: 1, inventory: { columns: ['Radio'], rows: [] } };
  const origin = await listen(t, async (req, res) => {
    if (req.url === planning.openapi.path) return sendJson(res, 200, schema);
    assert.equal(req.url, path);
    res.setHeader('cache-control', 'private, no-store');
    if (req.headers.authorization !== 'Bearer isolated-equipment') return sendJson(res, 401, { detail: 'Credential required' });
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (JSON.parse(Buffer.concat(chunks)).expected_revision !== 0) return sendJson(res, 409, { detail: 'Stale revision' });
    }
    sendJson(res, 200, synthetic);
  });
  const gateway = createGateway({ services: [planning], bindings: { planning: { origin } }, appHosts: false });
  t.after(() => gateway.close());
  const edge = await listen(t, async (req, res) => { if (!await gateway.handle(req, res)) sendJson(res, 404, {}); });
  const client = new Client({ name: 'equipment-fixture', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  try {
    const catalog = await (await fetch(edge + '/api/v1/services')).json();
    assert.deepEqual(catalog.services[0].operations.filter(entry => entry.path === resourcePath).map(entry => entry.method), ['GET', 'PUT']);
    const resource = await client.readResource({ uri: planning.openapi.resource });
    assert.deepEqual(JSON.parse(resource.contents[0].text), schema);
    const description = await client.callTool({ name: planning.openapi.describeTool, arguments: {} });
    assert.deepEqual(JSON.parse(description.content[0].text), schema);
    for (const [method, status, auth, body] of [
      ['GET', 401, false], ['GET', 200, true], ['PUT', 200, true, { expected_revision: 0 }],
      ['PUT', 409, true, { expected_revision: 12 }],
    ]) {
      const headers = auth ? { authorization: 'Bearer isolated-equipment' } : {};
      if (body) headers['content-type'] = 'application/json';
      const response = await fetch(edge + planning.http + path, { method, headers, body: body && JSON.stringify(body) });
      const tool = await client.callTool({ name: planning.mcpTool, arguments: { method, path, headers, ...(body ? { body: JSON.stringify(body) } : {}) } });
      assert.equal(response.status, status);
      assert.equal(tool.structuredContent.status, status);
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.deepEqual(await response.json(), JSON.parse(tool.structuredContent.body));
    }
  } finally { await client.close(); }
});
