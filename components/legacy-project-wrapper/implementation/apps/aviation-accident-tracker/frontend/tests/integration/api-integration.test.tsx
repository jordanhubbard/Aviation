import { describe, test, expect, vi, beforeAll, afterEach, afterAll } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { App } from '../../src/App';

vi.mock('../../src/utils/issueReporting', () => ({
  reportFrontendError: vi.fn().mockResolvedValue(undefined),
}));

const eventsPayload = {
  data: [
    {
      id: '10',
      dateZ: '2025-01-01T12:00:00Z',
      registration: 'G-ABCD',
      aircraftType: 'Cessna 172',
      operator: 'Acme Flying Club',
      category: 'general',
      airportIcao: 'EGLL',
      country: 'UK',
      region: 'England',
      lat: 51.4775,
      lon: -0.4614,
      summary: 'Landing gear issue',
      sources: [],
    },
    {
      id: '11',
      dateZ: '2025-01-02T14:00:00Z',
      registration: 'N-99999',
      aircraftType: 'Boeing 737',
      operator: 'BritAir',
      category: 'commercial',
      airportIcao: 'KJFK',
      country: 'USA',
      region: 'NY',
      lat: 40.6413,
      lon: -73.7781,
      summary: 'Engine anomaly',
      sources: [],
    },
  ],
};

const eventsUrl = new URL('/api/events', window.location.origin).href;
const server = setupServer(
  http.get(eventsUrl, () => HttpResponse.json(eventsPayload)),
  http.get(new URL('/api/filters/options', window.location.origin).href, () =>
    HttpResponse.json({ countries: ['UK', 'USA'], regions: ['England', 'NY'] }),
  ),
  http.get(new URL('/api/ingest/status', window.location.origin).href, () =>
    HttpResponse.json(null),
  ),
);

beforeAll(() => {
  vi.unstubAllGlobals();
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  vi.restoreAllMocks();
  server.resetHandlers();
});
afterAll(() => server.close());

describe('API Integration Tests', () => {
  test('displays events fetched from API', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('G-ABCD')).toBeInTheDocument();
      expect(screen.getByText('N-99999')).toBeInTheDocument();
    });
  });

  test('displays aircraft type and operator from API response', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Cessna 172')).toBeInTheDocument();
      expect(screen.getByText('BritAir')).toBeInTheDocument();
    });
  });

  test('fetch is called with correct API endpoint', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch');
    render(<App />);

    await waitFor(() => {
      expect(fetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/events'),
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
      );
    });
  });

  test('handles API errors gracefully without crashing', async () => {
    server.use(http.get(eventsUrl, () => HttpResponse.error()));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/Error:/)).toBeInTheDocument();
    });
  });
});
