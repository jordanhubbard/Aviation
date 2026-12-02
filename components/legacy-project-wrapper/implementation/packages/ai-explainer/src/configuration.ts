import { createSecretLoader } from '@aviation/keystore';
import type { ProviderConfiguration } from './ExplainerClient.js';

export type ExplanationEnvironment = Readonly<Record<string, string | undefined>>;

/** Canonical RCC fields resolve through the same app credential authority. */
export function providerConfigurationReader(environment: ExplanationEnvironment = process.env,
  keystorePath?: string): () => ProviderConfiguration | undefined {
  return () => {
    // Private test runtimes must never construct a normal credential reader.
    if (environment.NODE_ENV === 'test' || environment.AVIATION_E2E_RUN_ID !== undefined) return undefined;
    const selectedPath = keystorePath ?? environment.KEYSTORE_PATH;
    const secrets = createSecretLoader('rcc', { environment, keystorePath: selectedPath,
      encryptionKey: environment.KEYSTORE_ENCRYPTION_KEY,
      useLegacyStore: Boolean(selectedPath && environment.KEYSTORE_ENCRYPTION_KEY && environment.KEYSTORE_ENCRYPTION_KEY.length >= 32) });
    return {
      brainUrl: secrets.getWithAliases('request_url', ['RCC_BRAIN_URL']),
      apiToken: secrets.getWithAliases('api_token', ['RCC_API_TOKEN']),
      publicBaseUrl: environment.AVIATION_EXPLAIN_PUBLIC_URL,
    };
  };
}
