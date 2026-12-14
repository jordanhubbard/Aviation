import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { isIP } from 'node:net';
import { request as httpsRequest } from 'node:https';
import { createMcpHandler, McpServer, fromJsonSchema } from '@modelcontextprotocol/server';
import { toNodeHandler } from '@modelcontextprotocol/node';

export const contract = JSON.parse(readFileSync(new URL('./gateway-contract.json', import.meta.url)));
const methods = contract.requestSchema.properties.method.enum;
const MAX_MCP_BYTES = 4 * 1024 * 1024;
// Browser presentation is restricted to public aviation reads, never the general request API.
const aviationDataOrigins = new Set(['flight-planner', 'weather-briefing', 'preflight-check',
  'aviation-missions-app'].map(app => `https://${app}.jordanhubbard.net`));
function aviationDataMethod(dest) {
  if (!dest || dest.native || dest.ns !== 'planning') return null;
  const path = dest.path.split('?')[0];
  if (path === '/api/aviation-weather/route' || path === '/api/route-assessment') return 'POST';
  if (['/api/notams', '/api/notams/capabilities', '/api/notams/detail'].includes(path)) return 'GET';
  return /^\/api\/(aviation-weather\/(stations|winds-aloft|metar-consistency|cwa)|aviation-data\/(sources|nws\/(alerts|forecast)|faa\/airport-events|openaip\/(airports|airspaces|navaids|reporting-points|hotspots|obstacles)))$/.test(path) ? 'GET' : null;
}

const hop = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'proxy-connection', 'te', 'trailer', 'transfer-encoding', 'upgrade', 'host']);
export class GatewayError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
export function sendJson(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
  res.end(JSON.stringify(data));
}
function safePath(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || /[\\\x00-\x20#]/.test(path)) throw new GatewayError(400, 'invalid_path');
  let decoded = path.split('?')[0];
  for (let i = 0; i < 5; i++) {
    if (decoded.split('/').some(part => part === '.' || part === '..') || /[\\\x00-\x20?#]/.test(decoded) || decoded.startsWith('//')) throw new GatewayError(400, 'invalid_path');
    let next;
    try { next = decodeURIComponent(decoded); } catch { throw new GatewayError(400, 'invalid_path'); }
    if (next === decoded) return path;
    decoded = next;
  }
  throw new GatewayError(400, 'invalid_path');
}
function cleanHeaders(headers) {
  const excluded = new Set([...hop, ...String(headers.connection || '').toLowerCase().split(',').map(x => x.trim())]);
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !excluded.has(name.toLowerCase()) && !name.toLowerCase().startsWith('x-forwarded-') && name.toLowerCase() !== 'forwarded'));
}
function cookiePrefix(ns) { return `aviation_${ns}_`; }
function inboundCookies(value, ns) {
  return String(value || '').split(';').map(x => x.trim()).filter(x => x.startsWith(cookiePrefix(ns))).map(x => x.slice(cookiePrefix(ns).length)).join('; ');
}
function outboundCookie(value, ns, binding) {
  const parts = value.split(';');
  parts[0] = cookiePrefix(ns) + parts[0].trim();
  let path = parts.find(x => /^\s*path=/i.test(x))?.split('=').slice(1).join('=').trim() || '/';
  if (binding.basePath && path === binding.basePath) path = '/';
  else if (binding.basePath && path.startsWith(binding.basePath + '/')) path = path.slice(binding.basePath.length);
  path = binding.adapter.location?.(path) || path;
  if (!path.startsWith('/')) path = '/';
  return [...parts.filter((x, i) => i === 0 || !/^\s*(domain|path)=/i.test(x)), ` Path=${binding.service.http}${path}`].join(';');
}
export function openapi(services = contract.services) {
  return { openapi: '3.1.0', info: { title: 'Aviation edge gateway', version: contract.version, description: contract.compatibility },
    paths: Object.fromEntries(services.map(service => [`${service.http}/{path}`, Object.fromEntries(methods.filter(x => x !== 'HEAD' && x !== 'OPTIONS').map(method => [method.toLowerCase(), {
      operationId: `${service.namespace}_${method.toLowerCase()}`, description: 'Service-relative path includes its native API prefix. See service discovery for direct APIs. HTTP response bytes and status are preserved.',
      ...( ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) ? { requestBody: { required: false, content: { 'application/json': { schema: {} }, 'application/octet-stream': { schema: { type: 'string', format: 'binary' } }, 'multipart/form-data': { schema: { type: 'object', additionalProperties: true } } } } } : {}),
      'x-aviation-catch-all': true,
      parameters: [{ name: 'path', in: 'path', required: true, schema: { type: 'string' }, description: 'Catch-all service path, including slash-separated segments and its API prefix.' }],
      responses: { default: { description: 'Upstream status, headers and body, or a JSON gateway error.' } },
    }]))])), components: { schemas: { ServiceRequest: contract.requestSchema, ServiceResponse: contract.responseSchema } } };
}
export function createGateway({ services = contract.services, bindings = JSON.parse(process.env.AVIATION_GATEWAY_BINDINGS || '{}'), adapters = {}, timeoutMs = 180000, appHosts = process.env.AVIATION_GATEWAY_APP_HOSTS === '1', allowedHosts = ['meta-app.jordanhubbard.net', 'localhost', '127.0.0.1', '[::1]'] } = {}) {
  const profile = { ...contract, services };
  const registry = new Map();
  const sockets = new Set();
  const publicHosts = new Map(profile.services.filter(service => service.nativeHost !== false).map(service => [new URL(service.direct).host, service.namespace]));
  if (publicHosts.size !== profile.services.filter(service => service.nativeHost !== false).length) throw new Error('Each native host must have exactly one owner');
  if (new Set(profile.services.map(service => service.namespace)).size !== profile.services.length || new Set(profile.services.map(service => service.http)).size !== profile.services.length) throw new Error('Duplicate gateway namespace or HTTP prefix');
  for (const key of Object.keys(bindings)) if (!profile.services.some(s => s.namespace === key)) throw new Error(`Unknown gateway namespace: ${key}`);
  for (const service of profile.services) {
    const binding = bindings[service.namespace] || {};
    if (service.nativeHost !== undefined && typeof service.nativeHost !== 'boolean') throw new Error('Invalid native host ownership');
    if (service.websocket !== undefined && typeof service.websocket !== 'boolean') throw new Error('Invalid WebSocket exposure');
    const apiVersion = service.apiVersion || profile.apiVersion;
    if (!/^v[1-9][0-9]*$/.test(apiVersion) || !new RegExp('^/api/' + apiVersion + '/[a-z][a-z0-9-]*$').test(service.http)) throw new Error('Invalid versioned service HTTP prefix');
    const direct = new URL(service.direct);
    if (direct.username || direct.password || direct.search || direct.hash || direct.pathname !== (service.upstreamBasePath || '/')) throw new Error('Invalid direct service URL');
    const origin = new URL(binding.origin || direct.origin);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash || origin.pathname !== '/') throw new Error('Gateway origins must be plain HTTP(S) origins');
    const websocketOrigin = binding.websocketOrigin ? new URL(binding.websocketOrigin) : origin;
    if (!['http:', 'https:'].includes(websocketOrigin.protocol) || websocketOrigin.username || websocketOrigin.password || websocketOrigin.search || websocketOrigin.hash || websocketOrigin.pathname !== '/') throw new Error('WebSocket origins must be plain HTTP(S) origins');
    const basePath = binding.basePath ?? service.upstreamBasePath ?? '';
    if (service.upstreamBasePath && basePath !== service.upstreamBasePath) throw new Error('Versioned provider prefix must remain confined');
    if (basePath && (safePath(basePath) !== basePath || basePath.includes('?') || basePath.endsWith('/'))) throw new Error('Invalid gateway basePath');
    const adapterId = binding.adapter || 'identity';
    const adapter = adapterId === 'identity' ? {} : adapters[adapterId];
    if (!adapter) throw new Error(`Unknown gateway adapter: ${adapterId}`);
    registry.set(service.namespace, { service, origin, websocketOrigin, basePath, adapter });
  }
  if (appHosts && [...registry.values()].some(binding => !bindings[binding.service.namespace]?.origin || [binding.origin, binding.websocketOrigin].some(origin => publicHosts.has(origin.host) || origin.hostname === 'meta-app.jordanhubbard.net'))) {
    throw new Error('Application ingress requires explicit private bindings for every service, distinct from public ingress hosts');
  }
  for (const { service } of registry.values()) {
    if (service.pageNamespace) {
      const pages = registry.get(service.pageNamespace)?.service;
      if (!pages || pages.nativeHost === false || pages.app !== service.app || new URL(pages.direct).origin !== new URL(service.direct).origin)
        throw new Error('Page namespace must belong to the same application origin');
    }
  }
  function destination(req) {
    const nativeNamespace = appHosts && publicHosts.get(req.headers.host);
    if (nativeNamespace) return { ns: nativeNamespace, path: req.url, native: true };
    const declared = profile.services.find(service => req.url === service.http || req.url.startsWith(service.http + '/') || req.url.startsWith(service.http + '?'));
    if (declared) {
      const suffix = req.url.slice(declared.http.length);
      return { ns: declared.namespace, path: suffix && !suffix.startsWith('?') ? suffix : '/' + suffix, native: false };
    }
    const match = /^\/api\/v1\/([^/?]+)(\/[^?]*)?(\?.*)?$/.exec(req.url);
    // A v2 catalog key never creates an undeclared v1 alias.
    return match && { ns: registry.has(match[1]) ? '' : match[1], path: (match[2] || '/') + (match[3] || ''), native: false };
  }
  function clientIp(req) {
    // Only a loopback reverse proxy may provide client addressing. Caddy appends
    // the actual client after any untrusted values; never trust the first value.
    const value = String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim();
    return appHosts && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress) && isIP(value) ? value : undefined;
  }
  async function route(ns, path, method, headers = {}, body, scopedCookies = true, address, websocket = false) {
    let binding = registry.get(ns);
    if (!binding) throw new GatewayError(404, 'unknown_namespace');
    if (websocket) binding = { ...binding, origin: binding.websocketOrigin };
    safePath(path);
    if (!methods.includes(method)) throw new GatewayError(405, 'unsupported_method');
    const changed = await binding.adapter.request?.({ path, method, headers, body }) || { path, method, headers, body };
    safePath(changed.path);
    const target = new URL(binding.origin.origin + binding.basePath + changed.path);
    const outgoing = cleanHeaders(changed.headers);
    // Providers see their canonical public host even with private bindings.
    outgoing.host = new URL(binding.service.direct).host;
    outgoing['x-forwarded-host'] = outgoing.host;
    outgoing['x-forwarded-proto'] = 'https';
    if (address) outgoing['x-forwarded-for'] = address;
    if (scopedCookies) {
      const cookie = inboundCookies(outgoing.cookie, ns);
      delete outgoing.cookie;
      if (cookie) outgoing.cookie = cookie;
    }
    // Node does not default every method (notably DELETE) to a framed body.
    // Recompute buffered byte lengths and frame streams locally after stripping
    // incoming hop-by-hop encoding. Never carry adapter-stale length aliases.
    const lengths = Object.keys(outgoing).filter(name => name.toLowerCase() === 'content-length');
    const buffered = typeof changed.body === 'string' || Buffer.isBuffer(changed.body);
    if (changed.body !== body || buffered) for (const name of lengths) delete outgoing[name];
    if (buffered) outgoing['content-length'] = String(Buffer.byteLength(changed.body));
    else if (changed.body?.pipe && !Object.keys(outgoing).some(name => name.toLowerCase() === 'content-length')) {
      const incoming = Object.fromEntries(Object.entries(changed.headers || {}).map(([name, value]) => [name.toLowerCase(), value]));
      if (changed.body !== body || incoming['transfer-encoding'] || Number(incoming['content-length']) > 0)
        outgoing['transfer-encoding'] = 'chunked';
    }
    return { binding, target, method: changed.method, headers: outgoing, body: changed.body };
  }
  function responseHeaders(ns, binding, upstream, scopedCookies, target, native = false) {
    const headers = cleanHeaders(upstream.headers);
    headers['x-aviation-gateway'] = binding.service.apiVersion || profile.apiVersion;
    headers['x-aviation-namespace'] = ns;
    if (scopedCookies && headers['set-cookie']) headers['set-cookie'] = headers['set-cookie'].map(value => outboundCookie(value, ns, binding));
    if (headers.location && !native) {
      const location = new URL(headers.location, target);
      if ([binding.origin.origin, new URL(binding.service.direct).origin].includes(location.origin)) {
        if (!binding.basePath || location.pathname === binding.basePath || location.pathname.startsWith(binding.basePath + '/')) {
          const path = (location.pathname.slice(binding.basePath.length) || '/') + location.search + location.hash;
          headers.location = `${binding.service.http}${binding.adapter.location?.(path) || path}`;
        } else if (binding.service.pageNamespace) {
          const pages = registry.get(binding.service.pageNamespace).service;
          headers.location = pages.http + location.pathname + location.search + location.hash;
        }
      }
    }
    return headers;
  }
  async function exchange(ns, path, method, headers, body, signal, scopedCookies = true, native = false, address) {
    const routed = await route(ns, path, method, headers, body, scopedCookies, address);
    return new Promise((resolve, reject) => {
      const { binding, target } = routed;
      const request = (target.protocol === 'https:' ? httpsRequest : httpRequest)(target, { method: routed.method, headers: routed.headers, signal }, upstream => {
        try { resolve({ upstream, headers: responseHeaders(ns, binding, upstream, scopedCookies, target, native), adapter: binding.adapter, request }); }
        catch { upstream.resume(); reject(new GatewayError(502, 'invalid_upstream_headers')); }
      });
      // Whole exchange deadline, including an upstream that trickles forever.
      const timer = setTimeout(() => request.destroy(new GatewayError(504, 'upstream_timeout')), timeoutMs);
      request.once('close', () => clearTimeout(timer));
      request.once('error', reject);
      if (routed.body?.pipe) { routed.body.once('error', error => request.destroy(error)); routed.body.pipe(request); } else request.end(routed.body);
    });
  }
  async function invoke(ns, args, signal) {
    try {
      const headers = Object.fromEntries(Object.entries(args.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
      if (args.body !== undefined && args.body_base64 !== undefined) throw new GatewayError(400, 'ambiguous_body');
      delete headers['content-length'];
      const body = args.body_base64 !== undefined ? Buffer.from(args.body_base64, 'base64') : args.body;
      if (body !== undefined && Buffer.byteLength(body) > MAX_MCP_BYTES) throw new GatewayError(413, 'body_too_large');
      const result = await exchange(ns, args.path, args.method || 'GET', headers, body, signal, false);
      let size = 0;
      const chunks = [];
      for await (const chunk of result.upstream) {
        size += chunk.length;
        if (size > MAX_MCP_BYTES) { result.request.destroy(); throw new GatewayError(502, 'response_too_large'); }
        chunks.push(chunk);
      }
      let bytes = Buffer.concat(chunks);
      if (result.adapter.response) {
        bytes = Buffer.from(await result.adapter.response(bytes, result.headers));
        delete result.headers['content-length']; delete result.headers['content-encoding'];
      }
      if (bytes.length > MAX_MCP_BYTES) throw new GatewayError(502, 'response_too_large');
      const textCandidate = String(result.headers['content-encoding'] || 'identity').toLowerCase() === 'identity'
        && /json|text\/|xml|javascript/.test(result.headers['content-type'] || '');
      const utf8 = textCandidate ? bytes.toString('utf8') : null;
      const text = utf8 !== null && Buffer.from(utf8).equals(bytes);
      return { status: result.upstream.statusCode, headers: Object.fromEntries(Object.entries(result.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : String(v)])), body: text ? utf8 : bytes.toString('base64'), bodyEncoding: text ? 'utf8' : 'base64' };
    } catch (error) {
      return { status: error.status || 502, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: error instanceof GatewayError ? error.code : 'upstream_unavailable' } }), bodyEncoding: 'utf8' };
    }
  }
  const mcp = createMcpHandler(() => {
    const server = new McpServer({ name: 'aviation-edge', version: profile.version });
    for (const service of profile.services) server.registerTool(service.mcpTool, {
      description: `Call the stable ${service.apiVersion || profile.apiVersion} ${service.namespace} service API. ${service.description} Explicit service credentials required where the upstream requires authentication. Response status/headers/body are preserved; use HTTP for streaming or responses above 4 MiB.`,
      inputSchema: fromJsonSchema(profile.requestSchema), outputSchema: fromJsonSchema(profile.responseSchema),
    }, async (args, ctx) => {
      const value = await invoke(service.namespace, args, ctx.signal);
      return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: value, isError: value.status >= 400 };
    });
    for (const service of profile.services.filter(s => s.openapi)) {
      async function describe(signal) {
        const result = await invoke(service.namespace, { path: service.openapi.path, method: 'GET', headers: { 'accept-encoding': 'identity' } }, signal);
        if (result.status !== 200) throw new Error(`Service schema unavailable (HTTP ${result.status})`);
        let bytes = result.bodyEncoding === 'base64' ? Buffer.from(result.body, 'base64') : Buffer.from(result.body);
        const encoding = result.headers['content-encoding'];
        if (encoding === 'gzip') bytes = gunzipSync(bytes, { maxOutputLength: MAX_MCP_BYTES });
        else if (encoding === 'deflate') bytes = inflateSync(bytes, { maxOutputLength: MAX_MCP_BYTES });
        else if (encoding === 'br') bytes = brotliDecompressSync(bytes, { maxOutputLength: MAX_MCP_BYTES });
        else if (encoding && encoding !== 'identity') throw new Error('Unsupported service schema encoding');
        const schema = JSON.parse(bytes.toString('utf8'));
        if (!schema.openapi || !schema.paths) throw new Error('Invalid service OpenAPI schema');
        return schema;
      }
      server.registerResource(`${service.namespace}-openapi`, service.openapi.resource,
        { mimeType: 'application/json', description: `Full ${service.namespace} operation paths, parameters and response schemas` },
        async (uri, ctx) => ({ contents: [{ uri: String(uri), mimeType: 'application/json', text: JSON.stringify(await describe(ctx.signal)) }] }));
      server.registerTool(service.openapi.describeTool, {
        description: `Discover the full ${service.namespace} API before calling ${service.mcpTool}. ${service.description} Returns current OpenAPI operation paths, parameters and input/output schemas. Use the documented operation path exactly as shown; a registered provider base prefix is applied automatically.`,
        inputSchema: fromJsonSchema({ type: 'object', properties: {}, additionalProperties: false }),
      }, async (_args, ctx) => {
        const schema = await describe(ctx.signal);
        return { content: [{ type: 'text', text: JSON.stringify(schema) }] };
      });
    }
    server.registerResource('services', 'aviation://v1/services', { mimeType: 'application/json', description: 'Versioned service catalog and compatibility policy' }, async uri => ({ contents: [{ uri: String(uri), mimeType: 'application/json', text: JSON.stringify(profile) }] }));
    server.registerResource('openapi', 'aviation://v1/openapi', { mimeType: 'application/json' }, async uri => ({ contents: [{ uri: String(uri), mimeType: 'application/json', text: JSON.stringify(openapi(profile.services)) }] }));
    return server;
  });
  const nodeMcp = toNodeHandler(mcp);
  function retiredRequest(req) {
    const pathname = req.url.split('?')[0];
    let hostname;
    try { hostname = new URL(`http://${req.headers.host}`).hostname; } catch { hostname = ''; }
    return (contract.retiredServices || []).some(service =>
      (service.hostname && hostname === service.hostname) ||
      pathname === service.http || pathname.startsWith(service.http + '/'));
  }
  async function handle(req, res) {
    const pathname = req.url.split('?')[0];
    if (retiredRequest(req)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Connection', 'close');
      sendJson(res, 410, { error: { code: 'service_retired' } });
      return true;
    }
    const dest = destination(req);
    if (!dest?.native && pathname === '/mcp') {
      let host, origin;
      try { host = new URL(`http://${req.headers.host}`).hostname; origin = req.headers.origin && new URL(req.headers.origin); } catch { sendJson(res, 403, { error: { code: 'invalid_origin' } }); return true; }
      if (!allowedHosts.includes(host) || (origin && !profile.services.some(s => s.direct === origin.origin) && !['https://meta-app.jordanhubbard.net', 'http://localhost', 'http://127.0.0.1'].includes(origin.origin))) { sendJson(res, 403, { error: { code: 'origin_not_allowed' } }); return true; }
      await nodeMcp(req, res); return true;
    }
    if (!dest?.native && (pathname === '/api/v1/services' || pathname === '/api/v1/openapi.json')) {
      if (!['GET', 'HEAD'].includes(req.method)) sendJson(res, 405, { error: { code: 'method_not_allowed' } });
      else if (req.method === 'HEAD') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(); }
      else sendJson(res, 200, pathname.endsWith('services') ? profile : openapi(profile.services));
      return true;
    }
    if (!dest) return false;
    const dataMethod = aviationDataMethod(dest);
    const cors = dataMethod && req.headers.origin && req.headers.origin !== 'https://meta-app.jordanhubbard.net';
    if (cors) {
      if (!aviationDataOrigins.has(req.headers.origin)) { sendJson(res, 403, { error: { code: 'origin_not_allowed' } }); return true; }
      res.setHeader('Access-Control-Allow-Origin', req.headers.origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        const requested = String(req.headers['access-control-request-headers'] || '').toLowerCase().split(',').map(h => h.trim()).filter(Boolean);
        if (req.headers['access-control-request-method'] !== dataMethod || requested.some(h => h !== 'content-type')) {
          sendJson(res, 403, { error: { code: 'cors_request_not_allowed' } }); return true;
        }
        res.writeHead(204, { 'Access-Control-Allow-Methods': dataMethod, 'Access-Control-Allow-Headers': 'Content-Type' }); res.end(); return true;
      }
      if (req.method !== dataMethod) { sendJson(res, 405, { error: { code: 'method_not_allowed' } }); return true; }
    }
    const controller = new AbortController();
    const abort = () => { if (!res.writableFinished) controller.abort(); };
    res.once('close', abort);
    try {
      const headers = { ...req.headers };
      if (cors) { delete headers.cookie; delete headers.authorization; }
      const result = await exchange(dest.ns, dest.path, req.method, headers, req, controller.signal, !dest.native, dest.native, clientIp(req));
      if (cors) {
        for (const key of Object.keys(result.headers)) if (key.startsWith('access-control-')) delete result.headers[key];
        delete result.headers['set-cookie'];
        result.headers.vary = [result.headers.vary, 'Origin'].filter(Boolean).join(', ');
      }
      if (result.adapter.response) {
        let size = 0; const chunks = [];
        for await (const chunk of result.upstream) { size += chunk.length; if (size > MAX_MCP_BYTES) throw new GatewayError(502, 'response_too_large'); chunks.push(chunk); }
        const bytes = Buffer.from(await result.adapter.response(Buffer.concat(chunks), result.headers));
        delete result.headers['content-length']; delete result.headers['content-encoding'];
        res.writeHead(result.upstream.statusCode, result.headers); res.end(bytes);
      } else {
        res.writeHead(result.upstream.statusCode, result.headers);
        result.upstream.once('error', () => res.destroy());
        result.upstream.pipe(res);
      }
    } catch (error) {
      if (!res.headersSent) sendJson(res, error.status || 502, { error: { code: error instanceof GatewayError ? error.code : 'upstream_unavailable' } });
      else res.destroy();
    }
    return true;
  }
  async function upgrade(req, socket, head) {
    let request;
    let responseStarted = false;
    sockets.add(socket);
    socket.once('close', () => { sockets.delete(socket); request?.destroy(); });
    socket.once('error', () => { request?.destroy(); socket.destroy(); });
    const fail = (status, code) => {
      if (responseStarted) { socket.destroy(); return; }
      if (!socket.destroyed) socket.end(`HTTP/1.1 ${status} Gateway Error\r\nConnection: close\r\nContent-Type: application/json\r\n${status === 410 ? 'Cache-Control: no-store\r\n' : ''}\r\n${JSON.stringify({ error: { code } })}`);
    };
    try {
      if (retiredRequest(req)) { fail(410, 'service_retired'); return; }
      const dest = destination(req);
      if (!dest) throw new GatewayError(404, 'unknown_api_route');
      if (req.method !== 'GET' || req.headers.upgrade?.toLowerCase() !== 'websocket') throw new GatewayError(400, 'invalid_upgrade');
      const service = registry.get(dest.ns)?.service;
      if (!service) throw new GatewayError(404, 'unknown_namespace');
      if (service.websocket === false) throw new GatewayError(404, 'websocket_unavailable');
      if (req.headers.origin && ![service.direct, 'https://meta-app.jordanhubbard.net'].includes(req.headers.origin)) throw new GatewayError(403, 'origin_not_allowed');
      const routed = await route(dest.ns, dest.path, 'GET', req.headers, undefined, !dest.native, clientIp(req), true);
      if (socket.destroyed) return;
      const { binding, target } = routed;
      request = (target.protocol === 'https:' ? httpsRequest : httpRequest)(target, {
        method: 'GET', headers: { ...routed.headers, connection: 'Upgrade', upgrade: 'websocket' },
      });
      const timer = setTimeout(() => request.destroy(new GatewayError(504, 'upstream_timeout')), timeoutMs);
      const cancel = () => request.destroy();
      socket.once('close', cancel);
      socket.once('error', cancel);
      request.once('error', error => { clearTimeout(timer); fail(error.status || 502, error instanceof GatewayError ? error.code : 'upstream_unavailable'); });
      request.once('close', () => clearTimeout(timer));
      request.once('response', upstream => {
        const headers = responseHeaders(dest.ns, binding, upstream, !dest.native, target, dest.native);
        headers.connection = 'close';
        socket.write(`HTTP/1.1 ${upstream.statusCode} ${upstream.statusMessage}\r\n${Object.entries(headers).flatMap(([name, value]) => (Array.isArray(value) ? value : [value]).map(item => `${name}: ${item}\r\n`)).join('')}\r\n`);
        responseStarted = true;
        upstream.once('error', () => socket.destroy());
        upstream.pipe(socket);
      });
      request.once('upgrade', (upstream, peer, upstreamHead) => {
        clearTimeout(timer);
        socket.removeListener('close', cancel);
        socket.removeListener('error', cancel);
        if (socket.destroyed) { peer.destroy(); return; }
        try {
          const headers = responseHeaders(dest.ns, binding, upstream, !dest.native, target, dest.native);
          headers.connection = 'Upgrade'; headers.upgrade = 'websocket';
          socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(headers).flatMap(([name, value]) => (Array.isArray(value) ? value : [value]).map(item => `${name}: ${item}\r\n`)).join('')}\r\n`);
          responseStarted = true;
          for (const connection of [socket, peer]) {
            sockets.add(connection);
            connection.once('close', () => { sockets.delete(connection); socket.destroy(); peer.destroy(); });
            connection.once('error', () => { socket.destroy(); peer.destroy(); });
          }
          if (upstreamHead.length) socket.write(upstreamHead);
          if (head.length) peer.write(head);
          socket.pipe(peer); peer.pipe(socket);
        } catch { peer.destroy(); fail(502, 'invalid_upstream_headers'); }
      });
      request.end();
    } catch (error) { request?.destroy(); fail(error.status || 502, error instanceof GatewayError ? error.code : 'upstream_unavailable'); }
  }
  return { handle, invoke, upgrade, close: () => { for (const socket of sockets) socket.destroy(); return mcp.close(); } };
}
