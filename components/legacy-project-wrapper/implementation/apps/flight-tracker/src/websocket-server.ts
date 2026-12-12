import { WebSocketServer, WebSocket } from 'ws';

const demoFrameTypes = new Set(['FLIGHT_STATE', 'PFD_UPDATE', 'MFD_UPDATE', 'NAV_UPDATE', 'SYSTEM_STATUS']);

export class FlightWebSocketServer {
  private readonly wss: WebSocketServer;
  private closing: Promise<void> | undefined;

  constructor(port: number) {
    this.wss = new WebSocketServer({ port, host: '127.0.0.1', maxPayload: 4096 });
    this.wss.on('connection', ws => {
      // ws reports receiver and transport errors on the peer, including maxPayload violations.
      ws.on('error', () => {});
      ws.on('message', (message, binary) => {
        if (binary) {
          ws.close(1003, 'Invalid Flight Tracker message');
          return;
        }
        let frame: unknown;
        try {
          frame = JSON.parse(message.toString());
        } catch {
          ws.close(1003, 'Invalid Flight Tracker message');
          return;
        }
        if (frame === null || typeof frame !== 'object' || Array.isArray(frame)
            || !('type' in frame) || typeof frame.type !== 'string') {
          ws.close(1003, 'Invalid Flight Tracker message');
          return;
        }
        if (!demoFrameTypes.has(frame.type)) console.warn('Unknown Flight Tracker message type');
      });
      ws.send(JSON.stringify({
        type: 'CONNECTION_STATUS',
        source: 'transport',
        message: 'Connected to Flight Tracker WebSocket transport',
      }));
    });
  }

  /** Observe closure of the owned listener and peers. */
  public close(): Promise<void> {
    return this.closing ??= new Promise((resolve, reject) => {
      for (const client of this.wss.clients) client.close(1001, 'Service stopping');
      this.wss.close(error => error ? reject(error) : resolve());
    });
  }

  public broadcast(data: unknown): void {
    const encoded = JSON.stringify(data);
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(encoded);
    }
  }
}
