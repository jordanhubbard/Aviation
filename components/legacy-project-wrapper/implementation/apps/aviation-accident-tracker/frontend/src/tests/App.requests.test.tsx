import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../App';
import { reportFrontendError } from '../utils/issueReporting';
vi.mock('../utils/issueReporting', () => ({ reportFrontendError: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../components/AccidentExplanation', () => ({ AccidentExplanation: () => null }));
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
type Pending = ReturnType<typeof deferred<Response>> & { signal?: AbortSignal | null; url: string };
const response = (body: unknown) => ({ ok: true, status: 200, json: async () => body } as Response);
const event = (id = '1', registration = 'N-CURRENT', sources: { sourceName: string; title?: string; url: string }[] = []) => ({
  id, registration, dateZ: '2026-11-01T00:00:00Z', category: 'general', sources,
});
function fixture(controlSync = false) {
  const lists: Pending[] = [], airports: Pending[] = [], details: Pending[] = [], sync: Pending[] = [], filters: Pending[] = [];
  vi.mocked(reportFrontendError).mockClear();
  // Intentionally ignore abort: the component must fence both fetch and body completion.
  vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    let lane: Pending[];
    if (url.startsWith('/api/events?')) lane = lists;
    else if (url.startsWith('/api/events/')) lane = details;
    else if (url.startsWith('/api/airports?')) lane = airports;
    else if (url === '/api/ingest/status' && controlSync) lane = sync;
    else if (url === '/api/filters/options') lane = filters;
    else if (url === '/api/ingest/status') return Promise.resolve(response({ lastSuccessAt: null, lastError: null }));
    else throw new Error('Unexpected fixture endpoint');
    const call = { ...deferred<Response>(), signal: init?.signal, url }; lane.push(call); return call.promise;
  }));
  const view = render(<App />);
  return { lists, airports, details, sync, filters, ...view };
}
async function settle(call: Pending, body: unknown) { await act(async () => { call.resolve(response(body)); }); }
async function fail(call: Pending) { await act(async () => { call.reject(new Error('OLD REQUEST FAILURE')); }); }
function search(value: string) { fireEvent.change(screen.getByPlaceholderText('registration/operator/summary'), { target: { value } }); }
function airport(value: string) { fireEvent.change(screen.getByPlaceholderText('ICAO/IATA or name'), { target: { value } }); }
async function advance(ms: number) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
const airportText = () => document.querySelector('#airport-options')!.textContent;
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('647 current read owners', () => {

  it.each(['{Enter}', ' '] as const)('keeps focused citation-button keyboard activation in its own lane: %s', async key => {
    const f = fixture(), user = userEvent.setup();
    await settle(f.lists[0], { data: [event('1', 'N-A')] });
    const button = screen.getByRole('button', { name: 'Show citations for N-A' });
    button.focus();
    await user.keyboard(key);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(f.details).toHaveLength(1);
    await settle(f.details[0], event('1', 'N-A', [{ sourceName: 'current', title: 'CURRENT KEYBOARD CITATION', url: 'https://example.invalid/current' }]));
    expect(screen.getByRole('link', { name: 'CURRENT KEYBOARD CITATION' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('does not let an old list response replace the new filter result', async () => {
    const f = fixture(); search('new'); expect(f.lists).toHaveLength(2);
    await settle(f.lists[1], { data: [event()] });
    await settle(f.lists[0], { data: [event('1', 'N-OLD')] });
    expect(screen.getByText('N-CURRENT')).toBeInTheDocument(); expect(screen.queryByText('N-OLD')).toBeNull();
  });
  it('keeps current loading while an old list request finishes', async () => {
    const f = fixture(); search('new'); await settle(f.lists[0], { data: [] });
    expect(screen.getByText('Loading events…')).toBeInTheDocument();
    await settle(f.lists[1], { data: [] }); expect(screen.queryByText('Loading events…')).toBeNull();
  });
  it('ignores old rejection without reporting it against a newer list', async () => {
    const f = fixture(); search('new'); await settle(f.lists[1], { data: [event()] }); await fail(f.lists[0]);
    expect(screen.queryByText(/Error:/)).toBeNull(); expect(reportFrontendError).not.toHaveBeenCalled();
  });
  it('clears a previous error when a new list starts and preserves its recovery', async () => {
    const f = fixture(); await fail(f.lists[0]); expect(screen.getByText(/Error:/)).toBeInTheDocument();
    search('recover'); expect(screen.queryByText(/Error:/)).toBeNull();
    await settle(f.lists[1], { data: [event()] }); expect(screen.queryByText(/Error:/)).toBeNull();
  });
  it('clears old rows and selected detail when filter ownership changes', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event()] });
    fireEvent.click(screen.getByText('N-CURRENT').closest('tr')!); expect(screen.getByRole('dialog')).toBeInTheDocument();
    search('different'); expect(screen.queryByRole('dialog')).toBeNull(); expect(screen.queryByText('N-CURRENT')).toBeNull();
  });
  it('fences an old list body that finishes after the next response', async () => {
    const f = fixture(), body = deferred<unknown>();
    await act(async () => { f.lists[0].resolve({ ok: true, json: () => body.promise } as Response); });
    search('new'); await settle(f.lists[1], { data: [event()] });
    await act(async () => { body.resolve({ data: [event('1', 'N-OLD')] }); });
    expect(screen.getByText('N-CURRENT')).toBeInTheDocument(); expect(screen.queryByText('N-OLD')).toBeNull();
  });
  it('signals superseded and unmounted list and initial-options reads', () => {
    const f = fixture(); search('new'); expect(f.lists[0].signal?.aborted).toBe(true);
    expect(f.lists[1].signal?.aborted).toBe(false); f.unmount();
    expect(f.lists[1].signal?.aborted).toBe(true); expect(f.filters[0].signal?.aborted).toBe(true);
  });
  it('does not report late list/options failures after unmount', async () => {
    const f = fixture(); f.unmount(); await fail(f.lists[0]); await fail(f.filters[0]);
    expect(reportFrontendError).not.toHaveBeenCalled();
  });
  it('invalidates old airport results before the replacement debounce fires', async () => {
    vi.useFakeTimers(); const f = fixture(); airport('SFO'); await advance(300); expect(f.airports).toHaveLength(1);
    airport('JFK'); await settle(f.airports[0], [{ icao: 'KSFO', name: 'OLD AIRPORT' }]); expect(airportText()).toBe('');
    await advance(300); await settle(f.airports[1], [{ icao: 'KJFK', name: 'CURRENT AIRPORT' }]);
    expect(airportText()).toContain('CURRENT AIRPORT');
  });
  it('does not dispatch a queued airport lookup after Clear', async () => {
    vi.useFakeTimers(); const f = fixture(); airport('SFO'); fireEvent.click(screen.getByText('Clear')); await advance(300);
    expect(f.airports).toHaveLength(0); expect(airportText()).toBe('');
  });
  it('does not restore cleared airport suggestions from an in-flight lookup', async () => {
    vi.useFakeTimers(); const f = fixture(); airport('SFO'); await advance(300); fireEvent.click(screen.getByText('Clear'));
    await settle(f.airports[0], [{ icao: 'KSFO', name: 'OLD AIRPORT' }]); expect(airportText()).toBe('');
    expect(f.airports[0].signal?.aborted).toBe(true);
  });
  it('cancels queued airport work on unmount', async () => {
    vi.useFakeTimers(); const f = fixture(); airport('SFO'); f.unmount(); await advance(300); expect(f.airports).toHaveLength(0);
  });
  it('ignores a prior citation failure while the new citation target loads', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-A' }));
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-B' })); await fail(f.details[0]);
    expect(screen.getByText('Loading citations…')).toBeInTheDocument(); expect(screen.queryByRole('alert')).toBeNull();
    await settle(f.details[1], event('2', 'N-B', [{ sourceName: 'current', title: 'CURRENT CITATION', url: 'https://example.invalid/current' }]));
    expect(screen.getByRole('link', { name: 'CURRENT CITATION' })).toBeInTheDocument();
  });
  it('does not cache a late collapsed citation as a fresh explicit result', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event()] }); const button = screen.getByRole('button', { name: 'Show citations for N-CURRENT' });
    fireEvent.click(button); fireEvent.click(button);
    await settle(f.details[0], event('1', 'N-CURRENT', [{ sourceName: 'old', title: 'OLD CITATION', url: 'https://example.invalid/old' }]));
    fireEvent.click(button); expect(f.details).toHaveLength(2); expect(screen.queryByRole('link', { name: 'OLD CITATION' })).toBeNull();
  });
  it('rejects a citation response for a different event without modifying that row', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-A' })); await settle(f.details[0], event('2', 'N-WRONG'));
    expect(screen.queryByText('N-WRONG')).toBeNull(); expect(screen.getByRole('alert')).toBeInTheDocument();
  });
  it('keeps a new modal target loading when the old target success arrives', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByText('N-A').closest('tr')!); fireEvent.click(screen.getByRole('dialog'));
    fireEvent.click(screen.getByText('N-B').closest('tr')!);
    await settle(f.details[0], event('1', 'N-OLD'));
    expect(within(screen.getByRole('dialog')).getByText('Loading…')).toBeInTheDocument(); expect(screen.queryByText('N-OLD')).toBeNull();
    await settle(f.details[1], event('2', 'N-B')); expect(within(screen.getByRole('dialog')).queryByText('Loading…')).toBeNull();
  });
  it('rejects old A-to-B-to-A modal completion even when the ID matches again', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByText('N-A').closest('tr')!); fireEvent.click(screen.getByRole('dialog'));
    fireEvent.click(screen.getByText('N-B').closest('tr')!); fireEvent.click(screen.getByRole('dialog'));
    fireEvent.click(screen.getByText('N-A').closest('tr')!); expect(f.details).toHaveLength(3);
    await settle(f.details[0], event('1', 'N-OLD'));
    expect(within(screen.getByRole('dialog')).getByText('Loading…')).toBeInTheDocument(); expect(screen.queryByText(/N-OLD/)).toBeNull();
  });
  it('rejects a modal response for a different event without modifying other rows', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByText('N-A').closest('tr')!); await settle(f.details[0], event('2', 'N-WRONG'));
    expect(screen.queryByText('N-WRONG')).toBeNull(); expect(within(screen.getByRole('dialog')).getByText(/Failed to load event detail/)).toBeInTheDocument();
  });
  it('keeps the newest sync poll result when an old poll rejects', async () => {
    vi.useFakeTimers(); const f = fixture(true); await advance(60_000); expect(f.sync).toHaveLength(2);
    const date = '2026-11-25T12:00:00Z'; await settle(f.sync[1], { lastSuccessAt: date, lastError: null }); await fail(f.sync[0]);
    expect(screen.getByText('Last successful sync: ' + new Date(date).toLocaleString())).toBeInTheDocument();
    expect(f.sync[0].signal?.aborted).toBe(true); f.unmount(); expect(f.sync[1].signal?.aborted).toBe(true);
    await advance(60_000); expect(f.sync).toHaveLength(2);
  });
  it('does not clear current airport options or report a superseded failure', async () => {
    vi.useFakeTimers(); const f = fixture(); airport('SFO'); await advance(300); airport('JFK'); await advance(300);
    await settle(f.airports[1], [{ icao: 'KJFK', name: 'CURRENT AIRPORT' }]); await fail(f.airports[0]);
    expect(airportText()).toContain('CURRENT AIRPORT'); expect(reportFrontendError).not.toHaveBeenCalled();
  });
  it('does not consume late list/options/airport/sync bodies after unmount', async () => {
    vi.useFakeTimers(); const f = fixture(true); airport('SFO'); await advance(300); f.unmount();
    const json = vi.fn().mockResolvedValue({});
    await act(async () => { for (const call of [...f.lists, ...f.filters, ...f.airports, ...f.sync]) call.resolve({ ok: true, json } as unknown as Response); });
    expect(json).not.toHaveBeenCalled();
  });
  it('fences citation body completion after its target changed', async () => {
    const f = fixture(), body = deferred<unknown>(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-A' }));
    await act(async () => { f.details[0].resolve({ ok: true, json: () => body.promise } as Response); });
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-B' }));
    await settle(f.details[1], event('2', 'N-B', [{ sourceName: 'current', title: 'CURRENT CITATION', url: 'https://example.invalid/current' }]));
    await act(async () => { body.resolve(event('1', 'N-OLD')); });
    expect(screen.queryByText('N-OLD')).toBeNull(); expect(screen.getByRole('link', { name: 'CURRENT CITATION' })).toBeInTheDocument();
  });
  it('fences modal body completion after its target changed', async () => {
    const f = fixture(), body = deferred<unknown>(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByText('N-A').closest('tr')!);
    await act(async () => { f.details[0].resolve({ ok: true, json: () => body.promise } as Response); });
    fireEvent.click(screen.getByRole('dialog')); fireEvent.click(screen.getByText('N-B').closest('tr')!);
    await act(async () => { body.resolve(event('1', 'N-OLD')); });
    expect(screen.queryByText('N-OLD')).toBeNull(); expect(within(screen.getByRole('dialog')).getByText('Loading…')).toBeInTheDocument();
  });

  it.each(['click', 'keyboard'] as const)('hands citation ownership to the modal via %s without late row writes', async mode => {
    const f = fixture(), body = deferred<unknown>(); await settle(f.lists[0], { data: [event('1', 'N-A')] });
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-A' }));
    await act(async () => { f.details[0].resolve({ ok: true, json: () => body.promise } as Response); });
    const row = screen.getByText('N-A').closest('tr')!;
    if (mode === 'click') fireEvent.click(row); else fireEvent.keyDown(row, { key: 'Enter' });
    await settle(f.details[1], event('1', 'N-CURRENT'));
    await act(async () => { body.resolve(event('1', 'N-OLD')); });
    expect(within(screen.getByRole('table')).queryByText('N-OLD')).toBeNull();
    expect(within(screen.getByRole('table')).getByText('N-CURRENT')).toBeInTheDocument();
    expect(f.details[0].signal?.aborted).toBe(true);
  });

  it('hands modal ownership to explicit citations without late modal row writes', async () => {
    const f = fixture(); await settle(f.lists[0], { data: [event('1', 'N-A'), event('2', 'N-B')] });
    fireEvent.click(screen.getByText('N-A').closest('tr')!);
    fireEvent.click(screen.getByRole('button', { name: 'Show citations for N-B' })); expect(screen.queryByRole('dialog')).toBeNull();
    await settle(f.details[1], event('2', 'N-B', [{ sourceName: 'current', title: 'CURRENT CITATION', url: 'https://example.invalid/current' }]));
    await settle(f.details[0], event('1', 'N-OLD'));
    expect(screen.queryByText('N-OLD')).toBeNull(); expect(screen.getByRole('link', { name: 'CURRENT CITATION' })).toBeInTheDocument();
    expect(f.details[0].signal?.aborted).toBe(true);
  });

});
