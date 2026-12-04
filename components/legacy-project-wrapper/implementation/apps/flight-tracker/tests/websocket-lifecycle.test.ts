import { once } from 'node:events';
import { WebSocket, type WebSocketServer } from 'ws';
import { expect, it } from 'vitest';
import { FlightWebSocketServer } from '../src/websocket-server';
it('observes actual owned listener and peer closure with the service-stop code', async () => {
  const owner = new FlightWebSocketServer(0);
  const listener = (owner as unknown as { wss: WebSocketServer }).wss;
  await once(listener, 'listening');
  const address = listener.address();
  if (!address || typeof address === 'string') throw Error('No owned fixture listener');
  const client = new WebSocket(`ws://127.0.0.1:${address.port}`);
  try {
    await once(client, 'open');
    const closed = once(client, 'close');
    await owner.close();
    const [code] = await closed;
    expect(code).toBe(1001); expect(listener.address()).toBeNull();
  } finally {
    client.terminate();
    if (listener.address()) await owner.close();
  }
});
