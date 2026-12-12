import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { fetchMetarRaw, warningsForConditions } from '@aviation/shared-sdk';
import { FlightTrackerService } from '../src/service';

vi.mock('@aviation/keystore', () => ({
  createSecretLoader: () => ({
    get: () => { throw new Error('Unexpected credential read'); },
    resolve: () => { throw new Error('Unexpected credential read'); },
  }),
}));

vi.mock('@aviation/shared-sdk', async importOriginal => {
  const actual = await importOriginal<typeof import('@aviation/shared-sdk')>();
  return {
    ...actual,
    fetchMetarRaw: vi.fn(),
    warningsForConditions: vi.fn(actual.warningsForConditions),
  };
});

describe('weather overlay preserves zero and missing observations', () => {
  let service: FlightTrackerService;

  beforeEach(() => {
    service = new FlightTrackerService({ name: 'weather-value-fixture', enabled: true });
    vi.mocked(fetchMetarRaw).mockReset();
    vi.mocked(warningsForConditions).mockClear();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  afterEach(() => {
    service.clearTracking();
    vi.restoreAllMocks();
  });

  it.each([
    { report: '0SM BKN050', category: 'LIFR', visibility: 0, ceiling: 5000,
      warnings: ['Reduced visibility (0.0 SM).'] },
    { report: '10SM OVC000', category: 'LIFR', visibility: 10, ceiling: 0,
      warnings: ['Low ceiling (0 ft).'] },
    { report: '0SM VV000', category: 'LIFR', visibility: 0, ceiling: 0,
      warnings: ['Reduced visibility (0.0 SM).', 'Low ceiling (0 ft).'] },
    { report: '10SM BKN050', category: 'VFR', visibility: 10, ceiling: 5000,
      warnings: [] },
    { report: 'BKN050', category: 'UNKNOWN', visibility: null, ceiling: 5000,
      warnings: [] },
    { report: '10SM', category: 'UNKNOWN', visibility: 10, ceiling: null,
      warnings: [] },
    { report: '10SM CLR', category: 'VFR', visibility: 10, ceiling: null,
      warnings: [] },
    { report: '10SM FEW008 SCT020', category: 'VFR', visibility: 10, ceiling: null,
      warnings: [] },
    { report: '10SM VV///', category: 'UNKNOWN', visibility: 10, ceiling: null,
      warnings: [] },
  ])('$report uses the common parser/category/warnings unchanged', async example => {
    const raw = `KSFO 231200Z 00000KT ${example.report} 10/08 A3000`;
    vi.mocked(fetchMetarRaw).mockResolvedValue(raw);

    // Exercise the real update/cache path without starting timers or providers.
    await (service as any).updateAirportWeather(['KSFO']);

    const conditions = service.getAirportConditions('KSFO');
    expect(conditions?.metar).toBe(raw);
    expect(conditions?.category).toBe(example.category);
    expect(conditions?.warnings).toEqual(example.warnings);
    expect(warningsForConditions).toHaveBeenCalledExactlyOnceWith(
      example.visibility, example.ceiling, 0,
    );
    expect(fetchMetarRaw).toHaveBeenCalledExactlyOnceWith('KSFO');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it.each([null, '', '   '])('keeps cached conditions when the report is unavailable: %j', async unavailable => {
    vi.mocked(fetchMetarRaw).mockResolvedValueOnce(unavailable);
    await (service as any).updateAirportWeather(['KSFO']);
    expect(service.getAirportConditions('KSFO')).toBeUndefined();

    vi.mocked(fetchMetarRaw).mockResolvedValueOnce('KSFO 231200Z 00000KT 10SM CLR 10/08 A3000');
    await (service as any).updateAirportWeather(['KSFO']);
    const previous = service.getAirportConditions('KSFO');
    expect(previous?.category).toBe('VFR');

    vi.mocked(fetchMetarRaw).mockResolvedValueOnce(unavailable);
    await (service as any).updateAirportWeather(['KSFO']);
    expect(service.getAirportConditions('KSFO')).toEqual(previous);
    expect(warningsForConditions).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
