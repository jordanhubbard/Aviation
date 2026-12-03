#!/usr/bin/env node
/** Managed application entrypoint: one shared broker beside any backend worker pool. */
import { parseArgs } from 'node:util';
import { createExplanationRuntime } from './runtime.js';
import { startExplanationServer } from './server.js';
import { superviseApplication } from './supervise.js';

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    app: { type: 'string' }, port: { type: 'string', default: '0' },
    host: { type: 'string', default: '127.0.0.1' }, 'static-root': { type: 'string' },
  } });
  const appId = values.app ?? process.env.AVIATION_APP_ID;
  if (!appId) throw new Error('Application identity is required');
  const runtime = createExplanationRuntime(appId);
  const broker = await startExplanationServer(runtime.client, { host: values.host,
    port: Number(values.port), staticRoot: values['static-root'], middleware: runtime.middleware });
  const supervision = superviseApplication(positionals, {
    environment: { ...process.env, AVIATION_APP_ID: appId, AVIATION_EXPLAIN_BROKER_URL: broker.url },
    close: async () => { runtime.close(); await broker.close(); },
    childStarted: pid => console.log(JSON.stringify({ schema: 'aviation/explanation-child-started@1', app_id: appId, pid })),
    childExit: child => console.log(JSON.stringify({ schema: 'aviation/explanation-child-exit@1', app_id: appId, ...child })),
  });
  console.log(JSON.stringify({ schema: 'aviation/explanation-broker-ready@1', app_id: appId, url: broker.url }));
  const outcome = await supervision;
  console.log(JSON.stringify({ schema: 'aviation/explanation-broker-exit@1', app_id: appId, ...outcome }));
  process.exitCode = outcome.exitCode;
}

if (require.main === module) {
  main().catch(() => { console.error('The shared explanation runtime could not start.'); process.exitCode = 1; });
}
