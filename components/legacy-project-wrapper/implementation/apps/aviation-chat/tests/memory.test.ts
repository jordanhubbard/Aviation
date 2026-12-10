import { test, vi, afterEach } from 'vitest';
import assert from 'node:assert/strict';
import { appendTurn, getHistory } from '../src/memory';

test('different tuples with the same colon-joined spelling retain separate history', () => {
  appendTurn('pilot:weather', 'chat', 'user', 'first scope', 'default');
  assert.deepEqual(getHistory('pilot', 'weather', 'chat:default'), []);
  appendTurn('pilot', 'weather', 'assistant', 'second scope', 'chat:default');
  assert.deepEqual(getHistory('pilot:weather', 'chat', 'default'), [{ role: 'user', content: 'first scope' }]);
  assert.deepEqual(getHistory('pilot', 'weather', 'chat:default'), [{ role: 'assistant', content: 'second scope' }]);
});

test('moving a separator between user and application does not merge scopes', () => {
  appendTurn('split:user', 'app', 'user', 'original', 'thread');
  assert.deepEqual(getHistory('split', 'user:app', 'thread'), []);
});

test('quotes, backslashes and Unicode round-trip as distinct tuple components', () => {
  const first = ['pilot"\\雪', 'chat:é', 'conversation:🛩'] as const;
  const other = ['pilot"\\雪:chat', 'é', 'conversation:🛩'] as const;
  appendTurn(first[0], first[1], 'user', 'retained Unicode scope', first[2]);
  assert.deepEqual(getHistory(...first), [{ role: 'user', content: 'retained Unicode scope' }]);
  assert.deepEqual(getHistory(...other), []);
});

test('omitted, empty and literal default conversation IDs preserve the existing alias', () => {
  appendTurn('default-alias', 'chat', 'user', 'first');
  appendTurn('default-alias', 'chat', 'assistant', 'second', '');
  const expected = [{ role: 'user', content: 'first' }, { role: 'assistant', content: 'second' }];
  for (const conversation of [undefined, '', 'default']) {
    assert.deepEqual(getHistory('default-alias', 'chat', conversation), expected);
  }
});

test('the same user and application keep different conversations separate', () => {
  appendTurn('conversation-owner', 'chat', 'user', 'one', 'one');
  appendTurn('conversation-owner', 'chat', 'assistant', 'two', 'two');
  assert.deepEqual(getHistory('conversation-owner', 'chat', 'one'), [{ role: 'user', content: 'one' }]);
  assert.deepEqual(getHistory('conversation-owner', 'chat', 'two'), [{ role: 'assistant', content: 'two' }]);
});

test('rolling twenty-turn retention remains independent between scopes', () => {
  appendTurn('rolling', 'chat', 'user', 'unrelated retained turn', 'other');
  for (let index = 0; index < 35; index++) {
    appendTurn('rolling', 'chat', index % 2 ? 'assistant' : 'user', String(index), 'active');
  }
  assert.deepEqual(getHistory('rolling', 'chat', 'active').map(turn => turn.content),
    Array.from({ length: 20 }, (_, index) => String(index + 15)));
  assert.deepEqual(getHistory('rolling', 'chat', 'other'), [{ role: 'user', content: 'unrelated retained turn' }]);
});

// Fresh module stores and synthetic clocks keep these controls isolated from users.
afterEach(() => vi.unstubAllGlobals());
async function fresh() { vi.resetModules(); return import('../src/memory'); }
test('643 preceding: returned arrays cannot mutate retained history', async () => {
  const m = await fresh(); m.appendTurn('array-owner', 'chat', 'user', 'kept');
  m.getHistory('array-owner', 'chat').push({ role: 'assistant', content: 'injected' });
  assert.deepEqual(m.getHistory('array-owner', 'chat'), [{ role: 'user', content: 'kept' }]);
});
test('643 preceding: returned turns cannot mutate retained content', async () => {
  const m = await fresh(); m.appendTurn('turn-owner', 'chat', 'user', 'kept');
  m.getHistory('turn-owner', 'chat')[0].content = 'injected';
  assert.equal(m.getHistory('turn-owner', 'chat')[0].content, 'kept');
});
test('643 preceding: inactive history expires at the idle boundary', async () => {
  let now = 0; vi.stubGlobal('performance', { now: () => now });
  const m = await fresh(); m.appendTurn('expiry-owner', 'chat', 'user', 'kept');
  now = 1800000; assert.deepEqual(m.getHistory('expiry-owner', 'chat'), []);
});
test('643 preceding: a 129th unexpired scope refuses without evicting existing history', async () => {
  const m = await fresh();
  for (let i = 0; i < 128; i++) m.appendTurn('capacity-' + i, 'chat', 'user', 'kept');
  assert.throws(() => m.appendTurn('capacity-overflow', 'chat', 'user', 'refused'));
  assert.equal(m.getHistory('capacity-0', 'chat')[0].content, 'kept');
  assert.deepEqual(m.getHistory('capacity-overflow', 'chat'), []);
});

function ready(result: ReturnType<ReturnType<typeof import('../src/memory').createHistoryStore>['beginHistory']>) {
  assert.equal(result.status, 'ready'); if (result.status !== 'ready') throw Error('Fixture admission failed'); return result.operation;
}
test('643 reservations atomically commit once; settled tokens cannot touch a newer operation', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore();
  const a = ready(m.beginHistory('u', 'a', 'one')); assert.deepEqual(m.getHistory('u', 'a'), []);
  a.commit('two'); assert.deepEqual(m.getHistory('u', 'a').map(t => t.content), ['one', 'two']);
  const b = ready(m.beginHistory('u', 'a', 'three')); a.cancel(); assert.throws(() => a.commit('old'));
  assert.equal(m.beginHistory('u', 'a', 'overlap').status, 'busy');
  b.commit('four'); b.cancel(); assert.deepEqual(m.getHistory('u', 'a').map(t => t.content), ['one', 'two', 'three', 'four']);
});
test('643 active default aliases reject overlapping begin and direct append past expiry', async () => {
  const { createHistoryStore } = await fresh(); let time = 0; const m = createHistoryStore(() => time);
  const a = ready(m.beginHistory('u', 'a', 'one')); time = 3600000;
  for (const id of [undefined, '', 'default']) {
    assert.equal(m.beginHistory('u', 'a', 'two', id).status, 'busy');
    assert.throws(() => m.appendTurn('u', 'a', 'user', 'two', id));
  }
  a.commit('reply'); assert.deepEqual(m.getHistory('u', 'a').map(t => t.content), ['one', 'reply']);
});
test('643 failed empty reservations release slots and bytes without retaining tombstones', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore();
  for (let i = 0; i < 512; i++) { const a = ready(m.beginHistory('u-' + i, 'a', 'question')); a.cancel(); a.cancel(); }
  const a = ready(m.beginHistory('final', 'a', 'question')); a.commit('answer');
  assert.equal(m.getHistory('final', 'a').length, 2);
});
test('643 invalid commits preserve prior turns and hold reservation until cancellation', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore(); m.appendTurn('u', 'a', 'assistant', 'prior');
  const a = ready(m.beginHistory('u', 'a', 'new')); a.history[0].content = 'injected'; a.history.length = 0;
  for (const content of [null, 12, {}, '雪'.repeat(21846)]) assert.throws(() => a.commit(content as string));
  assert.deepEqual(m.getHistory('u', 'a'), [{ role: 'assistant', content: 'prior' }]);
  assert.equal(m.beginHistory('u', 'a', 'new').status, 'busy'); a.cancel();
  ready(m.beginHistory('u', 'a', 'retry')).cancel();
});
test('643 reservation byte capacity is global, includes Unicode and reopens after cancellation', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore(); const operations = [];
  let refusal = '';
  for (let i = 0; i < 128; i++) {
    const a = m.beginHistory('u-' + i, 'a', '雪'.repeat(32768));
    if (a.status !== 'ready') { refusal = a.status; break; } operations.push(a.operation);
  }
  assert.equal(refusal, 'capacity'); assert.ok(operations.length > 1 && operations.length < 100);
  operations[0].cancel(); const replacement = ready(m.beginHistory('replacement', 'a', '雪'.repeat(32768)));
  replacement.commit('雪'.repeat(21845) + 'x');
  for (const a of operations.slice(1)) a.cancel();
  assert.equal(m.getHistory('replacement', 'a').length, 2);
});
test('643 direct retained-byte capacity refuses growth without losing accepted turns', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore(); const text = '雪'.repeat(43690) + 'xx';
  for (let scope = 0; scope < 3; scope++) for (let turn = 0; turn < 20; turn++) m.appendTurn('u-' + scope, 'a', 'user', text);
  let accepted = 0;
  for (; accepted < 20; accepted++) { try { m.appendTurn('overflow', 'a', 'user', text); } catch { break; } }
  assert.ok(accepted > 0 && accepted < 20);
  assert.equal(m.getHistory('u-0', 'a').length, 20); assert.equal(m.getHistory('overflow', 'a').length, accepted);
  assert.throws(() => m.appendTurn('new', 'a', 'assistant', text));
});
test('643 reads extend idle TTL, exact boundary expires and expired scopes release capacity', async () => {
  const { createHistoryStore } = await fresh(); let time = 0; const m = createHistoryStore(() => time);
  for (let i = 0; i < 128; i++) m.appendTurn('u-' + i, 'a', 'user', 'kept');
  time = 1799999; assert.equal(m.getHistory('u-0', 'a').length, 1);
  time = 1800000; assert.equal(m.getHistory('u-1', 'a').length, 0);
  ready(m.beginHistory('new', 'a', 'admitted')).cancel();
  time = 3599999; assert.deepEqual(m.getHistory('u-0', 'a'), []);
});
test('643 pair publication keeps rolling twenty turns and other tuples intact', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore();
  m.appendTurn('u', 'a', 'user', 'other', 'other');
  for (let i = 0; i < 21; i++) ready(m.beginHistory('u', 'a', 'q' + i)).commit('a' + i);
  assert.deepEqual(m.getHistory('u', 'a').map(t => t.content), Array.from({ length: 10 }, (_, i) => ['q' + (i + 11), 'a' + (i + 11)]).flat());
  assert.equal(m.getHistory('u', 'a', 'other')[0].content, 'other');
});
test('643 direct JavaScript callers cannot retain unbounded identities, content or invalid roles', async () => {
  const { createHistoryStore } = await fresh(); const m = createHistoryStore();
  for (const id of [null, 4, {}, 'x'.repeat(257), 'bad\n', '']) {
    assert.throws(() => m.appendTurn(id as string, 'a', 'user', 'text'));
    assert.throws(() => m.beginHistory('u', id as string, 'text'));
  }
  assert.throws(() => m.getHistory('u', 'a', null as unknown as string));
  for (const content of [null, 4, {}, '雪'.repeat(43691)]) assert.throws(() => m.appendTurn('u', 'a', 'user', content as string));
  assert.throws(() => m.appendTurn('u', 'a', 'system' as any, 'text'));
  assert.deepEqual(m.getHistory('u', 'a'), []);
});

test('643 exact UTF8 charge boundary includes keys and overhead, and permits bounded replacement at full capacity', async () => {
  const { createHistoryStore, HISTORY_LIMITS: limits } = await fresh(); const m = createHistoryStore();
  const scopes: string[] = [];
  for (let i = 0; i < 4; i++) scopes.push('scope-雪-' + i);
  for (const id of scopes.slice(0, 3)) for (let i = 0; i < 20; i++) m.appendTurn(id, 'a', 'user', 'x'.repeat(limits.turnBytes));
  for (let i = 0; i < 3; i++) m.appendTurn(scopes[3], 'a', 'user', 'x'.repeat(limits.turnBytes));
  const total = scopes.reduce((sum, id) => sum + 128 + Buffer.byteLength(JSON.stringify([id, 'a', 'default']))
    + m.getHistory(id, 'a').reduce((n, turn) => n + 64 + Buffer.byteLength(turn.content), 0), 0);
  const remaining = limits.bytes - total - 64; assert.ok(remaining > 0 && remaining < limits.turnBytes);
  m.appendTurn(scopes[3], 'a', 'assistant', 'x'.repeat(remaining));
  assert.throws(() => m.appendTurn(scopes[3], 'a', 'assistant', ''));
  assert.equal(m.beginHistory('new', 'a', 'x').status, 'capacity');
  ready(m.beginHistory(scopes[0], 'a', 'small')).commit('reply');
  assert.equal(m.getHistory(scopes[0], 'a').length, 20);
  ready(m.beginHistory('new', 'a', 'x')).cancel();
});
