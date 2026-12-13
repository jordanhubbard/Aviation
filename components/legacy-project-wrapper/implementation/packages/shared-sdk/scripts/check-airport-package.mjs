import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const sdkAirports = '@aviation/shared-sdk/aviation/airports';
const sdkRoot = dirname(require.resolve('@aviation/shared-sdk/package.json'));
const dataPath = join(sdkRoot, 'data', 'airports_cache.json');
const provenance = JSON.parse(readFileSync(join(sdkRoot, 'data', 'provenance.json'), 'utf8'));
const sourceProvenance = readFileSync(process.argv[2], 'utf8');

assert.deepEqual(provenance, JSON.parse(sourceProvenance));
assert.equal(createHash('sha256').update(readFileSync(dataPath)).digest('hex'), provenance.artifact.sha256);

const initialDirectory = process.cwd();
const scratch = mkdtempSync(join(tmpdir(), 'aviation-installed-airports-'));
const fixtureDirectory = join(scratch, 'data');
const fixturePath = join(fixtureDirectory, 'airports_cache.json');
try {
  process.chdir(scratch);
  delete process.env.AVIATION_AIRPORTS_DATA;

  const mode = process.argv[3];
  assert.ok(['require', 'import'].includes(mode), 'Provide require or import mode');
  const load = mode === 'require' ? require : (name) => import(name);
  const { readBundledAirports, resolveBundledAirportsPath } = await load(`${sdkAirports}/bundled`);
  const { loadAirportData, findAirport } = await load(sdkAirports);

  assert.equal(resolveBundledAirportsPath(), dataPath);
  const airports = readBundledAirports();
  assert.ok(airports.some((record) => record.icao === 'KSFO'));

  const firstMatches = new Map();
  const sharedIdentifiers = new Set();
  for (const airport of airports) {
    for (const code of [airport.icao, airport.iata]) {
      if (!code) continue;
      const first = firstMatches.get(code);
      if (!first) {
        firstMatches.set(code, airport);
      } else if (first !== airport) {
        sharedIdentifiers.add(code);
      }
    }
  }
  loadAirportData(airports);
  for (const code of sharedIdentifiers) {
    assert.deepEqual(findAirport(code), firstMatches.get(code), `warmed lookup for ${code}`);
  }
  console.log(`Verified ${sharedIdentifiers.size} shared identifiers via ${mode}`);

  mkdirSync(fixtureDirectory);
  writeFileSync(fixturePath, JSON.stringify([
    null,
    { icao: 'KJNK', latitude: '44 north', longitude: 30 },
    { icao: 'KAAA', name: 'Override', latitude: 1, longitude: 2 },
  ]));
  assert.equal(resolveBundledAirportsPath(), dataPath);
  process.env.AVIATION_AIRPORTS_DATA = fixturePath;
  assert.equal(resolveBundledAirportsPath(), fixturePath);
  assert.deepEqual(readBundledAirports().map((airport) => airport.icao), ['KAAA']);
  assert.ok(readBundledAirports(dataPath).some((airport) => airport.icao === 'KSFO'));
  console.log(`Installed Node SDK verified airport asset, provenance and overrides via ${mode}`);
} finally {
  process.chdir(initialDirectory);
  rmSync(scratch, { recursive: true, force: true });
}
