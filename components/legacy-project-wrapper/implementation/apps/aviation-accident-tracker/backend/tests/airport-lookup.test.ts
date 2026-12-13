import { beforeEach, describe, expect, it, vi } from 'vitest';
import { convert } from '@aviation/shared-sdk/aviation/navigation';
import { reverseLookup } from '../src/geo/airportLookup.js';

const { nearby } = vi.hoisted(() => ({ nearby: vi.fn() }));

vi.mock('@aviation/shared-sdk', () => ({ findAirportsNearby: nearby }));
vi.mock('@aviation/shared-sdk/aviation/airports/bundled', () => ({ loadBundledAirports: vi.fn() }));
vi.mock('@aviation/shared-sdk/aviation/navigation', async (importOriginal) => {
  const original = await importOriginal<typeof import('@aviation/shared-sdk/aviation/navigation')>();
  return { ...original, convert: { ...original.convert, nmToKm: vi.fn(original.convert.nmToKm) } };
});

describe('reverse airport lookup radius', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('delegates the default nautical-mile radius and returns the first result', () => {
    const first = { ident: 'KPAO' };
    nearby.mockReturnValue([first]);

    expect(reverseLookup(37.46, -122.12)).toBe(first);
    expect(nearby).toHaveBeenCalledExactlyOnceWith(37.46, -122.12, expect.any(Number), 1);
    expect(nearby.mock.calls[0][2]).toBeCloseTo(92.6);
    expect(convert.nmToKm).toHaveBeenCalledExactlyOnceWith(50);
  });

  it('passes an explicit fractional radius in kilometers and preserves a miss', () => {
    nearby.mockReturnValue([]);

    expect(reverseLookup(37.46, -122.12, 2.5)).toBeNull();
    expect(nearby).toHaveBeenCalledWith(37.46, -122.12, 4.63, 1);
    expect(convert.nmToKm).toHaveBeenCalledExactlyOnceWith(2.5);
  });
});
