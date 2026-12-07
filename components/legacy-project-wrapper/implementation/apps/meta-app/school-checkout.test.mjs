import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createGateway, sendJson } from './gateway.mjs';

const schema = JSON.parse(readFileSync(new URL('../flightschool/audit-openapi.json', import.meta.url), 'utf8'));
async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('school checkout discovery and form transport preserve downstream session, CSRF and original outcomes', async t => {
  const operation = schema.paths['/flight/check-out/{booking_id}'].post;
  assert.equal(operation.operationId, 'schoolCompleteFlightCheckout');
  assert.deepEqual(operation.security, [{ schoolSession: [] }]);
  assert.equal(operation['x-csrf-required'], true);
  assert.equal(schema.components.securitySchemes.schoolSession.name, 'session');
  assert.equal(operation.requestBody.content['application/x-www-form-urlencoded'].schema.properties.ground_airplane.type, 'string');
  for (const path of ['/admin/audit-logs', '/admin/audit-logs/{log_id}/changes']) {
    assert.equal(schema.paths[path].get['x-required-role'], 'admin');
  }
  let selected; const observations = [];
  const origin = await listen(t, async (req, res) => {
    if (req.url === '/admin/audit-openapi.json') { sendJson(res, 200, schema); return; }
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    assert.equal(req.method, 'POST'); assert.equal(req.url, '/flight/check-out/1');
    assert.equal(req.headers['content-type'], 'application/x-www-form-urlencoded');
    assert.equal(body, selected.body);
    assert.equal(req.headers.cookie, selected.cookie);
    assert.equal(req.headers['x-csrftoken'], selected.csrf);
    assert.equal(req.headers.authorization, undefined, 'MCP transport auth does not become school authority');
    observations.push(selected.id);
    res.writeHead(selected.status, { 'content-type': 'text/html; charset=utf-8', ...selected.headers });
    res.end(selected.response);
  });
  const gateway = createGateway({ bindings: { school: { origin } } }); t.after(() => gateway.close());
  const edge = await listen(t, (req, res) => gateway.handle(req, res));
  const service = (await (await fetch(edge + '/api/v1/services')).json()).services.find(value => value.namespace === 'school');
  assert.equal(service.openapi.resource, 'aviation://v1/school/openapi');
  assert.deepEqual(await (await fetch(edge + service.openapi.http)).json(), schema);
  const transportSchema = await (await fetch(edge + '/api/v1/openapi.json')).json();
  assert.ok(transportSchema.paths['/api/v1/school/{path}']);
  const client = new Client({ name: 'school-checkout-qualification', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), { requestInit: { headers: { authorization: 'Bearer fixture-transport-only', cookie: 'meta=transport-only' } } }));
  t.after(() => client.close());
  const tools = await client.listTools(); assert.ok(tools.tools.some(tool => tool.name === 'v1.school.request'));
  const resources = await client.listResources(); assert.ok(resources.resources.some(resource => resource.uri === service.openapi.resource));
  assert.deepEqual(JSON.parse((await client.readResource({ uri: service.openapi.resource })).contents[0].text), schema);
  assert.deepEqual(JSON.parse((await client.callTool({ name: service.openapi.describeTool, arguments: {} })).content[0].text), schema);
  const common = 'hobbs_end=101.5&tach_end=91.2&has_squawk=on&squawk_description=synthetic%20%26%20literal&ground_airplane=on';
  const cases = [
    { id: 'success', status: 302, cookie: 'session=synthetic-student', csrf: 'synthetic-valid', body: common, response: 'Synthetic success redirect', headers: { location: '/flight/summary/1' } },
    { id: 'missing-session', status: 302, body: common, response: 'Synthetic login redirect', headers: { location: '/auth/login' } },
    { id: 'wrong-owner', status: 302, cookie: 'session=synthetic-unrelated', csrf: 'synthetic-valid', body: common, response: 'Synthetic ownership refusal', headers: { location: '/booking' } },
    { id: 'missing-csrf', status: 400, cookie: 'session=synthetic-student', body: common, response: 'Synthetic CSRF refusal' },
    { id: 'invalid-csrf', status: 400, cookie: 'session=synthetic-student', csrf: 'synthetic-invalid', body: common, response: 'Synthetic CSRF refusal' },
    { id: 'body-csrf', status: 302, cookie: 'session=synthetic-student', body: common + '&csrf_token=synthetic-form-token', response: 'Synthetic success', headers: { location: '/flight/summary/1' } },
    { id: 'framework-bound', status: 413, cookie: 'session=synthetic-student', csrf: 'synthetic-valid', body: common, response: 'Synthetic framework refusal' },
    { id: 'upstream-rate', status: 429, cookie: 'session=synthetic-student', csrf: 'synthetic-valid', body: common, response: 'Synthetic rate limit', headers: { 'retry-after': '9' } },
  ];
  for (const value of cases) {
    selected = value;
    const headers = { 'content-type': 'application/x-www-form-urlencoded', ...(value.csrf ? { 'x-csrftoken': value.csrf } : {}) };
    const direct = await fetch(origin + '/flight/check-out/1', { method: 'POST', redirect: 'manual', body: value.body, headers: { ...headers, ...(value.cookie ? { cookie: value.cookie } : {}) } });
    assert.equal(direct.status, value.status, value.id); assert.equal(await direct.text(), value.response);
    const http = await fetch(edge + '/api/v1/school/flight/check-out/1', { method: 'POST', redirect: 'manual', body: value.body, headers: { ...headers, cookie: 'aviation_tracking_session=unrelated; ' + (value.cookie ? 'aviation_school_' + value.cookie : 'session=unscoped-must-not-pass') } });
    const mcp = await client.callTool({ name: 'v1.school.request', arguments: { method: 'POST', path: '/flight/check-out/1', headers: { ...headers, ...(value.cookie ? { cookie: value.cookie } : {}) }, body: value.body } });
    assert.equal(http.status, value.status, value.id); assert.equal(await http.text(), value.response, value.id);
    assert.equal(mcp.structuredContent.status, value.status, value.id); assert.equal(mcp.structuredContent.body, value.response, value.id);
    assert.equal(mcp.structuredContent.bodyEncoding, 'utf8');
    assert.equal(http.headers.get('content-type'), direct.headers.get('content-type'));
    assert.equal(mcp.structuredContent.headers['content-type'], direct.headers.get('content-type'));
    if (value.headers?.location) {
      const location = '/api/v1/school' + value.headers.location;
      assert.equal(http.headers.get('location'), location); assert.equal(mcp.structuredContent.headers.location, location);
    }
    if (value.headers?.['retry-after']) {
      assert.equal(http.headers.get('retry-after'), '9'); assert.equal(mcp.structuredContent.headers['retry-after'], '9');
    }
  }
  assert.equal(observations.length, cases.length * 3);
});
