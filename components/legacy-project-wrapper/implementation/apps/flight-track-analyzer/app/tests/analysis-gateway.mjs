// Owned fixture: actual analysis gateway, only an explicit loopback upstream.
import { createServer } from 'node:http';
import { createGateway, contract } from '../../../meta-app/gateway.mjs';
const origin = process.argv[2];
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin ?? '')) throw new Error('Invalid fixture origin');
const service = contract.services.find(item => item.namespace === 'analysis');
const gateway = createGateway({ services: [service], bindings: { analysis: { origin } }, appHosts: false, timeoutMs: 8000 });
const server = createServer((req, res) => {
  void gateway.handle(req, res).then(handled => { if (!handled) { res.statusCode = 404; res.end(); } });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(JSON.stringify({ port: server.address().port }) + '\n'));
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  try { await gateway.close(); }
  finally { server.closeAllConnections(); server.close(() => process.exit(0)); }
}
process.once('SIGTERM', () => { void close(); });
process.once('SIGINT', () => { void close(); });
