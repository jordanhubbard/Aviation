import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { WeatherBriefingService } = require('../dist/service.js');
const source = { provider: 'Synthetic test provider', url: 'https://example.invalid', retrieved_at_utc: '2026-11-16T00:00:00Z' };
const product = (name, station = 'KSFO') => ({ status: 'available', source, reports: [{ icaoId: station,
  ...(name === 'metar' ? { rawOb: `${station} 152356Z 27005KT 10SM BKN050 18/12 A2992`, reportTime: source.retrieved_at_utc, obsTime: 1794786960 } :
    { rawTAF: `TAF ${station} 160000Z 1600/1700 P6SM\n FM160600 26008KT BKN030`, issueTime: source.retrieved_at_utc,
      validTimeFrom: 1794787200, validTimeTo: 1794873600 }) }] });
function fixture(reports = async (name, code) => product(name, code)) {
  const calls = [];
  const service = new WeatherBriefingService({ autoStart: false, reports,
    notamClient: { fetchByIcao: async code => { calls.push(code); return []; } } });
  return { service, calls };
}
for (const example of [
  { report: '10SM FEW020', category: 'UNKNOWN', warnings: [] },
  { report: 'BKN050', category: 'UNKNOWN', warnings: [] },
  { report: '10SM OVC000', category: 'LIFR', warnings: ['Low ceiling (0 ft).'] },
  { report: '0SM BKN050', category: 'LIFR', warnings: ['Reduced visibility (0.0 SM).'] },
  { report: '10SM BKN050', category: 'VFR', warnings: [] },
]) {
  test(`shared weather inputs remain missing or zero: ${example.report}`, async () => {
    const raw = `KSFO 231200Z 00000KT ${example.report} 10/08 A3000`;
    const { service } = fixture(async (name, code) => {
      const result = product(name, code);
      if (name === 'metar') result.reports[0].rawOb = raw;
      return result;
    });
    const station = await service.getStationSnapshot('KSFO');
    assert.equal(station.metar, raw);
    assert.equal(station.category, example.category);
    assert.deepEqual(station.warnings, example.warnings);
    const [summary] = await service.getStationSummaries(['KSFO']);
    assert.equal(summary.category, example.category);
    const text = await service.generateBriefing('KSFO');
    assert.ok(text.includes(`Category: ${example.category}`));
    assert.ok(text.includes(raw));
    if (example.category === 'UNKNOWN') {
      assert.equal(station.ceiling_ft, example.report === 'BKN050' ? 5000 : undefined);
      assert.match(station.recommendation, /Insufficient data/);
    }
  });
}

test('station/list/text preserve METARs and expose original TAFs, source times and map metadata', async () => {
  const { service } = fixture();
  const station = await service.getStationSnapshot('ksfo');
  assert.match(station.metar, /^KSFO/); assert.equal(station.taf.reports[0].rawTAF, product('taf').reports[0].rawTAF);
  assert.equal(station.metar_reports.source, source); assert.equal(station.category, 'VFR');
  assert.ok(Number.isFinite(station.latitude)); assert.ok(station.updatedAt);
  const {metar_consistency, metar_consistency_summary, ...summary} = station; assert.deepEqual(await service.getStationSummaries(['KSFO']), [summary]);
  const text = await service.generateBriefing('KSFO', 7);
  for (const part of ['METAR observation:', 'Observed 2026-11-15T23:56:00.000Z', 'TAF forecast:', 'Valid 2026-', 'Retrieved 2026-', '\n FM160600', 'does not extend published TAF validity', 'NOTAMs: No matching supplied records']) assert.ok(text.includes(part), part);
});
test('TAF failure and no-report states preserve METAR; missing METAR preserves TAF', async () => {
  for (const status of ['unavailable', 'no_reports']) {
    const { service } = fixture(async (name, code) => name === 'taf' ? { status, reports: [], source } : product(name, code));
    const station = await service.getStationSnapshot('KSFO');
    assert.match(station.metar, /^KSFO/); assert.equal(station.taf.status, status);
    assert.equal(station.partial, status === 'unavailable');
  }
  const { service } = fixture(async (name, code) => name === 'metar' ? { status: 'no_reports', reports: [], source } : product(name, code));
  const station = await service.getStationSnapshot('KSFO');
  assert.equal(station.metar, null); assert.equal(station.category, 'UNKNOWN');
  assert.match(await service.generateBriefing('KSFO'), /TAF KSFO/);
});
test('provider rejection does not relabel cached weather as current; stop clears state', async () => {
  const { service } = fixture(); await service.start();
  await service.getStationSnapshot('KSFO');
  service.getAirportConditions('KSFO').lastUpdated = new Date(0);
  service.reports = async () => { throw new Error('offline'); };
  const station = await service.getStationSnapshot('KSFO');
  assert.equal(station.metar, null); assert.equal(station.taf.status, 'unavailable'); assert.equal(station.partial, true);
  await service.stop(); assert.equal(service.getAirportConditions('KSFO'), undefined);
});
test('concurrent calls coalesce products and invalid codes never reach a provider', async () => {
  let count = 0;
  const { service } = fixture(async (name, code) => { count++; await new Promise(r => setTimeout(r, 5)); return product(name, code); });
  await Promise.all([service.getStationSnapshot('KSFO'), service.getStationSummaries(['KSFO'])]);
  assert.equal(count, 2);
  await assert.rejects(service.getStationSnapshot('../bad'));
  assert.equal(count, 2);
});
test('NOTAM failure preserves both products; active NOTAM severity order remains', async () => {
  const { service } = fixture();
  service.notamClient = { fetchByIcao: async () => { throw Error('offline'); } };
  assert.match(await service.generateBriefing('KSFO'), /NOTAMs: unavailable/);
  service.notamClient = { fetchByIcao: async () => [{ severity: 'low', text: 'Information' }, { severity: 'critical', text: 'Runway closed' }] };
  const text = await service.generateBriefing('KSFO');
  assert.ok(text.indexOf('Runway closed') < text.indexOf('Information'));
});

test('rich NMS reports preserve staging, partial source fields, permanence and original text', async () => {
  const { service } = fixture();
  const text = '<script>original FAA source text</script>';
  service.notamClient = {
    fetchByIcao: async () => { throw Error('legacy array must not be used'); },
    fetchReportsByIcao: async () => ({status:'partial',total:1,environment:'staging',production_data:false,
      source:{provider:'FAA NMS'},synchronized_at:'2026-11-16T00:00:00Z',complete_snapshot:true,
      fully_loaded:true,warnings:['NMS is not authoritative for all non-US NOTAMs.'],error:null,
      notams:[{id:'NMS_TEST',icao_location:'KSFO',location:'SFO',activity:'unknown_type',severity:null,
        effective_start_utc:null,effective_end_utc:null,permanent:true,estimated:false,schedule:'DLY 0900-1200',
        missing_fields:['type','effective_start'],text,text_truncated:false,last_updated_utc:'2026-11-16T00:00:00Z'}]})
  };
  const result = await service.generateBriefing('KSFO');
  for(const value of ['NOTAMs: partial','NON-PRODUCTION','Environment: staging','Unknown → PERM',
    'Source fields missing: type, effective_start','DLY 0900-1200',text,'not authoritative for all non-US']) assert.ok(result.includes(value),value);
  assert.ok(!result.includes('None active'));
});

test('suspicious METAR evidence survives station and briefing views without replacing METAR or TAF', async () => {
  const assessment={status:'suspicious',station_id:'KSFO',checked_at_utc:source.retrieved_at_utc,
    target:null,neighbors:[{station_id:'KOAK',category:'IFR',distance_nm:8,observed_at_epoch:1794786960,exclusion:null}],
    flags:[{code:'regional_disagreement',explanation:'VFR conflicts with nearby IFR observations.'}],qualifying_neighbors:3,ifr_neighbors:3,
    forecast_context:[],policy:{},source:{},errors:[],truncated:false,limitations:['Disagreement is not proof of sensor failure.']};
  const service=new WeatherBriefingService({autoStart:false,reports:async(name,code)=>product(name,code),consistency:async()=>assessment,
    notamClient:{fetchByIcao:async()=>[]}});
  const station=await service.getStationSnapshot('KSFO');
  assert.equal(station.metar_consistency,assessment);assert.match(station.metar_consistency_summary,/suspicious/);assert.match(station.metar,/KSFO/);assert.match(station.taf.reports[0].rawTAF,/TAF KSFO/);
  assert.match(station.recommendation,/Verify current conditions/);
  const text=await service.generateBriefing('KSFO');assert.match(text,/METAR consistency: suspicious/);assert.match(text,/KOAK: IFR/);assert.match(text,/not proof/);
});
test('consistency failure preserves the original weather and cannot claim validation', async()=>{
  const service=new WeatherBriefingService({autoStart:false,reports:async(name,code)=>product(name,code),consistency:async()=>{throw Error('synthetic unavailable');},notamClient:{fetchByIcao:async()=>[]}});
  const text=await service.generateBriefing('KSFO');assert.match(text,/METAR observation:/);assert.match(text,/TAF forecast:/);assert.match(text,/consistency: unavailable/);
});
