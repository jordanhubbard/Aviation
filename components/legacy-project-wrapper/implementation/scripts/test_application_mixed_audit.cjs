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
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const document = body => '<!doctype html><html><head><title>Fixture</title></head><body>' + body + '</body></html>';
function fixture(t, html = document('')) {
    const repositoryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aviation-mixed-audit-'));
    t.after(() => fs.rmSync(repositoryRoot, { recursive: true, force: true }));
    const implementationRoot = path.join(repositoryRoot, 'retained'), app = path.join(implementationRoot, 'apps/fixture');
    fs.mkdirSync(path.join(app, 'public'), { recursive: true });
    const packetPath = path.join(repositoryRoot, 'packet.json');
    const files = [{ path: 'public/app.js', kind: 'script', sha256: sha('const app=()=>1;'), sourceBodies: 1, inlineBodies: 0 },
        { path: 'public/index.html', kind: 'html', sha256: sha(html), inlineBodies: 0, inlineScripts: 0,
            externalScripts: 0, moduleScripts: 0, eventHandlers: 0, handlerBodies: 0 },
        { path: 'public/style.css', kind: 'opaque-asset', sha256: sha('body{}'), analysis: 'not-analyzed' }];
    const packet = { schema: 'aviation/application-function-audit@2', compilerVersion: ts.version, htmlParserVersion: '7.3.0',
        applications: [{ path: 'apps/fixture', status: 'self-reviewed-static-slice', sourceRoot: 'public', files }] };
    for (const [name, data] of [['app.js', 'const app=()=>1;'], ['index.html', html], ['style.css', 'body{}']]) fs.writeFileSync(path.join(app, 'public', name), data);
    const save = () => fs.writeFileSync(packetPath, JSON.stringify(packet)); save();
    return { packet, files, app, save, options: { repositoryRoot, implementationRoot, packetPath } };
}
function refuse(t, mutate, code) {
    const f = fixture(t); mutate(f); f.save();
    assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.' + code });
}
test('639 preceding: a complete mixed root admits without proving opaque assets executable-free', t => {
    const f = fixture(t), r = subject.checkAudit(f.options), s = r.reviewedSlices[0];
    assert.equal(r.status, 'consistent'); assert.equal(s.files, 3); assert.equal(s.opaqueAssets, 1);
    assert.equal(s.opaqueAssetExecutableContentProved, false); assert.equal(s.sourceFunctionBodies, 1);
    assert.equal(r.semanticDuplicationProofEstablished, false); assert.equal(r.externalScriptsLoaded, false);
});
test('639 preceding: HTML inline modules and decoded event handlers have separate counts', () => {
    const r = subject.analyzeHTML(document('<script>const a=()=>1;</script><script type="module">function b(){}</script><button onclick="return (()=&gt;1)()">Go</button>'), 'fixture.html');
    assert.equal(r.inlineScripts.length, 2); assert.equal(r.moduleScripts, 1);
    assert.deepEqual(r.inlineScripts.map(x => x.functions.length), [1, 1]);
    assert.equal(r.eventHandlers.length, 1); assert.equal(r.eventHandlers[0].functions.length, 1);
});
test('639 preceding: external script boundaries are reported without evaluating inline or fallback source', () => {
    delete globalThis.__mixedAuditExecuted;
    const r = subject.analyzeHTML(document('<script src="https://never.invalid/a.js"></script><script type="module" src="/app.js"></script><script>globalThis.__mixedAuditExecuted=true;</script>'), 'fixture.html');
    assert.equal(r.externalScripts.length, 2); assert.equal(r.moduleScripts, 1);
    assert.equal(globalThis.__mixedAuditExecuted, undefined);
});
test('639 preceding: dynamic HTML template content refuses rather than becoming a zero census', () => {
    assert.throws(() => subject.analyzeHTML(document('${dynamic}'), 'fixture.html'), { code: 'function_audit.html_dynamic' });
});
test('HTML authored counts are checked against actual inline and handler syntax', t => {
    const f = fixture(t, document('<script type="module">const a=()=>1;</script><div onmouseover="(()=>1)()"></div>'));
    Object.assign(f.files[1], { inlineScripts: 1, inlineBodies: 1, moduleScripts: 1, eventHandlers: 1, handlerBodies: 1 }); f.save();
    const r = subject.checkAudit(f.options).reviewedSlices[0]; assert.equal(r.inlineFunctionBodies, 1);
    assert.equal(r.eventHandlers, 1); assert.equal(r.handlerFunctionBodies, 1); assert.equal(r.moduleScripts, 1);
    f.files[1].handlerBodies = 0; f.save(); assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.function_count_changed' });
});
test('inert template declarations are inspected and marked without claiming execution', () => {
    const r = subject.analyzeHTML(document('<template><script>const a=()=>1;</script><button onclick="return 1">Go</button></template>'), 'fixture.html');
    assert.equal(r.inlineScripts[0].inert, true); assert.equal(r.eventHandlers[0].inert, true);
});
test('HTML comments and script-looking textarea text do not invent scripts', () => {
    const r = subject.analyzeHTML(document('<!-- <script>function fake(){}</script> --><textarea><script>function fake(){}</script></textarea>'), 'fixture.html');
    assert.equal(r.inlineScripts.length, 0);
});
for (const [name, html, code] of [
    ['unclosed script', '<script>const a=()=>1;', 'html_unsupported'],
    ['duplicate attributes', '<div onclick="a()" onclick="b()"></div>', 'html_unsupported'],
    ['invalid inline syntax', '<script>function (</script>', 'html_unsupported'],
    ['invalid handler syntax', '<button onclick="function ("></button>', 'html_unsupported'],
    ['unknown script type', '<script type="unmodeled">const a=()=>1;</script>', 'html_unsupported'],
    ['external fallback source', '<script src="/a.js">function hidden(){}</script>', 'html_unsupported'],
    ['foreign content', '<svg><script>function hidden(){}</script></svg>', 'html_unsupported'],
    ['nested document', '<iframe srcdoc="&lt;script&gt;a()&lt;/script&gt;"></iframe>', 'html_unsupported'],
    ['entity decoded script URL', '<a href="java&#x73;cript:run()">Go</a>', 'html_unsupported'],
    ['control whitespace script URL', '<a href="java&#10;script:run()">Go</a>', 'html_unsupported'],
    ['document base', '<base href="https://never.invalid/">', 'html_unsupported'],
    ['noscript dependent content', '<noscript><script>run()</script></noscript>', 'html_unsupported'],
    ['refresh navigation', '<meta http-equiv="refresh" content="1;url=/next">', 'html_unsupported'],
    ['server template', '{{unresolved}}', 'html_dynamic'],
]) test(name + ' refuses explicitly', () => assert.throws(() => subject.analyzeHTML(document(html), 'fixture.html'), { code: 'function_audit.' + code }));
test('script and HTML depth limits refuse bounded adversarial inputs', () => {
    assert.throws(() => subject.analyzeHTML(document('<script></script>'.repeat(33)), 'fixture.html'), { code: 'function_audit.input_bound' });
    assert.throws(() => subject.analyzeHTML(document('<div>'.repeat(260) + '</div>'.repeat(260)), 'fixture.html'), { code: 'function_audit.input_bound' });
});
test('unknown asset formats cannot acquire opaque admission', t => refuse(t, f => {
    fs.renameSync(path.join(f.app, 'public/style.css'), path.join(f.app, 'public/payload.svg')); f.files[2].path = 'public/payload.svg';
}, 'unsupported_source'));
test('script disguised as an HTML entry refuses', t => refuse(t, f => { f.files[1].path = 'public/app.js'; }, 'unsupported_source'));
test('opaque assets cannot carry invented zero executable counts', t => refuse(t, f => { f.files[2].sourceBodies = 0; }, 'packet_invalid'));
test('wrong HTML parser identity refuses', t => refuse(t, f => { f.packet.htmlParserVersion = '0.0.0'; }, 'compiler_or_schema_changed'));
test('omitted assets still refuse complete membership', t => refuse(t, f => { f.files.pop(); }, 'source_membership_changed'));
test('changed CSS bytes refuse stale hash before admission', t => refuse(t, f => { fs.appendFileSync(path.join(f.app, 'public/style.css'), '/* owner */'); }, 'source_changed'));
test('rehashed HTML inline changes refuse stale authored counts', t => refuse(t, f => {
    const html = document('<script>const added=()=>1;</script>'); fs.writeFileSync(path.join(f.app, 'public/index.html'), html); f.files[1].sha256 = sha(html);
}, 'function_count_changed'));
test('a late edit to an earlier opaque asset is caught by the final fence', t => {
    const f = fixture(t), original = fs.readSync; f.files.reverse(); f.save(); let changed = false;
    fs.readSync = function(fd, buffer, offset, length, position) {
        const size = original.call(this, fd, buffer, offset, length, position);
        if (!changed && size && buffer.subarray(offset, offset + size).toString().includes('const app=()=>1;')) {
            changed = true; fs.appendFileSync(path.join(f.app, 'public/style.css'), '/* late owner change */');
        }
        return size;
    };
    try { assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.input_changed' }); assert.equal(changed, true); }
    finally { fs.readSync = original; }
});
test('v1 cannot silently accept the new HTML or opaque entry kinds', t => {
    const f = fixture(t); f.packet.schema = 'aviation/application-function-audit@1'; delete f.packet.htmlParserVersion; f.save();
    assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.packet_invalid' });
});
test('an added unlisted asset refuses full source membership', t => refuse(t, f => {
    fs.writeFileSync(path.join(f.app, 'public/extra.css'), '/* new asset */');
}, 'source_membership_changed'));
test('a linked opaque asset refuses even with matching bytes', t => {
    const f = fixture(t), css = path.join(f.app, 'public/style.css'), target = path.join(f.options.repositoryRoot, 'outside.css');
    fs.writeFileSync(target, fs.readFileSync(css)); fs.unlinkSync(css);
    try { fs.symlinkSync(target, css); }
    catch (error) { if (error.code === 'EPERM') { t.skip('native symlink creation unavailable'); return; } throw error; }
    assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.unsafe_path' });
});
