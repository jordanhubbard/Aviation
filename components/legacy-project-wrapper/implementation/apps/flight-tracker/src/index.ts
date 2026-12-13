import { CredentialStoreClient } from '@aviation/shared-sdk/credentials';
import http from "http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createExplanationRuntime, manageApplicationLifecycle } from '@aviation/ai-explainer';
import {
  GitHubIssueCreator,
  createHealthReport,
  installNodeProcessErrorReporting,
} from "@aviation/shared-sdk";
import { configuredDemoMode, FlightTrackerService } from "./service";
import { FlightWebSocketServer } from "./websocket-server";
import { DataPublisher } from "./data-publisher";
import { convert, speedConvert } from '@aviation/shared-sdk/aviation/navigation';
import { loadAeroKey } from "./aero-key";
import { createRegistrationTracking } from "./registration-tracking";

const githubIssueCreator = new GitHubIssueCreator({
  serviceId: "flight-tracker",
  requireDebug: true,
  debug: process.env.NODE_ENV !== "production",
});

import { parseE2ERunId, verifyE2EHeaders, assertTestDataForRun, tagTestData } from '@aviation/shared-sdk/e2e';

function configuredTestRun(environment: NodeJS.ProcessEnv) {
  const id = environment.AVIATION_E2E_RUN_ID;
  const secret = environment.AVIATION_E2E_SECRET;
  if (!id && !secret) return null;
  if (!id || !secret || secret.length < 32) throw new Error('Partial Flight Tracker E2E configuration');
  return { id: parseE2ERunId(id), secret };
}

type TrackingBody = { status: 200; body: string } | { status: 400 | 413 };

function displayUnits(altitude: number | null | undefined, velocity: number | null | undefined) {
  const altitudeFt = typeof altitude === 'number' && Number.isFinite(altitude)
    ? convert.metersToFeet(altitude) : null;
  const speedKnots = typeof velocity === 'number' && Number.isFinite(velocity)
    ? speedConvert.mpsToKnots(velocity) : null;
  return {
    altitudeFt: altitudeFt !== null && Number.isFinite(altitudeFt) ? altitudeFt : null,
    speedKnots: speedKnots !== null && Number.isFinite(speedKnots) ? speedKnots : null,
  };
}

function describePositionObservation(observedAt: string | null | undefined, now: number) {
  const timestamp = observedAt ? Date.parse(observedAt) : NaN;
  if (!observedAt || !Number.isFinite(timestamp) || timestamp > now) {
    return { observedAt: null, ageSeconds: null, freshness: 'unknown' };
  }
  const elapsed = now - timestamp;
  const ageSeconds = Math.floor(elapsed / 1000);
  return { observedAt, ageSeconds, freshness: elapsed <= 15_000 ? 'recent' : 'stale' };
}

/** Bound retained request bytes and settle aborted reads without a mutation. */
function readTrackingBody(request: http.IncomingMessage): Promise<TrackingBody> {
  return new Promise((resolve) => {
    let input: Buffer | undefined = Buffer.alloc(65536);
    let bytes = 0;
    let settled = false;
    const finish = (result: TrackingBody) => {
      if (settled) return;
      settled = true;
      input = undefined;
      request.off('data', onData);
      request.off('end', onEnd);
      request.off('aborted', onAborted);
      resolve(result);
    };
    const onData = (chunk: Buffer | string) => {
      if (settled) return;
      const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      if (bytes + data.length > 65536) {
        finish({ status: 413 });
        request.resume();
        return;
      }
      input!.set(data, bytes);
      bytes += data.length;
    };
    const onEnd = () => finish({ status: 200, body: input!.subarray(0, bytes).toString('utf8') });
    const onAborted = () => finish({ status: 400 });
    const onError = () => finish({ status: 400 });
    request.on('data', onData);
    request.once('end', onEnd);
    request.once('aborted', onAborted);
    // Abort may emit error before close; retain this fixed handler until then.
    request.once('error', onError);
    request.once('close', () => {
      finish({ status: 400 });
      request.off('error', onError);
    });
  });
}

/** Separate test instances reuse the real HTTP handlers and service state. */
export function createFlightTrackerServer(
  service: FlightTrackerService,
  environment: NodeJS.ProcessEnv = process.env,
  aeroKey?: string,
) {
  const explanation = createExplanationRuntime('flight-tracker', { environment });
  const testRun = configuredTestRun(environment);
  const registrationTracking = createRegistrationTracking(environment, { key: aeroKey });
  let registered = false;
  const state = () => {
    if (!testRun) throw new Error('Test storage inspection is disabled');
    const flights = service.getLiveFlights();
    const tracked = service.getTrackedAircraft();
    for (const record of [...flights, ...tracked, ...tracked.flatMap(row => row.history)]) {
      assertTestDataForRun(record, testRun.id);
    }
    return tagTestData(testRun.id, { live_count: flights.length, tracked_count: tracked.length,
      history_count: tracked.reduce((count, row) => count + row.history.length, 0),
      run_count: Number(registered), count: flights.length + tracked.length
        + tracked.reduce((count, row) => count + row.history.length, 0) + Number(registered) });
  };
  const readJson = async (request: http.IncomingMessage) => {
    let body = '';
    for await (const chunk of request) {
      body += chunk;
      if (Buffer.byteLength(body) > 65536) throw new Error('Request body exceeds limit');
    }
    return JSON.parse(body);
  };
  const port = Number(environment.PORT ?? "3001");
  const server = http.createServer(async (req, res) => {
    if (explanation.handle(req, res)) return;
    const requestUrl = new URL(req.url ?? "/", `http://localhost:${port}`);

    const sendJson = (status: number, payload: unknown) => {
      res.writeHead(status, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify(payload));
    };

    try {
      const runId = verifyE2EHeaders('flight-tracker', req.headers, testRun?.secret);
      if (testRun && runId !== testRun.id) throw new Error('Signed credentials for this test run are required');
    } catch {
      sendJson(403, { error: 'Invalid Flight Tracker test credentials' });
      return;
    }

    if (requestUrl.pathname.startsWith('/__e2e/')) {
      if (!testRun) { sendJson(404, { error: 'Not found' }); return; }
      try {
        if (requestUrl.pathname === '/__e2e/status' && req.method === 'GET') {
          sendJson(200, state()); return;
        }
        if (requestUrl.pathname === '/__e2e/fixtures' && req.method === 'POST') {
          const { fixture_type, record } = await readJson(req);
          assertTestDataForRun(record, testRun.id);
          const flight = record as typeof record & import("./service").FlightState;
          if (fixture_type !== 'flight' || !/^[a-f0-9]{6}$/.test(flight.icao24)
            || typeof flight.callsign !== 'string' || !flight.callsign
            || !Number.isFinite(flight.latitude) || Math.abs(flight.latitude) > 90
            || !Number.isFinite(flight.longitude) || Math.abs(flight.longitude) > 180) {
            throw new Error('Invalid live-flight fixture');
          }
          service.replaceLiveFlights([flight]);
          registered = true;
          sendJson(201, state()); return;
        }
        if (requestUrl.pathname === `/__e2e/runs/${testRun.id}`) {
          if (req.method === 'DELETE') {
            state(); // Refuse cleanup when any record belongs to another run.
            service.clearTracking(); registered = false;
          }
          if (req.method === 'GET' || req.method === 'DELETE') { sendJson(200, state()); return; }
        }
        sendJson(404, { error: 'Not found' });
      } catch { sendJson(400, { error: 'Invalid test fixture or store ownership' }); }
      return;
    }

    if (requestUrl.pathname === '/track' || requestUrl.pathname.startsWith('/track-assets/')) {
      if (req.method !== 'GET') { sendJson(405, { error: 'method_not_allowed' }); return; }
      const assets: Record<string, [string, string]> = {
        '/track': ['track.html', 'text/html; charset=utf-8'],
        '/track-assets/track.js': ['track.js', 'text/javascript; charset=utf-8'],
        '/track-assets/track.css': ['track.css', 'text/css; charset=utf-8'],
        '/track-assets/leaflet.js': ['leaflet.js', 'text/javascript; charset=utf-8'],
        '/track-assets/leaflet.css': ['leaflet.css', 'text/css; charset=utf-8'],
        '/track-assets/tracking-sdk.js': ['sdk', 'text/javascript; charset=utf-8'],
      };
      const asset = assets[requestUrl.pathname];
      if (!asset) { sendJson(404, { error: 'not_found' }); return; }
      try {
        const path = asset[0] === 'sdk'
          ? join(dirname(require.resolve('@aviation/shared-sdk/package.json')), 'dist-esm/aviation/tracking.js')
          : join(__dirname, 'public', asset[0]);
        const content = readFileSync(asset[0] !== 'sdk' && __dirname.endsWith('/src') ? join(__dirname, '../public', asset[0]) : path);
        res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store',
          'Referrer-Policy': 'strict-origin', 'X-Content-Type-Options': 'nosniff' });
        const body = asset[0] === 'track.html' && environment.AVIATION_TRACKING_PUBLIC_READS === '1'
          ? content.toString('utf8').replace('<details id="private-access">', '<details id="private-access" hidden>')
          : content;
        res.end(body);
      } catch { sendJson(503, { error: 'tracking_application_unavailable' }); }
      return;
    }

    if (await registrationTracking(req, requestUrl, sendJson)) return;

    if (requestUrl.pathname === "/health") {
      sendJson(200, createHealthReport());
      return;
    }

    if (requestUrl.pathname === "/api/flights" && req.method === "GET") {
      const bounds = ["lamin", "lomin", "lamax", "lomax"].every((key) =>
        requestUrl.searchParams.has(key),
      )
        ? {
            lamin: Number(requestUrl.searchParams.get("lamin")),
            lomin: Number(requestUrl.searchParams.get("lomin")),
            lamax: Number(requestUrl.searchParams.get("lamax")),
            lomax: Number(requestUrl.searchParams.get("lomax")),
          }
        : undefined;

      const now = Date.now();
      const flights = service.getLiveFlights(bounds).map(({ positionObservedAt, ...flight }) => ({ ...flight,
        positionObservation: describePositionObservation(positionObservedAt, now),
        display: displayUnits(flight.geoAltitude ?? flight.baroAltitude, flight.velocity),
      }));
      sendJson(200, {
        flights,
        total: flights.length,
        updatedAt: new Date(now).toISOString(),
        snapshotReceipt: service.getLiveSnapshotReceipt(),
      });
      return;
    }

    if (requestUrl.pathname === "/api/tracked" && req.method === "GET") {
      const now = Date.now();
      const tracked = service.getTrackedAircraft().map(flight => ({ ...flight,
        positionObservation: describePositionObservation(flight.position?.observedAt, now),
        display: displayUnits(flight.position?.altitude, flight.position?.velocity),
      }));
      sendJson(200, { tracked, total: tracked.length });
      return;
    }

    if (requestUrl.pathname === "/api/tracked" && req.method === "POST") {
      const body = await readTrackingBody(req);
      if (req.aborted || res.destroyed) return;
      if (body.status !== 200) {
        if (body.status === 413) res.setHeader('Connection', 'close');
        sendJson(body.status, { error: body.status === 413 ? 'request body exceeds limit' : 'invalid request body' });
        return;
      }
      let payload: unknown;
      try {
        payload = JSON.parse(body.body);
      } catch {
        sendJson(400, { error: 'invalid JSON payload' });
        return;
      }
      if (payload === null || typeof payload !== 'object' || Array.isArray(payload)
        || !('icao24' in payload) || typeof payload.icao24 !== 'string'
        || !/^[a-f0-9]{6}$/i.test(payload.icao24.trim())) {
        sendJson(400, { error: 'icao24 must be a six-character hexadecimal string' });
        return;
      }
      const added = service.trackAircraft(payload.icao24);
      if (!added) {
        sendJson(404, { error: "flight not found" });
        return;
      }
      sendJson(200, { status: "tracked" });
      return;
    }

    if (
      requestUrl.pathname.startsWith("/api/tracked/") &&
      req.method === "DELETE"
    ) {
      const icao24 = requestUrl.pathname.replace("/api/tracked/", "").trim();
      if (!icao24) {
        sendJson(400, { error: "icao24 is required" });
        return;
      }
      service.untrackAircraft(icao24);
      sendJson(200, { status: "removed" });
      return;
    }

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>Flight Tracker</title>
          <link
            rel="stylesheet"
            href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
            integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
            crossorigin=""
          />
          <style>
            :root {
              color-scheme: dark;
            }
            body {
              margin: 0;
              font-family: "Inter", system-ui, -apple-system, sans-serif;
              background: #0b1220;
              color: #e2e8f0;
            }
            .app {
              display: flex;
              flex-direction: column;
              min-height: 100vh;
            }
            header {
              padding: 20px 28px;
              background: #111827;
              border-bottom: 1px solid #1f2937;
              display: flex;
              flex-wrap: wrap;
              justify-content: space-between;
              align-items: center;
              gap: 12px;
            }
            header h1 {
              margin: 0;
              font-size: 1.5rem;
              display: flex;
              align-items: center;
              gap: 10px;
            }
            header p {
              margin: 4px 0 0 0;
              color: #94a3b8;
              font-size: 0.95rem;
            }
            .status-pill {
              padding: 6px 12px;
              border-radius: 999px;
              font-size: 0.8rem;
              background: rgba(59, 130, 246, 0.15);
              color: #93c5fd;
            }
            .content {
              flex: 1;
              display: grid;
              grid-template-columns: minmax(0, 3fr) minmax(280px, 1fr);
              gap: 16px;
              padding: 16px;
            }
            .map-panel {
              position: relative;
              border-radius: 16px;
              overflow: hidden;
              border: 1px solid #1f2937;
              background: #0f172a;
              min-height: 520px;
            }
            #map {
              width: 100%;
              height: 100%;
            }
            .map-hint {
              position: absolute;
              bottom: 16px;
              left: 16px;
              padding: 8px 12px;
              border-radius: 10px;
              background: rgba(15, 23, 42, 0.8);
              font-size: 0.85rem;
              color: #e2e8f0;
            }
            .sidebar {
              min-width: 0;
              display: flex;
              flex-direction: column;
              gap: 12px;
              padding: 16px;
              border-radius: 16px;
              border: 1px solid #1f2937;
              background: #0f172a;
              min-height: 520px;
            }
            .sidebar h2 {
              margin: 0;
              font-size: 1.1rem;
            }
            .sidebar .subtitle {
              color: #94a3b8;
              font-size: 0.85rem;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              font-size: 0.85rem;
            }
            thead th {
              text-align: left;
              padding-bottom: 8px;
              color: #94a3b8;
              font-weight: 600;
            }
            tbody td {
              padding: 8px 4px;
              border-bottom: 1px solid #1f2937;
              vertical-align: top;
            }
            .flight-tag {
              max-width: 100%;
              overflow-wrap: anywhere;
              display: inline-flex;
              flex-direction: column;
              gap: 2px;
            }
            .flight-tag span + span {
              font-size: 0.75rem;
              color: #94a3b8;
            }
            .leaflet-tooltip {
              width: max-content;
              max-width: min(260px, calc(100vw - 64px));
              white-space: normal;
              overflow-wrap: anywhere;
            }
            .remove-btn {
              background: transparent;
              border: 1px solid #334155;
              color: #f87171;
              padding: 4px 8px;
              border-radius: 999px;
              cursor: pointer;
            }
            .aircraft-marker {
              background: transparent;
              border: none;
            }
            .aircraft-icon {
              font-size: 16px;
              color: #38bdf8;
              text-shadow: 0 0 8px rgba(56, 189, 248, 0.5);
              transform-origin: center;
            }
            .aircraft-icon.tracked {
              color: #f59e0b;
              text-shadow: 0 0 10px rgba(245, 158, 11, 0.6);
            }
            .empty-state {
              color: #64748b;
              font-size: 0.9rem;
              padding: 12px 0;
            }
            @media (max-width: 900px) {
              .content {
                grid-template-columns: 1fr;
              }
              .sidebar {
                min-height: auto;
              }
            }
          </style>
        </head>
        <body>
          <div class="app">
            <header>
              <div>
                <h1>✈️ Flight Tracker</h1>
                <p><a href="/track" style="color:inherit">Track by tail number on a map</a></p>
                <p>Click aircraft to add to the tracking table and visualize their live track.</p>
              </div>
              <div class="status-pill" id="status">Connecting…</div>
            </header>
            <section class="content">
              <div class="map-panel">
                <div id="map"></div>
                <div class="map-hint">Click any aircraft icon to track it.</div>
              </div>
              <aside class="sidebar">
                <div>
                  <h2>Tracked Flights</h2>
                  <div class="subtitle" id="tracked-summary">0 flights tracked</div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>Flight</th>
                      <th>Altitude</th>
                      <th>Speed</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody id="tracked-body"></tbody>
                </table>
                <div class="empty-state" id="empty-state">No flights tracked yet.</div>
              </aside>
            </section>
          </div>
          <script
            src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
            integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
            crossorigin=""
          ></script>
          <script>
            const statusEl = document.getElementById('status');
            const trackedBody = document.getElementById('tracked-body');
            const trackedSummary = document.getElementById('tracked-summary');
            const emptyState = document.getElementById('empty-state');

            const map = L.map('map', { worldCopyJump: true }).setView([20, 0], 2);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
              maxZoom: 8,
              minZoom: 2,
              attribution: '&copy; OpenStreetMap contributors',
            }).addTo(map);

            const markers = new Map();
            const trackLines = new Map();
            let trackedFlights = [];
            let latestFlights = [];

            const colorPalette = ['#f59e0b', '#38bdf8', '#a855f7', '#34d399', '#f472b6'];
            const colorForId = (id) => {
              let hash = 0;
              for (let i = 0; i < id.length; i += 1) {
                hash = (hash * 31 + id.charCodeAt(i)) % colorPalette.length;
              }
              return colorPalette[Math.abs(hash) % colorPalette.length];
            };

            const formatAltitude = (feet) => {
              if (!Number.isFinite(feet)) return '—';
              return Math.round(feet).toLocaleString() + ' ft';
            };

            const formatSpeed = (knots) => {
              if (!Number.isFinite(knots)) return '—';
              return Math.round(knots) + ' kt';
            };

            const formatPositionObservation = (observation) => {
              if (observation?.freshness === 'recent') return 'Recent position';
              if (observation?.freshness === 'stale') return 'Last reported position';
              return 'Position time unknown';
            };

            const buildIcon = (flight, isTracked) => {
              const rotation = flight.heading || 0;
              const colorClass = isTracked ? 'tracked' : '';
              return L.divIcon({
                className: 'aircraft-marker',
                html:
                  '<div class="aircraft-icon ' +
                  colorClass +
                  '" style="transform: rotate(' +
                  rotation +
                  'deg)">✈︎</div>',
                iconSize: [20, 20],
              });
            };

            const updateMarkers = (flights) => {
              const activeIds = new Set();
              flights.forEach((flight) => {
                activeIds.add(flight.icao24);
                const isTracked = trackedFlights.some((tracked) => tracked.icao24 === flight.icao24);
                const existing = markers.get(flight.icao24);
                const marker = existing || L.marker([flight.latitude, flight.longitude]);
                marker.setLatLng([flight.latitude, flight.longitude]);
                marker.setIcon(buildIcon(flight, isTracked));
                const tooltip = document.createElement('span');
                tooltip.textContent = (flight.callsign || flight.icao24) +
                  ' • ' + formatAltitude(flight.display?.altitudeFt) +
                  ' • ' + formatPositionObservation(flight.positionObservation);
                if (existing) marker.setTooltipContent(tooltip);
                else marker.bindTooltip(tooltip, { direction: 'top', opacity: 0.9 });
                if (!existing) {
                  marker.on('click', () => trackFlight(flight.icao24));
                  marker.addTo(map);
                  markers.set(flight.icao24, marker);
                }
              });

              for (const [icao24, marker] of markers.entries()) {
                if (!activeIds.has(icao24)) {
                  map.removeLayer(marker);
                  markers.delete(icao24);
                }
              }
            };

            const updateTracks = () => {
              const activeIds = new Set();
              trackedFlights.forEach((flight) => {
                activeIds.add(flight.icao24);
                const color = colorForId(flight.icao24);
                const points = flight.history
                  .filter((point) => point.latitude != null && point.longitude != null)
                  .map((point) => [point.latitude, point.longitude]);

                if (!points.length) return;
                const existing = trackLines.get(flight.icao24);
                if (existing) {
                  existing.setLatLngs(points);
                } else {
                  const line = L.polyline(points, { color, weight: 2.5, opacity: 0.9 }).addTo(map);
                  trackLines.set(flight.icao24, line);
                }
              });

              for (const [icao24, line] of trackLines.entries()) {
                if (!activeIds.has(icao24)) {
                  map.removeLayer(line);
                  trackLines.delete(icao24);
                }
              }
            };

            const renderTrackedTable = () => {
              trackedBody.innerHTML = '';
              trackedSummary.textContent = trackedFlights.length + ' flights tracked';
              emptyState.style.display = trackedFlights.length ? 'none' : 'block';

              trackedFlights.forEach((flight) => {
                const row = document.createElement('tr');
                const flightCell = document.createElement('td');
                const tag = document.createElement('div');
                tag.className = 'flight-tag';
                const callsign = document.createElement('span');
                callsign.textContent = flight.callsign || flight.icao24.toUpperCase();
                const country = document.createElement('span');
                country.textContent = flight.originCountry || 'Unknown';
                tag.appendChild(callsign);
                tag.appendChild(country);
                const observation = document.createElement('span');
                observation.textContent = formatPositionObservation(flight.positionObservation);
                tag.appendChild(observation);
                flightCell.appendChild(tag);

                const altitudeCell = document.createElement('td');
                altitudeCell.textContent = formatAltitude(flight.display?.altitudeFt);

                const speedCell = document.createElement('td');
                speedCell.textContent = formatSpeed(flight.display?.speedKnots);

                const actionCell = document.createElement('td');
                const button = document.createElement('button');
                button.className = 'remove-btn';
                button.textContent = 'Remove';
                button.addEventListener('click', () => removeTracked(flight.icao24));
                actionCell.appendChild(button);

                row.appendChild(flightCell);
                row.appendChild(altitudeCell);
                row.appendChild(speedCell);
                row.appendChild(actionCell);
                trackedBody.appendChild(row);
              });
            };

            const trackFlight = async (icao24) => {
              await fetch('/api/tracked', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ icao24 }),
              });
              await refreshTracked();
            };

            const removeTracked = async (icao24) => {
              await fetch('/api/tracked/' + icao24, { method: 'DELETE' });
              await refreshTracked();
            };

            const refreshFlights = async () => {
              const bounds = map.getBounds();
              const params = new URLSearchParams({
                lamin: bounds.getSouth().toFixed(4),
                lomin: bounds.getWest().toFixed(4),
                lamax: bounds.getNorth().toFixed(4),
                lomax: bounds.getEast().toFixed(4),
              });
              const response = await fetch('/api/flights?' + params.toString());
              if (!response.ok) {
                statusEl.textContent = 'Flight feed unavailable';
                return;
              }
              const data = await response.json();
              latestFlights = data.flights || [];
              statusEl.textContent = 'Cached positions: ' + data.total;
              updateMarkers(latestFlights);
            };

            const refreshTracked = async () => {
              const response = await fetch('/api/tracked');
              if (!response.ok) {
                return;
              }
              const data = await response.json();
              trackedFlights = data.tracked || [];
              renderTrackedTable();
              updateTracks();
              if (latestFlights.length) {
                updateMarkers(latestFlights);
              }
            };

            map.on('moveend', () => {
              refreshFlights();
            });

            refreshFlights();
            refreshTracked();
            setInterval(refreshFlights, 10000);
            setInterval(refreshTracked, 5000);
          </script>
          <script defer data-aviation-app="flight-tracker" src="https://meta-app.jordanhubbard.net/feedback-widget.js"></script>
          <script type="module">
            import '/api/explain/widget.js';
            window.AviationExplain.registerContext(() => ({
              application: 'Flight Tracker', decision: 'Observed aircraft status and chosen tracks',
              visibleAircraft: latestFlights.length,
              trackedAircraft: trackedFlights.slice(0, 12).map(flight => ({
                icao24: flight.icao24, callsign: flight.callsign, country: flight.originCountry,
                latitude: flight.position?.latitude, longitude: flight.position?.longitude,
                altitude_m: flight.position?.altitude, speed_m_s: flight.position?.velocity,
                historyPoints: flight.history?.length ?? 0,
              })),
            }), 'Explain these observed aircraft tracks and status. Distinguish observations from unknowns.');
          </script>
        </body>
      </html>
    `);
  });
  server.once('close', () => explanation.close());
  return server;
}

/**
 * Flight Tracker Application Entry Point
 */
async function main() {
  const testRun = configuredTestRun(process.env);
  const demoMode = configuredDemoMode(process.env);
  const trackingEnvironment = { ...process.env };
  if (!testRun && trackingEnvironment.AVIATION_CREDENTIAL_CLIENT) {
    trackingEnvironment.AVIATION_TRACKING_BEARER = new CredentialStoreClient({ expectedService: 'flight-tracker' }).getSecret('AVIATION_TRACKING_BEARER');
  }
  const aeroKey = loadAeroKey(trackingEnvironment, process.argv.slice(2));
  console.log("Starting Flight Tracker Application...");

  installNodeProcessErrorReporting({
    service: "flight-tracker",
    issueCreator: githubIssueCreator,
  });

  const service = new FlightTrackerService({
    name: "flight-tracker",
    enabled: true,
    autoStart: true,
  });
  if (!testRun) await service.start();

  let wsServer: FlightWebSocketServer | undefined;
  let dataPublisher: DataPublisher | undefined;
  if (demoMode && !testRun) {
    console.warn('[DEMO] Synthetic Flight Tracker WebSocket listening on loopback port 8080.');
    wsServer = new FlightWebSocketServer(8080);
    dataPublisher = new DataPublisher(wsServer);
    dataPublisher.startPublishing();
  }

  const port = Number(process.env.PORT ?? "3001");
  const server = createFlightTrackerServer(service, trackingEnvironment, aeroKey);

  server.listen(port, "0.0.0.0", () => {
    console.log(`HTTP server listening on port ${port}`);
  });

  void manageApplicationLifecycle('flight-tracker', async () => {
    dataPublisher?.stopPublishing();
    if (testRun) service.clearTracking();
    await Promise.all([testRun ? Promise.resolve() : service.stop(), wsServer?.close(),
      new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      })]);
  });

  console.log("Flight Tracker is running. Press Ctrl+C to stop.");
}

if (require.main === module) main().catch((error) => {
  console.error("Failed to start Flight Tracker:", error);
  process.exit(1);
});
