import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CredentialStoreClient } from '../index';
function fixture(body: string, mode = 0o700) {
 const dir = mkdtempSync(join(tmpdir(), 'aviation-credential-client-')); const file = join(dir, 'client');
 writeFileSync(file, '#!/usr/bin/env node\n' + body, {mode}); chmodSync(file, mode);
 return { file, close: () => rmSync(dir, {recursive:true,force:true}) };
}
describe('compiled credential helper boundary', () => {
 it('uses bounded stdin JSON, validates service identity and returns typed values', () => {
  const f = fixture(`let s='';process.stdin.on('data',x=>s+=x);process.stdin.on('end',()=>{const r=JSON.parse(s); if(r.key!=='TOKEN'||process.argv.length!==2||process.env.UNRELATED_TEST_SECRET) process.exit(9); console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{service:'flight-tracker',found:true,revision:2,value:'synthetic'}}))});`);
  process.env.UNRELATED_TEST_SECRET='fixture-parent-only';
  try { expect(new CredentialStoreClient({executable:f.file,expectedService:'flight-tracker'}).getSecret('TOKEN')).toBe('synthetic');
   expect(()=>new CredentialStoreClient({executable:f.file,expectedService:'weather-briefing'}).get('TOKEN')).toThrow('Invalid credential service response');
  } finally { delete process.env.UNRELATED_TEST_SECRET; f.close(); }
 });
 it('rejects insecure, failed and oversized helpers without leaking their output', () => {
  for (const body of [`process.stderr.write('fixture-private-value');process.exit(1)`, `process.stdout.write('x'.repeat(300000))`, `console.log('{"schema":"wrong","data":{"value":"fixture-private-value"}}')`]) {
   const f=fixture(body);try {expect(()=>new CredentialStoreClient({executable:f.file}).get('TOKEN')).toThrow();try{new CredentialStoreClient({executable:f.file}).get('TOKEN')}catch(e){expect(String(e)).not.toContain('fixture-private-value')}}finally{f.close()}
  }
  const f=fixture('process.exit(0)',0o777);try{expect(()=>new CredentialStoreClient({executable:f.file}).get('TOKEN')).toThrow('inaccessible')}finally{f.close()}
 });
 it('preserves a versioned tombstone and rejects unsafe revisions',()=>{
  for(const revision of [7,9007199254740992]){
   const f=fixture(`console.log(JSON.stringify({schema:'aviation/credential-response@1',data:{found:false,revision:${revision}}}))`);
   try{const client=new CredentialStoreClient({executable:f.file});if(revision===7)expect(client.get('TOKEN')).toEqual({found:false,revision:7});else expect(()=>client.get('TOKEN')).toThrow('Invalid credential service response')}finally{f.close()}
  }
 });
});

it('requires selected-key metadata to belong to the requested atomic alias group', () => {
 for (const data of [{found:false,revision:1}, {found:false,revision:1,key:'FOREIGN'}, {found:false,revision:0,key:'TOKEN'}, {found:false,revision:1,key:'TOKEN'}]) {
  const f=fixture(`console.log(JSON.stringify({schema:'aviation/credential-response@1',data:${JSON.stringify(data)}}))`);
  try {
   const client=new CredentialStoreClient({executable:f.file});
   if(data.revision===1&&data.key==='TOKEN')expect(client.resolve(['TOKEN','ALIAS'])).toEqual(data);
   else expect(()=>client.resolve(['TOKEN','ALIAS'])).toThrow('Invalid credential selection');
  } finally { f.close(); }
 }
});
