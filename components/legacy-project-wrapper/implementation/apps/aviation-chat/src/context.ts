import * as path from 'path';
import { execFile } from 'node:child_process';

let activeReads = 0;
const MAX_READS = 4;

/** Optional context is inert data; unsafe/unavailable reads are never absence. */
export async function loadAppContext(appId: string): Promise<string> {
  if (typeof appId !== 'string' || !appId || appId.length > 256 || /[^a-z0-9-]/.test(appId)) return '';
  if (activeReads >= MAX_READS) throw new Error('App context unavailable');
  activeReads++;
  try {
    const root = process.env.APPS_ROOT ?? path.join(process.cwd(), 'apps');
    const stdout = await new Promise<string>((resolve, reject) => {
      const child = execFile('python3', ['-I', '-S', path.join(__dirname, 'context-reader.py'), root, appId], {
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin' }, encoding: 'utf8',
        timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 512 * 1024,
      }, (error, output, stderr) => {
        if (error || stderr !== '') reject(new Error());
        else resolve(output);
      });
      child.stdin?.end();
    });
    const value: unknown = JSON.parse(stdout);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
    const record = value as Record<string, unknown>, keys = Object.keys(record).sort();
    if (record.status === 'missing' && keys.join(',') === 'status') return '';
    if (record.status === 'loaded' && keys.join(',') === 'content,source,status'
      && (record.source === 'CLAUDE.md' || record.source === 'AI_CONTEXT.md')
      && typeof record.content === 'string' && Buffer.byteLength(record.content, 'utf8') <= 65536
      && Buffer.from(record.content, 'utf8').toString('utf8') === record.content) return record.content;
    throw new Error();
  } catch {
    throw new Error('App context unavailable');
  } finally { activeReads--; }
}
