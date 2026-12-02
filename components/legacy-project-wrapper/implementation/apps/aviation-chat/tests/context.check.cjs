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
const refused=()=>assert.rejects(async()=>loadAppContext('fixture-app'),{message:'App context unavailable'});
test('642 preceding: file symlinks never supply outside context',async t=>{const f=fixture(t),out=path.join(f.base,'outside');fs.writeFileSync(out,'OUTSIDE_SYNTHETIC');fs.symlinkSync(out,f.primary);await refused();});
test('642 preceding: app-directory symlinks never supply outside context',async t=>{const f=fixture(t),out=path.join(f.base,'outside');fs.mkdirSync(out);fs.writeFileSync(path.join(out,'CLAUDE.md'),'OUTSIDE_SYNTHETIC');fs.rmdirSync(f.app);fs.symlinkSync(out,f.app);await refused();});
test('642 preceding: excessive context is refused before publication',async t=>{const f=fixture(t);fs.writeFileSync(f.primary,Buffer.alloc(65537,97));await refused();});
test('642 preceding: invalid UTF8 is a failure, not replacement text',async t=>{const f=fixture(t);fs.writeFileSync(f.primary,Buffer.from([255]));await refused();});
test('confirmed absence remains optional, including absent root or app',async t=>{const f=fixture(t);assert.equal(await loadAppContext('fixture-app'),'');fs.rmdirSync(f.app);assert.equal(await loadAppContext('fixture-app'),'');fs.rmdirSync(f.root);assert.equal(await loadAppContext('fixture-app'),'');});
test('fallback is used only when primary is absent',async t=>{const f=fixture(t);fs.writeFileSync(f.fallback,'Fallback 雪\n');assert.equal(await loadAppContext('fixture-app'),'Fallback 雪\n');fs.writeFileSync(f.primary,'');assert.equal(await loadAppContext('fixture-app'),'');});
test('inclusive byte bound and exact UTF8 content survive helper protocol',async t=>{const f=fixture(t);const data='雪'.repeat(21845)+'x';assert.equal(Buffer.byteLength(data),65536);fs.writeFileSync(f.primary,data);assert.equal(await loadAppContext('fixture-app'),data);});
test('hardlinks and non-file primary refuse instead of selecting fallback',async t=>{const f=fixture(t);fs.writeFileSync(f.fallback,'must not select');const out=path.join(f.base,'outside');fs.writeFileSync(out,'SYNTHETIC');fs.linkSync(out,f.primary);await refused();fs.unlinkSync(f.primary);fs.mkdirSync(f.primary);await refused();});
test('configured root aliases are allowed; descendant links are still refused',async t=>{const f=fixture(t),alias=path.join(f.base,'root-alias');fs.symlinkSync(f.root,alias);process.env.APPS_ROOT=alias;fs.writeFileSync(f.primary,'Allowed');assert.equal(await loadAppContext('fixture-app'),'Allowed');fs.unlinkSync(f.primary);fs.symlinkSync(f.fallback,f.primary);await refused();});
test('non-path identities do not start even an unavailable helper',async t=>{fixture(t);process.env.PATH='/nonexistent-synthetic-context-bin';for(const id of ['../outside','a/b','雪','','fixture-app\n',null,{},'a'.repeat(257)])assert.equal(await loadAppContext(id),'');});
test('missing helper prerequisite produces fixed refusal without raw spawn errors',async t=>{fixture(t);process.env.PATH='/nonexistent-synthetic-context-bin';await refused();});
function carrier(f,code){const bin=path.join(f.base,'bin');fs.mkdirSync(bin,{recursive:true});const exe=path.join(bin,'python3'),marker=path.join(f.base,'carrier-ran');fs.writeFileSync(exe,'#!'+process.execPath+'\n'+"require('node:fs').writeFileSync("+JSON.stringify(marker)+",'ran');\n"+code,{mode:0o700});process.env.PATH=bin;return marker;}
test('malformed or extra-field helper protocols cannot publish context',async t=>{const f=fixture(t);const marker=carrier(f,"process.stdout.write(JSON.stringify({status:'loaded',content:'PRIVATE_SYNTHETIC',extra:true}));");await refused();assert(fs.existsSync(marker));});
test('over-budget helper output is refused',async t=>{const f=fixture(t);const marker=carrier(f,"process.stdout.write('x'.repeat(600000));");await refused();assert(fs.existsSync(marker));});
test('helper deadline stays bounded and produces fixed refusal',async t=>{const f=fixture(t);const marker=carrier(f,"setTimeout(()=>{},10000);");const start=Date.now();await refused();assert(fs.existsSync(marker));assert(Date.now()-start<7000);});

test('unpaired surrogate helper content is not admitted as strict UTF8',async t=>{
 const f=fixture(t);carrier(f,"process.stdout.write(JSON.stringify({status:'loaded',source:'CLAUDE.md',content:String.fromCharCode(0xd800)}));");await refused();
});
test('helper receives stdin EOF and no private parent environment',async t=>{
 const f=fixture(t),old=process.env.AVIATION_CONTEXT_PRIVATE_TEST;
 process.env.AVIATION_CONTEXT_PRIVATE_TEST='SYNTHETIC_NOT_FOR_CHILD';
 t.after(()=>{if(old===undefined)delete process.env.AVIATION_CONTEXT_PRIVATE_TEST;else process.env.AVIATION_CONTEXT_PRIVATE_TEST=old;});
 const marker=carrier(f,"if(process.env.AVIATION_CONTEXT_PRIVATE_TEST!==undefined||JSON.stringify(process.argv.slice(2,4))!==JSON.stringify(['-I','-S']))process.exit(2);process.stdin.resume();process.stdin.on('end',()=>process.stdout.write(JSON.stringify({status:'missing'})));");
 assert.equal(await loadAppContext('fixture-app'),'');assert(fs.existsSync(marker));
});
test('context helper wait permits async progress before settlement',async t=>{
 const f=fixture(t),marker=carrier(f,"setTimeout(()=>{},10000);");
 let settled=false;const pending=loadAppContext('fixture-app');pending.then(()=>{settled=true;},()=>{settled=true;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false);
 await assert.rejects(pending,{message:'App context unavailable'});assert(fs.existsSync(marker));
});
test('packaged Python helper is identical to its authored source',async()=>{
 assert.deepEqual(fs.readFileSync(path.join(__dirname,'../dist/context-reader.py')),fs.readFileSync(path.join(__dirname,'../src/context-reader.py')));
});

test('helper admission bounds concurrent processes without a queue and releases slots',async t=>{
 const f=fixture(t),admissions=path.join(f.base,'admissions');
 carrier(f,"require('node:fs').appendFileSync("+JSON.stringify(admissions)+",'x');setTimeout(()=>{},10000);");
 const active=Promise.allSettled(Array.from({length:4},()=>loadAppContext('fixture-app')));
 await refused();const settled=await active;assert(settled.every(value=>value.status==='rejected'));
 assert.equal(fs.readFileSync(admissions,'utf8'),'xxxx');
 carrier(f,"process.stdout.write(JSON.stringify({status:'missing'}));");
 assert.equal(await loadAppContext('fixture-app'),'');
});
