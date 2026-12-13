import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { FlightWebSocketServer } from '../src/websocket-server';

describe('Flight Tracker WebSocket input boundary', () => {
  let server: FlightWebSocketServer;
  let url: string;
  let log: ReturnType<typeof vi.spyOn>;
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(async () => {
    log = vi.spyOn(console, 'log').mockImplementation(() => {});
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    server = new FlightWebSocketServer(0);
    const listener = (server as unknown as { wss: WebSocketServer }).wss;
    if (!listener.address()) await once(listener, 'listening');
    const address = listener.address() as AddressInfo;
    expect(address.address).toBe('127.0.0.1');
    url = `ws://127.0.0.1:${address.port}`;
  });
  afterEach(async () => {
    await server?.close();
    vi.restoreAllMocks();
  });
  async function connect() {
    const client = new WebSocket(url);
    await once(client, 'open');
    return client;
  }
  function nextType(client: WebSocket, type: string): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const onMessage = (data: Buffer) => {
        const parsed = JSON.parse(data.toString());
        if (parsed.type === type) { cleanup(); resolve(parsed); }
      };
      const onClose = () => { cleanup(); reject(new Error('Peer closed before broadcast')); };
      const cleanup = () => {
        client.off('message', onMessage);
        client.off('close', onClose);
      };
      client.on('message', onMessage);
      client.on('close', onClose);
    });
  }
  it('identifies connection status without claiming observed system health', async () => {
    const client = new WebSocket(url);
    const frame = once(client, 'message');
    const [data] = await frame;
    expect(JSON.parse(data.toString())).toEqual({ type: 'CONNECTION_STATUS', source: 'transport',
      message: 'Connected to Flight Tracker WebSocket transport' });
    client.terminate();
  });
  it.each(['{', 'null', '[]', '1', '"text"', '{"type":42}'])
    ('closes only the invalid peer for %s', async (input) => {
      const good = await connect();
      const bad = await connect();
      const closed = once(bad, 'close');
      bad.send(input);
      const [code, reason] = await closed;
      expect(code).toBe(1003);
      expect(reason.toString()).toBe('Invalid Flight Tracker message');
      const received = nextType(good, 'BOUNDARY_TEST');
      server.broadcast({ type: 'BOUNDARY_TEST', payload: { value: 7 } });
      expect(await received).toEqual({ type: 'BOUNDARY_TEST', payload: { value: 7 } });
      expect(good.readyState).toBe(WebSocket.OPEN);
      expect(log).not.toHaveBeenCalled();
      expect(warn).not.toHaveBeenCalled();
    });
  it('keeps known and unknown string types compatible without logging input', async () => {
    const client = await connect();
    const unknown = 'private-synthetic-value';
    client.send(JSON.stringify({ type: 'FLIGHT_STATE', payload: null }));
    client.send(JSON.stringify({ type: unknown, payload: unknown }));
    await vi.waitFor(() => expect(warn).toHaveBeenCalledExactlyOnceWith('Unknown Flight Tracker message type'));
    expect(log).not.toHaveBeenCalled();
    expect(JSON.stringify([...log.mock.calls, ...warn.mock.calls])).not.toContain(unknown);
    expect(client.readyState).toBe(WebSocket.OPEN);
  });
  it.each([
    ['binary', Buffer.from('{}'), 1003],
    ['over-limit', 'x'.repeat(4097), 1009],
  ])('contains %s input to its peer', async (_label, input, status) => {
    const good = await connect();
    const bad = await connect();
    const closed = once(bad, 'close');
    bad.send(input);
    expect((await closed)[0]).toBe(status);
    const received = nextType(good, 'BOUNDARY_TEST');
    server.broadcast({ type: 'BOUNDARY_TEST' });
    expect(await received).toEqual({ type: 'BOUNDARY_TEST' });
  });
  it('settles owned clients and listener with an idempotent close', async () => {
    const client = await connect();
    const closed = once(client, 'close');
    const first = server.close();
    expect(server.close()).toBe(first);
    await first;
    await closed;
    expect(client.readyState).toBe(WebSocket.CLOSED);
    const listener = (server as unknown as { wss: WebSocketServer }).wss;
    expect(listener.address()).toBeNull();
  });
});
