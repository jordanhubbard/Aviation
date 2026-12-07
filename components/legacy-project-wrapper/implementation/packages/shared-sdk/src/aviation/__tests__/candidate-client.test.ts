import {describe,it,expect,vi} from 'vitest';
import {WeightBalanceCatalogClient} from '../weight-balance-client.js';
const input={type_id:'wb_'+'a'.repeat(32),expected_revision:1,document_id:'doc_'+'b'.repeat(32),expected_sha256:'c'.repeat(64),expected_index_identity:'d'.repeat(64)};
describe('registered read-only numeric source preview client',()=>{
 it('makes one closed POST with exact source/page pins and no auto paging',async()=>{
  const request=vi.fn(async()=>({owned:'sentinel'}));const client=new WeightBalanceCatalogClient(request);
  expect(await client.sourceCandidates({...input,pages:[2,1]})).toEqual({owned:'sentinel'});
  expect(request).toHaveBeenCalledTimes(1);
  const [path,options]=request.mock.calls[0] as unknown as [string,RequestInit];
  expect(path).toBe('/weight-balance/sources/candidates');expect(options.method).toBe('POST');
  expect(JSON.parse(options.body as string)).toEqual({...input,pages:[2,1]});
  expect(options.cache).toBe('no-store');expect(options.redirect).toBe('error');
  expect(options.headers).not.toHaveProperty('Authorization');
 });
 it('refuses private controls, malformed pins, duplicate pages and invalid selectors before transport',()=>{
  const request=vi.fn();const client=new WeightBalanceCatalogClient(request);
  for(const values of [{pages:[]},{pages:[1,1]},{pages:[true]},{pages:[1],after_page:1},{after_page:null},{after_page:true},{expected_revision:true},{limits:{}},{document_id:'bad'}])
   expect(()=>client.sourceCandidates({...input,...values} as never)).toThrow();
  expect(request).not.toHaveBeenCalled();
 });
 it('never retries an unavailable read',async()=>{
  const request=vi.fn(async()=>{throw new Error('Owned read unavailable')});
  await expect(new WeightBalanceCatalogClient(request).sourceCandidates(input)).rejects.toThrow('Owned read unavailable');
  expect(request).toHaveBeenCalledTimes(1);
 });
});
