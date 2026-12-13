import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createGateway, contract, sendJson } from './gateway.mjs';
import { createRidesApp } from '../pilot-rides/server.mjs';

const declared = contract.services.find(service => service.namespace === 'rides');
const schemaFile = JSON.parse(readFileSync(new URL('../pilot-rides/openapi.json', import.meta.url), 'utf8'));

async function listen(t, server) {
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}
async function fixture(t) {
  const { server } = await createRidesApp({ now: () => new Date('2026-12-14T12:00:00Z') });
  const origin = await listen(t, server);
  const gateway = createGateway({ services: [declared], bindings: { rides: { origin } }, appHosts: false });
  t.after(() => gateway.close());
  const edge = await listen(t, createServer(async (req, res) => { if (!await gateway.handle(req, res)) sendJson(res, 404, {}); }));
  return { origin, edge };
}
const body = (overrides = {}) => ({
  requester: { name: 'Pat Pilot', contact: 'pat@example.test' }, purpose: 'ferry', from: 'KPAO', to: 'KSQL',
  earliestDate: '2026-12-20', aircraft: { type: 'Piper PA-28-181', tailNumber: 'N123AB' },
  volunteerFliesAircraft: true, paysExpenses: true, ...overrides,
});
const json = { 'content-type': 'application/json' };

test('the contract registers the standalone service under the rides namespace', () => {
  assert.equal(declared.app, 'pilot-rides');
  assert.equal(declared.http, '/api/v1/rides');
  assert.equal(declared.mcpTool, 'v1.rides.request');
  assert.equal(declared.openapi.describeTool, 'v1.rides.describe');
  assert.equal(declared.openapi.resource, 'aviation://v1/rides/openapi');
  assert.equal(declared.direct, 'https://pilot-rides.jordanhubbard.net');
});

test('HTTP and MCP expose the same published OpenAPI document', async t => {
  const { edge, origin } = await fixture(t);
  const direct = await (await fetch(origin + '/api/openapi.json')).json();
  assert.deepEqual(direct, schemaFile);
  const viaGateway = await (await fetch(edge + declared.openapi.http)).json();
  assert.deepEqual(viaGateway, schemaFile);
  const client = new Client({ name: 'rides-fixture', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  for (const name of ['v1.rides.request', 'v1.rides.describe']) assert.ok(tools.some(tool => tool.name === name), name);
  assert.deepEqual(JSON.parse((await client.callTool({ name: declared.openapi.describeTool, arguments: {} })).content[0].text), schemaFile);
  assert.deepEqual(JSON.parse((await client.readResource({ uri: declared.openapi.resource })).contents[0].text), schemaFile);
});

test('every operation documented in the schema is implemented by the service', async t => {
  const { origin } = await fixture(t);
  const created = await (await fetch(origin + '/api/requests', { method: 'POST', headers: json, body: JSON.stringify(body()) })).json();
  const requestId = created.request.id;
  const offered = await (await fetch(`${origin}/api/requests/${requestId}/offers`, { method: 'POST', headers: json,
    body: JSON.stringify({ volunteer: { name: 'Vic', contact: 'vic@example.test' }, providesAircraft: false }) })).json();
  const offerId = offered.offer.id;
  const methods = ['get', 'post', 'put', 'patch', 'delete'];
  let checked = 0;
  for (const [template, item] of Object.entries(schemaFile.paths)) {
    for (const method of methods.filter(name => item[name])) {
      const path = template.replace('{requestId}', requestId).replace('{offerId}', offerId);
      const response = await fetch(origin + path, { method: method.toUpperCase(), headers: json, ...(method === 'post' ? { body: '{}' } : {}) });
      assert.ok(![404, 405, 501].includes(response.status) || (response.status === 404 && path.endsWith('/offers')),
        `${method.toUpperCase()} ${template} is documented but answers ${response.status}`);
      checked += 1;
    }
  }
  assert.ok(checked >= 12, `expected the full operation set, checked ${checked}`);
  // Methods the schema does not document stay refused.
  assert.equal((await fetch(`${origin}/api/requests/${requestId}`, { method: 'DELETE' })).status, 404);
});

test('capability tokens travel as caller Bearer authorization over HTTP and MCP', async t => {
  const { edge } = await fixture(t);
  const created = await fetch(edge + '/api/v1/rides/api/requests', { method: 'POST', headers: json, body: JSON.stringify(body()) });
  assert.equal(created.status, 201);
  const { request, manageToken } = await created.json();
  assert.equal(created.headers.get('cache-control'), 'no-store');
  const manage = edge + `/api/v1/rides/api/requests/${request.id}/manage`;
  assert.equal((await fetch(manage)).status, 403);
  const ok = await fetch(manage, { headers: { authorization: `Bearer ${manageToken}` } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).requester.contact, 'pat@example.test');

  const client = new Client({ name: 'rides-fixture', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(edge + '/mcp')));
  t.after(() => client.close());
  const path = `/api/requests/${request.id}/manage`;
  const denied = await client.callTool({ name: 'v1.rides.request', arguments: { path } });
  assert.equal(denied.structuredContent.status, 403);
  const tool = await client.callTool({ name: 'v1.rides.request', arguments: { path, headers: { authorization: `Bearer ${manageToken}` } } });
  assert.equal(tool.structuredContent.status, 200);
  assert.equal(JSON.parse(tool.structuredContent.body).requester.contact, 'pat@example.test');
  const list = await client.callTool({ name: 'v1.rides.request', arguments: { path: '/api/requests' } });
  assert.equal(list.structuredContent.status, 200);
  assert.ok(!list.structuredContent.body.includes('pat@example.test'), 'public list must not expose contact details');
  assert.ok(!list.structuredContent.body.includes(manageToken));
});

test('aircraft and expense fields keep their contract through the gateway', async t => {
  const { edge } = await fixture(t);
  const bad = await fetch(edge + '/api/v1/rides/api/requests', { method: 'POST', headers: json, body: JSON.stringify(body({ aircraft: { type: 'Piper' }, volunteerFliesAircraft: undefined })) });
  assert.equal(bad.status, 422);
  const fields = (await bad.json()).fields;
  assert.equal(fields['aircraft.tailNumber'], 'required');
  assert.equal(fields.volunteerFliesAircraft, 'must be true or false');
  const created = await (await fetch(edge + '/api/v1/rides/api/requests', { method: 'POST', headers: json, body: JSON.stringify(body({ volunteerFliesAircraft: false, paysExpenses: false })) })).json();
  assert.equal(created.request.paysExpenses, false);
  assert.equal(created.request.volunteerFliesAircraft, false);
  const noTail = await fetch(`${edge}/api/v1/rides/api/requests/${created.request.id}/offers`, { method: 'POST', headers: json,
    body: JSON.stringify({ volunteer: { name: 'Vic', contact: 'v' }, providesAircraft: true, ownAircraft: { type: 'C172' } }) });
  assert.equal(noTail.status, 422);
  assert.equal((await noTail.json()).fields['ownAircraft.tailNumber'], 'required');
});
