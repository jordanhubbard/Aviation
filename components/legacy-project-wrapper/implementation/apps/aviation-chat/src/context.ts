import * as path from 'path';
import { spawnSync } from 'node:child_process';

/** Optional context is inert data; unsafe/unavailable reads are never absence. */
export function loadAppContext(appId: string): string {
  if (typeof appId !== 'string' || !/^[a-z0-9-]{1,256}$/.test(appId)) return '';
  try {
    const root = process.env.APPS_ROOT ?? path.join(process.cwd(), 'apps');
    const result = spawnSync('python3', ['-I', '-S', path.join(__dirname, 'context-reader.py'), root, appId], {
      env: { PATH: process.env.PATH ?? '/usr/bin:/bin' }, encoding: 'utf8',
      timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 512 * 1024,
    });
    if (result.error || result.signal || result.status !== 0 || result.stderr !== '') throw new Error();
    const value: unknown = JSON.parse(result.stdout);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    const record = value as Record<string, unknown>, keys = Object.keys(record).sort();
    if (record.status === 'missing' && keys.join(',') === 'status') return '';
    if (record.status === 'loaded' && keys.join(',') === 'content,source,status'
      && (record.source === 'CLAUDE.md' || record.source === 'AI_CONTEXT.md')
      && typeof record.content === 'string' && Buffer.byteLength(record.content, 'utf8') <= 65536) return record.content;
    throw new Error();
  } catch {
    throw new Error('App context unavailable');
  }
}
