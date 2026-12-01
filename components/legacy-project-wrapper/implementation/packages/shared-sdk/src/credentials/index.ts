/** Server-only SDK binding. Deployment identity exists only in the native helper. */
import { spawnSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { isAbsolute } from 'node:path';
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
export interface CredentialRecord<T = unknown> { found: boolean; revision: number; value?: T }
export interface CredentialReply<T = unknown> extends CredentialRecord<T> { service?: string; keys?: string[] }
export interface CredentialRequest { operation: 'check-in' | 'get' | 'put' | 'delete' | 'keys'; namespace?: string; key?: string; value?: unknown; expectedRevision?: number }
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
  put<T>(key: string, value: T, expectedRevision: number): CredentialRecord<T> { return this.request<T>({ operation: 'put', key, value, expectedRevision }); }
  delete(key: string, expectedRevision: number): CredentialRecord { return this.request({ operation: 'delete', key, expectedRevision }); }
  keys(): string[] { return this.request({ operation: 'keys' }).keys ?? []; }
  getSecret(key: string): string | undefined { const record = this.get(key); if (!record.found) return undefined; if (typeof record.value !== 'string') throw new Error('Credential value must be a string.'); return record.value; }
}
