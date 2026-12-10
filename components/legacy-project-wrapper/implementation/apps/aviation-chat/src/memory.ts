/** Bounded, ephemeral application history; caller identities are not authentication. */
export const HISTORY_LIMITS = Object.freeze({ scopes: 128, bytes: 8 * 1024 * 1024,
  scopeBytes: 3 * 1024 * 1024, turnBytes: 128 * 1024, replyBytes: 64 * 1024,
  turns: 20, idleMs: 1800000 });
export interface Turn { role: 'user' | 'assistant'; content: string }
interface Scope { turns: Turn[]; bytes: number; charged: number; touched: number; active?: symbol }
export interface HistoryOperation {
  history: Turn[];
  commit(content: string): void;
  cancel(): void;
}
type Admission = { status: 'ready'; operation: HistoryOperation } | { status: 'busy' | 'capacity' };
const copy = (turns: Turn[]): Turn[] => turns.map(turn => ({ ...turn }));
const turnCharge = (turn: Turn): number => 64 + Buffer.byteLength(turn.content, 'utf8');

export function createHistoryStore(now: () => number = () => performance.now()) {
  const store = new Map<string, Scope>();
  let charged = 0;
  function key(userId: string, appId: string, conversationId?: string): string {
    for (const [index, value] of [userId, appId, conversationId ?? ''].entries()) {
      if (typeof value !== 'string' || value.length > 256 || /[\u0000-\u001f\u007f]/u.test(value)
        || (!value.trim() && !(index === 2 && value === ''))) throw Error('Invalid history identity');
    }
    if (conversationId !== undefined && typeof conversationId !== 'string') throw Error('Invalid history identity');
    return JSON.stringify([userId, appId, conversationId || 'default']);
  }
  function sweep(time: number): void {
    for (const [k, scope] of store) if (!scope.active && time - scope.touched >= HISTORY_LIMITS.idleMs) {
      charged -= scope.charged; store.delete(k);
    }
  }
  const bytes = (k: string, turns: Turn[]): number =>
    128 + Buffer.byteLength(k, 'utf8') + turns.reduce((sum, turn) => sum + turnCharge(turn), 0);
  function validateTurn(role: Turn['role'], content: string, limit = HISTORY_LIMITS.turnBytes): void {
    if ((role !== 'user' && role !== 'assistant') || typeof content !== 'string'
      || Buffer.byteLength(content, 'utf8') > limit) throw Error('Invalid history turn');
  }
  function getHistory(userId: string, appId: string, conversationId?: string): Turn[] {
    const k = key(userId, appId, conversationId), time = now(); sweep(time);
    const scope = store.get(k);
    if (!scope) return [];
    scope.touched = time;
    return copy(scope.turns);
  }
  function appendTurn(userId: string, appId: string, role: Turn['role'], content: string, conversationId?: string): void {
    const k = key(userId, appId, conversationId); validateTurn(role, content);
    const time = now(); sweep(time);
    const scope = store.get(k);
    if (scope?.active) throw Error('Chat conversation busy');
    const turns = [...(scope?.turns ?? []), { role, content }].slice(-HISTORY_LIMITS.turns);
    const size = bytes(k, turns);
    if ((!scope && store.size >= HISTORY_LIMITS.scopes) || size > HISTORY_LIMITS.scopeBytes
      || charged - (scope?.charged ?? 0) + size > HISTORY_LIMITS.bytes) throw Error('Chat history capacity unavailable');
    charged += size - (scope?.charged ?? 0);
    store.set(k, { turns, bytes: size, charged: size, touched: time });
  }
  function beginHistory(userId: string, appId: string, message: string, conversationId?: string): Admission {
    const k = key(userId, appId, conversationId); validateTurn('user', message);
    const time = now(); sweep(time);
    const previous = store.get(k);
    if (previous?.active) return { status: 'busy' };
    const prior = previous?.turns ?? [];
    const user: Turn = { role: 'user', content: message };
    const retained = prior.slice(-(HISTORY_LIMITS.turns - 2));
    const reserved = Math.max(previous?.bytes ?? 0,
      bytes(k, [...retained, user]) + 64 + HISTORY_LIMITS.replyBytes);
    if ((!previous && store.size >= HISTORY_LIMITS.scopes) || reserved > HISTORY_LIMITS.scopeBytes
      || charged - (previous?.charged ?? 0) + reserved > HISTORY_LIMITS.bytes) return { status: 'capacity' };
    const token = Symbol();
    const scope: Scope = { turns: prior, bytes: bytes(k, prior), charged: reserved, touched: time, active: token };
    charged += reserved - (previous?.charged ?? 0); store.set(k, scope);
    function current(): boolean { return store.get(k) === scope && scope.active === token; }
    function cancel(): void {
      if (!current()) return;
      charged -= scope.charged - (scope.turns.length ? scope.bytes : 0);
      if (!scope.turns.length) store.delete(k);
      else { scope.charged = scope.bytes; scope.touched = now(); scope.active = undefined; }
    }
    return { status: 'ready', operation: {
      history: copy(prior),
      commit(content: string): void {
        if (!current()) throw Error('History operation settled');
        validateTurn('assistant', content, HISTORY_LIMITS.replyBytes);
        const turns: Turn[] = [...retained, user, { role: 'assistant', content }];
        const size = bytes(k, turns);
        // Reservation guarantees publication has no capacity-dependent partial write.
        charged += size - scope.charged;
        scope.turns = turns; scope.bytes = size; scope.charged = size; scope.touched = now(); scope.active = undefined;
      }, cancel,
    } };
  }
  return { getHistory, appendTurn, beginHistory };
}
const memory = createHistoryStore();
export const getHistory = memory.getHistory;
export const appendTurn = memory.appendTurn;
export const beginHistory = memory.beginHistory;
