import type { WBCandidatePreviewRequest,WBCandidatePreview } from './weight-balance-records.js';
import type { WBSourceDiscoveryInput,WBSourceDiscoveryJobRequest,WBSourceDiscoveryPlan,WBSourceDiscoveryJob,WBSourceDiscoveryJobPage } from './weight-balance-records.js';
/** Credential-free W&B catalog adapter. The explicit library transport owns auth.
 * Paths are relative to /api/aircraft-library. One call per operation, no retries.
 */
import type { AircraftLibraryTransport } from './aircraft-library.js';
import type { WBCurrentRecord, WBDataByKind, WBKind, WBRecordPage, WBRecordSchemas, WBMissionFuelPreview, WBRecordReviewRequest, WBRecordReviewPage, WBCohortPreview, WBCalculationRequest, WBCalculationReport, WBMissionSearchRequest, WBMissionSearchPage } from './weight-balance-records.js';

const kinds = new Set(['type','configuration','tail','empty_record','source','observation','estimate','mission']);
const prefix = '/weight-balance';
const recordID = (value: string): string => {
  if (typeof value !== 'string' || value.length!==35 || !/^wb_[0-9a-f]{32}$/.test(value)) throw new TypeError('Invalid W&B record identifier');
  return value;
};
function kindID(value: WBKind): WBKind {
  if (!kinds.has(value)) throw new TypeError('Invalid W&B record kind');
  return value;
}
function revision(value: number): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError('W&B revision must be a positive exact integer');
  return value;
}
function body(value: unknown): string {
  let nodes = 0;
  const seen = new Set<object>();
  function visit(item: unknown, depth: number): void {
    if (++nodes > 8192 || depth > 16) throw new RangeError('W&B JSON exceeds structural bounds');
    if (item === null || typeof item === 'boolean' || typeof item === 'string') return;
    if (typeof item === 'number' && Number.isFinite(item)) return;
    if (typeof item !== 'object' || seen.has(item)) throw new TypeError('W&B JSON must be finite and acyclic');
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) throw new TypeError('W&B data must be plain JSON');
    seen.add(item);
    for (const child of Object.values(item)) visit(child, depth + 1);
    seen.delete(item);
  }
  visit(value, 0);
  const result = JSON.stringify(value);
  if (new TextEncoder().encode(result).byteLength > 1_000_000) throw new RangeError('W&B request exceeds its byte bound');
  return result;
}

export interface WBCatalogListOptions {
  limit?: number; offset?: number; q?: string; type_id?: string; configuration_id?: string;
}

export class WeightBalanceCatalogClient {
  constructor(private readonly request: AircraftLibraryTransport) {
    if (typeof request !== 'function') throw new TypeError('An explicit library transport is required');
  }
  private async call<T>(path: string, method = 'GET', value?: unknown): Promise<T> {
    const options: RequestInit = { method, cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json' } };
    if (value !== undefined) {
      options.headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
      options.body = body(value);
    }
    return await this.request(prefix + path, options) as T;
  }
  schemas(): Promise<WBRecordSchemas> { return this.call('/schemas'); }
  list<K extends WBKind>(kind: K, options: WBCatalogListOptions = {}): Promise<WBRecordPage<K>> {
    kindID(kind);
    if (!options || typeof options !== 'object' || Object.keys(options).some(k => !['limit','offset','q','type_id','configuration_id'].includes(k))) {
      throw new TypeError('Invalid W&B list options');
    }
    const {limit = 50, offset = 0, q, type_id, configuration_id} = options;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) {
      throw new RangeError('Invalid W&B page');
    }
    const params = new URLSearchParams({kind,limit:String(limit),offset:String(offset)});
    if (q !== undefined) {
      if (typeof q !== 'string' || Array.from(q).length > 128 || /[\x00-\x1f\x7f]/.test(q)) throw new TypeError('Invalid W&B search');
      params.set('q',q);
    }
    if (type_id !== undefined) params.set('type_id',recordID(type_id));
    if (configuration_id !== undefined) params.set('configuration_id',recordID(configuration_id));
    return this.call('/records?' + params);
  }
  review(id: string, input: WBRecordReviewRequest): Promise<WBCurrentRecord> {
    if(!input || input.attest_values_reviewed!==true)throw new TypeError('Explicit review attestation required');
    return this.call('/records/'+recordID(id)+'/review','POST',{...input,expected_revision:revision(input.expected_revision)});
  }
  reviews(id: string, options: {limit?:number;offset?:number} = {}): Promise<WBRecordReviewPage> {
    if(!options||typeof options!=='object'||Object.keys(options).some(k=>!['limit','offset'].includes(k)))throw new TypeError('Invalid review history options');
    const {limit=20,offset=0}=options;
    if(!Number.isInteger(limit)||limit<1||limit>100||!Number.isInteger(offset)||offset<0||offset>1_000_000)throw new RangeError('Invalid review history page');
    return this.call('/records/'+recordID(id)+'/reviews?'+new URLSearchParams({limit:String(limit),offset:String(offset)}));
  }
  sourceCandidates(input:WBCandidatePreviewRequest):Promise<WBCandidatePreview>{
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['type_id','expected_revision','document_id','expected_sha256','expected_index_identity','pages','after_page'].includes(k)))throw new TypeError('Closed candidate input required');
    const value={...input,type_id:recordID(input.type_id),expected_revision:revision(input.expected_revision)};
    if(typeof input.document_id!=='string'||!/^doc_[0-9a-f]{32}$/.test(input.document_id))throw new TypeError('Retained document ID required');
    for(const hash of [input.expected_sha256,input.expected_index_identity])if(typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash))throw new TypeError('Exact source pins required');
    const after=input.after_page??0;
    if(!Number.isSafeInteger(after)||after<0||after>1500)throw new RangeError('Invalid candidate page cursor');
    if(input.after_page===null)throw new TypeError('Invalid candidate page cursor');
    if(input.pages!==undefined&&input.pages!==null&&(!Array.isArray(input.pages)||input.pages.length<1||input.pages.length>10||
      input.pages.some(p=>!Number.isSafeInteger(p)||p<1||p>1500)||new Set(input.pages).size!==input.pages.length||after!==0))throw new RangeError('Choose unique pages or a page cursor');
    return this.call('/sources/candidates','POST',value);
  }
  private discoveryInput(input:WBSourceDiscoveryInput|WBSourceDiscoveryJobRequest,queued=false):Record<string,unknown>{
    const keys=['type_id','expected_revision','variant','maximum',...(queued?['expected_plan_sha256']:[])];
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!keys.includes(k)))throw new TypeError('Invalid discovery input');
    const value:Record<string,unknown>={...input,type_id:recordID(input.type_id),expected_revision:revision(input.expected_revision)};
    if(input.variant!==undefined){
      if(typeof input.variant!=='string'||Array.from(input.variant).length>80||/[\x00-\x1f\x7f]/.test(input.variant))throw new TypeError('Invalid discovery variant');
      value.variant=input.variant.trim();
    }
    if(input.maximum!==undefined&&(!Number.isSafeInteger(input.maximum)||input.maximum<1||input.maximum>5))throw new RangeError('Discovery originals must be 1 to 5');
    if(queued){
      const hash=(input as WBSourceDiscoveryJobRequest).expected_plan_sha256;
      if(typeof hash!=='string'||! /^[0-9a-f]{64}$/.test(hash))throw new TypeError('Expected discovery plan SHA256 required');
    }
    return value;
  }
  discoveryPlan(input:WBSourceDiscoveryInput):Promise<WBSourceDiscoveryPlan>{
    return this.call('/discovery/plan','POST',this.discoveryInput(input));
  }
  createDiscoveryJob(input:WBSourceDiscoveryJobRequest):Promise<WBSourceDiscoveryJob>{
    return this.call('/discovery/jobs','POST',this.discoveryInput(input,true));
  }
  discoveryJob(id:string):Promise<WBSourceDiscoveryJob>{
    if(typeof id!=='string'||!/^job_[0-9a-f]{32}$/.test(id))throw new TypeError('Invalid discovery job ID');
    return this.call('/discovery/jobs/'+id);
  }
  discoveryJobs(options:{limit?:number;offset?:number;type_id?:string;plan_sha256?:string}={}):Promise<WBSourceDiscoveryJobPage>{
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(k=>!['limit','offset','type_id','plan_sha256'].includes(k)))throw new TypeError('Invalid discovery job page');
    const limit=options.limit===undefined?20:options.limit,offset=options.offset===undefined?0:options.offset;
    if(!Number.isSafeInteger(limit)||limit<1||limit>20||!Number.isSafeInteger(offset)||offset<0||offset>1000000)throw new RangeError('Invalid discovery pagination');
    const params=new URLSearchParams({limit:String(limit),offset:String(offset)});
    if(options.type_id!==undefined)params.set('type_id',recordID(options.type_id));
    if(options.plan_sha256!==undefined){
      if(typeof options.plan_sha256!=='string'||! /^[0-9a-f]{64}$/.test(options.plan_sha256))throw new TypeError('Invalid discovery plan SHA256');
      params.set('plan_sha256',options.plan_sha256);
    }
    return this.call('/discovery/jobs?'+params);
  }
  missionFuel(id: string, expected_revision: number, rate?: {id:string;revision:number}): Promise<WBMissionFuelPreview> {
    const params=new URLSearchParams({expected_revision:String(revision(expected_revision))});
    if(rate!==undefined){
      if(!rate||typeof rate!=='object'||Object.keys(rate).some(k=>!['id','revision'].includes(k)))throw new TypeError('Invalid linked rate reference');
      params.set('rate_record_id',recordID(rate.id));params.set('rate_expected_revision',String(revision(rate.revision)));
    }
    return this.call('/missions/'+recordID(id)+'/fuel?'+params);
  }
  cohort(id: string, expected_revision: number, options: {fuel_phase?:'cruise'|'climb'|'taxi'|'mixed'|'unspecified';fuel_conditions?:string} = {}): Promise<WBCohortPreview> {
    if(!options||typeof options!=='object'||Object.keys(options).some(k=>!['fuel_phase','fuel_conditions'].includes(k)))throw new TypeError('Invalid cohort options');
    const params=new URLSearchParams({expected_revision:String(revision(expected_revision))});
    if(options.fuel_phase!==undefined){
      if(!['cruise','climb','taxi','mixed','unspecified'].includes(options.fuel_phase))throw new TypeError('Invalid cohort fuel phase');
      params.set('fuel_phase',options.fuel_phase);
    }
    if(options.fuel_conditions!==undefined){
      const text=options.fuel_conditions;
      if(typeof text!=='string'||!text.trim()||Array.from(text).length>256||/[\x00-\x1f\x7f]/.test(text))throw new TypeError('Invalid cohort fuel conditions');
      params.set('fuel_conditions',text.trim());
    }
    return this.call('/configurations/'+recordID(id)+'/cohort?'+params);
  }
  calculateMission(id: string, input: WBCalculationRequest): Promise<WBCalculationReport> {
    const allowed=['expected_revision','basis','target','mode','rate_record_id','rate_expected_revision','fuel_phase','fuel_conditions'];
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!allowed.includes(key)))throw new TypeError('Invalid calculator request');
    const value={...input,expected_revision:revision(input.expected_revision)};
    if(input.basis!==undefined){
      const basis=input.basis;
      if(!basis||typeof basis!=='object'||Array.isArray(basis)||!['actual-tail','empirical-mean','reference'].includes(basis.kind))throw new TypeError('Invalid calculation basis');
      const keys=basis.kind==='reference'?['kind','configuration_expected_revision','reference_id','reference_expected_revision']:['kind','configuration_expected_revision'];
      if(Object.keys(basis).some(key=>!keys.includes(key)))throw new TypeError('Unknown calculation basis field');
      if(basis.kind!=='actual-tail'||basis.configuration_expected_revision!=null)revision(basis.configuration_expected_revision!);
      if(basis.kind==='reference'){recordID(basis.reference_id);revision(basis.reference_expected_revision)}
    }
    if(input.target!=null){
      const target=input.target;
      if(typeof target!=='object'||Array.isArray(target)||Object.keys(target).length!==3||
         Object.keys(target).some(key=>!['kind','id','expected_revision'].includes(key))||
         !['tail','configuration'].includes(target.kind))throw new TypeError('Invalid proposed target');
      recordID(target.id);revision(target.expected_revision);
      const basis=input.basis?.kind??'actual-tail';
      if((target.kind==='tail')!==(basis==='actual-tail'))throw new TypeError('Target and basis disagree');
      if(target.kind==='configuration'&&target.expected_revision!==input.basis?.configuration_expected_revision)throw new TypeError('Target revisions disagree');
    }
    if(input.mode!==undefined&&!['mission','static-carried'].includes(input.mode))throw new TypeError('Invalid fuel path mode');
    if((input.rate_record_id!=null)!==(input.rate_expected_revision!=null))throw new TypeError('Paired linked rate required');
    if(input.rate_record_id!=null){recordID(input.rate_record_id);revision(input.rate_expected_revision!)}
    if(input.fuel_phase!==undefined&&!['cruise','climb','taxi','mixed','unspecified'].includes(input.fuel_phase))throw new TypeError('Invalid cohort fuel phase');
    if(input.fuel_conditions!=null){
      const text=input.fuel_conditions;
      if(typeof text!=='string'||!text.trim()||Array.from(text).length>256||/[\x00-\x1f\x7f]/.test(text))throw new TypeError('Invalid cohort fuel conditions');
      value.fuel_conditions=text.trim();
    }
    return this.call('/missions/'+recordID(id)+'/calculate','POST',value);
  }
  searchMission(id:string,input:WBMissionSearchRequest):Promise<WBMissionSearchPage>{
    const keys=['expected_revision','reference_policy','mode','rate_policy','candidate_kinds','type_id','page_size','cursor'];
    if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(key=>!keys.includes(key)))throw new TypeError('Invalid mission search');
    revision(input.expected_revision);
    if(!['empirical-only','published-reference','include-manual-assumptions'].includes(input.reference_policy))throw new TypeError('Explicit reference policy required');
    if(input.mode!==undefined&&!['mission','static-carried'].includes(input.mode))throw new TypeError('Invalid fuel path mode');
    if(input.rate_policy!==undefined&&!['mission-inputs','candidate-cruise-rate'].includes(input.rate_policy))throw new TypeError('Invalid candidate rate policy');
    const kinds=input.candidate_kinds===undefined?['tail','configuration']:input.candidate_kinds;
    if(!Array.isArray(kinds)||kinds.length<1||kinds.length>2||new Set(kinds).size!==kinds.length||Array.from(kinds).some(kind=>!['tail','configuration'].includes(kind)))throw new TypeError('Invalid candidate scope');
    if(input.type_id!=null)recordID(input.type_id);
    if(input.page_size!==undefined&&(!Number.isInteger(input.page_size)||input.page_size<1||input.page_size>4))throw new RangeError('Invalid mission search page');
    if(input.cursor!=null){
      const c=input.cursor;
      if(typeof c!=='object'||Array.isArray(c)||Object.keys(c).length!==4||
        Object.keys(c).some(key=>!['after_kind','after_id','catalog_revision','query_sha256'].includes(key))||
        !kinds.includes(c.after_kind))throw new TypeError('Invalid mission search cursor');
      recordID(c.after_id);
      if(!Number.isSafeInteger(c.catalog_revision)||c.catalog_revision<0||
        typeof c.query_sha256!=='string'||c.query_sha256.length!==64||/[^a-f0-9]/.test(c.query_sha256))throw new TypeError('Invalid cursor binding');
    }
    return this.call('/missions/'+recordID(id)+'/search','POST',input);
  }
  get(id: string): Promise<WBCurrentRecord> { return this.call('/records/' + recordID(id)); }
  create<K extends WBKind>(kind: K, data: WBDataByKind[K]): Promise<WBCurrentRecord<K>> {
    return this.call('/records','POST',{kind:kindID(kind),data});
  }
  update<K extends WBKind>(id: string, kind: K, data: WBDataByKind[K], expected_revision: number): Promise<WBCurrentRecord<K>> {
    return this.call('/records/' + recordID(id),'PUT',{kind:kindID(kind),data,expected_revision:revision(expected_revision)});
  }
  delete(id: string, expected_revision: number): Promise<{id:string;deleted:true;catalog_revision:number}> {
    return this.call('/records/' + recordID(id) + '?expected_revision=' + revision(expected_revision),'DELETE');
  }
}
