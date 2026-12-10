'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {loadAppContext}=require('../dist/context.js');
function fixture(t){
 const base=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'chat-context-check-'))),root=path.join(base,'apps'),app=path.join(root,'fixture-app');
 fs.mkdirSync(app,{recursive:true});const oldRoot=process.env.APPS_ROOT,oldPath=process.env.PATH;
 process.env.APPS_ROOT=root;t.after(()=>{if(oldRoot===undefined)delete process.env.APPS_ROOT;else process.env.APPS_ROOT=oldRoot;if(oldPath===undefined)delete process.env.PATH;else process.env.PATH=oldPath;fs.rmSync(base,{recursive:true,force:true});});
 return {base,root,app,primary:path.join(app,'CLAUDE.md'),fallback:path.join(app,'AI_CONTEXT.md')};
}
const refused=()=>assert.throws(()=>loadAppContext('fixture-app'),{message:'App context unavailable'});
test('642 preceding: file symlinks never supply outside context',t=>{const f=fixture(t),out=path.join(f.base,'outside');fs.writeFileSync(out,'OUTSIDE_SYNTHETIC');fs.symlinkSync(out,f.primary);refused();});
test('642 preceding: app-directory symlinks never supply outside context',t=>{const f=fixture(t),out=path.join(f.base,'outside');fs.mkdirSync(out);fs.writeFileSync(path.join(out,'CLAUDE.md'),'OUTSIDE_SYNTHETIC');fs.rmdirSync(f.app);fs.symlinkSync(out,f.app);refused();});
test('642 preceding: excessive context is refused before publication',t=>{const f=fixture(t);fs.writeFileSync(f.primary,Buffer.alloc(65537,97));refused();});
test('642 preceding: invalid UTF8 is a failure, not replacement text',t=>{const f=fixture(t);fs.writeFileSync(f.primary,Buffer.from([255]));refused();});
test('confirmed absence remains optional, including absent root or app',t=>{const f=fixture(t);assert.equal(loadAppContext('fixture-app'),'');fs.rmdirSync(f.app);assert.equal(loadAppContext('fixture-app'),'');fs.rmdirSync(f.root);assert.equal(loadAppContext('fixture-app'),'');});
test('fallback is used only when primary is absent',t=>{const f=fixture(t);fs.writeFileSync(f.fallback,'Fallback 雪\n');assert.equal(loadAppContext('fixture-app'),'Fallback 雪\n');fs.writeFileSync(f.primary,'');assert.equal(loadAppContext('fixture-app'),'');});
test('inclusive byte bound and exact UTF8 content survive helper protocol',t=>{const f=fixture(t);const data='雪'.repeat(21845)+'x';assert.equal(Buffer.byteLength(data),65536);fs.writeFileSync(f.primary,data);assert.equal(loadAppContext('fixture-app'),data);});
test('hardlinks and non-file primary refuse instead of selecting fallback',t=>{const f=fixture(t);fs.writeFileSync(f.fallback,'must not select');const out=path.join(f.base,'outside');fs.writeFileSync(out,'SYNTHETIC');fs.linkSync(out,f.primary);refused();fs.unlinkSync(f.primary);fs.mkdirSync(f.primary);refused();});
test('configured root aliases are allowed; descendant links are still refused',t=>{const f=fixture(t),alias=path.join(f.base,'root-alias');fs.symlinkSync(f.root,alias);process.env.APPS_ROOT=alias;fs.writeFileSync(f.primary,'Allowed');assert.equal(loadAppContext('fixture-app'),'Allowed');fs.unlinkSync(f.primary);fs.symlinkSync(f.fallback,f.primary);refused();});
test('non-path identities do not start even an unavailable helper',t=>{fixture(t);process.env.PATH='/nonexistent-synthetic-context-bin';for(const id of ['../outside','a/b','雪','',null,{},'a'.repeat(257)])assert.equal(loadAppContext(id),'');});
test('missing helper prerequisite produces fixed refusal without raw spawn errors',t=>{fixture(t);process.env.PATH='/nonexistent-synthetic-context-bin';refused();});
function carrier(f,code){const bin=path.join(f.base,'bin');fs.mkdirSync(bin);const exe=path.join(bin,'python3'),marker=path.join(f.base,'carrier-ran');fs.writeFileSync(exe,'#!'+process.execPath+'\n'+"require('node:fs').writeFileSync("+JSON.stringify(marker)+",'ran');\n"+code,{mode:0o700});process.env.PATH=bin;return marker;}
test('malformed or extra-field helper protocols cannot publish context',t=>{const f=fixture(t);const marker=carrier(f,"process.stdout.write(JSON.stringify({status:'loaded',content:'PRIVATE_SYNTHETIC',extra:true}));");refused();assert(fs.existsSync(marker));});
test('over-budget helper output is refused',t=>{const f=fixture(t);const marker=carrier(f,"process.stdout.write('x'.repeat(600000));");refused();assert(fs.existsSync(marker));});
test('helper deadline stays bounded and produces fixed refusal',t=>{const f=fixture(t);const marker=carrier(f,"setTimeout(()=>{},10000);");const start=Date.now();refused();assert(fs.existsSync(marker));assert(Date.now()-start<7000);});
