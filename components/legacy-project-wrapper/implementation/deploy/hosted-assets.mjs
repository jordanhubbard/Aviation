import { readFileSync, statSync } from 'node:fs';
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
