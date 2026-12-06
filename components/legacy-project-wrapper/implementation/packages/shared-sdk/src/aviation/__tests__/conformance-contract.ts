import { existsSync, readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { fileURLToPath } from 'node:url';

export function loadConformanceContract<T>(name: string): T {
  const packagedPath = fileURLToPath(new URL(`../../../conformance/${name}.json`, import.meta.url));
  const authorityPath = fileURLToPath(new URL(
    `../../../../../../../../components/aviation-${name}/acceptance/vectors.json`,
    import.meta.url,
  ));
  const packaged = JSON.parse(readFileSync(packagedPath, 'utf8')) as T;

  if (existsSync(authorityPath)) {
    const authority = JSON.parse(readFileSync(authorityPath, 'utf8')) as T;
    if (!isDeepStrictEqual(packaged, authority)) {
      throw new Error(`packaged ${name} conformance vectors differ from Component authority`);
    }
  }
  return packaged;
}


/** Compare exact owned bytes when the Component tree accompanies the SDK.
 * Retained implementation-only copies still require valid packaged JSON and
 * execute the same numeric cases, without claiming an external authority check.
 */
export function assertConformanceVectorCopy(packagedPath: URL, authorityPath: URL): void {
  const packaged = readFileSync(packagedPath, 'utf8');
  JSON.parse(packaged);
  if (existsSync(new URL('.', authorityPath))) {
    const authority = readFileSync(authorityPath, 'utf8');
    if (packaged !== authority) {
      throw new Error('packaged conformance vector differs from Component authority');
    }
  }
}
