/** Server-only, current authority for GitHub effect credentials. */
import { CredentialStoreClient } from '../credentials/index.js';

export interface GitHubCredentialOptions { serviceId?: string; legacyToken?: string }
const identifier = (value: unknown): value is string => typeof value === 'string'
  && value.length > 0 && value.length <= 128 && /^[A-Za-z0-9]/.test(value) && !/[^A-Za-z0-9_.-]/.test(value);
const usable = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 && value.length <= 16384 && !/[^\x21-\x7e]/.test(value) ? value : undefined;

export function resolveGitHubIssuesToken(options: GitHubCredentialOptions = {}): string | undefined {
  if (process.env.AVIATION_E2E_RUN_ID !== undefined) return undefined;
  const legacy = () => usable(options.legacyToken ?? process.env.GITHUB_ISSUES_TOKEN);
  if (!process.env.AVIATION_CREDENTIAL_CLIENT) return legacy();
  try {
    const service = options.serviceId ?? process.env.AVIATION_APP_ID;
    if (!identifier(service)) throw new Error();
    const record = new CredentialStoreClient({ expectedService: service }).resolve(['GITHUB_ISSUES_TOKEN']);
    if (Object.prototype.hasOwnProperty.call(record, 'error')
      || (!record.found && Object.prototype.hasOwnProperty.call(record, 'value'))) throw new Error();
    if (record.revision === 0) return legacy();
    if (!record.found) return undefined;
    if (typeof record.value !== 'string') throw new Error();
    return usable(record.value);
  } catch { throw new Error('GitHub issue credentials unavailable.'); }
}
