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

### Provider access and demonstration data

The HTTP map uses OpenSky; see [OpenSky access](#opensky-access) below for optional
OAuth credentials. Missing credentials select anonymous OpenSky access, not sample
aircraft. The older FlightAware/AviationStack/general-key settings do not select
this provider.

Normal startup creates no sample weather routes or constant-data WebSocket stream.
Set `FLIGHT_TRACK_DEMO=1` explicitly to add two **DEMO** weather-route samples and
start the synthetic WebSocket publisher on port8080. Absent or`0` disables samples;
other values fail startup with a fixed configuration error. Signed E2E instances
never start that listener.

Every sample WebSocket frame carries `source: "demo", synthetic: true`, including
system status. These are constant demonstration values, not observed aircraft or
system health. The connection greeting uses `CONNECTION_STATUS` and identifies
transport connectivity only. Consumers that used the old `SYSTEM_STATUS` greeting
must handle the new connection type. The HTTP map/tracking snapshot remains the
separate OpenSky feed; enabling samples neither seeds it nor disables polling.
Sample route records carry `source: "demo"` and their log lines show `[DEMO]`.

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

The service polls OpenSky using the configured live interval (default10 seconds).
The HTTP map and tracked-aircraft API use that provider snapshot. Separately,
weather routes added through the service API are checked every two minutes;
`FLIGHT_TRACK_DEMO=1` explicitly seeds two labeled sample routes. Their airport
weather is fetched through the shared METAR adapter; the route/aircraft values
remain synthetic.

### Example Output

The following is illustrative output with `FLIGHT_TRACK_DEMO=1`; it is not a current weather report.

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

✈️  [DEMO] UAL123: KSFO → KJFK
   Altitude: 35000ft, Speed: 450kts
   🟢 Origin (KSFO): VFR
      VFR conditions. Routine VFR flight should be feasible.
   🟢 Destination (KJFK): VFR
      VFR conditions. Routine VFR flight should be feasible.

✈️  [DEMO] DAL456: KATL → KLAX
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


## OpenSky access

Current OpenSky authentication uses OAuth2 client credentials, as documented in
[the official API contract](https://openskynetwork.github.io/opensky-api/rest.html#authentication).
Configure `OPENSKY_CLIENT_ID` and `OPENSKY_CLIENT_SECRET` in the existing
`flight-tracker` keystore namespace or process environment; the keystore wins per
field. Never commit credential values. No credentials means the existing anonymous
access mode. A partial pair or legacy-only `OPENSKY_USERNAME`/`OPENSKY_PASSWORD`
configuration fails explicitly; a complete OAuth pair takes precedence over old
fields. Account creation, enrollment and credential migration are manual operator
steps; this source change does not modify stored credentials or start the service.

The token cache stays in process; Bearer headers go only to OpenSky, with early
renewal and a bounded token response/deadline.
Clear/stop/start invalidates cached authentication. A confirmed authenticated401
permits one refresh and one GET retry; token-request failures do not retry within that poll or become anonymous. Tests use synthetic credentials and mocked providers;
real account access, deployed behavior and independent review remain unqualified.


## Polling and history settings

Runtime values are decimal safe integers (milliseconds except history capacity):
`FLIGHT_TRACK_MAX_POINTS`1..10000 (default60), `FLIGHT_LIVE_POLL_MS`1..2147483647
(default10000), `FLIGHT_LIVE_MIN_FETCH_MS`0..2147483647 (default9000), and
`FLIGHT_LIVE_BACKOFF_MS`/`FLIGHT_LIVE_MAX_BACKOFF_MS`1..2147483647 (defaults15000/
120000). Maximum backoff must be at least its base. Invalid values fail startup
explicitly; they do not silently become immediate timers or unbounded history.
These are per-aircraft/history and local timer bounds, not a global memory limit.

Valid provider-specific and standard retry signals use the longest server wait and
local backoff floor. The local maximum caps exponential backoff, not valid server
cooldown. An elapsed-time guard prevents a forward clock jump from shortening it.
Provider positions use shared navigation validation; invalid positions are dropped
and non-finite optional numbers become unknown while zero remains a value. These
checks do not attest complete provider records, observation age or account access.

Provider aircraft IDs must be six hexadecimal characters after trimming (at most
64 code units before trimming) and are stored lowercase for tracking. Ground
state must be an actual boolean; malformed IDs and truthy non-booleans drop the
row. Optional callsign/country labels are bounded to 64/128 UTF-16 code units,
trimmed and checked for controls/line separators. Invalid labels become the
existing empty/Unknown values without coercion or truncation. Label admission
does not make text trusted HTML. Tooltip content uses a new span and textContent
on every update, retaining fallback identity and projected altitude formatting.
The isolated browser gate uses the real built HTTP adapter and Leaflet 1.9.4 with
a synthetic service and local tile fixtures. Run `pnpm run test:browser` after
building, with `AVIATION_LEAFLET_ASSET_ROOT` naming a directory containing
leaflet.js/leaflet.css matching the existing page SRI hashes. No automatic download
or package installation occurs. Optional `FLIGHT_TRACK_BROWSER_BUILD_ROOT` selects
an explicitly built fixture directory containing the exact app package.json;
private artifacts go beneath
`AVIATION_BROWSER_ARTIFACT_ROOT`. Browser lifecycle uses the shared owned runner and
its documented explicit Chromium carrier. Broader review/acceptance remains #634.


## Retained timestamped message helper

`MessageSerializer` is a separate legacy utility; the current listener/demo
publisher does not use its timestamped envelope. It admits JSON strings up to
65536 UTF-8 bytes, one of its five existing types, a nonnegative safe-integer
millisecond timestamp and an own payload field. Invalid inputs return null without
logging parser/input contents. Extra fields are ignored; null/false/zero payloads
are preserved. Envelope admission does not establish payload validity or freshness.

`deserialize(data)` returns an unknown payload. Typed callers must now supply a
runtime type guard: `deserialize(data, isMyPayload)`; a generic-only type assertion
is no longer supported. Guard rejection/exception returns null silently.
`serialize` requires output admitted by that same boundary, with a fixed error for
invalid/oversized/unencodable output. Payloads use ordinary JSON encoding semantics;
the output limit does not bound allocation before JSON encoding. External consumers
need to qualify this stricter contract; this change does not merge message formats.


## Display units

GET `/api/flights` and `/api/tracked` add `display.altitudeFt` and
`display.speedKnots` per record. The HTTP adapter delegates to the public shared
navigation converters; raw SI fields and recorded track history stay unchanged.
Live altitude retains geometric-over-barometric nullish preference, while tracked
values come from the current position. Unknown/nonfinite input or conversion
overflow gives null; zero and negative altitude remain values.

The served map/table formats those display fields, using an em dash when absent
or unknown. It does not independently convert raw SI fields. Rounding is still
presentation. This additive projection does not establish provider freshness or
payload validity, and does not change the separate demo WebSocket protocol.


## Trusted plugin lifecycle

`registerPlugin(plugin)` remains synchronous and returns void. Register only on a
clean stopped service. It records a unique nonblank ID (at most128 characters)
and initialize/destroy callbacks; it does not initialize. Duplicate IDs and repeat
object registration are refused, including when the object's ID changes later.
Registration during starting/running/stopping/failed state is refused.

`start()` awaits initialization in registration order before polling/timers. Every
attempted initializer owns cleanup, including partial failure. Startup failure
stops/fences polling and clears transient state before awaited reverse cleanup.
`stop()` does the same before destroying plugins in reverse order, attempting all
owners even if one fails. Callback errors are replaced by fixed messages.
`getPluginStatus()` returns fresh registered/owned counts and `cleanupFailed`.
A clean stop permits a fresh initialization on restart.

A failed destroy keeps its ownership and leaves the service failed; reset cannot
claim that instance is clean, and cleanup is not automatically retried. Recovery
requires the owner to establish resource cleanup separately. This API supplies no
recovery override, plugin isolation or deadline for a hanging promise. Plugins are
trusted code with the existing service context. Main does not register plugins,
and optional state/render/menu callbacks remain uncomposed. External compatibility
and independent review still need qualification before activation.

Long tooltip and table labels wrap without truncation. Sidebar containment keeps
the document within desktop/mobile viewports; literal text, unit projection and
tracking/removal behavior remain the same (#635).

Marker updates reuse the existing tooltip owner and replace only its text-node
content, avoiding overlapping tooltip replacements during refresh.
