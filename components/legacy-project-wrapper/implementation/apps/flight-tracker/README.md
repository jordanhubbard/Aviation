# Flight Tracker

> Part of the [Aviation Monorepo](../../README.md)

Real-time flight tracking application with integrated weather monitoring using the shared aviation SDK.

## Features

- ✈️ **Flight Tracking** - Monitor flights in real-time
- 🌤️ **Weather Integration** - Live METAR data for airports
- 📊 **Flight Categories** - Automatic VFR/MVFR/IFR/LIFR determination
- ⚠️ **Weather Warnings** - Alerts for low visibility, ceilings, and high winds
- 🔄 **Background Service** - Continuous monitoring with configurable polling

## Quick Start

```bash
cd apps/flight-tracker
make build
make start
```

## Installation

### Dependencies

```bash
npm install
```

### Provider access and synthetic demo

Ordinary startup monitors the live provider without seeding sample routes or
starting the synthetic WebSocket. See [OpenSky access](#opensky-access) for
provider configuration. Missing provider credentials do not enable demo mode.

Use `FLIGHT_TRACK_DEMO=1 make start` to opt into the standalone demo.
An absent value or `0` leaves it disabled. Other values are rejected before
startup. Signed test instances leave the demo and live provider inactive.

The opt-in WebSocket binds only `127.0.0.1:8080` on the Flight Tracker host.
It is a private local demo transport. Meta App's public tracking namespace
continues to expose the existing HTTP operations. Each demo frame carries
`source: "demo"` and `synthetic: true`. The greeting is
`CONNECTION_STATUS` with `source: "transport"`. Demo routes carry
`source: "demo"` and appear with `[DEMO]` in the status log.

The listener accepts text JSON objects with a string `type`, up to 4096
bytes per message. Malformed or binary frames close their peer with code 1003.
An over-limit message closes its peer with code 1009. The inbound frames do
not update Flight Tracker data.

## Usage

### Running the Service

```bash
# Build
npm run build

# Start service
npm start

# Development mode (watch)
npm run dev
```

The service will:
1. Start monitoring flights every 2 minutes
2. Fetch METARs for origin and destination airports
3. Calculate flight categories (VFR/MVFR/IFR/LIFR)
4. Display weather warnings
5. Log flight status with weather conditions

### Example Output

```
✈️  Flight Tracker Service is now monitoring flights...
📊 Tracking 2 flights

[2026-01-14T08:15:00.000Z] 🔄 Polling flight data...
🌤️  Fetching weather for 4 airports...
   🟢 KSFO: VFR - 57°F, 15kt
   🟢 KJFK: VFR - 45°F, 12kt
   🔵 KATL: MVFR - 68°F, 8kt
      ⚠️  Low ceiling (2000 ft).
   🟢 KLAX: VFR - 72°F, 10kt

📡 Tracked Flights:
────────────────────────────────────────────────────────────────────────────────

✈️  UAL123: KSFO → KJFK
   Altitude: 35000ft, Speed: 450kts
   🟢 Origin (KSFO): VFR
      VFR conditions. Routine VFR flight should be feasible.
   🟢 Destination (KJFK): VFR
      VFR conditions. Routine VFR flight should be feasible.

✈️  DAL456: KATL → KLAX
   Altitude: 38000ft, Speed: 480kts
   🔵 Origin (KATL): MVFR
      Marginal VFR conditions. Consider delaying, changing route, or filing IFR if qualified.
   🟢 Destination (KLAX): VFR
      VFR conditions. Routine VFR flight should be feasible.
────────────────────────────────────────────────────────────────────────────────
```

## Integration with Shared SDK

This application demonstrates full integration with `@aviation/shared-sdk`:

### Weather Services

```typescript
import {
  fetchMetarRaw,
  parseMetar,
  flightCategory,
  recommendationForCategory,
  warningsForConditions,
} from '@aviation/shared-sdk';

// Fetch METAR
const metar = await fetchMetarRaw('KSFO');

// Parse METAR
const parsed = parseMetar(metar);
// { wind_direction: 270, wind_speed_kt: 15, visibility_sm: 10, ... }

// Determine flight category
const category = flightCategory(parsed.visibility_sm, parsed.ceiling_ft);
// "VFR"

// Get recommendation
const recommendation = recommendationForCategory(category);
// "VFR conditions. Routine VFR flight should be feasible."

// Get warnings
const warnings = warningsForConditions(
  parsed.visibility_sm,
  parsed.ceiling_ft,
  parsed.wind_speed_kt
);
// ["High winds (25 kt)."]
```

### Background Service Pattern

```typescript
import { BackgroundService, ServiceConfig } from '@aviation/shared-sdk';

class FlightTrackerService extends BackgroundService {
  protected async onStart(): Promise<void> {
    // Service initialization
  }

  protected async onStop(): Promise<void> {
    // Cleanup
  }
}

const service = new FlightTrackerService({
  name: 'flight-tracker',
  enabled: true,
  autoStart: true,
});

await service.start();
```

### Keystore Integration

```typescript
import { createSecretLoader } from '@aviation/keystore';

const secrets = createSecretLoader('flight-tracker');
const apiKey = secrets.get('FLIGHT_API_KEY');
```

## API

### FlightTrackerService Methods

#### `getAirportConditions(icao: string): AirportConditions | undefined`

Get cached weather conditions for an airport.

```typescript
const conditions = service.getAirportConditions('KSFO');
console.log(conditions);
// {
//   icao: 'KSFO',
//   metar: 'KSFO 141756Z 27015KT 10SM FEW015 SCT250 14/09 A3012',
//   category: 'VFR',
//   recommendation: 'VFR conditions...',
//   warnings: [],
//   lastUpdated: Date
// }
```

#### `getTrackedFlights(): FlightInfo[]`

Get all currently tracked flights.

#### `addFlight(flight: FlightInfo): void`

Add a flight to track.

```typescript
service.addFlight({
  callsign: 'SWA789',
  origin: 'KDEN',
  destination: 'KPHX',
  altitude: 37000,
  speed: 455,
});
```

#### `removeFlight(callsign: string): void`

Remove a flight from tracking.

## Development

### Building

```bash
make build
# or
npm run build
```

### Testing

```bash
make test
# or
npm test
```

### Cleaning

```bash
make clean
# or
npm run clean
```

## Tech Stack

- **TypeScript** - Type-safe development
- **@aviation/shared-sdk** - Weather and aviation utilities
- **@aviation/keystore** - Secure secret management
- **Node.js** - Runtime environment

## Configuration

### Polling Interval

Edit `src/service.ts` to change polling frequency:

```typescript
this.intervalId = setInterval(() => {
  this.pollFlightData();
}, 120000); // 2 minutes (in milliseconds)
```

### Demo Flights

Edit `addDemoFlights()` method to customize tracked flights:

```typescript
private addDemoFlights(): void {
  this.trackedFlights.set('YOUR001', {
    callsign: 'YOUR001',
    origin: 'KDEN',
    destination: 'KORD',
    altitude: 39000,
    speed: 470,
  });
}
```

## Future Enhancements

- [ ] Integrate with real flight data APIs (FlightAware, AviationStack)
- [ ] Add WebSocket for real-time updates
- [ ] Implement flight path tracking with coordinates
- [ ] Add database persistence for historical data
- [ ] Create web dashboard UI
- [ ] Add alerting for weather changes
- [ ] Implement flight plan validation
- [ ] Add NOTAM integration
- [ ] Support multiple data sources with fallback

## License

MIT

## Related

- [@aviation/shared-sdk](../../packages/shared-sdk/) - Aviation utilities and weather services
- [@aviation/keystore](../../packages/keystore/) - Encrypted secret management
- [weather-briefing](../weather-briefing/) - AI-powered weather briefings
- [flight-planner](../flight-planner/) - VFR flight planning

### OpenSky access

Flight Tracker's existing state-vector reads use [OpenSky OAuth client credentials](https://openskynetwork.github.io/opensky-api/rest.html#authentication)
for authenticated access. Configure `OPENSKY_CLIENT_ID` and
`OPENSKY_CLIENT_SECRET` in the server-side `flight-tracker` credential scope.
The central resolver governs both values and rejects managed revocation or
absence. An entirely unconfigured service can still use anonymous access.
A partial pair or Basic-only configuration refuses before a provider request.

The adapter keeps the OAuth token in memory, rechecks the credential pair
before reusing it, and refreshes early. After an authenticated 401 it allows
one refresh and GET retry. The adapter preserves the existing poll cadence
and cached HTTP/MCP reads. Provider and account acceptance are tracked
separately from the synthetic qualification.

### Track a tail number on a map

Open /track on the Flight Tracker origin. Enter a tail number and, under
**Private tracking access**, the Aviation tracking bearer supplied by your operator.
The token is held only in the current tab and Clear erases it. Configure the
server's existing opt-in AeroAPI integration as described in
[registration tracking](../../../../../docs/architecture/registration-tracking.md).
Never enter the AeroAPI key in the browser.

Find aircraft performs one lookup. Refresh report requests another; there is no
automatic polling. An unavailable or absent report removes the marker. Reports
show observation time, advancing age, source and coverage, with old observations
marked Last seen. Basemap tiles come from OpenStreetMap; Leaflet 1.9.4 is vendored
under its retained BSD license.

Install both test participants with pnpm install --frozen-lockfile --filter
@aviation/flight-tracker... --filter @aviation/meta-app..., then build the Flight
Tracker workspace dependencies. Run node tests/tail-map.browser.cjs from
apps/flight-tracker. The check uses the real Meta App hostname ingress and v1
gateway, compiled Flight Tracker HTTP service, SDK, map library and synthetic
provider responses. It also verifies that a missing caller credential makes no
provider request. Basemap tiles are always intercepted deterministic fixtures;
automated checks make no external tile or aircraft-data requests. The browser
checks the actual origin-only Referer and separate tile-failure message. The map
uses strict-origin referrer policy and normal browser caching for interactive
OpenStreetMap viewing, retaining visible attribution. See the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

When enrolled in the [common credential service](../../packages/shared-sdk/credentials/README.md),
Flight Tracker reads AEROAPI_KEY and AVIATION_TRACKING_BEARER from its authenticated
namespace. Its container gets no provider-key file mount or plaintext tracking
bearer environment value. Original configuration is preserved for operator
recovery. Browser caller authorization remains separate from service-to-store
identity; no compiled service secret is sent to the web page.

### Public tail-map access

The hosted tail map enables `AVIATION_TRACKING_PUBLIC_READS=1`: visitors can make
on-demand registration lookups without a login or token. The provider key and
compiled credential-store identity stay on the server. The same per-process
limits apply: one lookup in flight and at most three attempts per minute, including
restricted or unsuccessful provider attempts. There is no automatic lookup refresh.
Provider suppression and reported-position validation remain mandatory.

Without this explicit setting, the registration API retains its bearer requirement
and the map displays its private access field. OpenAPI advertises the active mode.

### Explicitly unavailable position data

AeroAPI can return a matching flight but no position data. An explicit HTTP400
`NO_DATA` problem at that selected flight's position endpoint maps to the existing
HTTP200 `no_report` / `no_observed_position` result with `observation:null`. The map
then reports no observed position; it cannot establish the aircraft's current
location. Other errors remain failures, and the adapter does not retry or query
another flight/provider. The same operation/schema remains registered through the
Meta App tracking HTTP and MCP namespace. See issue #705 and the provider's
[description of this position response](https://discussions.flightaware.com/t/getting-400-on-all-calls-to-position/99234).


### Cached map display and literal labels

GET `/api/flights` and GET `/api/tracked` read the current process-local snapshots
without making provider requests. Each record adds `display.altitudeFt` and
`display.speedKnots`, converted through the shared navigation SDK. Raw SI fields
remain present; unavailable/nonfinite display values are null and observed zero
remains zero. Both views format those projections. `positionObservation` uses
[OpenSky's position time](https://openskynetwork.github.io/opensky-api/rest.html#response)
and the 15-second position validity window. Cached map and table labels show
recent positions, last reports and unknown times. Unknown times carry null
timestamps and ages. The response's `updatedAt`, `snapshotReceipt` and
`lastContact` identify projection, snapshot admission and general transponder
contact respectively. Tooltip text and complete long table labels remain literal
and wrap at narrow mobile widths.

The owning [OpenAPI](tracking-openapi.json) is served at
`/api/registration/openapi.json`, including the existing separately authorized
registration lookup. The two cached reads are public GET operations with no new
per-operation limiter. Unsupported methods retain the legacy HTTP200 HTML page
fallback; POST/DELETE tracking mutations are separate operations. The existing
tracking namespace publishes the document at
`/api/v1/tracking/api/registration/openapi.json`, `aviation://v1/tracking/openapi`
and `v1.tracking.describe`; requests use `v1.tracking.request`. Gateway/MCP
transport authentication remains independent. MCP buffers at most 4 MiB and does
not relay streaming or WebSocket sessions. These JSON reads use neither.

`pnpm test` includes synthetic HTTP/shared-conversion and literal DOM boundary
checks. `pnpm run test:browser:tooltip` exercises real Leaflet at desktop/mobile
widths using the built HTTP adapter and local synthetic data. Set
`AVIATION_LEAFLET_ASSET_ROOT` to a local Leaflet 1.9.4 asset directory matching
the served map's exact SRI pins, and use the admitted platform browser profile.
The separate tail-map vendored assets have different bytes and are not substitutes
for these pinned main-map assets. The fixture does not start the
application polling service or request provider data or external map tiles.


### Provider records and private plugin ownership

Provider rows require a trimmed six-hex aircraft ID (stored lowercase), a real
boolean ground-state value, shared-valid coordinates and finite-or-null optional
numbers. Callsign/country labels remain bounded literal text with existing unknown
sentinels. A successful empty/null/admission-empty snapshot clears old live rows;
a refusal or malformed envelope retains the cache. This does not establish full
vendor schema, observation freshness or all polling/history lifetime behavior.

`FlightTrackerService.registerPlugin` remains synchronous/void and performs no
initialization. Plugins are private trusted in-process application extensions;
there is no new plugin-management HTTP/MCP route or production plugin activation.
Startup awaits registered owners in order before polling. Stop/rollback fences
timers and drains existing admitted polls before clearing state and reverse
cleanup. Every owner is attempted; failed cleanup retains ownership and blocks
reset/reinitialization. `getPluginStatus()` returns fresh registered/owned counts
and a cleanup-failure flag without identifiers or callback exceptions. Poll
rejection cannot skip plugin cleanup or produce a falsely successful stop.
Unsettled trusted promises are not forced, and external plugin compatibility is
a separate acceptance requirement. Current fixtures preserve the existing
pending-poll path and use synthetic plugins/provider responses only.


The same tracking OpenAPI registers POST `/api/tracked` and DELETE
`/api/tracked/{icao24}` alongside cached reads. POST accepts at most64KiB of UTF-8
JSON with a string `icao24` that trims to six hex characters; extra properties
remain ignored. Malformed/partial input returns fixed400 when writable, overflow
returns413 and closes the direct connection before mutation, absent aircraft
return404, and successful/repeated selection returns200/status=tracked. DELETE
retains legacy literal-suffix/case-normalized idempotent removal and returns
200/status=removed, or400 for an empty suffix. Both mutate cached data only and
retain normal public exposure; no provider request or new limiter is introduced.
The gateway and existing generic/browser clients reuse these operations; MCP's
4MiB buffered limit and lack of streaming/WebSocket relay remain. Hop-by-hop
connection handling is transport-specific. Signed private test instances retain
their existing authorization guard. Tests cover real loopback request limits,
chunked overflow and partial aborts, plus actual HTTP/gateway/MCP composition.
