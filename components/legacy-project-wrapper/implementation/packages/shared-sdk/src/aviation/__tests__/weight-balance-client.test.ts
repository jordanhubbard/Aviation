import { describe, expect, it } from 'vitest';
import { WeightBalanceCatalogClient } from '../weight-balance-client.js';

const id = 'wb_' + '1'.repeat(32);
describe('private W&B catalog transport adapter', () => {
  it('uses the registered library-relative paths, exact bodies and no-store semantics', async () => {
    const calls: {path:string;options:RequestInit}[] = [];
    const client = new WeightBalanceCatalogClient(async (path,options={}) => { calls.push({path,options}); return {}; });
    await client.schemas();
    await client.create('type',{icao:'ZZ78'});
    await client.get(id);
    await client.list('type',{limit:1,offset:2,q:'Ångström 100%',type_id:id});
    await client.update(id,'type',{icao:'ZZ78',fuel_burn_gph:null},1);
    await client.delete(id,2);
    await client.missionFuel(id,2,{id,revision:3});
    await client.review(id,{expected_revision:2,expected_subject_sha256:'0'.repeat(64),expected_references:[],reviewer:'Owned synthetic',method:'operator-entry',note:'Synthetic only',attest_values_reviewed:true});
    await client.reviews(id,{limit:1,offset:2});
    await client.cohort(id,3,{fuel_phase:'cruise',fuel_conditions:' 65 percent '});
    expect(calls).toHaveLength(10);
    expect(calls[0].path).toBe('/weight-balance/schemas');
    expect(calls[1].path).toBe('/weight-balance/records');
    expect(JSON.parse(String(calls[1].options.body))).toEqual({kind:'type',data:{icao:'ZZ78'}});
    expect(calls[2].path).toBe('/weight-balance/records/'+id);
    const params = new URLSearchParams(calls[3].path.split('?')[1]);
    expect(Object.fromEntries(params)).toEqual({kind:'type',limit:'1',offset:'2',q:'Ångström 100%',type_id:id});
    expect(calls[4].options.method).toBe('PUT');
    expect(JSON.parse(String(calls[4].options.body))).toEqual({kind:'type',data:{icao:'ZZ78',fuel_burn_gph:null},expected_revision:1});
    expect(calls[5].options.method).toBe('DELETE');
    expect(calls[5].path).toBe('/weight-balance/records/'+id+'?expected_revision=2');
    expect(calls[6].path).toBe('/weight-balance/missions/'+id+'/fuel?expected_revision=2&rate_record_id='+id+'&rate_expected_revision=3');
    expect(calls[6].options.method).toBe('GET');
    expect(calls[7].path).toBe('/weight-balance/records/'+id+'/review');
    expect(calls[7].options.method).toBe('POST');expect(JSON.parse(String(calls[7].options.body)).attest_values_reviewed).toBe(true);
    expect(calls[8].path).toBe('/weight-balance/records/'+id+'/reviews?limit=1&offset=2');
    expect(calls[9].path).toBe('/weight-balance/configurations/'+id+'/cohort?expected_revision=3&fuel_phase=cruise&fuel_conditions=65+percent');
    expect(calls[9].options.method).toBe('GET');
    for (const call of calls) {
      expect(call.options.cache).toBe('no-store');expect(call.options.redirect).toBe('error');
      expect(new Headers(call.options.headers).get('authorization')).toBeNull();
    }
  });

  it('does not turn NaN into null or submit invalid identity/revision/query inputs', async () => {
    let calls=0;
    const client=new WeightBalanceCatalogClient(async () => {calls++;return {};});
    await expect(client.create('type',{icao:'ZZ78',fuel_burn_gph:NaN})).rejects.toThrow();
    await expect(client.create('type',{icao:'ZZ78',fuel_burn_gph:Infinity})).rejects.toThrow();
    expect(() => client.get('../escape')).toThrow();
    expect(() => client.get(id+'\n')).toThrow();
    expect(() => client.cohort(id+'\u2028',1)).toThrow();
    expect(() => client.delete(id,Number.MAX_SAFE_INTEGER+1)).toThrow();
    expect(() => client.list('type',{q:'bad\0'})).toThrow();
    expect(() => client.list('type',{limit:101})).toThrow();
    expect(() => client.list('tail',{configuration_id:'../escape'})).toThrow();
    expect(() => client.missionFuel('../escape',1)).toThrow();
    expect(() => client.missionFuel(id,0)).toThrow();
    expect(() => client.missionFuel(id,1,{id:'bad',revision:1})).toThrow();
    expect(() => client.cohort('../escape',1)).toThrow();
    expect(() => client.cohort(id,0)).toThrow();
    expect(() => client.cohort(id,1,{fuel_conditions:' '})).toThrow();
    expect(() => client.cohort(id,1,{fuel_conditions:'bad\0'})).toThrow();
    expect(calls).toBe(0);
  });

  it('propagates an uncertain result after exactly one transport attempt', async () => {
    let attempts=0;
    const uncertain=new Error('owned synthetic unconfirmed result');
    const client=new WeightBalanceCatalogClient(async () => {attempts++;throw uncertain;});
    await expect(client.update(id,'type',{icao:'ZZ78'},1)).rejects.toBe(uncertain);
    expect(attempts).toBe(1);
  });
});
