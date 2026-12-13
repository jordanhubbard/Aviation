import { beforeAll, describe, expect, it } from 'vitest';
import { loadConformanceContract } from './conformance-contract.js';
import { normalizeAirportRecords } from '../airports/bundled.js';
import {
  findAirport,
  loadAirportData,
  searchAirportsAdvanced,
} from '../airports/index.js';

interface AirportVector {
  id: string;
  operation: 'normalized_count' | 'lookup' | 'lookup_position' | 'search_codes' | 'nearby';
  args?: unknown[];
  expected: unknown;
}

interface AirportContract {
  schema: string;
  dataset: Array<Record<string, unknown>>;
  vectors: AirportVector[];
}

const contract = loadConformanceContract<AirportContract>('airports');
const normalized = normalizeAirportRecords(contract.dataset);

describe.each([false, true])('aviation.airports Component conformance (warm cache: %s)', (warm) => {
  beforeAll(() => loadAirportData(normalized, warm));

  it('uses the versioned Component-owned vector schema', () => {
    expect(contract.schema).toBe('aviation/airports-acceptance-vectors@1');
    expect(contract.vectors.length).toBeGreaterThan(0);
  });

  for (const vector of contract.vectors) {
    it(vector.id, () => {
      const args = vector.args ?? [];
      if (vector.operation === 'normalized_count') {
        expect(normalized.length).toBe(vector.expected);
        return;
      }
      if (vector.operation === 'lookup') {
        const airport = findAirport(String(args[0]));
        const actual = airport
          ? { icao: airport.icao, elevation: airport.elevation ?? null }
          : null;
        expect(actual).toEqual(vector.expected);
        return;
      }
      if (vector.operation === 'lookup_position') {
        const airport = findAirport(String(args[0]));
        expect(airport && {
          latitude: airport.latitude,
          longitude: airport.longitude,
          elevation: airport.elevation ?? null,
        }).toEqual(vector.expected);
        return;
      }
      if (vector.operation === 'result_regions') {
        const [code, lat, lon] = [String(args[0]), Number(args[1]), Number(args[2])];
        const records = [
          findAirport(code),
          searchAirportsAdvanced({ query: code, limit: 1 })[0],
          searchAirportsAdvanced({ lat, lon, radiusNm: 1, limit: 1 })[0],
        ];
        expect(records.map((airport) => airport?.icao)).toEqual([code, code, code]);
        expect(records.map((airport) => airport?.region ?? null)).toEqual(vector.expected);
        return;
      }
      if (vector.operation === 'search_codes') {
        const actual = searchAirportsAdvanced({
          query: String(args[0]),
          limit: Number(args[1]),
        }).map((airport) => airport.icao);
        expect(actual).toEqual(vector.expected);
        return;
      }

      const actual = searchAirportsAdvanced({
        lat: Number(args[0]),
        lon: Number(args[1]),
        radiusNm: Number(args[2]),
        limit: Number(args[3]),
      });
      const expected = vector.expected as Array<{
        icao: string;
        distance_nm: number;
        absolute_tolerance: number;
      }>;
      expect(actual.map((airport) => airport.icao)).toEqual(
        expected.map((airport) => airport.icao),
      );
      actual.forEach((airport, index) => {
        expect(Math.abs(airport.distance_nm! - expected[index].distance_nm))
          .toBeLessThanOrEqual(expected[index].absolute_tolerance);
      });
    });
  }
});
