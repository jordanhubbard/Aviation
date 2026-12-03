'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const ts = require('typescript'), subject = require('./check_application_function_audit.cjs');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
const b64 = value => Buffer.from(value).toString('base64');
function fixture(t) {
    const repositoryRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aviation-clojure-audit-'));
    t.after(() => fs.rmSync(repositoryRoot, { recursive: true, force: true }));
    const implementationRoot = path.join(repositoryRoot, 'impl'), app = path.join(implementationRoot, 'apps/fixture');
    fs.mkdirSync(path.join(app, 'src'), { recursive: true });
    const file = path.join(app, 'src/main.clj'), code = '(ns fixture.never-loaded) (defn sample [x] x)'; fs.writeFileSync(file, code);
    const packet = { schema: 'aviation/application-function-audit@5', compilerVersion: ts.version, htmlParserVersion: '7.3.0', pythonParserVersion: '3.15.2', clojureParserVersion: '1.11.1', applications: [{ path: 'apps/fixture', status: 'self-reviewed-static-slice', roots: [{ path: 'src', kind: 'directory' }], files: [{ path: 'src/main.clj', kind: 'clojure', sha256: sha(code), functionForms: 1, quotedFunctionForms: 0, literalHTML: 0, inlineBodies: 0, inlineScripts: 0, externalScripts: 0, moduleScripts: 0, eventHandlers: 0, handlerBodies: 0 }] }] };
    const packetPath = path.join(repositoryRoot, 'packet.json'), save = () => fs.writeFileSync(packetPath, JSON.stringify(packet)); save();
    return { file, app, packet, entry: packet.applications[0].files[0], save, options: { repositoryRoot, implementationRoot, packetPath } };
}
test('648 preceding: isolated reader counts explicit and quoted forms without loading a namespace', () => {
    const r = subject.analyzeClojure('(ns never.load (:require [never.available])) (defn f [x] (fn named [v] v)) (quote (defn inert [] 1)) #_(defn discarded [] 1) #(inc %)');
    assert.deepEqual(r.sourceFunctions.map(x => [x.kind, x.name, x.quoted]), [['defn', 'f', false], ['fn', 'named', false], ['defn', 'inert', true], ['fn*', '<anonymous>', false]]);
    assert.equal(r.sourceExecuted, false); assert.equal(r.macroExpansionPerformed, false); assert.equal(r.sourceLocationsEstablished, false);
});
test('648 preceding: complete Clojure membership is distinct from JS/Python body proof', t => {
    const f = fixture(t), r = subject.checkAudit(f.options), s = r.reviewedSlices[0];
    assert.equal(r.schema, 'aviation/application-function-audit-check@5'); assert.equal(s.clojureFiles, 1); assert.equal(s.clojureFunctionForms, 1);
    assert.equal(s.sourceFunctionBodies, 0); assert.equal(s.clojureMacroExpansionProved, false); assert.equal(r.behavioralAcceptanceEstablished, false);
});
test('literal concatenation and standalone HTML retain inline and external declarations without evaluation', () => {
    const html = '<!doctype html><html><head><title>Fixture</title></head><body><script src="https://never.invalid/a.js"></script><script>window.onload=function(){throw new Error("never execute");};</script></body></html>';
    const code = '(def page (str ' + JSON.stringify(html.slice(0, 90)) + ' ' + JSON.stringify(html.slice(90)) + '))';
    const r = subject.analyzeClojure(code); assert.equal(r.literalHTML.length, 1);
    assert.equal(r.literalHTML[0].inlineScripts[0].functions.length, 1); assert.equal(r.literalHTML[0].externalScripts.length, 1); assert.equal(r.literalHTML[0].externalScriptsLoaded, false);
    assert.equal(subject.analyzeClojure(JSON.stringify(html)).literalHTML.length, 1);
});
test('reader eval, constructors, tags and conditional dispatch cannot create a marker', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clojure-reader-effects-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const marker = path.join(root, 'must-not-exist'), name = JSON.stringify(marker);
    for (const code of ['#=(spit ' + name + ' "BAD")', '#java.io.FileWriter[' + name + ']', '#custom/reader {:path ' + name + '}', '#inst "2026-01-01"', '#?(:clj (defn hidden [] 1))']) {
        assert.throws(() => subject.analyzeClojure(code), { code: 'function_audit.clojure_unsupported' }); assert.equal(fs.existsSync(marker), false);
    }
    subject.analyzeClojure('(ns no.load (:require [never.available])) (spit ' + name + ' "BAD") (throw (Exception. "BAD"))'); assert.equal(fs.existsSync(marker), false);
});
test('syntax-quote and unresolved alias-dependent reader semantics refuse', () => {
    for (const code of ['`(fn [] 1)', '`(fn* [] 1)', '`1', '~x', '::missing/name']) assert.throws(() => subject.analyzeClojure(code), { code: 'function_audit.clojure_unsupported' });
});
test('literal quote characters in strings, comments, regex and character forms are data', () => {
    const slash = String.fromCharCode(92);
    const code = '(defn f [] "`~") ; `~ ignored\n' + '[#"[~' + slash + 'x60]" ' + slash + '` ' + slash + '~]';
    assert.equal(subject.analyzeClojure(code).sourceFunctions.length, 1);
});
test('local auto-keywords use only the synthetic namespace and metadata forms stay quoted', () => {
    const r = subject.analyzeClojure('::local ^{:note (fn [] 1) :line 999999999} (defn f [] 1)');
    assert.equal(r.sourceFunctions.filter(x => x.quoted).length, 1); assert.equal(r.sourceFunctions.filter(x => !x.quoted).length, 1); assert.equal(r.sourceLocationsEstablished, false);
});
test('UTF8 BOM and non-ASCII names preserve source binding', () => {
    const raw = Buffer.concat([Buffer.from([239,187,191]), Buffer.from('(defn café [] 1)')]);
    assert.equal(subject.analyzeClojure(raw).sourceFunctions[0].name, 'café');
});
test('source/reader/depth/node/name/function limits refuse bounded adversarial input', () => {
    assert.throws(() => subject.analyzeClojure(Buffer.alloc(512 * 1024 + 1)), { code: 'function_audit.input_bound' });
    for (const code of ['['.repeat(300) + ']'.repeat(300), '[' + '0 '.repeat(200001) + ']', '(defn ' + 'a'.repeat(257) + ' [] 1)', '(fn [] 1) '.repeat(1025)]) assert.throws(() => subject.analyzeClojure(code), { code: 'function_audit.input_bound' });
    for (const code of ['(defn broken [x]', Buffer.from([255])]) assert.throws(() => subject.analyzeClojure(code), { code: 'function_audit.clojure_unsupported' });
});
test('missing prerequisites never start a guessed parser', t => {
    const old = process.env.AVIATION_AUDIT_CLOJURE_HOME; delete process.env.AVIATION_AUDIT_CLOJURE_HOME;
    try { assert.throws(() => subject.analyzeClojure('nil'), { code: 'function_audit.clojure_parser_unavailable' }); }
    finally { if (old !== undefined) process.env.AVIATION_AUDIT_CLOJURE_HOME = old; }
});
function mockParser(run, mutate) {
    const cp = require('node:child_process'), original = cp.spawnSync;
    cp.spawnSync = (command, args, options) => {
        assert.equal(command, process.env.AVIATION_AUDIT_JAVA); assert(args.includes('-Xmx128m')); assert(args.includes('-Xss512k'));
        assert.equal(options.timeout, 5000); assert.equal(options.killSignal, 'SIGKILL'); assert.equal(options.maxBuffer, 512 * 1024);
        assert.deepEqual(options.env, { PATH: '/usr/bin:/bin' });
        const raw = Buffer.from(options.input, 'base64');
        const result = { schema: 'aviation/clojure-reader@1', clojureParserVersion: '1.11.1', sourceSHA256: sha(raw), javaRuntimeVersionBase64: b64('fixture-java'), sourceFunctions: [], literalHTML: [], sourceExecuted: false, targetNamespacesLoaded: false, macroExpansionPerformed: false, sourceLocationsEstablished: false };
        const child = { status: 0, signal: null, stderr: '', stdout: '' }; mutate(result, child); if (!child.stdout) child.stdout = JSON.stringify(result); return child;
    };
    try { run(); } finally { cp.spawnSync = original; }
}
for (const [name, mutate] of [
    ['extra fields', r => r.extra = true], ['source mismatch', r => r.sourceSHA256 = '0'.repeat(64)], ['version mismatch', r => r.clojureParserVersion = '0.0.0'],
    ['execution claim', r => r.sourceExecuted = true], ['namespace claim', r => r.targetNamespacesLoaded = true], ['macro claim', r => r.macroExpansionPerformed = true],
    ['location claim', r => r.sourceLocationsEstablished = true], ['bad runtime encoding', r => r.javaRuntimeVersionBase64 = 'bad!'],
    ['unknown kind', r => r.sourceFunctions = [{ ordinal: 1, kind: 'unknown', nameBase64: b64('f'), quoted: false }]],
    ['noncanonical name', r => r.sourceFunctions = [{ ordinal: 1, kind: 'fn', nameBase64: 'Zg', quoted: false }]],
    ['wrong ordinal', r => r.sourceFunctions = [{ ordinal: 2, kind: 'fn', nameBase64: b64('f'), quoted: false }]],
    ['quoted coercion', r => r.sourceFunctions = [{ ordinal: 1, kind: 'fn', nameBase64: b64('f'), quoted: 1 }]],
    ['invalid HTML', r => r.literalHTML = [{ htmlBase64: '/w==', inert: false }]],
    ['private stderr', (_, c) => c.stderr = 'SYNTHETIC_PRIVATE_MARKER'], ['signal', (_, c) => c.signal = 'SIGKILL'], ['timeout', (_, c) => c.error = { code: 'ETIMEDOUT' }],
    ['malformed output', (_, c) => c.stdout = 'SYNTHETIC_PRIVATE_MARKER'],
]) test('strict parser protocol refuses ' + name, () => mockParser(() => assert.throws(() => subject.analyzeClojure('nil'), { code: 'function_audit.clojure_parser_unavailable' }), mutate));
test('original source count and final-byte fences remain required', t => {
    const f = fixture(t); f.entry.functionForms = 0; f.save(); assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.function_count_changed' });
    f.entry.functionForms = 1; f.save(); const read = fs.readSync; let changed = false;
    fs.readSync = function(fd, buffer, offset, length, position) { const n = read.call(this, fd, buffer, offset, length, position); if (!changed && n && buffer.subarray(offset, offset+n).includes(Buffer.from('fixture.never-loaded'))) { changed = true; fs.appendFileSync(f.file, '\n; owner edit'); } return n; };
    try { assert.throws(() => subject.checkAudit(f.options), { code: 'function_audit.input_changed' }); } finally { fs.readSync = read; }
});
test('actual selected carrier timeout is signaled without parser fallback', t => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'clojure-parser-timeout-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const carrier = path.join(root, 'java'), marker = path.join(root, 'ran');
    fs.writeFileSync(carrier, '#!' + process.execPath + '\nrequire("node:fs").writeFileSync(' + JSON.stringify(marker) + ', "ran"); setTimeout(()=>{}, 20000);\n', { mode: 0o700 });
    const old = process.env.AVIATION_AUDIT_JAVA, cp = require('node:child_process'), spawn = cp.spawnSync; let originalResult;
    process.env.AVIATION_AUDIT_JAVA = carrier;
    cp.spawnSync = (...args) => { originalResult = spawn(...args); return originalResult; };
    try { assert.throws(() => subject.analyzeClojure('nil'), { code: 'function_audit.clojure_parser_unavailable' }); }
    finally { cp.spawnSync = spawn; if (old === undefined) delete process.env.AVIATION_AUDIT_JAVA; else process.env.AVIATION_AUDIT_JAVA = old; }
    assert.equal(fs.readFileSync(marker, 'utf8'), 'ran'); assert.equal(originalResult.error.code, 'ETIMEDOUT');
    assert.equal(originalResult.signal, 'SIGKILL'); assert.equal(originalResult.status, null);
});
