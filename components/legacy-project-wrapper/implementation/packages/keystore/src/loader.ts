/** Shared credential authority with explicit, bounded legacy alias groups. */
import * as path from 'node:path';
import { SecureKeyStore } from './keystore';
import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
import { parseE2ERunId, assertTestDataForRun, type E2ERunId } from '@aviation/shared-sdk/e2e';

export interface LoaderConfig {
  serviceName: string;
  keystorePath?: string;
  fallbackToEnv?: boolean;
  environment?: Readonly<Record<string, string | undefined>>;
  encryptionKey?: string;
  useLegacyStore?: boolean;
}
export interface SecretResolution { managed: boolean; value?: string }
const identifier = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

export class SecretLoader {
  private keystore?: SecureKeyStore;
  private readonly serviceName: string;
  private readonly environment: Readonly<Record<string, string | undefined>>;
  private readonly fallbackToEnv: boolean;
  private readonly isolatedRun?: E2ERunId;
  constructor(private readonly config: LoaderConfig) {
    this.serviceName = config.serviceName;
    this.environment = config.environment ?? process.env;
    const run = this.environment.AVIATION_E2E_RUN_ID;
    if (run !== undefined) this.isolatedRun = parseE2ERunId(run);
    this.fallbackToEnv = run === undefined && config.fallbackToEnv !== false;
  }
  private legacy(): SecureKeyStore | undefined {
    const run = this.isolatedRun;
    if (run !== undefined && !this.config.keystorePath) {
      throw new Error('Isolated credentials require an explicit run-owned store.');
    }
    if (this.config.useLegacyStore === false) return undefined;
    const store = this.keystore ??= new SecureKeyStore({
      storePath: this.config.keystorePath ?? path.join(process.cwd(), '..', '..', '.keystore'),
      testRunId: this.isolatedRun,
      encryptionKey: this.config.encryptionKey,
      environment: this.environment,
    });
    store.assertReadable();
    if (run !== undefined) for (const entry of store.listEntries()) assertTestDataForRun(entry, run);
    return store;
  }
  private central(): { client: CredentialStoreClient; actor: string } | undefined {
    if (!this.environment.AVIATION_CREDENTIAL_CLIENT || this.isolatedRun !== undefined) return undefined;
    const actor = this.environment.AVIATION_APP_ID || this.serviceName;
    return { client: new CredentialStoreClient({ expectedService: actor, executable: this.environment.AVIATION_CREDENTIAL_CLIENT,
      endpoint: this.environment.AVIATION_CREDENTIAL_ENDPOINT ?? '', socket: this.environment.AVIATION_CREDENTIAL_SOCKET ?? '' }), actor };
  }
  private scoped(key: string, actor: string): string {
    return actor === this.serviceName ? key : this.serviceName + '.' + key;
  }
  /** Aliases are explicit flat legacy/environment names in this app namespace. */
  resolve(key: string, aliases: readonly string[] = []): SecretResolution {
    if (typeof key !== 'string' || !Array.isArray(aliases) || aliases.length > 16 || !identifier.test(key)
      || aliases.some(alias => typeof alias !== 'string' || !identifier.test(alias))) {
      throw new Error('Invalid credential alias group.');
    }
    const central = this.central();
    if (central) {
      const keys = [...new Set([this.scoped(key, central.actor), ...aliases])];
      const record = central.client.resolve(keys);
      if (record.revision > 0) {
        if (!record.found) return { managed: true };
        if (typeof record.value !== 'string') throw new Error('Credential value must be a string.');
        return { managed: true, value: record.value };
      }
    }
    const store = this.legacy();
    const canonical = store?.getSecret(this.serviceName, key);
    if (canonical !== undefined) return { managed: false, value: canonical };
    const actor = central?.actor ?? this.environment.AVIATION_APP_ID ?? this.serviceName;
    for (const name of aliases) {
      const value = store?.getSecret(actor, name) ?? store?.getSecret(this.serviceName, name);
      if (value !== undefined) return { managed: false, value };
    }
    if (this.fallbackToEnv) {
      for (const name of [key, ...aliases]) {
        const value = this.environment[name];
        if (value !== undefined) return { managed: false, value };
      }
    }
    return { managed: false };
  }
  get(key: string): string | undefined { return this.resolve(key).value; }
  getWithAliases(key: string, aliases: readonly string[]): string | undefined { return this.resolve(key, aliases).value; }
  getRequired(key: string): string {
    const value = this.get(key);
    if (value === undefined) throw new Error(`Required secret not found: ${this.serviceName}:${key}.`);
    return value;
  }
  getWithDefault(key: string, defaultValue: string): string {
    const result = this.resolve(key);
    if (result.managed && result.value === undefined) throw new Error('Credential has been revoked.');
    return result.value ?? defaultValue;
  }
  has(key: string): boolean { return this.get(key) !== undefined; }
  set(key: string, value: string): void {
    if (!identifier.test(key) || typeof value !== 'string' || !value.length || Buffer.byteLength(value) > 16384) {
      throw new Error('Invalid credential value.');
    }
    const central = this.central();
    if (central) {
      const name = this.scoped(key, central.actor), previous = central.client.get(name);
      central.client.put(name, value, previous.revision);
      return;
    }
    const store = this.legacy();
    if (!store) throw new Error('Legacy credential storage is disabled.');
    store.setSecret(this.serviceName, key, value);
  }
  delete(key: string): boolean {
    if (!identifier.test(key)) throw new Error('Invalid credential key.');
    const central = this.central();
    if (central) {
      const name = this.scoped(key, central.actor), previous = central.client.get(name);
      central.client.delete(name, previous.revision);
      return previous.found;
    }
    return this.legacy()?.deleteSecret(this.serviceName, key) ?? false;
  }
  /** Central entries use the authenticated app namespace and complete flat key. */
  entries(): Array<{ service: string; key: string; revision?: number; createdAt?: Date; updatedAt?: Date;
    is_test_data?: true; test_run_id?: string }> {
    const central = this.central();
    if (!central) return this.legacy()?.listEntries() ?? [];
    return central.client.entries().filter(entry => entry.found)
      .map(entry => ({ service: central.actor, key: entry.key, revision: entry.revision }));
  }
  listKeys(): string[] {
    const central = this.central();
    if (!central) return (this.legacy()?.listKeys(this.serviceName) ?? []).sort();
    const prefix = central.actor === this.serviceName ? '' : this.serviceName + '.';
    const metadata = new Map(central.client.entries().map(entry => [entry.key, entry]));
    const keys = new Set<string>();
    for (const [key, entry] of metadata) {
      if (entry.found && key.startsWith(prefix)) keys.add(key.slice(prefix.length));
    }
    for (const key of this.legacy()?.listKeys(this.serviceName) ?? []) {
      if (!metadata.has(this.scoped(key, central.actor))) keys.add(key);
    }
    return [...keys].sort();
  }
}
export function createSecretLoader(serviceName: string, config?: Partial<LoaderConfig>): SecretLoader {
  return new SecretLoader({ serviceName, ...config });
}
