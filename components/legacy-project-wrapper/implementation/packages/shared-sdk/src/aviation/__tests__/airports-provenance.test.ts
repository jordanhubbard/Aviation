import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, test } from 'vitest';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const DATA_PATH = path.join(PACKAGE_ROOT, 'data', 'airports_cache.json');
const PROVENANCE_PATH = path.join(PACKAGE_ROOT, 'data', 'provenance.json');

type Provenance = {
  classification: string;
  artifact: { sha256: string; record_count: number; schema_contract: string };
  source: { provider: string; terms_url: string; license: string };
  snapshot: {
    acquired_at: string | null;
    source_revision: string;
    source_published_at: string;
    source_sha256: string;
    freshness: string;
  };
};

describe('bundled airport data provenance', () => {
  test('binds the public-domain source declaration to the exact checked-in snapshot', () => {
    const provenance = JSON.parse(readFileSync(PROVENANCE_PATH, 'utf8')) as Provenance;
    const bytes = readFileSync(DATA_PATH);

    expect(createHash('sha256').update(bytes).digest('hex')).toBe(provenance.artifact.sha256);
    expect(JSON.parse(bytes.toString('utf8'))).toHaveLength(provenance.artifact.record_count);
    expect(provenance.classification).toBe('redistributable-derived-snapshot');
    expect(provenance.source).toMatchObject({
      provider: 'OurAirports',
      terms_url: 'https://ourairports.com/data/',
      license: 'Public Domain',
    });
    expect(provenance.artifact.schema_contract).toContain('elevation_ft_msl');
  });

  test('records the recovered input revision with unknown acquisition time and freshness', () => {
    const provenance = JSON.parse(readFileSync(PROVENANCE_PATH, 'utf8')) as Provenance;

    expect(provenance.snapshot).toMatchObject({
      acquired_at: null,
      source_revision: 'd477918041c463f904547ee3d9a2a8d4794c4a03',
      source_published_at: '2025-05-25T01:53:10Z',
      source_sha256: '32ce210efa9e0ced71aae678b4fed29a67b9947629ab07922b00c3cf59d06250',
      freshness: 'unknown',
    });
  });
});
