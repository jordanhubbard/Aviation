import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';
import { expect, it } from 'vitest';

it('answers ordinary pings but terminates a queued automatic-pong flood', async () => {
  // Exercise the real localhost transport and dependency queue, with a tiny bound
  // so the regression does not need to consume substantial memory.
  const options = { host: '127.0.0.1', port: 0, maxPendingAutoPongs: 2 };
  const server = new WebSocketServer(options);
  await once(server, 'listening');
  const address = server.address();
  if (typeof address !== 'object' || !address) throw new Error('missing listener');
  const client = new WebSocket(`ws://127.0.0.1:${address.port}`);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await once(client, 'open');
    const pong = once(client, 'pong');
    client.ping('ordinary');
    expect((await pong)[0].toString()).toBe('ordinary');
    const closed = new Promise<void>((resolve, reject) => {
      client.once('close', () => resolve());
      timer = setTimeout(() => reject(new Error('pong flood remained open')), 1500);
    });
    // Coalesce the frames so receipt queues pongs before write callbacks run.
    const socket = (client as unknown as { _socket: import('node:net').Socket })._socket;
    socket.cork();
    for (let i = 0; i < 16; i++) client.ping(Buffer.alloc(125));
    socket.uncork();
    await closed;
  } finally {
    clearTimeout(timer);
    client.terminate();
    for (const peer of server.clients) peer.terminate();
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
