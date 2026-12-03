#!/usr/bin/env node
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const ts = require('typescript');
const subject = require('./check_application_function_audit.cjs');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function fixture(t) {
    const repositoryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aviation-roots-audit-'));
    t.after(() => fs.rmSync(repositoryRoot, { recursive: true, force: true }));
    const implementationRoot = path.join(repositoryRoot, 'retained'), app = path.join(implementationRoot, 'apps/fixture');
    fs.mkdirSync(path.join(app, 'backend/src'), { recursive: true });
    fs.mkdirSync(path.join(app, 'frontend/src'), { recursive: true });
    const data = {
        'backend/src/main.ts': 'throw new Error("never execute"); const run=()=>1;',
        'backend/src/schema.sql': 'CREATE TABLE reports(id TEXT);',
        'backend/src/schema.graphql': 'type Query { report: String }',
        'backend/src/openapi.yaml': 'openapi: 3.0.0\n',
        'frontend/src/main.tsx': 'const View=()=>null;',
        'frontend/index.html': '<!doctype html><html><head><title>Fixture</title></head><body><script type="module" src="/src/main.tsx"></script></body></html>',
    };
    const files = Object.entries(data).map(([name, text]) => {
        fs.writeFileSync(path.join(app, name), text);
        return { path: name, sha256: sha(text), ...(/\.(ts|tsx)$/.test(name) ? { kind: 'script', sourceBodies: 1, inlineBodies: 0 }
            : /\.html$/.test(name) ? { kind: 'html', inlineBodies: 0, inlineScripts: 0, externalScripts: 1, moduleScripts: 1, eventHandlers: 0, handlerBodies: 0 }
            : { kind: 'opaque-contract', analysis: 'not-analyzed' }) };
    });
    const roots = [{ path: 'backend/src', kind: 'directory' }, { path: 'frontend/src', kind: 'directory' }, { path: 'frontend/index.html', kind: 'file' }];
    const packet = { schema: 'aviation/application-function-audit@4', compilerVersion: ts.version, htmlParserVersion: '7.3.0', pythonParserVersion: '3.15.2',
        applications: [{ path: 'apps/fixture', status: 'self-reviewed-static-slice', roots, files }] };
    const packetPath = path.join(repositoryRoot, 'packet.json'), save = () => fs.writeFileSync(packetPath, JSON.stringify(packet)); save();
    return { packet, roots, files, app, save, options: { repositoryRoot, implementationRoot, packetPath } };
}
test('646 complete disjoint directory and file roots admit without executing source or contracts', t => {
    const f = fixture(t), r = subject.checkAudit(f.options), s = r.reviewedSlices[0];
    assert.equal(r.schema, 'aviation/application-function-audit-check@4'); assert.equal(s.files, 6);
    assert.deepEqual(s.roots, f.roots); assert.equal(s.sourceFunctionBodies, 2);
    assert.equal(s.opaqueContracts, 3); assert.equal(s.opaqueAssets, 0);
    assert.equal(s.opaqueContractExecutableContentProved, false);
    assert.equal(r.semanticDuplicationProofEstablished, false); assert.equal(r.behavioralAcceptanceEstablished, false);
    assert.equal(r.sourceExecuted, false); assert.equal(r.externalScriptsLoaded, false);
});
test('646 contract bytes are admitted as unanalyzed and never parsed or resolved', t => {
    const f = fixture(t); const name = 'backend/src/openapi.yaml', text = '!untrusted https://never.invalid/schema\nnot: [valid yaml';
    fs.writeFileSync(path.join(f.app, name), text); f.files.find(x => x.path === name).sha256 = sha(text); f.save();
    assert.equal(subject.checkAudit(f.options).reviewedSlices[0].opaqueContracts, 3);
});
function refusal(name, mutate, code) {
    test(name, t => { const f = fixture(t); mutate(f); f.save(); assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.' + code }); });
}
refusal('duplicate selectors refuse', f => f.roots.push({ ...f.roots[0] }), 'source_roots_invalid');
refusal('nested directory selectors refuse', f => f.roots.push({ path: 'backend', kind: 'directory' }), 'source_roots_invalid');
refusal('file selector beneath directory refuses', f => f.roots.push({ path: 'backend/src/main.ts', kind: 'file' }), 'source_roots_invalid');
refusal('unmodeled selector fields refuse', f => f.roots[0].exclude = ['schema.sql'], 'packet_invalid');
refusal('unknown selector kind refuses', f => f.roots[0].kind = 'glob', 'source_roots_invalid');
refusal('empty selectors refuse', f => f.roots.splice(0), 'source_roots_invalid');
refusal('too many selectors refuse', f => { for (let i = 0; i < 14; i++) f.roots.push({ path: 'extra' + i, kind: 'file' }); }, 'source_roots_invalid');
refusal('directory cannot masquerade as file', f => f.roots[0].kind = 'file', 'unsafe_path');
refusal('file cannot masquerade as directory', f => f.roots[2].kind = 'directory', 'unsafe_path');
refusal('omitted second-root source refuses', f => f.files.splice(f.files.findIndex(x => x.path === 'frontend/src/main.tsx'), 1), 'source_membership_changed');
refusal('unlisted directory member refuses', f => fs.writeFileSync(path.join(f.app, 'frontend/src/late.ts'), 'const late=()=>1;'), 'source_membership_changed');
refusal('unselected file refuses', f => { fs.writeFileSync(path.join(f.app, 'frontend/other.ts'), ''); f.files.push({ path: 'frontend/other.ts', kind: 'script', sha256: sha(''), sourceBodies: 0, inlineBodies: 0 }); }, 'unsupported_source');
refusal('opaque contracts cannot invent zero function counts', f => f.files.find(x => x.kind === 'opaque-contract').sourceBodies = 0, 'packet_invalid');
refusal('opaque contract analysis cannot claim parse success', f => f.files.find(x => x.kind === 'opaque-contract').analysis = 'valid', 'packet_invalid');
refusal('contracts cannot hide unsupported source formats', f => { const e=f.files.find(x => x.kind === 'opaque-contract'); fs.renameSync(path.join(f.app,e.path),path.join(f.app,'backend/src/payload.sh'));e.path='backend/src/payload.sh'; }, 'unsupported_source');
refusal('contract bytes retain hash fencing', f => fs.appendFileSync(path.join(f.app,'backend/src/schema.sql'),' DROP TABLE reports;'), 'source_changed');
refusal('selectors retain path confinement', f => f.roots[0].path = '../outside', 'unsafe_path');
refusal('linked explicit file refuses', f => { const p=path.join(f.app,'frontend/index.html');fs.renameSync(p,p+'.old');fs.symlinkSync(p+'.old',p); }, 'unsafe_path');
refusal('file cap is shared across roots', f => { for(let i=0;i<123;i++)fs.writeFileSync(path.join(f.app,'backend/src/file'+i+'.ts'),''); }, 'input_bound');
test('late changes in any selected root refuse at final membership read', t => {
    const f=fixture(t), original=fs.openSync;let changed=false;
    fs.openSync=function(name,...args){const fd=original.call(this,name,...args);if(!changed && String(name).endsWith('frontend/index.html')){changed=true;fs.writeFileSync(path.join(f.app,'backend/src/late.ts'),'');}return fd;};
    try { assert.throws(()=>subject.checkAudit(f.options),{code:'function_audit.input_changed'}); }
    finally { fs.openSync=original; }
    assert.equal(changed,true);
});
refusal('hardlinked explicit file refuses', f => fs.linkSync(path.join(f.app,'frontend/index.html'),path.join(f.app,'frontend/copy.html')), 'unsafe_path');
refusal('directory-entry cap is shared across roots', f => {
    for(const dir of ['backend/src','frontend/src'])for(let i=0;i<2050;i++)fs.mkdirSync(path.join(f.app,dir,'entry'+i));
}, 'input_bound');
test('late earlier source bytes remain fenced across roots', t => {
    const f=fixture(t), original=fs.openSync;let changed=false;
    fs.openSync=function(name,...args){const fd=original.call(this,name,...args);if(!changed && String(name).endsWith('frontend/index.html')){changed=true;fs.appendFileSync(path.join(f.app,'backend/src/main.ts'),'\nconst late=()=>1;');}return fd;};
    try { assert.throws(()=>subject.checkAudit(f.options),{code:'function_audit.input_changed'}); }
    finally { fs.openSync=original; }
    assert.equal(changed,true);
});
