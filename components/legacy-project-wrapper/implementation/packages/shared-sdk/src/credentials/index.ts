/** Server-only SDK binding. Deployment identity exists only in the native helper. */
import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { isAbsolute } from 'node:path';
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
export interface CredentialRecord<T = unknown> { key?: string; found: boolean; revision: number; value?: T }
export interface CredentialMetadata { key: string; found: boolean; revision: number }
export interface CredentialReply<T = unknown> extends CredentialRecord<T> { service?: string; keys?: string[]; entries?: CredentialMetadata[] }
export interface CredentialRequest { operation: 'check-in' | 'get' | 'put' | 'delete' | 'keys' | 'resolve' | 'entries'; keys?: string[]; namespace?: string; key?: string; value?: unknown; expectedRevision?: number }
export class CredentialStoreClient {
  constructor(private config: { executable?: string; endpoint?: string; socket?: string; expectedService?: string } = {}) {}
  request<T = unknown>(request: CredentialRequest): CredentialReply<T> {
    const executable = this.config.executable ?? process.env.AVIATION_CREDENTIAL_CLIENT;
    if (!executable || !isAbsolute(executable)) throw new Error('Credential client is not configured.');
    try {
      const info = lstatSync(executable);
      if (!info.isFile() || info.isSymbolicLink() || (info.mode & 0o022) !== 0 || info.nlink !== 1 || (info.uid !== 0 && info.uid !== process.getuid?.())) throw new Error();
    } catch { throw new Error('Credential client is inaccessible.'); }
    const input = JSON.stringify(request);
    if (Buffer.byteLength(input) > 65536) throw new Error('Credential request exceeds limit.');
    const result = spawnSync(executable, [], { input, encoding: 'utf8', timeout: 4000, maxBuffer: 262144,
      env: { PATH: process.env.PATH, AVIATION_CREDENTIAL_ENDPOINT: this.config.endpoint ?? process.env.AVIATION_CREDENTIAL_ENDPOINT,
        AVIATION_CREDENTIAL_SOCKET: this.config.socket ?? process.env.AVIATION_CREDENTIAL_SOCKET }, windowsHide: true });
    if (result.error || result.status !== 0) throw new Error(result.status === 3 ? 'Credential revision conflict.' : 'Credential service request failed.');
    try {
      const response = JSON.parse(result.stdout);
      const data = response?.data;
      if (response.schema !== 'aviation/credential-response@1' || !data || typeof data !== 'object' || Array.isArray(data)
        || (this.config.expectedService && data.service !== this.config.expectedService)
        || typeof data.found !== 'boolean' || !Number.isSafeInteger(data.revision) || data.revision < 0 || data.error
        || (data.found && (data.revision === 0 || !Object.prototype.hasOwnProperty.call(data, 'value')))
        || (data.keys && (!Array.isArray(data.keys) || data.keys.some((key: unknown) => typeof key !== 'string' || !identifier.test(key))))) throw new Error();
      return data as CredentialReply<T>;
    } catch { throw new Error('Invalid credential service response.'); }
  }
  checkIn(): string { const value = this.request({ operation: 'check-in' }).service; if (!value || !identifier.test(value)) throw new Error('Invalid credential identity.'); return value; }
  get<T = unknown>(key: string): CredentialRecord<T> { return this.request<T>({ operation: 'get', key }); }
  resolve<T = unknown>(keys: string[]): CredentialRecord<T> {
    if (!Array.isArray(keys) || keys.length < 1 || keys.length > 17
      || keys.some(key => typeof key !== 'string' || !identifier.test(key))) throw new Error('Invalid credential alias group.');
    const record = this.request<T>({ operation: 'resolve', keys });
    if ((record.revision > 0 && (!record.key || !keys.includes(record.key)))
      || (record.revision === 0 && record.key !== undefined)) throw new Error('Invalid credential selection.');
    return record;
  }
  put<T>(key: string, value: T, expectedRevision: number): CredentialRecord<T> { return this.request<T>({ operation: 'put', key, value, expectedRevision }); }
  delete(key: string, expectedRevision: number): CredentialRecord { return this.request({ operation: 'delete', key, expectedRevision }); }
  keys(): string[] { return this.request({ operation: 'keys' }).keys ?? []; }
  entries(): CredentialMetadata[] {
    const entries = this.request({ operation: 'entries' }).entries;
    if (!Array.isArray(entries) || entries.length > 512 || entries.some(entry => !entry
      || typeof entry.key !== 'string' || !identifier.test(entry.key) || typeof entry.found !== 'boolean'
      || !Number.isSafeInteger(entry.revision) || entry.revision < 1 || Object.prototype.hasOwnProperty.call(entry, 'value'))
      || new Set(entries.map(entry => entry.key)).size !== entries.length) throw new Error('Invalid credential metadata.');
    return entries;
  }
  getSecret(key: string): string | undefined { const record = this.get(key); if (!record.found) return undefined; if (typeof record.value !== 'string') throw new Error('Credential value must be a string.'); return record.value; }
}
