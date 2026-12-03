#!/usr/bin/env node
'use strict';
/** Check an authored static-audit packet; never import or evaluate application code. */
const fs = require('node:fs');
const crypto = require('node:crypto');
let ts;
try {
    ts = require('typescript');
}
catch { /* Report missing workspace tooling below. */ }
const kinds = ts ? new Set([ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.FunctionExpression, ts.SyntaxKind.ArrowFunction, ts.SyntaxKind.MethodDeclaration, ts.SyntaxKind.Constructor, ts.SyntaxKind.GetAccessor, ts.SyntaxKind.SetAccessor]) : new Set();
function functions(source) {
    const out = [];
    let nodes = 0;
    function visit(n) {
        if (++nodes > 200000)
            throw new Error('node bound');
        if (kinds.has(n.kind) && n.body) {
            const pos = source.getLineAndCharacterOfPosition(n.getStart(source));
            let name = n.name ? n.name.getText(source) : ts.isConstructorDeclaration(n) ? 'constructor' : n.parent && ts.isVariableDeclaration(n.parent) ? n.parent.name.getText(source) : '<anonymous>';
            out.push({ kind: ts.SyntaxKind[n.kind], name, line: pos.line + 1, column: pos.character + 1, start: n.getStart(source), end: n.end });
        }
        ts.forEachChild(n, visit);
    }
    visit(source);
    return out;
}
function parse(text, name, kind) {
    const source = ts.createSourceFile(name, text, ts.ScriptTarget.Latest, true, kind);
    if (source.parseDiagnostics.length)
        throw new Error('syntax unavailable');
    return source;
}
function analyze(text, name) {
    if (!ts)
        throw new AuditError('compiler_unavailable');
    if (Buffer.byteLength(text, 'utf8') > 1048576)
        throw new Error('source bound');
    const kind = /\.tsx$/i.test(name) ? ts.ScriptKind.TSX : /\.jsx$/i.test(name) ? ts.ScriptKind.JSX : /\.[cm]?js$/i.test(name) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
    const source = parse(text, name, kind);
    const embedded = [];
    let nodes = 0;
    function visit(n) {
        if (++nodes > 200000)
            throw new Error('node bound');
        if (ts.isTemplateExpression(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
            let html = ts.isTemplateExpression(n) ? n.head.text : n.text;
            const expressions = [];
            if (ts.isTemplateExpression(n))
                for (const span of n.templateSpans) {
                    expressions.push(ts.SyntaxKind[span.expression.kind]);
                    html += 'null' + span.literal.text;
                }
            if (/<script\b/i.test(html)) {
                let match;
                const regex = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
                let ordinal = 0;
                while ((match = regex.exec(html)) !== null) {
                    if (++ordinal > 32)
                        throw new Error('script bound');
                    const external = /\bsrc\s*=/i.test(match[1]);
                    if (external) {
                        embedded.push({ templateStart: n.getStart(source), ordinal, external: true, functions: [] });
                        continue;
                    }
                    const script = parse(match[2], name + '#inline-' + ordinal, ts.ScriptKind.JS);
                    embedded.push({ templateStart: n.getStart(source), ordinal, external: false, interpolationKinds: expressions, functions: functions(script), imports: script.statements.filter(ts.isImportDeclaration).map(x => x.moduleSpecifier.text) });
                }
                const openings = (html.match(/<script\b/gi) || []).length;
                if (openings !== ordinal)
                    throw new Error('unclosed script');
            }
        }
        ts.forEachChild(n, visit);
    }
    visit(source);
    return { sourceFunctions: functions(source), embeddedScripts: embedded, sourceImports: source.statements.filter(ts.isImportDeclaration).map(x => x.moduleSpecifier.text), sourceExecuted: false, dynamicInterpolationsExecuted: false, externalScriptsLoaded: false, scope: 'static implementations and literal inline script bodies; interpolation values replaced with null, not evaluated; embedded lines are relative to extracted body' };
}
const path = require('node:path');
const { TextDecoder } = require('node:util');
const SCHEMA = 'aviation/application-function-audit@1';
const MIXED_SCHEMA = 'aviation/application-function-audit@2';
const PYTHON_SCHEMA = 'aviation/application-function-audit@3';
const ROOTS_SCHEMA = 'aviation/application-function-audit@4';
const TEMPLATE_SCHEMA = 'aviation/application-function-audit@7';
const PAGED_SCHEMA = 'aviation/application-function-audit@6';
const CLOJURE_SCHEMA = 'aviation/application-function-audit@5';
const CLOJURE_VERSION = '1.11.1';
const PYTHON_VERSION = '3.15.2';
let htmlParser, htmlParserVersion;
try {
    htmlParser = require('parse5');
    htmlParserVersion = require(path.join(path.dirname(require.resolve('parse5')), '../../package.json')).version;
} catch { /* V1 remains usable without the mixed-root parser. */ }
function analyzeHTML(text, name) {
    need(htmlParser && htmlParserVersion === '7.3.0', 'html_parser_unavailable');
    need(Buffer.byteLength(text, 'utf8') <= MAX_FILE, 'input_bound');
    need(!/\$\{|\{\{|<%/.test(text), 'html_dynamic');
    const errors = [];
    const tree = htmlParser.parse(text, { scriptingEnabled: true, sourceCodeLocationInfo: true,
        onParseError() { need(errors.length < 32, 'html_unsupported'); errors.push(true); } });
    need(errors.length === 0, 'html_unsupported');
    const result = { inlineScripts: [], externalScripts: [], eventHandlers: [], moduleScripts: 0,
        sourceExecuted: false, externalScriptsLoaded: false, runtimeBehaviorProved: false };
    let nodes = 0, scripts = 0;
    function scriptSyntax(body, suffix) {
        try { return functions(parse(body, name + suffix, ts.ScriptKind.JS)); }
        catch { throw new AuditError('html_unsupported'); }
    }
    function visit(node, depth, inert) {
        need(++nodes <= 200000 && depth <= 256, 'input_bound');
        if (node.tagName) {
            need(node.namespaceURI === 'http://www.w3.org/1999/xhtml', 'html_unsupported');
            const attrs = Object.fromEntries((node.attrs || []).map(attr => [attr.name, attr.value]));
            need(!['base', 'iframe', 'object', 'embed', 'noscript'].includes(node.tagName) &&
                !Object.hasOwn(attrs, 'srcdoc') &&
                !(node.tagName === 'meta' && (attrs['http-equiv'] || '').trim().toLowerCase() === 'refresh'), 'html_unsupported');
            for (const attr of node.attrs || []) {
                need(!attr.namespace && !/^(?:javascript|vbscript):/i.test(attr.value.replace(/[\x00-\x20\x7f]/g, '')), 'html_unsupported');
                if (/^on/i.test(attr.name)) {
                    const found = scriptSyntax('function __audit_handler(event){\n' + attr.value + '\n}', '#handler');
                    result.eventHandlers.push({ inert, functions: found.slice(1) });
                }
            }
            if (node.tagName === 'script') {
                need(++scripts <= 32, 'input_bound');
                need(node.sourceCodeLocation && node.sourceCodeLocation.endTag, 'html_unsupported');
                const type = (attrs.type || '').trim().toLowerCase();
                const module = type === 'module';
                need(['', 'module', 'text/javascript', 'application/javascript', 'text/ecmascript', 'application/ecmascript'].includes(type) &&
                    !Object.hasOwn(attrs, 'language'), 'html_unsupported');
                const body = (node.childNodes || []).map(child => child.value || '').join('');
                if (module) result.moduleScripts++;
                if (Object.hasOwn(attrs, 'src')) {
                    need(attrs.src.trim().length > 0 && !body.trim(), 'html_unsupported');
                    result.externalScripts.push({ module, inert });
                } else result.inlineScripts.push({ module, inert, functions: scriptSyntax(body, '#inline-' + scripts) });
            }
        }
        for (const child of node.childNodes || []) visit(child, depth + 1, inert);
        if (node.content) visit(node.content, depth + 1, true);
    }
    visit(tree, 0, false);
    return result;
}

function analyzePython(value, expectedVersion = PYTHON_VERSION) {
    const { spawnSync } = require('node:child_process');
    need(typeof value === 'string' || Buffer.isBuffer(value), 'python_unsupported');
    const raw = Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
    need(raw.length <= MAX_FILE, 'input_bound');
    need(expectedVersion === PYTHON_VERSION, 'compiler_or_schema_changed');
    const selected = process.env.AVIATION_AUDIT_PYTHON;
    need(selected === undefined || (path.isAbsolute(selected) && !selected.includes('\0')), 'python_parser_unavailable');
    const child = spawnSync(selected ?? 'python3.15', ['-I', '-S', path.join(__dirname, 'application_python_ast.py')], {
        input: JSON.stringify({ sourceBase64: raw.toString('base64') }), encoding: 'utf8',
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin' }, timeout: 2000, killSignal: 'SIGKILL', maxBuffer: MAX_FILE,
    });
    need(!child.error && child.signal === null && child.stderr === '' && [0, 1].includes(child.status), 'python_parser_unavailable');
    let result;
    try { result = parsePacket(child.stdout); }
    catch { throw new AuditError('python_parser_unavailable'); }
    const protocolFields = (value, names) => { try { fields(value, names); } catch { throw new AuditError('python_parser_unavailable'); } };
    if (child.status === 1) {
        protocolFields(result, ['schema', 'status', 'reason']);
        need(result.schema === 'aviation/python-ast@1' && result.status === 'refused' &&
            ['parser', 'syntax', 'bound'].includes(result.reason), 'python_parser_unavailable');
        throw new AuditError(result.reason === 'bound' ? 'input_bound' : result.reason === 'syntax' ? 'python_unsupported' : 'python_parser_unavailable');
    }
    protocolFields(result, ['schema', 'pythonParserVersion', 'sourceSHA256', 'sourceFunctions', 'sourceExecuted']);
    need(result.schema === 'aviation/python-ast@1' && result.pythonParserVersion === expectedVersion &&
        result.sourceExecuted === false && result.sourceSHA256 === crypto.createHash('sha256').update(raw).digest('hex') &&
        Array.isArray(result.sourceFunctions) && result.sourceFunctions.length <= 1024, 'python_parser_unavailable');
    for (const item of result.sourceFunctions) {
        protocolFields(item, ['kind', 'name', 'line', 'column', 'endLine', 'endColumn']);
        need(['FunctionDef', 'AsyncFunctionDef', 'Lambda'].includes(item.kind) && typeof item.name === 'string' &&
            item.name.length > 0 && Buffer.byteLength(item.name) <= 256 &&
            ['line', 'column', 'endLine', 'endColumn'].every(k => Number.isSafeInteger(item[k]) && item[k] >= 1 && item[k] <= MAX_FILE + 1) &&
            item.endLine >= item.line, 'python_parser_unavailable');
    }
    return result;
}

function analyzeClojure(value, expectedVersion = CLOJURE_VERSION) {
    need(typeof value === 'string' || Buffer.isBuffer(value), 'clojure_unsupported');
    const raw = Buffer.isBuffer(value) ? value : Buffer.from(value, 'utf8');
    need(raw.length <= MAX_FILE, 'input_bound');
    need(expectedVersion === CLOJURE_VERSION, 'compiler_or_schema_changed');
    const java = process.env.AVIATION_AUDIT_JAVA, home = process.env.AVIATION_AUDIT_CLOJURE_HOME;
    let artifacts, jars;
    const jarPins = () => artifacts.map(item => readDirect(home, item.file, 8 * 1024 * 1024, true).sha256);
    try {
        need(typeof java === 'string' && path.isAbsolute(java) && !java.includes('\0') &&
            typeof home === 'string' && path.isAbsolute(home) && !home.includes('\0') && !home.includes(path.delimiter) &&
            fs.realpathSync(home) === home, 'clojure_parser_unavailable');
        const lock = require('./application_clojure_reader.lock.json');
        need(lock.schema === 'aviation/clojure-reader-artifacts@1' && lock.clojureVersion === CLOJURE_VERSION &&
            Array.isArray(lock.artifacts) && lock.artifacts.length === 3, 'clojure_parser_unavailable');
        artifacts = lock.artifacts;
        need(artifacts.every(item => /^[a-z.]+-[0-9.]+\.jar$/.test(item.file) && /^[a-f0-9]{64}$/.test(item.sha256)), 'clojure_parser_unavailable');
        jars = artifacts.map(item => path.join(home, item.file));
        need(jarPins().every((h, i) => h === artifacts[i].sha256), 'clojure_parser_unavailable');
    } catch { throw new AuditError('clojure_parser_unavailable'); }
    const child = require('node:child_process').spawnSync(java, ['-Xmx128m', '-Xss512k', '-XX:-HeapDumpOnOutOfMemoryError',
        '-XX:-CreateCoredumpOnCrash', '-cp', jars.join(path.delimiter), 'clojure.main', path.join(__dirname, 'application_clojure_reader.clj')],
        { input: raw.toString('base64'), encoding: 'utf8', env: { PATH: '/usr/bin:/bin' }, timeout: 5000, killSignal: 'SIGKILL', maxBuffer: MAX_FILE });
    try { need(jarPins().every((h, i) => h === artifacts[i].sha256), 'clojure_parser_unavailable'); }
    catch { throw new AuditError('clojure_parser_unavailable'); }
    need(!child.error && child.signal === null && child.stderr === '' && [0, 1].includes(child.status), 'clojure_parser_unavailable');
    let result;
    try { result = parsePacket(child.stdout); } catch { throw new AuditError('clojure_parser_unavailable'); }
    const protocol = (v, names) => { try { fields(v, names); } catch { throw new AuditError('clojure_parser_unavailable'); } };
    if (child.status === 1) {
        protocol(result, ['schema', 'status', 'reason']);
        need(result.schema === 'aviation/clojure-reader@1' && result.status === 'refused' &&
            ['unsupported', 'bound', 'unavailable'].includes(result.reason), 'clojure_parser_unavailable');
        throw new AuditError(result.reason === 'bound' ? 'input_bound' : result.reason === 'unsupported' ? 'clojure_unsupported' : 'clojure_parser_unavailable');
    }
    protocol(result, ['schema', 'clojureParserVersion', 'sourceSHA256', 'javaRuntimeVersionBase64', 'sourceFunctions', 'literalHTML',
        'sourceExecuted', 'targetNamespacesLoaded', 'macroExpansionPerformed', 'sourceLocationsEstablished']);
    need(result.schema === 'aviation/clojure-reader@1' && result.clojureParserVersion === expectedVersion &&
        result.sourceSHA256 === crypto.createHash('sha256').update(raw).digest('hex') &&
        ['sourceExecuted', 'targetNamespacesLoaded', 'macroExpansionPerformed', 'sourceLocationsEstablished'].every(k => result[k] === false) &&
        Array.isArray(result.sourceFunctions) && result.sourceFunctions.length <= 1024 && Array.isArray(result.literalHTML) && result.literalHTML.length <= 1024,
        'clojure_parser_unavailable');
    const decode = (v, maximum) => {
        need(typeof v === 'string' && v.length <= 4 * Math.ceil(maximum / 3), 'clojure_parser_unavailable');
        const bytes = Buffer.from(v, 'base64');
        need(bytes.length <= maximum && bytes.toString('base64') === v, 'clojure_parser_unavailable');
        try { return new TextDecoder('utf8', { fatal: true }).decode(bytes); } catch { throw new AuditError('clojure_parser_unavailable'); }
    };
    const runtimeVersion = decode(result.javaRuntimeVersionBase64, 256);
    need(runtimeVersion.length > 0 && !/[\x00-\x1f\x7f]/.test(runtimeVersion), 'clojure_parser_unavailable');
    const sourceFunctions = result.sourceFunctions.map((item, i) => {
        protocol(item, ['ordinal', 'kind', 'nameBase64', 'quoted']);
        need(item.ordinal === i + 1 && ['defn', 'defn-', 'defmacro', 'fn', 'fn*', 'defmethod'].includes(item.kind) && typeof item.quoted === 'boolean', 'clojure_parser_unavailable');
        const name = decode(item.nameBase64, 256); need(name.length > 0, 'clojure_parser_unavailable');
        return { ordinal: item.ordinal, kind: item.kind, name, quoted: item.quoted };
    });
    let htmlBytes = 0;
    const literalHTML = result.literalHTML.map((item, i) => {
        protocol(item, ['htmlBase64', 'inert']); need(typeof item.inert === 'boolean', 'clojure_parser_unavailable');
        const text = decode(item.htmlBase64, 256 * 1024); htmlBytes += Buffer.byteLength(text);
        need(htmlBytes <= 256 * 1024, 'clojure_parser_unavailable');
        return { inert: item.inert, ...analyzeHTML(text, 'clojure-literal-' + i + '.html') };
    });
    return { sourceFunctions, literalHTML, javaRuntimeVersion: runtimeVersion, sourceExecuted: false, macroExpansionPerformed: false,
        sourceLocationsEstablished: false, dynamicStringExecutionProved: false };
}

let templateTools;
function getTemplateTools() {
    if (!templateTools) templateTools = require('./application_template_audit.cjs')({ need, fields, parsePacket, readDirect, AuditError, MAX_FILE, ts, htmlParser, htmlParserVersion, functions, parse });
    return templateTools;
}
function analyzeTemplate(value) { return getTemplateTools().analyzeTemplate(value); }
function analyzeTemplateLiteral(text) { return getTemplateTools().classifyLiteral(text); }

const MAX_FILE = 512 * 1024;
const MAX_PACKET = 1024 * 1024;
class AuditError extends Error {
    constructor(reason) { super(reason); this.code = 'function_audit.' + reason; }
}
function need(condition, reason) {
    if (!condition)
        throw new AuditError(reason);
}
function fields(value, names) {
    need(value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).length === names.length && names.every(k => Object.hasOwn(value, k)), 'packet_invalid');
}
function relative(value) {
    need(typeof value === 'string' && value.length > 0 && value.length <= 1024 &&
        !value.includes('\\') && !/[:\x00-\x1f\x7f]/.test(value) && !path.posix.isAbsolute(value) &&
        value.split('/').every(p => p && p !== '.' && p !== '..'), 'unsafe_path');
    return value;
}
function direct(root, name) {
    let selected = root;
    need(!fs.lstatSync(root).isSymbolicLink() && fs.lstatSync(root).isDirectory(), 'unsafe_path');
    for (const part of relative(name).split('/')) {
        selected = path.join(selected, part);
        const stat = fs.lstatSync(selected);
        need(!stat.isSymbolicLink() && (stat.isDirectory() || stat.isFile()), 'unsafe_path');
    }
    return selected;
}
function sameStat(a, b) {
    return ['dev', 'ino', 'size', 'mtimeNs', 'ctimeNs', 'mode', 'nlink'].every(k => a[k] === b[k]);
}
function readDirect(root, name, maximum, binary = false) {
    const selected = direct(root, name);
    const before = fs.lstatSync(selected, { bigint: true });
    need(before.isFile() && before.nlink === 1n, 'unsafe_path');
    need(before.size <= BigInt(maximum), 'input_bound');
    const fd = fs.openSync(selected, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    try {
        need(sameStat(before, fs.fstatSync(fd, { bigint: true })), 'input_changed');
        const data = Buffer.alloc(maximum + 1);
        let size = 0, got;
        do {
            got = fs.readSync(fd, data, size, data.length - size, null);
            size += got;
        } while (got && size < data.length);
        need(size <= maximum, 'input_bound');
        need(sameStat(before, fs.fstatSync(fd, { bigint: true })) &&
            sameStat(before, fs.lstatSync(direct(root, name), { bigint: true })), 'input_changed');
        const raw = data.subarray(0, size);
        return { raw, ...(!binary ? { text: new TextDecoder('utf-8', { fatal: true }).decode(raw) } : {}),
            sha256: crypto.createHash('sha256').update(raw).digest('hex') };
    }
    finally {
        fs.closeSync(fd);
    }
}
function parsePacket(text) {
    need(ts, 'compiler_unavailable');
    const source = ts.parseJsonText('audit.json', text);
    need(!source.parseDiagnostics.length, 'packet_invalid');
    let nodes = 0;
    function visit(n) {
        need(++nodes <= 100000, 'input_bound');
        if (ts.isObjectLiteralExpression(n)) {
            const keys = new Set();
            for (const p of n.properties) {
                need(ts.isPropertyAssignment(p) && ts.isStringLiteral(p.name), 'packet_invalid');
                need(!keys.has(p.name.text), 'duplicate_field');
                keys.add(p.name.text);
            }
        }
        ts.forEachChild(n, visit);
    }
    visit(source);
    return JSON.parse(text);
}
function forDirectory(directory, visit) {
    const handle = fs.opendirSync(directory);
    try {
        let entry;
        while ((entry = handle.readSync()) !== null)
            visit(entry);
    }
    finally {
        handle.closeSync();
    }
}
function catalog(implementationRoot) {
    const apps = direct(implementationRoot, 'apps');
    const names = [];
    let entries = 0;
    forDirectory(apps, item => {
        need(++entries <= 64, 'input_bound');
        need(!item.isSymbolicLink(), 'unsafe_path');
        if (item.isDirectory())
            names.push('apps/' + item.name);
    });
    return names.sort();
}
function sourceMembers(root, sourceRoot, budget = { entries: 0, files: 0 }, maximum = 128) {
    const found = [];
    function walk(name, depth) {
        need(depth <= 24, 'input_bound');
        const directory = direct(root, name);
        need(fs.statSync(directory).isDirectory(), 'unsafe_path');
        forDirectory(directory, item => {
            need(++budget.entries <= 4096, 'input_bound');
            const child = name + '/' + item.name;
            need(!item.isSymbolicLink(), 'unsafe_path');
            if (item.isDirectory())
                walk(child, depth + 1);
            else {
                need(item.isFile(), 'unsafe_path');
                found.push(relative(child));
                need(++budget.files <= maximum, 'input_bound');
            }
            need(found.length <= maximum, 'input_bound');
        });
    }
    walk(sourceRoot, 0);
    return found.sort();
}
function declaredMembers(implementationRoot, appName, roots, maximum = 128) {
    need(Array.isArray(roots) && roots.length >= 1 && roots.length <= 16, 'source_roots_invalid');
    const names = roots.map(root => {
        fields(root, ['path', 'kind']);
        need(['directory', 'file'].includes(root.kind), 'source_roots_invalid');
        return appName + '/' + relative(root.path);
    });
    for (let i = 0; i < names.length; i++)
        for (let j = i + 1; j < names.length; j++)
            need(names[i] !== names[j] && !names[i].startsWith(names[j] + '/') &&
                !names[j].startsWith(names[i] + '/'), 'source_roots_invalid');
    const budget = { entries: 0, files: 0 }, found = [];
    for (let i = 0; i < names.length; i++) {
        const stat = fs.lstatSync(direct(implementationRoot, names[i]));
        if (roots[i].kind === 'directory') {
            need(stat.isDirectory(), 'unsafe_path');
            found.push(...sourceMembers(implementationRoot, names[i], budget, maximum));
        } else {
            need(stat.isFile() && stat.nlink === 1, 'unsafe_path');
            need(++budget.entries <= 4096 && ++budget.files <= maximum, 'input_bound');
            found.push(names[i]);
        }
    }
    return found.sort();
}
function checkAudit({ repositoryRoot, implementationRoot, packetPath }) {
    need(ts, 'compiler_unavailable');
    const packetName = relative(path.relative(repositoryRoot, packetPath).split(path.sep).join('/'));
    const packetRead = readDirect(repositoryRoot, packetName, MAX_PACKET);
    const packet = parsePacket(packetRead.text);
    const template = packet.schema === TEMPLATE_SCHEMA;
    const paged = packet.schema === PAGED_SCHEMA || template;
    const clojure = packet.schema === CLOJURE_SCHEMA || paged;
    const multi = packet.schema === ROOTS_SCHEMA || clojure;
    const python = packet.schema === PYTHON_SCHEMA || multi;
    const mixed = packet.schema === MIXED_SCHEMA || python;
    fields(packet, mixed ? ['schema', 'compilerVersion', 'htmlParserVersion', ...(python ? ['pythonParserVersion'] : []), ...(clojure ? ['clojureParserVersion'] : []), ...(template ? ['jinjaParserVersion', 'markupSafeVersion'] : []), 'applications'] : ['schema', 'compilerVersion', 'applications']);
    need((packet.schema === SCHEMA || mixed) && packet.compilerVersion === ts.version &&
        (!mixed || (htmlParser && packet.htmlParserVersion === htmlParserVersion && htmlParserVersion === '7.3.0')) && (!python || packet.pythonParserVersion === PYTHON_VERSION) && (!clojure || packet.clojureParserVersion === CLOJURE_VERSION) && (!template || (packet.jinjaParserVersion === '3.1.6' && packet.markupSafeVersion === '3.0.4')), 'compiler_or_schema_changed');
    need(Array.isArray(packet.applications) && packet.applications.length <= 32, 'packet_invalid');
    const actualApps = catalog(implementationRoot), names = [], slices = [], pending = [], guarded = [];
    let totalBytes = 0, totalAuthored = 0, totalCaches = 0;
    for (const app of packet.applications) {
        need(app && typeof app === 'object', 'packet_invalid');
        const appName = relative(app.path);
        names.push(appName);
        need(actualApps.includes(appName), 'application_membership_changed');
        if (app.status === 'pending') {
            fields(app, ['path', 'status', 'reason']);
            need(typeof app.reason === 'string' && app.reason.trim() && app.reason.length <= 512, 'packet_invalid');
            pending.push(appName);
            continue;
        }
        fields(app, ['path', 'status', ...(multi ? ['roots'] : ['sourceRoot']), paged ? 'parts' : 'files']);
        need(app.status === 'self-reviewed-static-slice', 'packet_invalid');
        const sourceRoot = multi ? null : appName + '/' + relative(app.sourceRoot);
        const memberLimit = paged ? 1280 : 128;
        const members = multi ? declaredMembers(implementationRoot, appName, app.roots, memberLimit) : sourceMembers(implementationRoot, sourceRoot);
        let files = app.files;
        if (paged) {
            need(Array.isArray(app.parts) && app.parts.length >= 1 && app.parts.length <= 8, 'packet_invalid');
            const ids = new Set(); files = [];
            for (const part of app.parts) {
                fields(part, ['id', 'files']);
                need(typeof part.id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(part.id) && !ids.has(part.id), 'packet_invalid');
                ids.add(part.id);
                need(Array.isArray(part.files) && part.files.length >= 1 && part.files.length <= 128, 'packet_invalid');
                totalAuthored += part.files.length;
                need(totalAuthored <= 1024, 'input_bound');
                files.push(...part.files);
            }
        } else need(Array.isArray(files) && files.length > 0 && files.length <= 128, 'packet_invalid');
        const cacheMembers = paged ? members.filter(name => name.endsWith('.pyc')) : [];
        const authoredMembers = paged ? members.filter(name => !name.endsWith('.pyc')) : members;
        const paths = [], slice = { application: appName, ...(multi ? { roots: app.roots.map(root => ({ ...root })) } : { sourceRoot: app.sourceRoot }),
            files: 0, sourceFunctionBodies: 0, inlineFunctionBodies: 0, inlineScripts: 0, externalScriptTags: 0 };
        if (mixed) Object.assign(slice, { htmlDocuments: 0, opaqueAssets: 0, eventHandlers: 0,
            handlerFunctionBodies: 0, moduleScripts: 0, inertScriptDeclarations: 0,
            opaqueAssetExecutableContentProved: false, runtimeBehaviorProved: false });
        if (multi) Object.assign(slice, { opaqueContracts: 0, opaqueContractExecutableContentProved: false });
        if (clojure) Object.assign(slice, { clojureFiles: 0, clojureFunctionForms: 0, clojureQuotedFunctionForms: 0, clojureLiteralHTML: 0,
            clojureMacroExpansionProved: false, clojureSourceLocationsEstablished: false, clojureDynamicStringExecutionProved: false, clojureRuntimeVersions: [] });
        if (paged) Object.assign(slice, { parts: app.parts.map(part => ({ id: part.id, files: part.files.length })), opaqueCacheCandidates: [], cacheOriginEstablished: false, cacheSourceDerivationEstablished: false, cacheExecutableContentProved: false });
        if (template) Object.assign(slice, { templateFiles: 0, templateCandidateCounts: Object.fromEntries(getTemplateTools().countFields.map(k => [k, 0])), opaqueImageCandidates: 0, imageValidityEstablished: false, imageExecutableContentProved: false, templateFunctionInventoryComplete: false, templateGeneratedExecutableCoverageProved: false });
        if (python) Object.assign(slice, { pythonFiles: 0, pythonFunctionBodies: 0, pythonEmbeddedExecutionProved: false });
        for (const entry of files) {
            need(entry && typeof entry === 'object', 'packet_invalid');
            const kind = mixed ? entry.kind : 'script';
            const name = appName + '/' + relative(entry.path);
            paths.push(name);
            need((multi ? members.includes(name) : name.startsWith(sourceRoot + '/')) &&
                ((kind === 'script' && /\.(?:[cm]?[jt]s|[jt]sx)$/.test(name)) ||
                 (mixed && kind === 'html' && /\.html$/.test(name)) ||
                 (mixed && kind === 'opaque-asset' && /\.css$/.test(name)) ||
                 (python && kind === 'python' && /\.py$/.test(name)) ||
                 (multi && kind === 'opaque-contract' && /\.(?:sql|graphql|ya?ml)$/.test(name)) ||
                 (clojure && kind === 'clojure' && /\.clj$/.test(name)) ||
                 (template && kind === 'jinja-template' && /\.html$/.test(name)) ||
                 (template && kind === 'opaque-image' && /\.jpe?g$/.test(name))), 'unsupported_source');
            const counts = kind === 'jinja-template' ? getTemplateTools().countFields : kind === 'clojure' ? ['functionForms', 'quotedFunctionForms', 'literalHTML', 'inlineBodies', 'inlineScripts', 'externalScripts', 'moduleScripts', 'eventHandlers', 'handlerBodies'] : kind === 'python' ? ['sourceBodies'] : kind === 'script' ? ['sourceBodies', 'inlineBodies'] : kind === 'html'
                ? ['inlineBodies', 'inlineScripts', 'externalScripts', 'moduleScripts', 'eventHandlers', 'handlerBodies'] : [];
            fields(entry, ['path', 'sha256', ...(mixed ? ['kind'] : []), ...counts, ...(['opaque-asset', 'opaque-contract', 'opaque-image', 'jinja-template'].includes(kind) ? ['analysis'] : [])]);
            need(typeof entry.sha256 === 'string' && /^[a-f0-9]{64}$/.test(entry.sha256) &&
                counts.every(k => Number.isSafeInteger(entry[k]) && entry[k] >= 0 && entry[k] <= 100000), 'packet_invalid');
            if (kind === 'jinja-template') need(entry.analysis === 'literal-candidates-with-unclassified-output', 'packet_invalid');
            if (['opaque-asset', 'opaque-contract', 'opaque-image'].includes(kind)) need(entry.analysis === 'not-analyzed', 'packet_invalid');
            if (kind === 'python') need(entry.sourceBodies <= 1024, 'packet_invalid');
            const input = readDirect(implementationRoot, name, MAX_FILE, kind === 'opaque-image');
            totalBytes += input.raw.length;
            need(totalBytes <= 8 * 1024 * 1024, 'input_bound');
            need(input.sha256 === entry.sha256, 'source_changed');
            if (kind === 'jinja-template') {
                const result = analyzeTemplate(input.raw);
                need(counts.every(k => entry[k] === result.counts[k]), 'function_count_changed');
                slice.templateFiles++;
                for (const key of counts) slice.templateCandidateCounts[key] += result.counts[key];
            } else if (kind === 'script') {
                const result = analyze(input.text, name);
                const inline = result.embeddedScripts.reduce((n, x) => n + x.functions.length, 0);
                need(result.sourceFunctions.length === entry.sourceBodies && inline === entry.inlineBodies, 'function_count_changed');
                slice.sourceFunctionBodies += result.sourceFunctions.length;
                slice.inlineFunctionBodies += inline;
                slice.inlineScripts += result.embeddedScripts.filter(x => !x.external).length;
                slice.externalScriptTags += result.embeddedScripts.filter(x => x.external).length;
            } else if (kind === 'clojure') {
                const result = analyzeClojure(input.raw, packet.clojureParserVersion);
                const html = result.literalHTML;
                const actual = { functionForms: result.sourceFunctions.filter(x => !x.quoted).length,
                    quotedFunctionForms: result.sourceFunctions.filter(x => x.quoted).length, literalHTML: html.length,
                    inlineBodies: html.reduce((n, h) => n + h.inlineScripts.reduce((m, x) => m + x.functions.length, 0), 0),
                    inlineScripts: html.reduce((n, h) => n + h.inlineScripts.length, 0), externalScripts: html.reduce((n, h) => n + h.externalScripts.length, 0),
                    moduleScripts: html.reduce((n, h) => n + h.moduleScripts, 0), eventHandlers: html.reduce((n, h) => n + h.eventHandlers.length, 0),
                    handlerBodies: html.reduce((n, h) => n + h.eventHandlers.reduce((m, x) => m + x.functions.length, 0), 0) };
                need(counts.every(k => entry[k] === actual[k]), 'function_count_changed');
                slice.clojureFiles++; slice.clojureFunctionForms += actual.functionForms; slice.clojureQuotedFunctionForms += actual.quotedFunctionForms;
                slice.clojureLiteralHTML += html.length; slice.htmlDocuments += html.length;
                if (!slice.clojureRuntimeVersions.includes(result.javaRuntimeVersion)) slice.clojureRuntimeVersions.push(result.javaRuntimeVersion);
                slice.inlineFunctionBodies += actual.inlineBodies; slice.inlineScripts += actual.inlineScripts;
                slice.externalScriptTags += actual.externalScripts; slice.moduleScripts += actual.moduleScripts;
                slice.eventHandlers += actual.eventHandlers; slice.handlerFunctionBodies += actual.handlerBodies;
                slice.inertScriptDeclarations += html.reduce((n, h) => n + [...h.inlineScripts, ...h.externalScripts].filter(x => h.inert || x.inert).length, 0);
            } else if (kind === 'python') {
                const result = analyzePython(input.raw, packet.pythonParserVersion);
                need(result.sourceFunctions.length === entry.sourceBodies, 'function_count_changed');
                slice.pythonFiles++; slice.pythonFunctionBodies += result.sourceFunctions.length;
                slice.sourceFunctionBodies += result.sourceFunctions.length;
            } else if (kind === 'html') {
                const result = analyzeHTML(input.text, name);
                const actual = { inlineBodies: result.inlineScripts.reduce((n, x) => n + x.functions.length, 0),
                    inlineScripts: result.inlineScripts.length, externalScripts: result.externalScripts.length,
                    moduleScripts: result.moduleScripts, eventHandlers: result.eventHandlers.length,
                    handlerBodies: result.eventHandlers.reduce((n, x) => n + x.functions.length, 0) };
                need(counts.every(k => entry[k] === actual[k]), 'function_count_changed');
                slice.htmlDocuments++;
                slice.inlineFunctionBodies += actual.inlineBodies;
                slice.inlineScripts += actual.inlineScripts;
                slice.externalScriptTags += actual.externalScripts;
                slice.moduleScripts += actual.moduleScripts;
                slice.eventHandlers += actual.eventHandlers;
                slice.handlerFunctionBodies += actual.handlerBodies;
                slice.inertScriptDeclarations += [...result.inlineScripts, ...result.externalScripts].filter(x => x.inert).length;
            } else if (kind === 'opaque-image') slice.opaqueImageCandidates++;
            else if (kind === 'opaque-contract') slice.opaqueContracts++;
            else slice.opaqueAssets++;
            slice.files++;
            guarded.push({ name, sha256: input.sha256, ...(kind === 'opaque-image' ? { binary: true } : {}) });
        }
        need(new Set(paths).size === paths.length && JSON.stringify([...paths].sort()) === JSON.stringify(authoredMembers), 'source_membership_changed');
        for (const name of cacheMembers) {
            need(++totalCaches <= 256, 'input_bound');
            const match = /^(.*)\/__pycache__\/([^/]+)\.cpython-[0-9]{2,3}(?:\.opt-[0-2])?\.pyc$/.exec(name);
            need(match, 'unsupported_source');
            const paired = match[1] + '/' + match[2] + '.py';
            need(files.some(entry => entry.kind === 'python' && appName + '/' + entry.path === paired), 'unsupported_source');
            const input = readDirect(implementationRoot, name, MAX_FILE, true);
            totalBytes += input.raw.length;
            need(totalBytes <= 8 * 1024 * 1024, 'input_bound');
            slice.opaqueCacheCandidates.push({ path: name.slice(appName.length + 1), correspondingSource: paired.slice(appName.length + 1),
                bytes: input.raw.length, sha256: input.sha256, analysis: 'not-analyzed', originEstablished: false,
                sourceDerivationEstablished: false, executableContentProved: false });
            guarded.push({ name, sha256: input.sha256, binary: true });
        }
        guarded.push(multi ? { appName, roots: app.roots, members, memberLimit } : { sourceRoot, members });
        slices.push(slice);
    }
    need(new Set(names).size === names.length && JSON.stringify([...names].sort()) === JSON.stringify(actualApps), 'application_membership_changed');
    need(slices.length > 0, 'empty_reviewed_scope');
    // Final read fences protect an earlier input while later files are inspected.
    for (const input of guarded) {
        if (input.name)
            need(readDirect(implementationRoot, input.name, MAX_FILE, input.binary === true).sha256 === input.sha256, 'input_changed');
        else
            need(JSON.stringify(input.roots ? declaredMembers(implementationRoot, input.appName, input.roots, input.memberLimit) : sourceMembers(implementationRoot, input.sourceRoot)) === JSON.stringify(input.members), 'input_changed');
    }
    need(readDirect(repositoryRoot, packetName, MAX_PACKET).sha256 === packetRead.sha256 &&
        JSON.stringify(catalog(implementationRoot)) === JSON.stringify(actualApps), 'input_changed');
    return { schema: template ? 'aviation/application-function-audit-check@7' : paged ? 'aviation/application-function-audit-check@6' : clojure ? 'aviation/application-function-audit-check@5' : multi ? 'aviation/application-function-audit-check@4' : python ? 'aviation/application-function-audit-check@3' : mixed ? 'aviation/application-function-audit-check@2' : 'aviation/application-function-audit-check@1', status: 'consistent',
        ...(mixed ? { htmlParserVersion, opaqueAssetExecutableContentProved: false, runtimeBehaviorProved: false } : {}),
        ...(python ? { pythonParserVersion: packet.pythonParserVersion } : {}),
        ...(clojure ? { clojureParserVersion: packet.clojureParserVersion, clojureMacroExpansionProved: false } : {}),
        ...(paged ? { authoredFiles: totalAuthored, opaqueCacheCandidates: totalCaches, totalInputBytes: totalBytes, cacheOriginEstablished: false, cacheSourceDerivationEstablished: false, cacheExecutableContentProved: false } : {}),
        ...(template ? { jinjaParserVersion: packet.jinjaParserVersion, markupSafeVersion: packet.markupSafeVersion, pendingTemplateApplications: slices.filter(x => x.templateFiles > 0).map(x => x.application), templateFunctionInventoryComplete: false, templateGeneratedExecutableCoverageProved: false, opaqueImageValidityEstablished: false, opaqueImageExecutableContentProved: false } : {}),
        compilerVersion: ts.version, reviewedSlices: slices, pendingApplications: pending,
        scope: template ? 'complete declared source membership with opaque image/cache identities; Jinja grammar and independent normalized literal syntax candidates only; pending template function inventory and generated/context/semantic/domain/runtime coverage remain explicit' : paged ? 'complete composed declared source union; opaque paired cache candidates observed only, origin/derivation/executable coverage unproved; syntax/reader scope only, domain/semantic/generated/runtime behavior unproved' : clojure ? 'complete declared roots; JS/TS/Python syntax plus Clojure reader function forms and literal HTML; quoted forms separate; macro/dynamic/compiler/runtime and opaque contracts unproved' : multi ? 'complete explicit directory/file roots; JS/TS/Python AST and HTML declarations; SQL/GraphQL/YAML contracts and CSS unanalyzed; runtime/generated behavior unproved' : python ? 'complete declared roots; JS/TS and Python AST bodies plus HTML declarations; opaque assets and generated/runtime behavior unproved' : mixed ? 'complete declared roots; script syntax and HTML declarations; opaque assets and runtime/generated behavior unproved' : 'declared source slices and literal inline scripts only',
        repositoryWideReviewComplete: false, semanticDuplicationProofEstablished: false,
        behavioralAcceptanceEstablished: false, sourceExecuted: false,
        dynamicInterpolationsExecuted: false, externalScriptsLoaded: false };
}
module.exports = { analyze, analyzeHTML, analyzePython, analyzeClojure, analyzeTemplate, analyzeTemplateLiteral, checkAudit, AuditError };
if (require.main === module) {
    try {
        const args = process.argv.slice(2);
        need(args.length === 0 || (args.length === 2 && args[0] === '--packet'), 'arguments_invalid');
        const implementationRoot = path.resolve(__dirname, '..');
        // The retained harness ships this entire boundary into an isolated workspace.
        const repositoryRoot = implementationRoot;
        const packetPath = path.resolve(repositoryRoot, args[1] || 'scripts/application-function-audit.json');
        process.stdout.write(JSON.stringify(checkAudit({ repositoryRoot, implementationRoot, packetPath })) + '\n');
    }
    catch (error) {
        process.stderr.write(JSON.stringify({ status: 'refused', code: error instanceof AuditError ? error.code : 'function_audit.input_unavailable' }) + '\n');
        process.exitCode = 1;
    }
}
