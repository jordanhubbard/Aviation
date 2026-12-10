import { WebSocketServer, WebSocket, RawData } from 'ws';

interface WebSocketMessage {
  type: string;
  payload?: unknown;
}

export class FlightWebSocketServer {
  private wss: WebSocketServer;

  private closing: Promise<void> | undefined;

  constructor(port: number, host?: string) {
    this.wss = new WebSocketServer({ port, host });
    this.setupConnectionHandler();
  }

  private setupConnectionHandler() {
    this.wss.on('connection', (ws: WebSocket) => {
      console.log('Client connected');

      ws.on('message', (message: RawData) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(message.toString());
        } catch {
          ws.close(1003, 'Invalid Flight Tracker message');
          return;
        }
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)
          || !('type' in parsed) || typeof parsed.type !== 'string') {
          ws.close(1003, 'Invalid Flight Tracker message');
          return;
        }
        this.handleMessage(ws, parsed as WebSocketMessage);
      });

      ws.send(JSON.stringify({ type: 'CONNECTION_STATUS', source: 'transport', message: 'Connected to Flight Tracker WebSocket transport' }));
    });
  }

  private handleMessage(ws: WebSocket, message: WebSocketMessage) {
    switch (message.type) {
      case 'FLIGHT_STATE':
        // Handle flight state message
        break;
      case 'PFD_UPDATE':
        // Handle PFD update message
        break;
      case 'MFD_UPDATE':
        // Handle MFD update message
        break;
      case 'NAV_UPDATE':
        // Handle NAV update message
        break;
      case 'SYSTEM_STATUS':
        // Handle system status message
        break;
      default:
        console.warn('Unknown Flight Tracker message type');
    }
  }

  public close(): Promise<void> {
    if (!this.closing) {
      this.closing = new Promise<void>((resolve, reject) => {
        this.wss.clients.forEach((client) => client.terminate());
        this.wss.close((error) => error ? reject(error) : resolve());
      });
    }
    return this.closing;
  }

  public broadcast(data: any) {
    this.wss.clients.forEach((client) => {
      if (client.readyState === WebSocket.OPEN) {
        client.send(JSON.stringify(data));
      }
    });
  }
}
