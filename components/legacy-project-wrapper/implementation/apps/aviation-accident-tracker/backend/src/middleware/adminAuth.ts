/** Administrator credentials are resolved for each decision, before effects. */
import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { createSecretLoader } from '@aviation/keystore';

export type AdminCredentialReader = () => string | undefined;
export type AdminDecision = { authorized: true } | {
  authorized: false; status: 401 | 403 | 503; error: string; message: string;
};

export const readAdminToken: AdminCredentialReader = () => createSecretLoader(
  'aviation-accident-tracker', { keystorePath: process.env.KEYSTORE_PATH },
).get('ADMIN_TOKEN');

export function authorizeAdminHeader(header: unknown, read: AdminCredentialReader = readAdminToken): AdminDecision {
  if (process.env.AVIATION_E2E_RUN_ID !== undefined) return {
    authorized: false, status: 403, error: 'Forbidden', message: 'Administrator operations are unavailable in E2E runs.',
  };
  const match = typeof header === 'string' && header.length <= 16391 && /^Bearer ([^\s]+)$/i.exec(header);
  if (!match) return { authorized: false, status: 401, error: 'Unauthorized', message: 'Admin authentication required.' };
  let expected: string | undefined;
  try { expected = read(); }
  catch { return { authorized: false, status: 503, error: 'ServiceUnavailable', message: 'Administrator authentication unavailable.' }; }
  if (typeof expected !== 'string' || !expected.trim() || Buffer.byteLength(expected) > 16384) return {
    authorized: false, status: 503, error: 'ServiceUnavailable', message: 'Administrator access is not configured.',
  };
  const supplied = Buffer.from(match[1]), configured = Buffer.from(expected);
  if (supplied.length !== configured.length || !timingSafeEqual(supplied, configured)) return {
    authorized: false, status: 403, error: 'Forbidden', message: 'Admin access required.',
  };
  return { authorized: true };
}

export function createAdminAuth(read: AdminCredentialReader = readAdminToken): RequestHandler {
  return (req, res, next) => {
    if (res.locals.e2eRepository) return void res.status(403).json({ error: 'Administrator operations are unavailable in E2E runs' });
    const decision = authorizeAdminHeader(req.headers.authorization, read);
    if (decision.authorized === false) return void res.status(decision.status).json({ error: decision.error, message: decision.message });
    next();
  };
}
export const adminAuth: RequestHandler = createAdminAuth();
