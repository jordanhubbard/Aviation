#!/usr/bin/env node
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const ts = require('typescript');
const checkerPath = path.join(__dirname, 'check_application_function_audit.cjs');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function registerTests(subject) {
    function fixture(t) {
        const base = fs.mkdtempSync(path.join(os.tmpdir(), 'aviation-function-audit-'));
        t.after(() => fs.rmSync(base, { recursive: true, force: true }));
        const repositoryRoot = path.join(base, 'repository');
        const implementationRoot = path.join(repositoryRoot, 'retained');
        const app = path.join(implementationRoot, 'apps', 'reviewed');
        fs.mkdirSync(path.join(app, 'src'), { recursive: true });
        fs.mkdirSync(path.join(implementationRoot, 'apps', 'pending'), { recursive: true });
        const first = path.join(app, 'src', 'first.ts');
        const code = 'globalThis.__functionAuditExecuted=true; function first(){} const html=`<script>globalThis.__functionAuditExecuted=true; const browser=()=>1;</script>`;';
        fs.writeFileSync(first, code);
        const packetPath = path.join(repositoryRoot, 'packet.json');
        const packet = { schema: 'aviation/application-function-audit@1', compilerVersion: ts.version,
            applications: [{ path: 'apps/reviewed', status: 'self-reviewed-static-slice', sourceRoot: 'src',
                    files: [{ path: 'src/first.ts', sha256: sha(code), sourceBodies: 1, inlineBodies: 1 }] },
                { path: 'apps/pending', status: 'pending', reason: 'Outside the reviewed packet.' }] };
        const save = () => fs.writeFileSync(packetPath, JSON.stringify(packet));
        save();
        return { base, app, first, packet, packetPath, save,
            options: { repositoryRoot, implementationRoot, packetPath } };
    }
    function refused(t, mutate, reason) {
        const f = fixture(t);
        mutate(f);
        f.save();
        assert.throws(() => subject.checkAudit(f.options), error => !reason || error.code === 'function_audit.' + reason);
    }
    test('real packet check reports the pending boundary without executing source or browser code', t => {
        const f = fixture(t);
        delete globalThis.__functionAuditExecuted;
        const r = subject.checkAudit(f.options);
        assert.equal(r.status, 'consistent');
        assert.deepEqual(r.pendingApplications, ['apps/pending']);
        assert.equal(r.reviewedSlices[0].sourceFunctionBodies, 1);
        assert.equal(r.reviewedSlices[0].inlineFunctionBodies, 1);
        assert.equal(r.repositoryWideReviewComplete, false);
        assert.equal(r.semanticDuplicationProofEstablished, false);
        assert.equal(r.behavioralAcceptanceEstablished, false);
        assert.equal(globalThis.__functionAuditExecuted, undefined);
    });
    function reviewSecondApplication(f) {
        const code = 'function secondApplication(){} const html=`<script>const secondBrowser=()=>1;</script>`;';
        const directory = path.join(f.options.implementationRoot, 'apps', 'pending', 'src');
        fs.mkdirSync(directory);
        fs.writeFileSync(path.join(directory, 'second.ts'), code);
        f.packet.applications[1] = { path: 'apps/pending', status: 'self-reviewed-static-slice', sourceRoot: 'src',
            files: [{ path: 'src/second.ts', sha256: sha(code), sourceBodies: 1, inlineBodies: 1 }] };
        f.save();
        return code;
    }
    test('two complete static slices keep semantic and behavioral completion unproven', t => {
        const f = fixture(t);
        reviewSecondApplication(f);
        const result = subject.checkAudit(f.options);
        assert.deepEqual(result.pendingApplications, []);
        assert.deepEqual(result.reviewedSlices.map(s => [s.application, s.sourceFunctionBodies, s.inlineFunctionBodies]),
            [['apps/reviewed', 1, 1], ['apps/pending', 1, 1]]);
        assert.equal(result.repositoryWideReviewComplete, false);
        assert.equal(result.semanticDuplicationProofEstablished, false);
        assert.equal(result.behavioralAcceptanceEstablished, false);
    });
    test('a later application cannot hide a late edit to an earlier reviewed slice', t => {
        const f = fixture(t), code = reviewSecondApplication(f);
        const original = fs.readSync;
        let changed = false;
        fs.readSync = function (fd, buffer, offset, length, position) {
            const size = original.call(this, fd, buffer, offset, length, position);
            if (!changed && size && buffer.subarray(offset, offset + size).toString().includes(code)) {
                changed = true;
                fs.appendFileSync(f.first, '\n// owner edit during second application');
            }
            return size;
        };
        try {
            assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.input_changed' });
            assert.equal(changed, true);
            assert.match(fs.readFileSync(f.first, 'utf8'), /owner edit during second application/);
        } finally { fs.readSync = original; }
    });
    test('source and inline syntax bodies include callbacks and exclude signatures', () => {
        const r = subject.analyze('interface I { call():void }; class C { constructor(){} method(){ return ()=>1; } } const html=`<script>const browser=()=>1;</script>`;', 'fixture.ts');
        assert.equal(r.sourceFunctions.length, 3);
        assert.equal(r.embeddedScripts[0].functions.length, 1);
    });
    test('template expressions are not executed or omitted from the outer syntax census', () => {
        delete globalThis.__functionAuditExecuted;
        const r = subject.analyze('const html=`<script>const data=${(()=>{globalThis.__functionAuditExecuted=true;return 1;})()};const browser=()=>1;</script>`;', 'fixture.ts');
        assert.equal(r.sourceFunctions.length, 1);
        assert.equal(r.embeddedScripts[0].functions.length, 1);
        assert.equal(globalThis.__functionAuditExecuted, undefined);
    });
    test('external scripts remain separate and are never loaded', () => {
        const r = subject.analyze('const html=`<script src="never-load.js"></script><script type="module">function browser(){}</script>`;', 'fixture.ts');
        assert.equal(r.embeddedScripts.length, 2);
        assert.equal(r.embeddedScripts[0].external, true);
        assert.equal(r.embeddedScripts[0].functions.length, 0);
    });
    test('TSX source is parsed with the appropriate grammar', () => {
        const r = subject.analyze('const Component=()=> <div>Hello</div>;', 'fixture.tsx');
        assert.equal(r.sourceFunctions.length, 1);
    });
    test('quoted examples do not become functions', () => assert.equal(subject.analyze('const example="function fake() {}";', 'fixture.ts').sourceFunctions.length, 0));
    test('changed source refuses before acquiring the reviewed counts', t => refused(t, f => fs.appendFileSync(f.first, '\nconst added=()=>1;'), 'source_changed'));
    test('a rehashed extra source function still refuses stale counts', t => refused(t, f => { fs.appendFileSync(f.first, '\nconst added=()=>1;'); f.packet.applications[0].files[0].sha256 = sha(fs.readFileSync(f.first)); }, 'function_count_changed'));
    test('a rehashed extra inline function still refuses stale counts', t => refused(t, f => { fs.writeFileSync(f.first, 'function first(){} const html=`<script>const a=()=>1; const b=()=>2;</script>`;'); f.packet.applications[0].files[0].sha256 = sha(fs.readFileSync(f.first)); }, 'function_count_changed'));
    test('an added source file refuses membership drift', t => refused(t, f => fs.writeFileSync(path.join(f.app, 'src', 'new.ts'), 'function added(){}'), 'source_membership_changed'));
    test('missing source refuses', t => refused(t, f => fs.unlinkSync(f.first)));
    test('a new application cannot disappear from pending coverage', t => refused(t, f => fs.mkdirSync(path.join(f.options.implementationRoot, 'apps', 'new')), 'application_membership_changed'));
    test('a removed application refuses', t => refused(t, f => fs.rmSync(path.join(f.options.implementationRoot, 'apps', 'pending'), { recursive: true }), 'application_membership_changed'));
    test('duplicate application entries refuse', t => refused(t, f => f.packet.applications.push(f.packet.applications[0]), 'application_membership_changed'));
    test('duplicate file entries refuse', t => refused(t, f => f.packet.applications[0].files.push(f.packet.applications[0].files[0]), 'source_membership_changed'));
    test('an empty reviewed scope cannot become a passing audit', t => refused(t, f => { f.packet.applications[0] = { path: 'apps/reviewed', status: 'pending', reason: 'No review.' }; }, 'empty_reviewed_scope'));
    test('wrong compiler identity refuses', t => refused(t, f => { f.packet.compilerVersion = '0.0.0'; }, 'compiler_or_schema_changed'));
    test('unknown schema refuses', t => refused(t, f => { f.packet.schema += '-future'; }, 'compiler_or_schema_changed'));
    test('unknown packet fields refuse', t => refused(t, f => { f.packet.extra = true; }, 'packet_invalid'));
    test('JSON duplicate keys refuse', t => {
        const f = fixture(t);
        fs.writeFileSync(f.packetPath, fs.readFileSync(f.packetPath, 'utf8').replace('"schema":', '"schema":"unexpected","schema":'));
        assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.duplicate_field' });
    });
    for (const sourceRoot of ['../outside', '/outside', 'src\\..\\outside']) {
        test('unsafe source root refuses: ' + JSON.stringify(sourceRoot), t => refused(t, f => { f.packet.applications[0].sourceRoot = sourceRoot; }, 'unsafe_path'));
    }
    test('source outside the declared root refuses', t => refused(t, f => { f.packet.applications[0].files[0].path = 'other.ts'; }, 'unsupported_source'));
    test('unsupported source extensions do not silently count as code', t => refused(t, f => { fs.renameSync(f.first, path.join(f.app, 'src', 'first.py')); f.packet.applications[0].files[0].path = 'src/first.py'; }, 'unsupported_source'));
    test('over-budget source refuses without parsing it', t => refused(t, f => { fs.writeFileSync(f.first, ' '.repeat(512 * 1024 + 1)); }, 'input_bound'));
    test('invalid outer syntax refuses', () => assert.throws(() => subject.analyze('function (', 'fixture.ts')));
    test('invalid embedded syntax refuses', () => assert.throws(() => subject.analyze('const html=`<script>function (</script>`;', 'fixture.ts')));
    test('an unclosed script tag refuses rather than omitting browser code', () => assert.throws(() => subject.analyze('const html=`<script>const hidden=()=>1;`;', 'fixture.ts')));
    test('symlink source refuses even with the target hash', t => {
        const f = fixture(t);
        const outside = path.join(f.base, 'outside.ts');
        fs.writeFileSync(outside, fs.readFileSync(f.first));
        fs.unlinkSync(f.first);
        try {
            fs.symlinkSync(outside, f.first);
        }
        catch (e) {
            if (e.code === 'EPERM') {
                t.skip('native symlink creation unavailable');
                return;
            }
            throw e;
        }
        assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.unsafe_path' });
    });
    test('hardlinked source refuses', t => {
        const f = fixture(t);
        fs.linkSync(f.first, path.join(f.base, 'alias.ts'));
        assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.unsafe_path' });
    });
    function duringSecondRead(f, mutate) {
        const second = 'function second(){}';
        fs.writeFileSync(path.join(f.app, 'src', 'second.ts'), second);
        f.packet.applications[0].files.push({ path: 'src/second.ts', sha256: sha(second), sourceBodies: 1, inlineBodies: 0 });
        f.save();
        const original = fs.readSync;
        let changed = false;
        fs.readSync = function (fd, buffer, offset, length, position) {
            const size = original.call(this, fd, buffer, offset, length, position);
            if (!changed && size && buffer.subarray(offset, offset + size).toString().includes(second)) {
                changed = true;
                mutate();
            }
            return size;
        };
        try {
            assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.input_changed' });
            assert.equal(changed, true);
        }
        finally {
            fs.readSync = original;
        }
    }
    test('a late owner edit to an earlier closed source is refused at final acceptance', t => {
        const f = fixture(t);
        duringSecondRead(f, () => fs.appendFileSync(f.first, '\n// late owner edit'));
        assert.match(fs.readFileSync(f.first, 'utf8'), /late owner edit/);
    });
    test('a late packet edit is refused without overwriting it', t => {
        const f = fixture(t);
        duringSecondRead(f, () => { f.packet.applications[1].reason = 'owner changed this'; f.save(); });
        assert.match(fs.readFileSync(f.packetPath, 'utf8'), /owner changed this/);
    });
    for (const scope of ['catalog', 'source']) {
        test('bounded ' + scope + ' producer stops and closes on refusal', t => {
            const f = fixture(t), original = fs.opendirSync;
            const selected = scope === 'catalog' ? path.join(f.options.implementationRoot, 'apps') : path.join(f.app, 'src');
            let reads = 0, closed = 0;
            fs.opendirSync = function (directory, ...args) {
                if (directory !== selected)
                    return original.call(this, directory, ...args);
                return {
                    readSync() {
                        reads++;
                        return { name: 'entry-' + reads + (scope === 'source' ? '.ts' : ''),
                            isSymbolicLink: () => false, isDirectory: () => scope === 'catalog', isFile: () => scope === 'source' };
                    },
                    closeSync() { closed++; }
                };
            };
            try {
                assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.input_bound' });
                assert.equal(reads, scope === 'catalog' ? 65 : 129);
                assert.equal(closed, 1);
            }
            finally {
                fs.opendirSync = original;
            }
        });
    }
    test('CLI admits the canonical packet in a self-contained retained workspace', t => {
        const f = fixture(t);
        const scripts = path.join(f.options.implementationRoot, 'scripts');
        fs.mkdirSync(scripts);
        const cli = path.join(scripts, 'check_application_function_audit.cjs');
        fs.copyFileSync(checkerPath, cli);
        fs.copyFileSync(path.join(__dirname, 'application_template_audit.cjs'), path.join(scripts, 'application_template_audit.cjs'));
        const packet = path.join(scripts, 'application-function-audit.json');
        fs.writeFileSync(packet, JSON.stringify(f.packet));
        const env = { PATH: process.env.PATH, NODE_PATH: [path.resolve(__dirname, '../node_modules'), process.env.NODE_PATH].filter(Boolean).join(path.delimiter) };
        const call = () => spawnSync(process.execPath, [cli], { cwd: f.options.implementationRoot, env, encoding: 'utf8', timeout: 10000, maxBuffer: 512 * 1024 });
        const child = call();
        assert.equal(child.status, 0, 'Actual CLI must read its packet inside the retained workspace: ' + child.stderr);
        assert.equal(child.signal, null);
        assert.equal(child.stderr, '');
        const result = JSON.parse(child.stdout);
        assert.equal(result.reviewedSlices.length, 1);
        assert.deepEqual(result.pendingApplications, ['apps/pending']);
        assert.equal(result.sourceExecuted, false);
        fs.unlinkSync(packet);
        const missing = call();
        assert.equal(missing.status, 1);
        assert.equal(missing.signal, null);
        assert.equal(JSON.parse(missing.stderr).code, 'function_audit.input_unavailable');
        assert.equal(missing.stdout, '');
    });
    test('public CLI returns a fixed error without echoing arguments or source', () => {
        const marker = 'DO_NOT_ECHO_PRIVATE_ARGUMENT';
        const child = spawnSync(process.execPath, [checkerPath, marker], { encoding: 'utf8' });
        assert.equal(child.status, 1);
        assert.equal(JSON.parse(child.stderr).code, 'function_audit.arguments_invalid');
        assert.equal((child.stdout + child.stderr).includes(marker), false);
    });
}
module.exports = { registerTests };
if (require.main === module)
    registerTests(require('./check_application_function_audit.cjs'));
