'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path'), vm = require('node:vm'), fs = require('node:fs'), crypto = require('node:crypto');
const parse5 = require('parse5');
const input = process.env.AVIATION_AUDIT_LOG_FIXTURE;
assert(input && path.isAbsolute(input), 'explicit fresh route-test fixture required');
const fd = fs.openSync(input, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW), raw = Buffer.alloc(131073);
let size;
try { assert(fs.fstatSync(fd).isFile()); size = fs.readSync(fd, raw, 0, raw.length, 0); }
finally { fs.closeSync(fd); }
assert(size <= 131072, 'fixture bound');
const fixture = JSON.parse(raw.subarray(0, size).toString('utf8')), nodes = [];
assert.equal(fixture.schema, 'aviation/flightschool-audit-fixture@2');
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.equal(fixture.producerSHA256, sha(path.join(__dirname, 'audit_log_source.py')));
assert.deepEqual(Object.keys(fixture.sources).sort(), ['app/models.py', 'app/routes/admin.py', 'app/templates/admin/audit_logs.html', 'audit-openapi.json']);
const root = process.env.AVIATION_AUDIT_LOG_SOURCE || path.resolve(__dirname, '..');
for (const [name, hash] of Object.entries(fixture.sources)) assert.equal(hash, sha(path.join(root, name)), 'current source binding');
function visit(node) { nodes.push(node); for (const child of node.childNodes || []) visit(child); }
visit(parse5.parse(fixture.html));
const scripts = nodes.filter(n => n.tagName === 'script'); assert.equal(scripts.length, 1);
const script = scripts[0].childNodes.map(n => n.value || '').join('');
const attributes = node => Object.fromEntries((node.attrs || []).map(a => [a.name, a.value]));
const buttons = nodes.filter(n => n.tagName === 'button' && Object.hasOwn(attributes(n), 'data-audit-changes'));
assert.equal(buttons.length, 2);
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return {promise, resolve, reject}; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const encode = value => new TextEncoder().encode(value);
function reply(value = fixture.reply, options = {}) {
  const chunks = options.chunks || [encode(JSON.stringify(value))];
  const stats = {reads: 0, cancelled: 0, released: 0, bodyCancelled: 0};
  const reader = {
    async read() {
      if (options.readError) throw new Error('PRIVATE_READ_DIAGNOSTIC');
      const index = stats.reads++;
      return index < chunks.length ? {done: false, value: chunks[index]} : {done: true};
    },
    async cancel() { stats.cancelled++; if (options.cancel) return options.cancel(); },
    releaseLock() { stats.released++; }
  };
  return {stats, ok: (options.status || 200) === 200, status: options.status || 200,
    headers: {get() { return options.type || 'application/json; charset=utf-8'; }},
    body: {getReader() { return reader; }, async cancel() { stats.bodyCancelled++; if (options.cancel) return options.cancel(); }}};
}
function mount(fetcher = async () => reply()) {
  let focused=null;const scrolled=[];
  const elements = {}, calls = [];
  const make = () => {
    const handlers = new Map();
    const element = {hidden: true, textContent: '', focus() { focused=this; }, scrollIntoView() { scrolled.push(this); }, addEventListener(event, fn) { assert(!handlers.has(event)); handlers.set(event, fn); },
      click() { assert.equal(typeof handlers.get('click'), 'function'); handlers.get('click')(); }};
    Object.defineProperty(element, 'innerHTML', {set() { assert.fail('changes must use a text sink'); }});
    return element;
  };
  for (const id of ['auditChanges', 'changesHeading', 'changesContent', 'closeChanges']) elements[id] = make();
  const controls = buttons.map(node => {
    const a = attributes(node), button = make();
    button.dataset = {recordId: a['data-record-id'], changesUrl: a['data-changes-url']}; return button;
  });
  const context = vm.createContext({URL, AbortController, Uint8Array, TextEncoder, TextDecoder,
    window: {location: {href: 'https://fixture.invalid/admin/audit-logs', origin: 'https://fixture.invalid'}},
    document: {getElementById(id) { assert(Object.hasOwn(elements, id)); return elements[id]; },
      querySelectorAll(selector) { assert.equal(selector, 'button[data-audit-changes]'); return controls; }},
    fetch(url, options) { calls.push({url, options}); return fetcher(url, options); }});
  vm.runInContext(script, context, {timeout: 1000});
  return {controls, calls, elements, scrolled, get focused() { return focused; }, get text() { return elements.changesContent.textContent; },
    get heading() { return elements.changesHeading.textContent; }, get hidden() { return elements.auditChanges.hidden; },
    close() { elements.closeChanges.click(); }};
}
test('rendered controls contain only escaped record URLs and no executable attributes', () => {
  for (const node of nodes) for (const name of Object.keys(attributes(node))) assert(!/^on/i.test(name));
  assert.equal(nodes.filter(n => n.tagName === 'img').length, 0);
  assert.deepEqual(buttons.map(b => attributes(b)['data-changes-url']), ['/admin/audit-logs/2/changes', '/admin/audit-logs/1/changes']);
});
test('gesture reads the selected actual route reply and displays literal changes', async () => {
  const response = reply(), ui = mount(async () => response);
  assert.equal(ui.calls.length, 0); ui.controls[1].click(); assert.equal(ui.text, 'Loading changes…'); await flush();
  assert.equal(ui.heading, 'Audit record 1'); assert.equal(ui.hidden, false);
  assert.equal(ui.text, JSON.stringify(fixture.reply.changes, null, 2)); assert.equal(response.stats.released, 1);
  const call = ui.calls[0]; assert.equal(call.url, 'https://fixture.invalid/admin/audit-logs/1/changes');
  assert.equal(call.options.redirect, 'error'); assert.equal(call.options.cache, 'no-store'); assert.equal(call.options.credentials, 'same-origin');
});
test('split UTF8 chunks and known null/empty/scalar values remain data', async () => {
  for (const changes of [fixture.reply.changes, null, '', false, 0, [], {}]) {
    const bytes = encode(JSON.stringify({changes}));
    const response = reply({}, {chunks: [bytes.subarray(0, 3), bytes.subarray(3, bytes.length - 1), bytes.subarray(bytes.length - 1)]});
    const ui = mount(async () => response); ui.controls[0].click(); await flush();
    assert.equal(ui.text, JSON.stringify(changes, null, 2)); assert.equal(response.stats.released, 1);
  }
});
test('selection aborts/fences an old read without starting or replaying another', async () => {
  const old = deferred(); let count = 0;
  const ui = mount(async () => ++count === 1 ? old.promise : reply({changes: 'current'}));
  ui.controls[0].click(); ui.controls[1].click(); assert.equal(ui.calls.length, 1); assert.equal(ui.calls[0].options.signal.aborted, true);
  assert.equal(ui.heading, 'Audit record 1'); assert.match(ui.text, /previous read/);
  old.resolve(reply({changes: 'STALE'})); await flush(); assert(!ui.text.includes('STALE')); assert.equal(ui.calls.length, 1);
  ui.controls[1].click(); await flush(); assert.equal(ui.calls.length, 2); assert.equal(ui.text, '"current"');
});
test('closing clears data and fences late publication', async () => {
  const old = deferred(), ui = mount(() => old.promise);
  ui.controls[0].click(); ui.close(); assert.equal(ui.text, ''); assert.equal(ui.hidden, true);
  assert.equal(ui.calls[0].options.signal.aborted, true); old.resolve(reply()); await flush(); assert.equal(ui.text, ''); assert.equal(ui.hidden, true);
});
test('unsettled body cancellation keeps capacity until another explicit gesture', async () => {
  const cancelled = deferred(), response = reply({}, {type: 'text/html', cancel: () => cancelled.promise}); let count = 0;
  const ui = mount(async () => ++count === 1 ? response : reply({changes: 'new'}));
  ui.controls[0].click(); await flush(); assert.equal(response.stats.cancelled, 1);
  ui.controls[1].click(); assert.equal(ui.calls.length, 1); cancelled.resolve(); await flush(); assert.equal(ui.calls.length, 1);
  ui.controls[1].click(); await flush(); assert.equal(ui.text, '"new"'); assert.equal(ui.calls.length, 2);
});
test('HTTP missing/limit/failure states stay distinct and error bodies are cancelled unread', async () => {
  for (const [status, message] of [[404, 'This audit record is unavailable.'], [413, "Changes exceed this viewer's limit."], [503, 'Audit changes are unavailable. Click View Changes to try again.']]) {
    const response = reply({error: 'PRIVATE_RESPONSE'}, {status}), ui = mount(async () => response);
    ui.controls[0].click(); await flush(); assert.equal(ui.text, message); assert.equal(response.stats.bodyCancelled, 1); assert.equal(response.stats.reads, 0);
  }
});
test('malformed shape, JSON, UTF8 and nonfinite values do not publish raw diagnostics', async () => {
  for (const chunks of [[encode('{')], [new Uint8Array([0xc3, 0x28])], [encode('null')], [encode('{"other":1}')],
    [encode('{"changes":0,"extra":1}')], [encode('{"changes":1e9999}')]]) {
    const response = reply({}, {chunks}), ui = mount(async () => response); ui.controls[0].click(); await flush();
    assert.equal(ui.text, 'Audit changes are unavailable. Click View Changes to try again.'); assert.equal(response.stats.released, 1);
  }
});
test('byte and chunk-read bounds refuse rather than displaying partial values', async () => {
  for (const chunks of [[new Uint8Array(131073)], Array.from({length: 1024}, () => new Uint8Array())]) {
    const response = reply({}, {chunks}), ui = mount(async () => response); ui.controls[0].click(); await flush();
    assert.equal(ui.text, "Changes exceed this viewer's limit."); assert.equal(response.stats.cancelled, 1); assert.equal(response.stats.released, 1);
    assert(response.stats.reads <= 1024);
  }
});
test('depth, value count and formatted-output limits remain visible', async () => {
  let deep = 0; for (let i = 0; i < 65; i++) deep = [deep];
  let formatted = Array(2000).fill(0); for (let i = 0; i < 60; i++) formatted = [formatted];
  for (const changes of [deep, Array(8192).fill(0), formatted]) {
    const ui = mount(async () => reply({changes})); ui.controls[0].click(); await flush(); assert.equal(ui.text, "Changes exceed this viewer's limit.");
  }
});
test('network/read/cleanup errors remain fixed and allow an explicit later read', async () => {
  for (const failure of [async () => { throw new Error('PRIVATE_FETCH'); }, async () => reply({}, {readError: true}),
    async () => reply({}, {type: 'text/html', cancel: async () => { throw new Error('PRIVATE_CANCEL'); }})]) {
    let count = 0; const ui = mount(async () => ++count === 1 ? failure() : reply({changes: 'retry'}));
    ui.controls[0].click(); await flush(); assert.equal(ui.text, 'Audit changes are unavailable. Click View Changes to try again.');
    assert.equal(ui.calls.length, 1); ui.controls[0].click(); await flush(); assert.equal(ui.text, '"retry"');
  }
});
test('cross-origin control URLs refuse before fetch', async () => {
  const ui = mount(); ui.controls[0].dataset.changesUrl = 'https://other.invalid/changes';
  ui.controls[0].click(); await flush(); assert.equal(ui.calls.length, 0); assert.match(ui.text, /unavailable/);
});

test('explicit reads focus visible output and close restores the selected record without replay', async () => {
  const old=deferred(),ui=mount(()=>old.promise);
  ui.controls[0].click();assert.equal(ui.focused,ui.elements.changesHeading);
  assert.equal(ui.scrolled.at(-1),ui.elements.auditChanges);
  ui.controls[1].click();assert.equal(ui.focused,ui.elements.changesHeading);assert.equal(ui.calls.length,1);
  ui.close();assert.equal(ui.focused,ui.controls[1]);assert.equal(ui.hidden,true);
  old.resolve(reply());await flush();assert.equal(ui.hidden,true);assert.equal(ui.calls.length,1);
});
