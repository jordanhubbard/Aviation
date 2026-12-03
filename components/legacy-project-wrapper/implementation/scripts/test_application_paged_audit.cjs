'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const ts=require('typescript'),subject=require(process.env.AVIATION_PAGED_TEST_SUBJECT || './check_application_function_audit.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t,n=129){
 const repositoryRoot=fs.mkdtempSync(path.join(os.tmpdir(),'aviation-paged-audit-'));
 t.after(()=>fs.rmSync(repositoryRoot,{recursive:true,force:true}));
 const implementationRoot=path.join(repositoryRoot,'impl'),app=path.join(implementationRoot,'apps/fixture');
 fs.mkdirSync(path.join(app,'src'),{recursive:true});const files=[];
 for(let i=0;i<n;i++){const name='src/file'+i+'.js',body='throw new Error("must never execute"); const f=()=>1;';fs.writeFileSync(path.join(app,name),body);files.push({path:name,kind:'script',sha256:sha(body),sourceBodies:1,inlineBodies:0});}
 const parts=[];for(let i=0;i<files.length;i+=128)parts.push({id:'source-'+parts.length,files:files.slice(i,i+128)});
 const a={path:'apps/fixture',status:'self-reviewed-static-slice',roots:[{path:'src',kind:'directory'}],parts};
 const packet={schema:'aviation/application-function-audit@6',compilerVersion:ts.version,htmlParserVersion:'7.3.0',pythonParserVersion:'3.15.2',clojureParserVersion:'1.11.1',applications:[a]};
 const packetPath=path.join(repositoryRoot,'packet.json'),save=()=>fs.writeFileSync(packetPath,JSON.stringify(packet));save();
 const cache=(name='src/__pycache__/paired.cpython-315.pyc',data=Buffer.from([255,0,254,1]))=>{fs.mkdirSync(path.dirname(path.join(app,name)),{recursive:true});fs.writeFileSync(path.join(app,name),data);return name;};
 const python=()=>{const name='src/paired.py',body='raise RuntimeError("must never execute")\ndef f(): pass\n';fs.writeFileSync(path.join(app,name),body);a.parts.at(-1).files.push({path:name,kind:'python',sha256:sha(body),sourceBodies:1});};
 return{repositoryRoot,implementationRoot,app,a,packet,save,cache,python,options:{repositoryRoot,implementationRoot,packetPath}};
}
function refused(name,mutate,code,n=129){test(name,t=>{const f=fixture(t,n);mutate(f);f.save();assert.throws(()=>subject.checkAudit(f.options),{code:'function_audit.'+code});});}
test('649 preceding: composed source union admits over 128 entries without execution',t=>{const f=fixture(t),r=subject.checkAudit(f.options);assert.equal(r.schema,'aviation/application-function-audit-check@6');assert.equal(r.authoredFiles,129);assert.equal(r.reviewedSlices[0].sourceFunctionBodies,129);assert.equal(r.reviewedSlices[0].parts.length,2);assert.equal(r.sourceExecuted,false);assert.equal(r.repositoryWideReviewComplete,false);assert.equal(r.semanticDuplicationProofEstablished,false);assert.equal(r.behavioralAcceptanceEstablished,false);});
test('649 preceding: same authored packet admits absent or opaque paired cache candidates',t=>{const f=fixture(t);f.python();f.save();const before=fs.readFileSync(f.options.packetPath),clean=subject.checkAudit(f.options);const name=f.cache(),r=subject.checkAudit(f.options);assert.deepEqual(fs.readFileSync(f.options.packetPath),before);assert.equal(clean.authoredFiles,r.authoredFiles);assert.equal(clean.opaqueCacheCandidates,0);assert.equal(r.opaqueCacheCandidates,1);const c=r.reviewedSlices[0].opaqueCacheCandidates[0];assert.equal(c.path,name);assert.equal(c.correspondingSource,'src/paired.py');assert.equal(c.sha256,sha(fs.readFileSync(path.join(f.app,name))));assert.equal(c.bytes,4);assert.equal(c.analysis,'not-analyzed');assert.equal(c.originEstablished,false);assert.equal(c.sourceDerivationEstablished,false);assert.equal(c.executableContentProved,false);assert.equal(r.totalInputBytes,clean.totalInputBytes+4);assert.equal(r.cacheExecutableContentProved,false);assert.equal(r.sourceExecuted,false);});
refused('cross-part duplicate refuses',f=>f.a.parts[1].files.push({...f.a.parts[0].files[0]}),'source_membership_changed');
refused('cross-part omission refuses',f=>f.a.parts[0].files.shift(),'source_membership_changed');
refused('duplicate part IDs refuse',f=>f.a.parts[1].id=f.a.parts[0].id,'packet_invalid');
refused('unsafe part IDs refuse',f=>f.a.parts[0].id='../elsewhere','packet_invalid');
refused('overlong part IDs refuse',f=>f.a.parts[0].id='a'.repeat(49),'packet_invalid');
refused('empty part refuses',f=>f.a.parts[1].files=[],'packet_invalid');
refused('oversized part refuses',f=>f.a.parts[0].files.push(f.a.parts[1].files[0]),'packet_invalid');
refused('ninth part refuses',f=>{while(f.a.parts.length<9)f.a.parts.push({id:'part-'+f.a.parts.length,files:[f.a.parts[0].files[0]]});},'packet_invalid');
refused('no parts refuses',f=>f.a.parts=[],'packet_invalid');
refused('unknown part fields refuse',f=>f.a.parts[0].complete=true,'packet_invalid');
refused('legacy files field cannot bypass parts',f=>f.a.files=f.a.parts[0].files,'packet_invalid');
refused('legacy v5 retains application file cap',f=>{f.packet.schema='aviation/application-function-audit@5';f.a.files=f.a.parts.flatMap(p=>p.files);delete f.a.parts;},'input_bound');
refused('packet authored cap spans apps',f=>{const files=f.a.parts.flatMap(p=>p.files);const other=path.join(f.implementationRoot,'apps/other');fs.cpSync(f.app,other,{recursive:true});const a=structuredClone(f.a);a.path='apps/other';f.packet.applications.push(a);},'input_bound',640);
refused('raw member cap stays bounded',f=>{for(let i=0;i<1152;i++)fs.writeFileSync(path.join(f.app,'src/unlisted'+i+'.js'),'');},'input_bound');
refused('unpaired cache candidate refuses',f=>f.cache(),'unsupported_source');
refused('non-cache pyc path refuses',f=>{f.python();f.cache('src/paired.pyc');},'unsupported_source');
refused('non-CPython cache path refuses',f=>{f.python();f.cache('src/__pycache__/paired.pypy-315.pyc');},'unsupported_source');
refused('invalid optimization cache path refuses',f=>{f.python();f.cache('src/__pycache__/paired.cpython-315.opt-9.pyc');},'unsupported_source');
refused('cache cannot be authored as source',f=>{f.python();const p=f.cache();f.a.parts[1].files.push({path:p,kind:'python',sha256:sha(Buffer.from([255,0,254,1])),sourceBodies:0});},'unsupported_source');
refused('cache observation cap refuses',f=>{f.python();for(let i=100;i<357;i++)f.cache('src/__pycache__/paired.cpython-'+i+'.pyc');},'input_bound');
refused('cache bytes retain file limit',f=>{f.python();f.cache(undefined,Buffer.alloc(512*1024+1));},'input_bound');
refused('candidate bytes share aggregate limit',f=>{f.python();for(let i=100;i<117;i++)f.cache('src/__pycache__/paired.cpython-'+i+'.pyc',Buffer.alloc(512*1024));},'input_bound');
refused('cache symlink refuses',f=>{f.python();const p=f.cache();fs.unlinkSync(path.join(f.app,p));fs.symlinkSync(path.join(f.app,'src/paired.py'),path.join(f.app,p));},'unsafe_path');
refused('cache hardlink refuses',f=>{f.python();const p=f.cache();fs.linkSync(path.join(f.app,p),path.join(f.app,'src/second.pyc'));},'unsafe_path');
test('source still refuses invalid UTF8 despite cache binary reads',t=>{const f=fixture(t);const e=f.a.parts[0].files[0],b=Buffer.from([255]);fs.writeFileSync(path.join(f.app,e.path),b);e.sha256=sha(b);f.save();assert.throws(()=>subject.checkAudit(f.options));});
for(const action of ['source-edit','cache-edit','cache-add','cache-remove'])test('final fences refuse '+action+' across pages',t=>{
 const f=fixture(t);f.python();const name=f.cache();f.save();const original=fs.openSync;let changed=false,cacheReads=0;
 fs.openSync=function(p,...args){const fd=original.call(this,p,...args);if(String(p)===path.join(f.app,name)&&++cacheReads===(action==='source-edit'?1:2)&&!changed){changed=true;
 if(action==='source-edit')fs.appendFileSync(path.join(f.app,'src/file0.js'),'\nconst late=1;');
 if(action==='cache-edit')fs.writeFileSync(path.join(f.app,name),Buffer.from([254,0,255,1]));
 if(action==='cache-add')f.cache('src/__pycache__/paired.cpython-314.pyc');
 if(action==='cache-remove')fs.unlinkSync(path.join(f.app,name));
 }return fd;};
 try{assert.throws(()=>subject.checkAudit(f.options));assert.equal(changed,true);}finally{fs.openSync=original;}
});
test('cache candidates accept bounded opt spelling while leaving origin unknown',t=>{const f=fixture(t);f.python();for(const suffix of ['39','310.opt-0','314.opt-1','315.opt-2'])f.cache('src/__pycache__/paired.cpython-'+suffix+'.pyc');f.save();const r=subject.checkAudit(f.options);assert.equal(r.opaqueCacheCandidates,4);assert.equal(r.cacheOriginEstablished,false);assert.equal(r.cacheSourceDerivationEstablished,false);});
refused('cache observation limit spans distinct applications',f=>{f.python();for(let i=100;i<230;i++)f.cache('src/__pycache__/paired.cpython-'+i+'.pyc');const other=path.join(f.implementationRoot,'apps/other');fs.cpSync(f.app,other,{recursive:true});const a=structuredClone(f.a);a.path='apps/other';f.packet.applications.push(a);},'input_bound');
refused('adjacent source must be included in authored union',f=>{f.python();f.cache();f.a.parts[1].files.pop();},'source_membership_changed');
refused('authored source cannot cross application membership',f=>f.a.parts[1].files[0].path='../other/source.js','unsafe_path');
