import {
  FlightState,
  PFDUpdate,
  MFDUpdate,
  NAVUpdate,
  SystemStatus,
} from './data-publisher';

const MAX_MESSAGE_BYTES = 65536;

export type MessageType =
  | 'FLIGHT_STATE'
  | 'PFD_UPDATE'
  | 'MFD_UPDATE'
  | 'NAV_UPDATE'
  | 'SYSTEM_STATUS';

export interface SerializedMessage {
  type: MessageType;
  timestamp: number;
  payload: unknown;
}

export interface DeserializedMessage<T> {
  type: MessageType;
  timestamp: number;
  payload: T;
}

export class MessageSerializer {
  /**
   * Serialize a message for transmission over WebSocket
   */
  public static serialize<T>(type: MessageType, payload: T): string {
    try {
      const message: SerializedMessage = { type, timestamp: Date.now(), payload };
      const encoded = JSON.stringify(message);
      if (this.deserialize(encoded) !== null) return encoded;
    } catch { /* Never expose payload-bearing encoding exceptions. */ }
    throw new Error('Invalid Flight Tracker serialized message');
  }

  /**
   * Deserialize a message received from WebSocket
   */
  public static deserialize(data: string): DeserializedMessage<unknown> | null;
  public static deserialize<T>(data: string, validatePayload: (value: unknown) => value is T): DeserializedMessage<T> | null;
  public static deserialize(data: string, validatePayload?: (value: unknown) => boolean): DeserializedMessage<unknown> | null {
    try {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE_BYTES
        || Buffer.byteLength(data, 'utf8') > MAX_MESSAGE_BYTES) return null;
      const parsed: unknown = JSON.parse(data);
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
      const message = parsed as Record<string, unknown>;
      if (typeof message.type !== 'string' || !this.isValidMessageType(message.type)
        || typeof message.timestamp !== 'number' || !Number.isSafeInteger(message.timestamp)
        || message.timestamp < 0 || !Object.prototype.hasOwnProperty.call(message, 'payload')) return null;
      if (validatePayload !== undefined && !validatePayload(message.payload)) return null;
      return {
        type: message.type,
        timestamp: message.timestamp,
        payload: message.payload,
      };
    } catch {
      return null;
    }
  }

  /**
   * Serialize a FLIGHT_STATE message
   */
  public static serializeFlightState(payload: FlightState): string {
    return this.serialize('FLIGHT_STATE', payload);
  }

  /**
   * Serialize a PFD_UPDATE message
   */
  public static serializePFDUpdate(payload: PFDUpdate): string {
    return this.serialize('PFD_UPDATE', payload);
  }

  /**
   * Serialize a MFD_UPDATE message
   */
  public static serializeMFDUpdate(payload: MFDUpdate): string {
    return this.serialize('MFD_UPDATE', payload);
  }

  /**
   * Serialize a NAV_UPDATE message
   */
  public static serializeNAVUpdate(payload: NAVUpdate): string {
    return this.serialize('NAV_UPDATE', payload);
  }

  /**
   * Serialize a SYSTEM_STATUS message
   */
  public static serializeSystemStatus(payload: SystemStatus): string {
    return this.serialize('SYSTEM_STATUS', payload);
  }

  /**
   * Validate message type
   */
  public static isValidMessageType(type: string): type is MessageType {
    return [
      'FLIGHT_STATE',
      'PFD_UPDATE',
      'MFD_UPDATE',
      'NAV_UPDATE',
      'SYSTEM_STATUS',
    ].includes(type);
  }

  /**
   * Get the expected frequency for a message type in Hz
   */
  public static getMessageFrequency(type: MessageType): number {
    switch (type) {
      case 'FLIGHT_STATE':
        return 20; // 20Hz
      case 'PFD_UPDATE':
        return 20; // 20Hz
      case 'MFD_UPDATE':
        return 5; // 5Hz
      case 'NAV_UPDATE':
        return 2; // 2Hz
      case 'SYSTEM_STATUS':
        return 1; // 1Hz
      default:
        return 1;
    }
  }

  /**
   * Get the interval in milliseconds for a message type
   */
  public static getMessageInterval(type: MessageType): number {
    return 1000 / this.getMessageFrequency(type);
  }
}
