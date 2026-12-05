import { readFileSync, statSync, lstatSync, openSync, fstatSync, readSync, closeSync } from 'node:fs';
import { createHash } from 'node:crypto';

const sourceRoot = new URL('../apps/meta-app/public/', import.meta.url);
const maximumBytes = 1024 * 1024;
const names = ['feedback-widget.js', 'performance-reference.js'];

// Private API: root overrides are only for trusted local negative fixtures.
export async function installHostedAssetFixtures(page, { candidateBaseUrl,
  verifyPackaged = false, assetRoot = sourceRoot } = {}) {
  const base = new URL(candidateBaseUrl);
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)) {
    throw new Error('Hosted asset fixture requires an isolated loopback candidate');
  }
  const assets = names.map(name => {
    const file = new URL(name, assetRoot), info = statSync(file);
    if (!info.isFile() || info.size > maximumBytes) throw new Error('Hosted asset source bound refused');
    const body = readFileSync(file);
    if (body.length > maximumBytes) throw new Error('Hosted asset source bound refused');
    return { name, url: `https://meta-app.jordanhubbard.net/${name}`, body,
      sha256: createHash('sha256').update(body).digest('hex') };
  });
  if (verifyPackaged) {
    for (const asset of assets) {
      const response = await page.request.get(new URL(asset.name, base).href);
      const body = await response.body();
      if (!response.ok() || body.length > maximumBytes || !body.equals(asset.body)) {
        throw new Error(`Packaged hosted asset differs from the exact candidate: ${asset.name}`);
      }
    }
  }
  for (const asset of assets) {
    await page.route(asset.url, route => route.fulfill({ status: 200,
      contentType: 'text/javascript; charset=utf-8', body: asset.body }));
  }
  return assets.map(({ url, sha256 }) => ({ url, sha256, packagedVerified: verifyPackaged }));
}

const schoolRoot = new URL('./fixtures/school-assets/', import.meta.url);
const schoolHosts = new Set(['cdnjs.cloudflare.com', 'cdn.jsdelivr.net', 'fonts.googleapis.com', 'fonts.gstatic.com']);
const schoolTypes = new Map([['css', 'text/css; charset=utf-8'], ['js', 'text/javascript; charset=utf-8'], ['woff2', 'font/woff2'], ['ttf', 'font/ttf']]);
const schoolRequired = [
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.0.0/css/all.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/flatpickr/dist/flatpickr.min.css',
  'https://cdn.jsdelivr.net/npm/flatpickr',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
];

function readSchoolFile(file, limit) {
  const before = lstatSync(file);
  if (!before.isFile() || before.isSymbolicLink() || before.size <= 0 || before.size > limit) throw new Error();
  const fd = openSync(file, 'r');
  try {
    const current = fstatSync(fd);
    if (!current.isFile() || current.dev !== before.dev || current.ino !== before.ino || current.size !== before.size) throw new Error();
    const buffer = Buffer.alloc(before.size + 1); let length = 0, count;
    while (length < buffer.length && (count = readSync(fd, buffer, length, buffer.length - length, length)) > 0) length += count;
    if (length !== before.size) throw new Error();
    return Buffer.from(buffer.subarray(0, length));
  } finally { closeSync(fd); }
}

// Private fixed dependency snapshot. All bytes are validated before any handler
// is installed; callers cannot select a remote source or refresh these pins.
export async function installSchoolAssetFixtures(page, { candidateBaseUrl, assetRoot = schoolRoot } = {}) {
  let base;
  try { base = new URL(candidateBaseUrl); } catch { throw new Error('School asset candidate refused'); }
  if (base.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname)
      || base.username || base.password) throw new Error('School asset candidate refused');
  let assets;
  try {
    const root = new URL(assetRoot);
    if (root.protocol !== 'file:' || !root.pathname.endsWith('/')) throw new Error();
    const raw = readSchoolFile(new URL('manifest.json', root), 65536);
    const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
    if (manifest.schema !== 'aviation/school-browser-assets@1' || !Array.isArray(manifest.assets)
        || manifest.assets.length < schoolRequired.length || manifest.assets.length > 32) throw new Error();
    const urls = new Set(), files = new Set(); let total = 0;
    assets = manifest.assets.map(entry => {
      const url = new URL(entry.url), extension = typeof entry.file === 'string' ? entry.file.split('.').at(-1) : '';
      if (url.protocol !== 'https:' || !schoolHosts.has(url.hostname) || url.port || url.username || url.password
          || url.hash || url.href !== entry.url || entry.url.length > 512 || urls.has(entry.url)
          || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(entry.file) || entry.file.includes('..') || files.has(entry.file)
          || !schoolTypes.has(extension) || schoolTypes.get(extension) !== entry.contentType || !/^[a-f0-9]{64}$/.test(entry.sha256)
          || !Number.isSafeInteger(entry.bytes) || entry.bytes <= 0 || entry.bytes > maximumBytes) throw new Error();
      urls.add(entry.url); files.add(entry.file);
      total += entry.bytes;
      if (total > 8 * maximumBytes) throw new Error();
      const body = readSchoolFile(new URL(entry.file, root), maximumBytes);
      if (body.length !== entry.bytes || createHash('sha256').update(body).digest('hex') !== entry.sha256) throw new Error();
      if (extension === 'woff2' && body.subarray(0, 4).toString('ascii') !== 'wOF2') throw new Error();
      if (extension === 'ttf' && (body.length < 4 || ![0x00010000, 0x4f54544f].includes(body.readUInt32BE(0)))) throw new Error();
      if (extension === 'css' || extension === 'js') new TextDecoder('utf-8', { fatal: true }).decode(body);
      return { url: entry.url, sha256: entry.sha256, contentType: entry.contentType, bytes: entry.bytes, body };
    });
    if (schoolRequired.some(url => !urls.has(url))) throw new Error();
    for (const asset of assets.filter(x => x.contentType.startsWith('text/css'))) {
      for (const match of asset.body.toString('utf8').matchAll(/url\(([^)]+)\)/g)) {
        const value = match[1].trim().replace(/^["']|["']$/g, '');
        if (!value.startsWith('data:') && !urls.has(new URL(value, asset.url).href)) throw new Error();
      }
    }
  } catch { throw new Error('School asset input refused'); }
  await page.route(url => schoolHosts.has(url.hostname), route => route.abort('blockedbyclient'));
  for (const asset of assets) {
    await page.route(url => url.href === asset.url, route => route.fulfill({ status: 200,
      contentType: asset.contentType, headers: { 'access-control-allow-origin': '*' }, body: asset.body }));
  }
  return assets.map(({ url, sha256, contentType, bytes }) => ({ url, sha256, contentType, bytes }));
}
