# @aviation/shared-sdk

Shared SDK for aviation applications providing common services, AI integration patterns, and aviation data services.

## Features

### Background Services
- `BackgroundService` - Base class for long-running services
- `AIService` - Base class for AI-powered services

### AI Integration
- `AIProvider` - Interface for AI provider implementations
- Common AI patterns and utilities

### GitHub runtime issue reporting

`GitHubIssueCreator` files engineering issues directly in GitHub using the
server-side `GITHUB_ISSUES_TOKEN`, `GITHUB_ISSUES_REPOSITORY` and explicit
`GITHUB_ISSUES_AUTOREPORT=1` opt-in. It returns an issue number and URL, suppresses
duplicates and limits each process to five attempts per hour. CI/test reporting
stays off unless a private-provider test explicitly sets
`GITHUB_ISSUES_AUTOREPORT_FORCE=1`.

`installNodeProcessErrorReporting({ service, issueCreator })` installs the optional
backend error hooks. See [the tracking guide](../../../../../docs/development/issue-tracking.md)
for privacy, configuration and migration details.

### Aviation Data Services

#### Airport Database (`aviation/airports`)

Comprehensive airport database with search and geospatial capabilities.

**TypeScript:**
```typescript
import { searchAirports, getAirportByCode, findNearbyAirports } from '@aviation/shared-sdk';

// Search by code, name, or city
const results = searchAirports('SFO', 20);

// Get specific airport
const airport = getAirportByCode('KSFO');

// Find nearby airports
const nearby = findNearbyAirports(37.6213, -122.3790, 50, 20);
```

**Python:**
```python
from aviation import search_airports, get_airport_by_code, find_nearby_airports

# Search by code, name, or city
results = search_airports('SFO', limit=20)

# Get specific airport
airport = get_airport_by_code('KSFO')

# Find nearby airports
nearby = find_nearby_airports(37.6213, -122.3790, radius_nm=50, limit=20)
```

**Features:**
- ICAO and IATA code lookup
- Fuzzy search by name, city, country
- Proximity search (haversine distance)
- K-prefix handling for US airports (e.g., 7S5 ↔ K7S5)
- In-memory caching for performance
- < 10ms search performance

**Data:**
- 50,000+ airports worldwide
- Source: OurAirports database
- Location: `packages/shared-sdk/data/airports_cache.json`

#### Navigation Utilities (`aviation/navigation`)

Comprehensive navigation calculations for flight planning. All calculations use standard aviation units (nautical miles, knots, degrees).

**TypeScript:**
```typescript
import { distanceNM, initialBearing, fuelRequired, groundSpeed } from '@aviation/shared-sdk';

// Calculate distance and bearing from KSFO to KJFK
const distance = distanceNM(37.6213, -122.3790, 40.6413, -73.7781);
const bearing = initialBearing(37.6213, -122.3790, 40.6413, -73.7781);

// Calculate fuel required (450 kts GS, 12 GPH)
const fuel = fuelRequired(distance, 450, 12);
console.log(`${distance.toFixed(0)} NM at ${bearing.toFixed(0)}°`);
console.log(`Fuel: ${fuel.gallons.toFixed(1)} gal, Time: ${fuel.hours.toFixed(2)} hrs`);

// Wind correction
const gs = groundSpeed(450, 90, 270, 25); // TAS 450, course 90°, wind 270@25
```

**Python:**
```python
from aviation.navigation import distance_nm, initial_bearing, fuel_required, ground_speed

# Calculate distance and bearing
distance = distance_nm(37.6213, -122.3790, 40.6413, -73.7781)
bearing = initial_bearing(37.6213, -122.3790, 40.6413, -73.7781)

# Calculate fuel required
fuel = fuel_required(distance, 450, 12)
print(f"{distance:.0f} NM at {bearing:.0f}°")
print(f"Fuel: {fuel['gallons']:.1f} gal, Time: {fuel['hours']:.2f} hrs")

# Wind correction
gs = ground_speed(450, 90, 270, 25)
```

**Features:**
- **Distance Calculations:** Haversine distance, midpoint, destination from bearing/distance, great circle routes
- **Bearing Calculations:** Initial/final bearing, wind correction angle, true heading, ground speed
- **Coordinate Utilities:** Validation, normalization, DMS conversion, bounding boxes
- **Fuel Calculations:** Consumption, range, endurance, VFR/IFR reserves, weight/volume
- **Time-Speed-Distance:** ETA, flight time, IAS to TAS conversion, Mach number calculations
- **Unit Conversions:** NM/km/miles, knots/mph/kph, feet/meters

The TypeScript `greatCircleRoute` export from `@aviation/shared-sdk/aviation/navigation`
returns equally spaced points on the minor spherical arc and preserves both input
endpoints. The count defaults to ten and must be a safe integer of at least two.
For separations of at most `1e-12` radians, intermediate points use the start
coordinate. Separations of at least `pi - 1e-7` radians are ambiguous and raise
`RangeError`, as do invalid coordinates or counts.

**Performance:**
- < 1ms per calculation (pure math, no I/O)
- High precision (< 0.1% error for distances > 10 NM)
- Validated against known aviation values

#### Logbook validation (`aviation/logbook`)

Portable, provider-neutral validation for common pilot-logbook duration fields.
TypeScript and Python consume the same Component acceptance vectors.

```typescript
import { validateLogbookTime } from '@aviation/shared-sdk/aviation/logbook';

const result = validateLogbookTime({
  totalTime: 2,
  picTime: 2,
  dualReceivedTime: 2,
  dayTime: 2,
  pilotRole: 'DUAL',
});
```

```python
from aviation.logbook import LogbookTimeInput, validate_logbook_time

result = validate_logbook_time(LogbookTimeInput(
    total_time=2.0,
    pic_time=2.0,
    dual_received_time=2.0,
    day_time=2.0,
    pilot_role="DUAL",
))
```

The validator returns normalized PIC time and structured issues for role, duration,
condition, instrument, student, solo, and night-landing consistency. Provider parsing,
certificate eligibility, route inference, persistence, and presentation remain consumer
policy.

#### NOTAM record semantics (`aviation/notam`)

Provider-neutral normalization, classification, effective-window filtering, stable
severity sorting, and conservative text formatting. TypeScript and Python consume
the same Component acceptance vectors.

```typescript
import {
  filterRelevantNotams,
  normalizeNotamRecord,
} from '@aviation/shared-sdk/aviation/notam';

const notam = normalizeNotamRecord({
  id: '6/1234',
  location: 'KSFO',
  effectiveStart: '2026-10-31T10:00:00Z',
  effectiveEnd: '2026-10-31T14:00:00Z',
  text: 'RWY 10L CLSD',
});
const relevant = filterRelevantNotams(
  [notam],
  ['KSFO'],
  false,
  new Date('2026-10-31T12:00:00Z'),
);
```

```python
from datetime import datetime, timezone
from aviation.notam import filter_relevant_notams, normalize_notam_record

notam = normalize_notam_record({
    "id": "6/1234",
    "location": "KSFO",
    "effectiveStart": "2026-10-31T10:00:00Z",
    "effectiveEnd": "2026-10-31T14:00:00Z",
    "text": "RWY 10L CLSD",
})
relevant = filter_relevant_notams(
    [notam], ["KSFO"], False, datetime(2026, 10, 31, 12, tzinfo=timezone.utc)
)
```

FAA response extraction, HTTP/authentication, persistence, mock fallback, and app
presentation remain adapter or consumer responsibilities.

#### Hazard semantics (`aviation/hazards`)

Provider-neutral SIGMET, AIRMET, and TFR normalization plus inclusive time/altitude
evaluation and exact planar route-leg intersection. TypeScript and Python consume the
same Component acceptance vectors. The explicit-band route API keeps altitude policy
visible, while the existing cruise-altitude API remains as a plus-or-minus-500-foot
compatibility wrapper.

```typescript
import {
  findRouteHazardsInBand,
  normalizeHazardRecord,
} from '@aviation/shared-sdk/aviation/hazards';

const hazard = normalizeHazardRecord(providerNeutralRecord);
const hits = findRouteHazardsInBand(
  route, 11000, 13000, [hazard], new Date('2026-10-31T12:00:00Z')
);
```

```python
from aviation.hazards import find_route_hazards_in_band, normalize_hazard_record

hazard = normalize_hazard_record(provider_neutral_record)
hits = find_route_hazards_in_band(route, 11000, 13000, [hazard], reference_time)
```

AWC/FAA response parsing, HTTP behavior, geodesic route construction, operational
decisions, and application presentation remain adapter or consumer responsibilities.

### OpenClaw in-app chat (server-side)

The SDK provides an OpenClaw client for the aviation-chat proxy or app backends. **Do not use from the browser** (API key must stay server-side).

- The **aviation-chat proxy** reads Gateway URL and API key from **environment variables first** (for Railway and other deployments), then keystore. See `apps/aviation-chat/README.md` and `docs/OPENCLAW_CHAT.md`.
- When calling the client yourself, pass `baseUrl` and `apiKey` (from env or keystore). Call `sendMessage({ message, userId, appId, appContextPrefix?, conversationId?, history? })`.
- The proxy loads each app's `CLAUDE.md` (or `AI_CONTEXT.md`) and passes it as `appContextPrefix` so OpenClaw can give app-specific advice.

```typescript
import { createOpenClawClient } from '@aviation/shared-sdk';
import { createSecretLoader } from '@aviation/keystore';

// Prefer env (e.g. Railway), then keystore
const secrets = createSecretLoader('aviation-chat');
const baseUrl = process.env.OPENCLAW_BASE_URL ?? secrets.get('OPENCLAW_BASE_URL') ?? 'http://localhost:31415';
const apiKey = process.env.OPENCLAW_API_KEY ?? process.env.OPENCLAW_GATEWAY_TOKEN ?? secrets.get('OPENCLAW_API_KEY') ?? secrets.get('OPENCLAW_GATEWAY_TOKEN');

const client = createOpenClawClient({ baseUrl, apiKey });
const result = await client.sendMessage({
  message: 'How do I add a fuel stop?',
  userId: 'user-123',
  appId: 'flight-planner',
  appContextPrefix: claudeMdContent,
});
console.log(result.content);
```

## Installation

Within the monorepo, this package is referenced via `workspace:*` in dependent `package.json` files and installed automatically by `pnpm install` at the repo root.

## Usage

### TypeScript

```typescript
import { BackgroundService, AirportDatabase } from '@aviation/shared-sdk';

class MyService extends BackgroundService {
  private airports = new AirportDatabase();
  
  protected async onStart(): Promise<void> {
    const airport = this.airports.getByIcao('KSFO');
    console.log('Found:', airport?.name);
  }
  
  protected async onStop(): Promise<void> {
    // Cleanup
  }
}
```

### Python

```python
from aviation import AirportDatabase

db = AirportDatabase()
airport = db.get_by_icao('KSFO')
print(f'Found: {airport.name}')
```

## API Reference

### Airport Database

#### TypeScript API

**`AirportDatabase`**
- `getAirportCoordinates(code: string): Airport | null`
- `searchAirports(options: AirportSearchOptions): Airport[]`
- `search(query: string, limit?: number): Airport[]`
- `findNearby(lat: number, lon: number, radiusNm: number, limit?: number): Airport[]`
- `getByIcao(icao: string): Airport | null`
- `getByIata(iata: string): Airport | null`

**Convenience Functions:**
- `searchAirports(query: string, limit?: number): Airport[]`
- `getAirportByCode(code: string): Airport | null`
- `findNearbyAirports(lat: number, lon: number, radiusNm: number, limit?: number): Airport[]`

#### Python API

**`AirportDatabase`**
- `get_airport_coordinates(code: str) -> Optional[Airport]`
- `search_airports(**options) -> List[Airport]`
- `search(query: str, limit: int = 20) -> List[Airport]`
- `find_nearby(lat: float, lon: float, radius_nm: float, limit: int = 20) -> List[Airport]`
- `get_by_icao(icao: str) -> Optional[Airport]`
- `get_by_iata(iata: str) -> Optional[Airport]`

**Convenience Functions:**
- `search_airports(query: str, limit: int = 20) -> List[Airport]`
- `get_airport_by_code(code: str) -> Optional[Airport]`
- `find_nearby_airports(lat: float, lon: float, radius_nm: float, limit: int = 20) -> List[Airport]`

### Airport Data Structure

```typescript
interface Airport {
  icao: string;           // ICAO code (e.g., "KSFO")
  iata: string;           // IATA code (e.g., "SFO")
  name: string;           // Airport name
  city: string;           // City
  country: string;        // Country
  latitude: number;       // Latitude
  longitude: number;      // Longitude
  elevation?: number;     // Elevation in feet
  type?: string;          // Airport type
  distance_nm?: number;   // Distance in NM (proximity searches only)
}
```

## Development

```bash
# Build
pnpm run build

# Watch mode
pnpm run dev

# Run tests (162 tests via Vitest)
pnpm test

# Clean
pnpm run clean
```

## License

MIT

### Registration tracking

Import RegistrationTrackingClient from @aviation/shared-sdk/aviation/tracking.
This browser-safe subpath avoids loading server-only SDK modules. Configure
baseUrl to your Flight Tracker origin (or Meta App /api/v1/tracking), with an
optional bearer and injectable fetchFn. Call getPosition(tailNumber, { signal }).
Plot observation.latitude and longitude only when status is reported; display
observedAt and freshness alongside the marker.

The client validates identity, coordinates, observation age and source, preserves
no_report and unavailable, bounds response size and does not retry. Supply an
Aviation caller token, never a provider key. Non-loopback credentials require HTTPS.
A report is a timestamped observation, not a guaranteed current position.

### OpenClaw server-side transport admission

`createOpenClawClient` accepts explicit server-side configuration only; it does
not resolve environment or credentials. `OpenClawClientConfig.timeoutMs` may
shorten the default30000ms cancellation request within integer1..30000. At most32
active sends share a budget within each loaded module, across client instances;
capacity remains charged through fetch/read/cancel settlement, with no queue or
retry. Cancellation does not guarantee hard settlement or remote quiescence.

Input composition preserves system/context/history/user order. Configured HTTP(S)
base paths are preserved, while userinfo/query/fragment and redirect following
are refused. Serialized requests are capped at4MiB. Successful responses require
JSON/UTF-8, a decoded256KiB stream cap and at most8192 reads, exactly one completion
with actual content<=64KiB UTF-8, and admitted optional model/finish metadata.
Missing content is refused; actual empty content is valid. Error bodies are never
read into diagnostics. Fixed errors contain no provider/dependency values.
These are application adapter accounting/transport rules, not aviation-domain
algorithms, authenticated conversation ownership or a hard heap/deadline claim.
See the [owning transport contract](../../../specs/openclaw-transport.md) (#644).

## Private host foreground supervision

The existing e2eHostDeadlineCommand preserves literal argv/stdin/stdout and emits
an E2EHostExitRecord on stderr. Raw child outcomes remain distinct from a narrowly
accepted requested POSIX soft-stop convention. Expiry124, failure125, escalation
and unrelated nonzero results remain failures. Diagnostics carry no command or
environment values and never authorize cleanup. See the [private process contract](../../../specs/explanation-process-lifecycle.md#private-sdk-host-foreground-command-adapter).

## Private namespace command outcomes

The existing POSIX `e2eNamespaceDeadlineCommand` now emits one bounded stderr
`E2ENamespaceExitRecord` with schema `aviation/e2e-namespace-exit@1`. It preserves
child argv/input/output and raw shell status, stop/exit ordering, timer status,
expiry and resulting status. Expiry stays124 even when the child handles TERM
with0; unavailable clock or timer retirement fails125. Relative lifetime/grace
retain their whole-second ceiling; absolute leases round down conservatively.
This is separate from the broker's1000ms monotonic budget and the host adapter.
Diagnostics never authorize cleanup or expose commands, input or credentials.
See the [private isolated outcome contract](../../../specs/isolated-e2e-outcome.md).


The W&B calculateMission response now includes optional tail_source_qualification
for saved actual-tail flight missions. Generated TypeScript CJS/ESM/declaration
and Python types distinguish admitted/refused/indeterminate retained evidence
from numeric loading and eligible-tail-data. Refused sources return no flight
arithmetic; complete admitted sources still require entered individual placements
and all loading constraints. Eligibility is data qualification, never operational
flight approval. Existing clients make one authenticated read-only calculation
request and do not save, retry, acquire credentials or promote estimates.
