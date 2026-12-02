// Owned synthetic fixture: one actual gateway namespace, no external origins.
import { createServer } from 'node:http';
import { createGateway, contract } from '../../meta-app/gateway.mjs';
const origin = process.argv[2];
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin ?? '')) throw new Error('Invalid fixture origin');
const service = contract.services.find(item => item.namespace === 'planning');
const gateway = createGateway({ services: [service], bindings: { planning: { origin } }, appHosts: false, timeoutMs: 3000 });
const server = createServer((req, res) => {
  void gateway.handle(req, res).then(handled => { if (!handled) { res.statusCode = 404; res.end(); } });
});
server.listen(0, '127.0.0.1', () => {
  process.stdout.write(JSON.stringify({ port: server.address().port }) + '\n');
});
let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  try { await gateway.close(); }
  finally { server.closeAllConnections(); server.close(() => process.exit(0)); }
}
process.once('SIGTERM', () => { void close(); });
process.once('SIGINT', () => { void close(); });
