import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { afterEach, expect, it } from 'vitest';
import sqlite3 from 'sqlite3';

const require = createRequire(import.meta.url);
const sqliteRoot = dirname(require.resolve('sqlite3/package.json'));
const tar = createRequire(join(sqliteRoot, 'package.json'))('tar');
const scratch: string[] = [];
afterEach(() => { for (const path of scratch.splice(0)) rmSync(path, { recursive: true, force: true }); });

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'aviation-sqlite-installer-'));
  scratch.push(root);
  const source = join(root, 'source');
  const output = join(root, 'output');
  mkdirSync(source); mkdirSync(output);
  writeFileSync(join(source, 'sqlite.c'), '/* retained installer fixture */');
  const archive = join(root, 'sqlite.tar');
  tar.createSync({ file: archive, cwd: source }, ['sqlite.c']);
  return { root, output, archive };
}

function extract(archive: string, output: string) {
  return spawnSync(process.execPath, [join(sqliteRoot, 'deps/extract.js'), archive, output], {
    encoding: 'utf8', timeout: 3000,
  });
}

it('runs the actual patched SQLite installer and extracts the complete payload', () => {
  const { archive, output } = fixture();
  const result = extract(archive, output);
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(join(output, 'sqlite.c'), 'utf8')).toBe('/* retained installer fixture */');
});

it('settles a failing hardlink entry and still extracts the following valid entry', () => {
  const { archive, output } = fixture();
  const header = Buffer.alloc(512);
  new tar.Header({ path: 'missing-link', type: 'Link', linkpath: 'absent', size: 0, mode: 0o644 }).encode(header, 0);
  writeFileSync(archive, Buffer.concat([header, readFileSync(archive)]));
  const result = extract(archive, output);
  expect(result.error).toBeUndefined();
  expect(result.status, result.stderr).toBe(0);
  // tar 8 reports recoverable entry failures through onwarn, not stderr.
  const warnings: string[] = [];
  const checked = join(output, 'warning-check');
  mkdirSync(checked);
  tar.extractSync({ file: archive, cwd: checked, onwarn: (code: string) => warnings.push(code) });
  expect(warnings).toContain('TAR_ENTRY_ERROR');
  expect(existsSync(join(output, 'missing-link'))).toBe(false);
  expect(readFileSync(join(output, 'sqlite.c'), 'utf8')).toContain('fixture');
});

it('rejects an invalid archive promptly', () => {
  const { archive, output } = fixture();
  writeFileSync(archive, 'invalid archive');
  const result = extract(archive, output);
  expect(result.error).toBeUndefined();
  expect(result.status).not.toBe(0);
  expect(existsSync(join(output, 'sqlite.c'))).toBe(false);
});

it('loads the native SQLite consumer and performs an in-memory write and read', async () => {
  const db = new sqlite3.Database(':memory:');
  try {
    await new Promise<void>((resolve, reject) => db.exec('CREATE TABLE qualification(value TEXT); INSERT INTO qualification VALUES ("ready");', error => error ? reject(error) : resolve()));
    const row = await new Promise<unknown>((resolve, reject) => db.get('SELECT value FROM qualification', (error, value) => error ? reject(error) : resolve(value)));
    expect(row).toEqual({ value: 'ready' });
  } finally {
    await new Promise<void>((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
  }
});
