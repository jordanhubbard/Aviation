import { createSecretLoader } from '@aviation/keystore';
import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';

/** Resolve per request so a running service observes rotation and revocation. */
export function gatewayConfiguration() {
  if (process.env.AVIATION_E2E_RUN_ID !== undefined) return { baseUrl: 'http://127.0.0.1', apiKey: undefined };
  const secrets = createSecretLoader('aviation-chat', { keystorePath: process.env.KEYSTORE_PATH });
  let baseUrl: string | undefined;
  if (process.env.AVIATION_CREDENTIAL_CLIENT) {
    const endpointKeys = ['OPENCLAW_BASE_URL', 'OPENCLAW_GATEWAY_URL', 'OPENCLAW_GATEWAY_HOST'];
    const record = new CredentialStoreClient({ expectedService: process.env.AVIATION_APP_ID || 'aviation-chat' }).resolve(endpointKeys);
    if (record.revision > 0) {
      if (!record.found || typeof record.value !== 'string' || !record.value || !record.key || !endpointKeys.includes(record.key)) {
        throw new Error('Gateway endpoint is unavailable.');
      }
      baseUrl = record.key === 'OPENCLAW_GATEWAY_HOST'
        ? `${secrets.getWithDefault('OPENCLAW_GATEWAY_SCHEME', 'https')}://${record.value}` : record.value;
    }
  }
  // The entire central endpoint group was unknown. Legacy resolution must not
  // take another central snapshot with a narrower alias group.
  if (baseUrl === undefined) {
    const legacy = createSecretLoader('aviation-chat', { keystorePath: process.env.KEYSTORE_PATH, environment: { ...process.env, AVIATION_CREDENTIAL_CLIENT: undefined } });
    baseUrl = legacy.getWithAliases('OPENCLAW_BASE_URL', ['OPENCLAW_GATEWAY_URL']);
    if (baseUrl === undefined) {
      const host = legacy.get('OPENCLAW_GATEWAY_HOST');
      baseUrl = host ? `${secrets.getWithDefault('OPENCLAW_GATEWAY_SCHEME', 'https')}://${host}` : 'http://localhost:31415';
    }
  }
  return { baseUrl, apiKey: secrets.getWithAliases('OPENCLAW_API_KEY',
    ['OPENCLAW_GATEWAY_TOKEN', 'OPENCLAW_GATEWAY_PASSWORD']) };
}
