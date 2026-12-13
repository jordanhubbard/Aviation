import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
import { MessageSerializer, type MessageType } from '../src/message-serializer';

const types: MessageType[] = ['FLIGHT_STATE', 'PFD_UPDATE', 'MFD_UPDATE', 'NAV_UPDATE', 'SYSTEM_STATUS'];
const envelope = (extra: Record<string, unknown> = {}) => JSON.stringify({ type: 'FLIGHT_STATE', timestamp: 0, payload: null, ...extra });
beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

it.each(['null', '[]', 'true', '12', '"text"', '{}', '{"type":"FLIGHT_STATE"}',
  envelope({ type: 'private-unsupported-type' }), envelope({ type: 1 }),
  envelope({ timestamp: null }), envelope({ timestamp: '0' }), envelope({ timestamp: -1 }),
  envelope({ timestamp: 0.5 }), '{"type":"FLIGHT_STATE","timestamp":1e999,"payload":null}',
  envelope({ timestamp: Number.MAX_SAFE_INTEGER + 1 }),
  '{"type":"FLIGHT_STATE","timestamp":0}'])('refuses invalid serialized envelope %s', input => {
  expect(MessageSerializer.deserialize(input)).toBeNull();
  expect(console.error).not.toHaveBeenCalled(); expect(console.warn).not.toHaveBeenCalled();
});
it('does not log parser input or exception details', () => {
  expect(MessageSerializer.deserialize('{"private-synthetic-input":')).toBeNull();
  expect(console.error).not.toHaveBeenCalled(); expect(console.warn).not.toHaveBeenCalled();
});
it('refuses non-string runtime inputs without coercion or diagnostics', () => {
  for (const input of [null, undefined, 1, Buffer.from(envelope()), new String(envelope())]) {
    expect(MessageSerializer.deserialize(input as unknown as string)).toBeNull();
  }
  expect(console.error).not.toHaveBeenCalled(); expect(console.warn).not.toHaveBeenCalled();
});
it('bounds raw UTF-8 input, including whitespace and multibyte payloads', () => {
  const base = envelope();
  expect(MessageSerializer.deserialize(base + ' '.repeat(65536 - Buffer.byteLength(base)))).not.toBeNull();
  expect(MessageSerializer.deserialize(base + ' '.repeat(65537 - Buffer.byteLength(base)))).toBeNull();
  const multibyte = envelope({ payload: 'é'.repeat(32768) });
  expect(multibyte.length).toBeLessThan(65536); expect(Buffer.byteLength(multibyte)).toBeGreaterThan(65536);
  expect(MessageSerializer.deserialize(multibyte)).toBeNull();
});
it.each(types)('retains supported type %s and opaque payload values', type => {
  for (const payload of [null, false, 0, '', [], { unknown: true }]) {
    expect(MessageSerializer.deserialize(envelope({ type, payload }))).toEqual({ type, timestamp: 0, payload });
  }
});
it('does not accept a missing payload inherited from Object.prototype', () => {
  const previous = Object.getOwnPropertyDescriptor(Object.prototype, 'payload');
  Object.defineProperty(Object.prototype, 'payload', { value: 'inherited', configurable: true });
  try { expect(MessageSerializer.deserialize('{"type":"FLIGHT_STATE","timestamp":0}')).toBeNull(); }
  finally { if (previous) Object.defineProperty(Object.prototype, 'payload', previous); else delete (Object.prototype as { payload?: unknown }).payload; }
});
it('ignores extra envelope fields without treating their content as authority', () => {
  expect(MessageSerializer.deserialize(envelope({ extra: 'private-extra', source: 'claimed-live' }))).toEqual({ type: 'FLIGHT_STATE', timestamp: 0, payload: null });
});
it('lets a caller validator establish payload type and reject or throw silently', () => {
  const valid = (value: unknown): value is { count: number } => !!value && typeof value === 'object'
    && 'count' in value && typeof value.count === 'number' && Number.isFinite(value.count);
  const accepted = MessageSerializer.deserialize(envelope({ payload: { count: 0 } }), valid);
  expect(accepted?.payload.count).toBe(0);
  expect(MessageSerializer.deserialize(envelope({ payload: { count: '0' } }), valid)).toBeNull();
  expect(MessageSerializer.deserialize(envelope(), (_value: unknown): _value is never => { throw new Error('private-validator-error'); })).toBeNull();
  expect(console.error).not.toHaveBeenCalled(); expect(console.warn).not.toHaveBeenCalled();
});
it.each(types)('round trips serialized %s with the supplied payload', type => {
  vi.spyOn(Date, 'now').mockReturnValue(1234);
  const payload = { value: 0 };
  expect(MessageSerializer.deserialize(MessageSerializer.serialize(type, payload))).toEqual({ type, timestamp: 1234, payload });
});
it('refuses missing, unsupported, oversized and unencodable serialization with fixed errors', () => {
  const circular: { next?: unknown } = {}; circular.next = circular;
  for (const payload of [undefined, () => {}, circular, BigInt(1), 'é'.repeat(32768)]) {
    expect(() => MessageSerializer.serialize('FLIGHT_STATE', payload)).toThrowError(/^Invalid Flight Tracker serialized message$/);
  }
  expect(() => MessageSerializer.serialize('private-type' as MessageType, null)).toThrowError(/^Invalid Flight Tracker serialized message$/);
  vi.spyOn(Date, 'now').mockReturnValue(NaN);
  expect(() => MessageSerializer.serialize('FLIGHT_STATE', null)).toThrowError(/^Invalid Flight Tracker serialized message$/);
});
it('requires a validator for typed payload claims in the public TypeScript API', () => {
  const root = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
  const file = root + '/src/serializer-type-contract.ts';
  const source = `import { MessageSerializer } from './message-serializer';
const raw = MessageSerializer.deserialize('{}');
if (raw) {
  // @ts-expect-error Opaque payloads cannot be assigned a domain type.
  const count: number = raw.payload;
}
// @ts-expect-error A type argument without its runtime validator is not evidence.
MessageSerializer.deserialize<{ count: number }>('{}');
const hasCount = (value: unknown): value is { count: number } => false;
const typed = MessageSerializer.deserialize('{}', hasCount);
if (typed) { const count: number = typed.payload.count; }
`;
  const config = ts.readConfigFile(root + '/tsconfig.json', ts.sys.readFile);
  const options = ts.parseJsonConfigFileContent(config.config, ts.sys, root).options;
  options.noEmit = true;
  const host = ts.createCompilerHost(options);
  const original = host.getSourceFile.bind(host);
  host.getSourceFile = (name, version, onError, fresh) => name === file
    ? ts.createSourceFile(name, source, options.target!, true) : original(name, version, onError, fresh);
  const program = ts.createProgram([file], options, host);
  expect(ts.getPreEmitDiagnostics(program).map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))).toEqual([]);
});
