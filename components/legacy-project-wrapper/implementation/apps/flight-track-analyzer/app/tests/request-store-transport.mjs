// Real HTTP keepalive regression. All records and writes are private generated fixtures.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { once } from 'node:events';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { withManagedAnalyzerFixture, app, impl } from './managed-fixture.mjs';
import { createGateway, contract } from '../../../meta-app/gateway.mjs';

const require = createRequire(impl + '/package.json'), sdk = require('./packages/shared-sdk/dist/e2e/index.js');
const q = process.env.AVIATION_ANALYZER_FIXTURE_OUTPUT || fs.mkdtempSync(impl + '/_build/request-store-parent-') + '/run';
const observations = [];
await withManagedAnalyzerFixture(q, async ({ base, run, appId }) => {
  const python = process.env.AVIATION_ANALYZER_PYTHON || impl + '/_build/venv/flight-track-analyzer/bin/python';
  const generated = spawnSync(python, ['-c', `import base64
from tests.synth import Sim,foreflight_kml
print(base64.b64encode(foreflight_kml(Sim(seed=3,gps_alt=1.5).run_standard(),name="Synthetic ownership control")).decode())`],
    { cwd: app, env: { PATH: '/usr/bin:/bin', PYTHONDONTWRITEBYTECODE: '1' }, encoding: 'utf8', timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  assert.equal(generated.status, 0, generated.stderr);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  const fresh = new http.Agent({ keepAlive: false, maxSockets: 1 });
  run.onCleanup(() => { agent.destroy(); fresh.destroy(); });
  const native = (selectedAgent, origin = base) => (url, options = {}) => new Promise((resolve, reject) => {
    const target = new URL(url); assert.equal(target.origin, origin);
    const body = options.body; assert(body === undefined || typeof body === 'string');
    const headers = { ...options.headers };
    if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body));
    const req = http.request(target, { agent: selectedAgent, method: options.method || 'GET', headers, signal: AbortSignal.timeout(10000) }, response => {
      try {
        assert.equal(req.socket.remoteAddress, '127.0.0.1');
        const row = { method: options.method || 'GET', path: target.pathname, port: req.socket.localPort,
          protocol: 'HTTP/' + response.httpVersion, signed: Boolean(headers['x-aviation-test-run']), status: response.statusCode, bytes: 0 };
        const chunks = [];
        response.on('data', chunk => { row.bytes += chunk.length; if (row.bytes > 8 * 1024 * 1024) req.destroy(Error('Owned response bound')); else chunks.push(chunk); });
        response.on('error', reject);
        response.on('end', () => {
          try {
            const buffer = Buffer.concat(chunks), text = buffer.toString('utf8');
            try { const parsed = JSON.parse(text); if (Array.isArray(parsed.flights)) row.flights = parsed.flights.length; } catch {}
            observations.push(row);
            const receivedHeaders = new Headers();
            for (let i = 0; i < response.rawHeaders.length; i += 2) receivedHeaders.append(response.rawHeaders[i], response.rawHeaders[i + 1]);
            resolve(new Response(buffer, { status: response.statusCode, headers: receivedHeaders }));
          } catch (error) { reject(error); req.destroy(); }
        });
      } catch (error) { reject(error); response.destroy(); req.destroy(); }
    });
    req.once('error', reject); req.end(body);
  });
  const reused = native(agent), isolated = native(fresh);
  assert.equal((await (await reused(base + '/api/flights')).json()).flights.length, 0);
  const tagged = run.tag({ aircraft: 'E2E', kml_base64: generated.stdout.trim() });
  assert(Buffer.byteLength(JSON.stringify(tagged)) > 65536, 'Exercise body backpressure');
  const seeded = await sdk.seedRemoteFixture(run, { appId, baseUrl: base, fetch: reused }, 'flight', tagged);
  const unsigned = await reused(base + '/api/flights');
  const unsignedData = await unsigned.json();
  const signed = await reused(base + '/api/flights', { headers: run.headersFor(appId) });
  const signedData = await signed.json();
  const newConnection = await isolated(base + '/api/flights');
  const newData = await newConnection.json();
  fs.writeFileSync(q + '/connection-controls.json', JSON.stringify(observations, null, 2));
  assert.equal(unsigned.status, 200);
  assert.equal(unsignedData.flights.length, 0, 'unsigned reused socket must remain normal');
  assert.equal(signedData.flights.length, 3);
  assert.equal(newData.flights.length, 0, 'fresh socket independent normal control');
  assert(observations.slice(0, 4).every(row => row.port === observations[0].port), 'Keepalive control must actually reuse one socket');
  assert(observations.slice(0, 5).every(row => row.protocol === 'HTTP/1.1'));
  assert.notEqual(observations[4].port, observations[0].port);

  const resource = base + '/api/flights/' + seeded.id;
  assert.equal((await reused(resource)).status, 404, 'Unsigned detail cannot acquire prior signed ownership');
  assert.equal((await reused(resource + '/meta', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ aircraft: 'WRONG' }) })).status, 404);
  assert.equal((await reused(resource, { method: 'DELETE' })).status, 404);
  assert.equal((await (await reused(base + '/api/flights', { headers: run.headersFor(appId) })).json()).flights.length, 3);

  // Use the canonical manifest-driven gateway, preserving signed downstream
  // headers independently of MCP's transport/session headers.
  const service = contract.services.find(item => item.namespace === 'analysis');
  const gateway = createGateway({ services: [service], bindings: { analysis: { origin: base } }, appHosts: false, timeoutMs: 8000 });
  let gatewayFailure;
  const edge = http.createServer((request, response) => {
    void gateway.handle(request, response).then(handled => {
      if (!handled) { response.statusCode = 404; response.end(); }
    }).catch(error => { gatewayFailure ||= error; if (!response.headersSent) response.statusCode = 500; response.end(); });
  });
  const bounded = async (action, label) => {
    let timer;
    try { return await Promise.race([action, new Promise((_, reject) => { timer = setTimeout(() => reject(Error(label + ' deadline')), 5000); })]); }
    finally { clearTimeout(timer); }
  };
  run.onCleanup(async () => {
    try { await bounded(gateway.close(), 'Owned gateway close'); }
    finally { edge.closeAllConnections(); await bounded(new Promise(resolve => edge.close(resolve)), 'Owned edge listener close'); }
  });
  edge.listen(0, '127.0.0.1'); await once(edge, 'listening');
  const edgeOrigin = 'http://127.0.0.1:' + edge.address().port;
  const edgeAgent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  run.onCleanup(() => edgeAgent.destroy());
  const edgeFetch = native(edgeAgent, edgeOrigin);
  const viaHttp = (apiPath, options) => edgeFetch(edgeOrigin + '/api/v1/analysis' + apiPath, options);
  const largeBody = JSON.stringify({ question: 'Synthetic ownership backpressure ' + 'x'.repeat(131072), flight_ids: [] });
  assert.equal((await viaHttp('/api/ask', { method: 'POST', headers: { ...run.headersFor(appId), 'content-type': 'application/json' }, body: largeBody })).status, 404);
  assert.deepEqual(await (await viaHttp('/api/flights')).json(), unsignedData);
  assert.deepEqual(await (await viaHttp('/api/flights', { headers: run.headersFor(appId) })).json(), signedData);

  let serial = 0;
  const mcpHeaders = { accept: 'application/json, text/event-stream', 'content-type': 'application/json' };
  const mcp = async (method, params, notification = false) => {
    const id = ++serial;
    const message = { jsonrpc: '2.0', method, params, ...(notification ? {} : { id }) };
    const response = await edgeFetch(edgeOrigin + '/mcp', { method: 'POST', headers: mcpHeaders, body: JSON.stringify(message) });
    if (response.headers.get('mcp-session-id')) mcpHeaders['Mcp-Session-Id'] = response.headers.get('mcp-session-id');
    if (notification) { assert([200, 202].includes(response.status)); return; }
    assert.equal(response.status, 200);
    let text = await response.text();
    if (!text.trimStart().startsWith('{')) text = text.split('\n').filter(line => line.startsWith('data: ')).map(line => line.slice(6)).join('\n');
    const frame = JSON.parse(text); assert.equal(frame.id, id); assert.equal(frame.error, undefined);
    return frame.result;
  };
  const initialized = await mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'analysis-store-fixture', version: '1.0' } });
  mcpHeaders['MCP-Protocol-Version'] = initialized.protocolVersion;
  await mcp('notifications/initialized', {}, true);
  const viaMcp = async (method, apiPath, headers, body) => {
    const result = await mcp('tools/call', { name: 'v1.analysis.request', arguments: { method, path: apiPath, ...(headers ? { headers } : {}), ...(body ? { body } : {}) } });
    const value = result.structuredContent || JSON.parse(result.content[0].text);
    let bytes = Buffer.from(value.body, value.bodyEncoding === 'utf8' ? 'utf8' : 'base64');
    if (value.headers['content-encoding'] === 'gzip') bytes = gunzipSync(bytes);
    return { status: value.status, body: JSON.parse(bytes.toString('utf8')) };
  };
  assert.equal((await viaMcp('POST', '/api/ask', { ...run.headersFor(appId), 'content-type': 'application/json' }, largeBody)).status, 404);
  const normalRpc = await viaMcp('GET', '/api/flights'); assert.equal(normalRpc.status, 200); assert.deepEqual(normalRpc.body, unsignedData);
  const signedRpc = await viaMcp('GET', '/api/flights', run.headersFor(appId)); assert.equal(signedRpc.status, 200); assert.deepEqual(signedRpc.body, signedData);
  const schema = await (await isolated(base + '/api/openapi.json')).json();
  assert.deepEqual(await (await viaHttp('/api/openapi.json')).json(), schema);
  const described = await mcp('tools/call', { name: 'v1.analysis.describe', arguments: {} });
  assert.deepEqual(JSON.parse(described.content[0].text), schema);
  assert.equal(gatewayFailure, undefined);
  fs.writeFileSync(q + '/transport-parity.json', JSON.stringify({ direct: true, gatewayHttp: true, mcp: true, normalCount: 0, signedCount: 3, schemaParity: true }, null, 2));

  // Explicit cleanup before more reads proves a deleted selection is not reused.
  const runUrl = base + '/__e2e/runs/' + run.id;
  assert.equal((await reused(runUrl, { method: 'DELETE', headers: run.headersFor(appId) })).status, 200);
  assert.equal((await (await reused(runUrl, { headers: run.headersFor(appId) })).json()).count, 0);
  assert.equal((await (await reused(base + '/api/flights')).json()).flights.length, 0);
  assert.equal((await (await isolated(base + '/api/flights')).json()).flights.length, 0);
  fs.writeFileSync(q + '/connection-controls.json', JSON.stringify(observations, null, 2));
});
fs.writeFileSync(q + '/connection-controls.json', JSON.stringify(observations, null, 2));
console.log(JSON.stringify({ requestStoreTransport: true, reusedConnection: true, freshConnection: true, afterCleanup: true, output: q }));
