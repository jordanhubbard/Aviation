'use strict';
// Actual calendar source in a synthetic DOM; no browser, network or booking writes.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const root = process.env.AVIATION_BOOKING_SOURCE || path.resolve(__dirname, '..');
const python = process.env.AVIATION_AUDIT_PYTHON;
assert(python && path.isAbsolute(python), 'explicit audit Python required');
const fixture = spawnSync(python, ['-I', '-S', '-B', path.join(__dirname, 'booking_calendar_source.py'), '--emit-fixture'],
  {encoding: 'utf8', env: {...process.env}, timeout: 5000, maxBuffer: 65536});
assert.ifError(fixture.error); assert.equal(fixture.signal, null); assert.equal(fixture.status, 0); assert.equal(fixture.stderr, '');
const blocks = JSON.parse(fixture.stdout);
assert.equal(blocks.length, 2);
const code = fs.readFileSync(path.join(root, 'app/static/calendar.js'), 'utf8');
const template = fs.readFileSync(path.join(root, 'app/templates/booking/book.html'), 'utf8');
const RealDate = Date;
class Clock extends RealDate { constructor(...args) { super(...(args.length ? args : ['2026-11-23T10:00:00Z'])); } }
function render(input, aircraft = '41', instructor = '72', runTemplate = false) {
  const cells = [];
  const listeners = new Map();
  const control = value => ({value, addEventListener(event, callback) {
    assert.equal(event, 'change'); assert(!listeners.has(this)); listeners.set(this, callback);
  }});
  const element = tag => {
    const e = {tagName: tag, children: [], style: {}, dataset: {}, classList: {add() {}},
      appendChild(child) { this.children.push(child); }};
    if (tag === 'td') cells.push(e);
    return e;
  };
  const elements = {'calendar-widget': element('div'), aircraft_id: control(aircraft),
    instructor_id: control(instructor), 'cal-prev': {}, 'cal-next': {},
    start_time: element('input'), 'start-time-local': element('small')};
  Object.defineProperty(elements['calendar-widget'], 'innerHTML', {set(value) { assert.equal(value, ''); cells.length = 0; }});
  let ready;
  const document = {createElement: element, getElementById(id) { assert(Object.hasOwn(elements, id)); return elements[id]; },
    querySelector(selector) { assert.equal(selector, 'form'); return null; },
    addEventListener(event, callback) { assert.equal(event, 'DOMContentLoaded'); assert.equal(ready, undefined); ready = callback; }};
  const window = {};
  const context = vm.createContext({document, window, Date: Clock});
  vm.runInContext(code, context, {timeout: 1000});
  if (runTemplate) {
    // The complete inline fragment is concrete after one independently tested
    // data-slot replacement. This is not a full Jinja render or browser sandbox.
    const fragments = [...template.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.equal(fragments.length, 1);
    const slot = '{{ booking_blocks|tojson }}';
    assert.equal(fragments[0][1].split(slot).length, 2);
    const inline = fragments[0][1].replace(slot, () => JSON.stringify(input).replace(/</g, '\\u003c'));
    assert(!/\{[{%]/.test(inline));
    context.WeekCalendar = window.WeekCalendar;
    vm.runInContext(inline, context, {timeout: 1000});
    assert.equal(typeof ready, 'function'); ready();
    assert.equal(context.injected, undefined);
  } else new window.WeekCalendar('calendar-widget', () => assert.fail('selection was not requested'), {bookingBlocks: input});
  assert.equal(cells.length, 147);
  Object.defineProperty(cells, 'change', {value(id, value) {
    const input = elements[id]; assert(input); input.value = value;
    assert.equal(typeof listeners.get(input), 'function', 'actual template must own the selection listener');
    listeners.get(input)();
  }});
  return cells;
}
const painted = cells => cells.filter(c => c.style.backgroundColor).map(c => [c.dataset.datetime, c.style.backgroundColor]);
const expected = color => [['2026-11-23T10:00:00.000Z', color], ['2026-11-23T10:30:00.000Z', color]];
test('actual route aircraft rows highlight their selected resource', () => assert.deepEqual(painted(render([blocks[0]])), expected('#ffcccc')));
test('actual route instructor rows highlight their selected resource', () => assert.deepEqual(painted(render([blocks[1]])), expected('#cce5ff')));
test('coexisting rows preserve instructor color precedence', () => assert.deepEqual(painted(render(blocks)), expected('#cce5ff')));
test('other resources remain unpainted even when the other kind shares its id', () => assert.deepEqual(painted(render(blocks, '72', '41')), []));
test('unselected resource controls remain unpainted', () => assert.deepEqual(painted(render(blocks, '', '0')), []));
test('half-open intervals exclude adjacent slots', () => {
  const cells = render([blocks[0]]);
  for (const time of ['09:30', '11:00']) assert.equal(cells.find(c => c.dataset.datetime === `2026-11-23T${time}:00.000Z`).style.backgroundColor, undefined);
  assert.deepEqual(painted(cells), expected('#ffcccc'));
});
test('partial overlap highlights both intersecting slots', () => assert.deepEqual(painted(render([{...blocks[0], start: '2026-11-23T10:15:00Z', end: '2026-11-23T10:45:00Z'}])), expected('#ffcccc')));
test('unknown kinds do not borrow another resource identity', () => assert.deepEqual(painted(render([{...blocks[0], type: 'other'}])), []));
test('legacy-looking fields cannot bypass the explicit type', () => assert.deepEqual(painted(render([{type: 'other', aircraft_id: 41, instructor_id: 72, start: blocks[0].start, end: blocks[0].end}])), []));
test('actual concrete template fragment renders the route data', () => assert.deepEqual(painted(render(blocks, '41', '72', true)), expected('#cce5ff')));
test('aircraft selection changes repaint and restore the matching occupied slots', () => {
  const cells = render(blocks, '41', '0', true);
  assert.deepEqual(painted(cells), expected('#ffcccc'));
  cells.change('aircraft_id', '999'); assert.deepEqual(painted(cells), []);
  cells.change('aircraft_id', '41'); assert.deepEqual(painted(cells), expected('#ffcccc'));
});
test('instructor selection changes repaint without borrowing aircraft ids', () => {
  const cells = render(blocks, '', '0', true);
  assert.deepEqual(painted(cells), []);
  cells.change('instructor_id', '72'); assert.deepEqual(painted(cells), expected('#cce5ff'));
  cells.change('instructor_id', '41'); assert.deepEqual(painted(cells), []);
});
