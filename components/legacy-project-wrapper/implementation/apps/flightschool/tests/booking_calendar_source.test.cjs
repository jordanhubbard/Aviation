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
  const elements = {};
  let document, calendar, now = 0;
  const element = tag => {
    const classes = new Set(), attributes = {};
    const e = {tagName: tag, children: [], style: {setProperty(k, v) { this[k] = v; }}, dataset: {},
      scrollLeft: 0, classList: {add(...names) { names.forEach(x => classes.add(x)); }, contains(x) { return classes.has(x); }},
      appendChild(child) { this.children.push(child); child.parentElement = this; },
      setAttribute(k, v) { attributes[k] = String(v); }, getAttribute(k) { return attributes[k] ?? null; },
      contains(child) { return child === this || this.children.some(x => x.contains?.(child)); },
      querySelector(selector) { assert.equal(selector, '.calendar-scroll'); return this.children.find(x => x.className === 'calendar-scroll') ?? null; },
      focus() { document.activeElement = this; }};
    let id;
    Object.defineProperty(e, 'id', {get() { return id; }, set(value) { id = value; elements[value] = this; }});
    if (tag === 'td') cells.push(e);
    return e;
  };
  for (const id of ['calendar-widget', 'start_time', 'start-time-local', 'calendar-datetime-start',
    'calendar-datetime-end', 'duration', 'duration-local', 'notes', 'booking-current-time']) {
    elements[id] = element(id === 'calendar-widget' ? 'div' : id === 'booking-current-time' ? 'time' : 'input');
    elements[id].id = id; elements[id].value = '';
  }
  elements['booking-current-time'].dateTime = '2026-11-23T10:00:00+00:00';
  Object.assign(elements, {aircraft_id: control(aircraft), instructor_id: control(instructor),
    'cal-prev': {}, 'cal-next': {}});
  Object.defineProperty(elements['calendar-widget'], 'innerHTML', {set(value) {
    assert.equal(value, ''); cells.length = 0; this.children.length = 0;
  }});
  let ready;
  document = {activeElement: null, createElement: element, getElementById(id) { assert(Object.hasOwn(elements, id)); return elements[id]; },
    querySelector(selector) { assert.equal(selector, 'form'); return null; },
    addEventListener(event, callback) { assert.equal(event, 'DOMContentLoaded'); assert.equal(ready, undefined); ready = callback; }};
  const window = {};
  const context = vm.createContext({document, window, Date: Clock, performance: {now: () => now}});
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
    context.__ObservedCalendar = class extends window.WeekCalendar {
      constructor(...args) { super(...args); calendar = this; }
    };
    vm.runInContext('WeekCalendar = globalThis.__ObservedCalendar;', context, {timeout: 1000});
    vm.runInContext(inline, context, {timeout: 1000});
    assert.equal(typeof ready, 'function'); ready();
    assert.equal(context.injected, undefined);
  } else calendar = new window.WeekCalendar('calendar-widget', () => assert.fail('selection was not requested'), {bookingBlocks: input});
  assert.equal(cells.length, 147);
  Object.defineProperty(cells, 'change', {value(id, value) {
    const input = elements[id]; assert(input); input.value = value;
    assert.equal(typeof listeners.get(input), 'function', 'actual template must own the selection listener');
    listeners.get(input)();
  }});
  Object.defineProperties(cells, {
    calendar: {value: calendar}, elements: {value: elements}, document: {value: document},
    advanceClock: {value(ms) { now += ms; }},
  });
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

test('week navigation is non-submitting and owns a labelled focusable scroll region', () => {
  const h = render(blocks, '41', '72', true), e = h.elements;
  assert.equal(e['cal-prev'].type, 'button'); assert.equal(e['cal-next'].type, 'button');
  const scroll = e['calendar-widget-scroll'];
  assert(scroll); assert.equal(scroll.tabIndex, 0); assert.equal(scroll.getAttribute('role'), 'region');
  assert.equal(scroll.getAttribute('aria-label'), 'Weekly booking calendar');
  assert.equal(scroll.getAttribute('aria-describedby'), e['calendar-widget-help'].id);
  assert.equal(scroll.children[0].tagName, 'table');
});

test('redraw and week navigation preserve scroll focus and the existing draft', () => {
  const h = render(blocks, '41', '72', true), e = h.elements;
  const draft = ['calendar-datetime-start', 'calendar-datetime-end', 'duration', 'start_time', 'notes'];
  for (const id of draft) e[id].value = 'unchanged-' + id;
  const before = draft.map(id => e[id].value);
  assert(e['calendar-widget-scroll'], 'calendar owns a horizontal scroll region');
  e['calendar-widget-scroll'].scrollLeft = 390; e['calendar-widget-scroll'].focus();
  h.change('aircraft_id', '999');
  assert.equal(e['calendar-widget-scroll'].scrollLeft, 390);
  assert.equal(h.document.activeElement, e['calendar-widget-scroll']);
  e['cal-next'].focus(); const start = +h.calendar.currentStart; e['cal-next'].onclick();
  assert.equal(+h.calendar.currentStart - start, 7 * 86400000);
  assert.equal(h.document.activeElement, e['cal-next']);
  assert.equal(e['calendar-widget-scroll'].scrollLeft, 390);
  assert.deepEqual(draft.map(id => e[id].value), before);
  assert.equal(e.aircraft_id.value, '999'); assert.equal(e.instructor_id.value, '72');
});

const slot = (h, time) => h.find(c => c.dataset.datetime === '2026-11-28T' + time + ':00.000Z');
const touch = (h, time, action, x = 10, y = 10) => {
  const cell = slot(h, time); assert(cell);
  assert.equal(typeof cell['onpointer' + action], 'function');
  cell['onpointer' + action]({pointerType: 'touch', pointerId: 7, clientX: x, clientY: y, preventDefault() {}});
};
test('Saturday touch endpoints preserve inclusive duration and horizontal scroll', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  assert(e['calendar-widget-scroll'], 'calendar owns a horizontal scroll region');
  e['calendar-widget-scroll'].scrollLeft = 390;
  touch(h, '10:00', 'down'); touch(h, '10:00', 'up');
  assert.equal(e.duration.value, 30);
  touch(h, '11:00', 'down'); touch(h, '11:00', 'up');
  assert.equal(e.duration.value, 90);
  assert.equal(e['calendar-datetime-start'].value, '2026-11-28T10:00:00.000Z');
  assert.equal(e['calendar-datetime-end'].value, '2026-11-28T11:00:00.000Z');
  assert.equal(e['calendar-widget-scroll'].scrollLeft, 390);
  const draft = e.start_time.value;
  // Compatibility mouse events after touch must not replace the selected range.
  slot(h, '12:00').onmousedown({button: 0}); slot(h, '12:00').onmouseup();
  assert.equal(e.start_time.value, draft); assert.equal(e.duration.value, 90);
});
test('touch pan and cancellation leave draft and selection unchanged', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  touch(h, '10:00', 'down'); touch(h, '10:00', 'move', 45); touch(h, '10:00', 'up', 45);
  assert.equal(e.start_time.value, ''); assert.equal(h.calendar.selectedStart, null);
  touch(h, '10:00', 'down'); touch(h, '10:00', 'cancel'); touch(h, '10:00', 'up');
  assert.equal(e.start_time.value, ''); assert.equal(h.calendar.selectedStart, null);
});
test('desktop mouse drag remains available after the touch compatibility window', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  touch(h, '10:00', 'down'); touch(h, '10:00', 'up');
  h.advanceClock(1000);
  slot(h, '12:00').onmousedown({button: 0});
  slot(h, '13:00').onmouseenter();
  slot(h, '13:00').onmouseup();
  assert.equal(e.start_time.value, '2026-11-28T12:00');
  assert.equal(e.duration.value, 90);
  assert.equal(h.calendar.isDragging, false);
});
test('selected occupied slots retain their resource color and occupied cue', () => {
  const h = render(blocks, '41', '72', true);
  const first = () => h.find(c => c.dataset.datetime === '2026-11-23T10:00:00.000Z');
  assert.equal(first().classList.contains('calendar-booked'), true);
  first().onmousedown({button: 0}); first().onmouseup();
  assert.equal(first().classList.contains('bg-primary'), true);
  assert.equal(first().classList.contains('calendar-booked'), true);
  assert.equal(first().style.backgroundColor, '#cce5ff');
  assert.equal(first().style['--calendar-booking-color'], '#cce5ff');
});

test('single selected slot displays its exclusive end without changing inclusive fields', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  slot(h, '10:00').onmousedown({button: 0}); slot(h, '10:00').onmouseup();
  assert.equal(e.duration.value, 30);
  assert.equal(e['calendar-datetime-end'].value, '2026-11-28T10:00:00.000Z');
  assert.equal(e['duration-local'].textContent, 'Selected: 30 minutes (2026-11-28 10:00 UTC to 2026-11-28 10:30 UTC)');
});

test('multiple selected slots display the complete elapsed interval', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  e.notes.value = 'unchanged summary draft';
  slot(h, '10:00').onmousedown({button: 0}); slot(h, '11:00').onmouseenter(); slot(h, '11:00').onmouseup();
  assert.equal(e.duration.value, 90);
  assert.equal(e['calendar-datetime-end'].value, '2026-11-28T11:00:00.000Z');
  assert.equal(e['duration-local'].textContent, 'Selected: 90 minutes (2026-11-28 10:00 UTC to 2026-11-28 11:30 UTC)');
  assert.equal(e.notes.value, 'unchanged summary draft');
});

test('reverse mouse selection displays the same complete interval', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  slot(h, '11:00').onmousedown({button: 0}); slot(h, '10:00').onmouseenter(); slot(h, '10:00').onmouseup();
  assert.equal(e.duration.value, 90);
  assert.equal(e['calendar-datetime-start'].value, '2026-11-28T10:00:00.000Z');
  assert.equal(e['calendar-datetime-end'].value, '2026-11-28T11:00:00.000Z');
  assert.equal(e['duration-local'].textContent, 'Selected: 90 minutes (2026-11-28 10:00 UTC to 2026-11-28 11:30 UTC)');
});

test('summary callback advances the complete date after offset-normalized midnight', () => {
  const h = render(blocks, '41', '0', true), e = h.elements;
  // Direct callback-boundary fixture: these instants are outside rendered hours.
  h.calendar.selectedStart = new Date('2026-11-29T07:30:00+08:00');
  h.calendar.selectedEnd = new Date('2026-11-29T07:30:00+08:00');
  h.calendar.notifySelection();
  assert.equal(e.duration.value, 30);
  assert.equal(e['calendar-datetime-end'].value, '2026-11-28T23:30:00.000Z');
  assert.equal(e['duration-local'].textContent, 'Selected: 30 minutes (2026-11-28 23:30 UTC to 2026-11-29 00:00 UTC)');
});

test('actual template displays the explicit UTC current-time attribute', () => {
  const h = render(blocks, '41', '72', true);
  assert.equal(h.elements['booking-current-time'].textContent, '2026-11-23 10:00 UTC');
  assert.equal(h.elements['booking-current-time'].dateTime, '2026-11-23T10:00:00+00:00');
});
