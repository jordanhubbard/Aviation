import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createGateway, sendJson } from './gateway.mjs';

const schema = JSON.parse(readFileSync(new URL('../flightschool/audit-openapi.json', import.meta.url), 'utf8'));
async function listen(t, handler) {
  const server = createServer(handler); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('school current availability operations retain discovery, encoded forms, scoped sessions and original HTTP/MCP outcomes', async t => {
  const posts = ['/create', '/recurring/create', '/waitlist/join'];
  for (const path of posts) {
    const operation = schema.paths[path].post;
    assert.deepEqual(operation.security, [{ schoolSession: [] }]);
    assert.equal(operation['x-csrf-required'], true); assert.equal(operation['x-current-availability-required'], true);
    assert.ok(operation.requestBody.content['application/x-www-form-urlencoded'].schema.required.includes('aircraft_id'));
  }
  const gets = ['/dashboard', '/create', '/recurring', '/waitlist'];
  for (const path of gets) {
    assert.equal(schema.paths[path].get['x-current-availability-required'], true);
    assert.deepEqual(schema.paths[path].head.security, [{ schoolSession: [] }]);
  }
  const options = ['/dashboard', '/create', '/recurring', '/recurring/create', '/waitlist', '/waitlist/join'];
  for (const path of options) assert.deepEqual(schema.paths[path].options.security, []);
  let selected; const observed = [];
  const origin = await listen(t, async (req, res) => {
    if (req.url === '/admin/audit-openapi.json') { sendJson(res, 200, schema); return; }
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString('utf8');
    assert.equal(req.url, selected.path); assert.equal(req.method, selected.method);
    assert.equal(body, selected.body || ''); assert.equal(req.headers.cookie, selected.cookie);
    assert.equal(req.headers['x-csrftoken'], selected.csrf); assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers['content-type'], selected.method === 'POST' ? 'application/x-www-form-urlencoded' : undefined);
    observed.push(selected.id);
    res.writeHead(selected.status, { 'content-type': 'text/html; charset=utf-8', ...selected.headers });
    res.end(selected.response || '');
  });
  const gateway = createGateway({ bindings: { school: { origin } } }); t.after(() => gateway.close());
  const edge = await listen(t, (req, res) => gateway.handle(req, res));
  const service = (await (await fetch(edge + '/api/v1/services')).json()).services.find(value => value.namespace === 'school');
  assert.deepEqual(await (await fetch(edge + service.openapi.http)).json(), schema);
  const transportSchema = await (await fetch(edge + '/api/v1/openapi.json')).json(); assert.ok(transportSchema.paths['/api/v1/school/{path}']);
  const client = new Client({ name: 'school-availability-qualification', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp'), { requestInit: { headers: { authorization: 'Bearer synthetic-transport-only', cookie: 'meta=transport-only' } } })); t.after(() => client.close());
  assert.ok((await client.listTools()).tools.some(value => value.name === 'v1.school.request'));
  assert.ok((await client.listResources()).resources.some(value => value.uri === service.openapi.resource));
  assert.deepEqual(JSON.parse((await client.readResource({ uri: service.openapi.resource })).contents[0].text), schema);
  assert.deepEqual(JSON.parse((await client.callTool({ name: service.openapi.describeTool, arguments: {} })).content[0].text), schema);
  const bodies = {
    '/create': 'aircraft_id=1&instructor_id=0&start_time=2030-01-02T10%3A30&duration=60&notes=synthetic%20%26%20literal',
    '/recurring/create': 'aircraft_id=1&day_of_week=2&start_time=10%3A30&duration_hours=1&start_date=2030-01-02',
    '/waitlist/join': 'aircraft_id=1&requested_date=2030-01-02&duration_hours=1&time_preference=morning',
  };
  const cases = [];
  for (const path of posts) {
    const failure = path === '/create' ? 200 : 302;
    for (const [mode, status, identity, csrf, extra] of [
      ['success', 302, true, true, { location: '/dashboard' }],
      ['unavailable', failure, true, true, failure === 302 ? { location: path.startsWith('/recurring') ? '/recurring' : '/waitlist' } : {}],
      ['login', 302, false, true, { location: '/auth/login' }],
      ['csrf-missing', 400, true, false, {}],
      ['csrf-invalid', 400, true, 'invalid', {}],
      ['bad-fields', failure, true, true, failure === 302 ? { location: '/' } : {}],
      ['read-failure', 500, true, true, {}],
      ['rate', 429, true, true, { 'retry-after': '9' }],
      ['body-bound', 413, true, true, {}],
      ['body-csrf', 302, true, false, { location: '/dashboard' }],
    ]) cases.push({ id: path + ':' + mode, method: 'POST', path, status,
      cookie: identity ? 'session=synthetic-student' : undefined,
      csrf: csrf ? 'synthetic-' + (csrf === 'invalid' ? 'invalid' : 'valid') : undefined,
      body: (mode === 'bad-fields' ? bodies[path].replace('aircraft_id=1', 'aircraft_id=not-a-number') : bodies[path]) + (mode === 'body-csrf' ? '&csrf_token=synthetic-form-token' : ''),
      response: 'Synthetic ' + mode, headers: extra });
  }
  for (const path of gets) cases.push({ id: path + ':HEAD', method: 'HEAD', path, status: 200, cookie: 'session=synthetic-student' });
  for (const path of options) cases.push({ id: path + ':OPTIONS', method: 'OPTIONS', path, status: 200, headers: { allow: path === '/create' ? 'GET, HEAD, POST, OPTIONS' : posts.includes(path) ? 'POST, OPTIONS' : 'GET, HEAD, OPTIONS' } });
  for (const value of cases) {
    selected = value;
    const headers = { ...(value.method === 'POST' ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(value.csrf ? { 'x-csrftoken': value.csrf } : {}) };
    const request = { method: value.method, redirect: 'manual', ...(value.body ? { body: value.body } : {}) };
    const direct = await fetch(origin + value.path, { ...request, headers: { ...headers, ...(value.cookie ? { cookie: value.cookie } : {}) } });
    const body = await direct.text(); assert.equal(direct.status, value.status, value.id);
    const http = await fetch(edge + '/api/v1/school' + value.path, { ...request, headers: { ...headers, cookie: 'aviation_tracking_session=other; ' + (value.cookie ? 'aviation_school_' + value.cookie : 'session=unscoped-must-not-pass') } });
    const mcp = await client.callTool({ name: 'v1.school.request', arguments: { method: value.method, path: value.path, headers: { ...headers, ...(value.cookie ? { cookie: value.cookie } : {}) }, ...(value.body ? { body: value.body } : {}) } });
    assert.equal(http.status, value.status, value.id); assert.equal(await http.text(), body, value.id);
    assert.equal(mcp.structuredContent.status, value.status, value.id); assert.equal(mcp.structuredContent.body, body, value.id);
    for (const name of ['content-type', 'allow', 'retry-after']) {
      assert.equal(http.headers.get(name), direct.headers.get(name), value.id + ':' + name);
      assert.equal(mcp.structuredContent.headers[name] || null, direct.headers.get(name), value.id + ':' + name);
    }
    if (value.headers?.location) {
      const expected = '/api/v1/school' + value.headers.location;
      assert.equal(http.headers.get('location'), expected); assert.equal(mcp.structuredContent.headers.location, expected);
    }
  }
  assert.equal(cases.length, 40); assert.equal(observed.length, 120);
});
