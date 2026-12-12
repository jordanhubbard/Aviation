import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataPublisher } from '../src/data-publisher';
import type { FlightWebSocketServer } from '../src/websocket-server';

describe('publisher timer ownership', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });
  function fixture() {
    const broadcast = vi.fn();
    const publisher = new DataPublisher({ broadcast } as unknown as FlightWebSocketServer);
    return { publisher, broadcast };
  }
  function expectCadence(broadcast: ReturnType<typeof vi.fn>) {
    const counts: Record<string, number> = {};
    for (const [frame] of broadcast.mock.calls) counts[frame.type] = (counts[frame.type] ?? 0) + 1;
    expect(counts).toEqual({ FLIGHT_STATE: 20, PFD_UPDATE: 20, MFD_UPDATE: 5, NAV_UPDATE: 2, SYSTEM_STATUS: 1 });
  }
  it('keeps repeated starts at the original publication cadence', () => {
    const { publisher, broadcast } = fixture();
    publisher.startPublishing();
    publisher.startPublishing();
    vi.advanceTimersByTime(1000);
    expectCadence(broadcast);
    publisher.stopPublishing();
  });
  it('stops every owned timer after repeated starts', () => {
    const { publisher, broadcast } = fixture();
    publisher.startPublishing();
    publisher.startPublishing();
    publisher.stopPublishing();
    vi.advanceTimersByTime(1000);
    expect(broadcast).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('supports stop-before-start, repeated stop and a fresh restart', () => {
    const { publisher, broadcast } = fixture();
    publisher.stopPublishing();
    publisher.startPublishing();
    vi.advanceTimersByTime(1000);
    expectCadence(broadcast);
    publisher.stopPublishing();
    publisher.stopPublishing();
    broadcast.mockClear();
    vi.advanceTimersByTime(1000);
    expect(broadcast).not.toHaveBeenCalled();
    publisher.startPublishing();
    vi.advanceTimersByTime(1000);
    expectCadence(broadcast);
    publisher.stopPublishing();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('leaves a separate publisher running when one owner stops', () => {
    const first = fixture();
    const second = fixture();
    first.publisher.startPublishing();
    second.publisher.startPublishing();
    first.publisher.stopPublishing();
    vi.advanceTimersByTime(1000);
    expect(first.broadcast).not.toHaveBeenCalled();
    expectCadence(second.broadcast);
    second.publisher.stopPublishing();
    expect(vi.getTimerCount()).toBe(0);
  });
});
