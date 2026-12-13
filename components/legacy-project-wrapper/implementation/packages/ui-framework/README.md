# @aviation/ui-framework

Shared UI components and patterns for aviation applications, including map components, multi-tab interfaces, and reusable UI utilities.

## Features

### 🗺️ Aviation Map Components

Comprehensive Leaflet-based map components optimized for aviation applications:

- **BaseMap** - Pre-configured map with aviation-optimized defaults
- **WindBarbMarker** - Meteorological wind barb markers with flight category color coding
- **WeatherOverlay** - OpenWeatherMap weather overlay layers
- **FitBounds** - Automatic map bounds fitting
- **Icons** - Wind barbs, airplane icons, and custom markers

### 🎨 Flight Category Color Coding

Standard aviation color schemes for VFR/MVFR/IFR/LIFR conditions:
- VFR (Visual Flight Rules): Green
- MVFR (Marginal VFR): Blue
- IFR (Instrument Flight Rules): Red
- LIFR (Low IFR): Purple

### 🧰 Utilities

- Nautical mile and meter conversions from the shared navigation SDK
- Icon generation (wind barbs, circles, airplanes)
- Flight category validation

## Installation

Within the monorepo, this package is referenced via `workspace:*` in dependent `package.json` files and installed automatically by `pnpm install` at the repo root.

```bash
# From monorepo root
pnpm install
```

### Peer Dependencies

```bash
pnpm add react react-dom leaflet react-leaflet
```

## Usage

### Basic Map

```tsx
import { BaseMap, FitBounds } from '@aviation/ui-framework';

function MyMap() {
  const airports = [
    [37.7749, -122.4194], // KSFO
    [40.7128, -74.0060],  // KJFK
  ];

  return (
    <BaseMap 
      center={[37.7749, -122.4194]} 
      zoom={4}
      style={{ height: '500px', width: '100%' }}
    >
      <FitBounds points={airports} padding={0.1} />
    </BaseMap>
  );
}
```

### Wind Barbs

```tsx
import { BaseMap, WindBarbMarker } from '@aviation/ui-framework';

function WeatherMap() {
  return (
    <BaseMap center={[37.7749, -122.4194]} zoom={9}>
      <WindBarbMarker
        position={[37.7749, -122.4194]}
        direction={270}
        speedKts={15}
        category="VFR"
        label="KSFO"
      />
    </BaseMap>
  );
}
```

### Weather Overlays

```tsx
import { BaseMap, WeatherOverlay } from '@aviation/ui-framework';

function WeatherMap() {
  const apiKey = process.env.OPENWEATHERMAP_API_KEY;

  return (
    <BaseMap center={[37.7749, -122.4194]} zoom={6}>
      <WeatherOverlay 
        type="clouds" 
        apiKey={apiKey} 
        opacity={0.5}
      />
      <WeatherOverlay 
        type="precipitation" 
        apiKey={apiKey} 
        opacity={0.6}
      />
    </BaseMap>
  );
}
```

### Flight Category Markers

```tsx
import { 
  BaseMap, 
  CircleMarker, 
  Popup,
  CATEGORY_COLORS,
  type FlightCategory 
} from '@aviation/ui-framework';

function AirportMap() {
  const category: FlightCategory = 'MVFR';
  const colors = CATEGORY_COLORS[category];

  return (
    <BaseMap center={[37.7749, -122.4194]} zoom={9}>
      <CircleMarker
        center={[37.7749, -122.4194]}
        radius={8}
        pathOptions={{
          fillColor: colors.fill,
          color: colors.stroke,
          weight: 2,
          fillOpacity: 0.9,
        }}
      >
        <Popup>
          KSFO - San Francisco International
          <br />
          Category: {category}
        </Popup>
      </CircleMarker>
    </BaseMap>
  );
}
```

### Custom Icons

```tsx
import { 
  BaseMap, 
  Marker, 
  createAirplaneIcon,
  createCircleIcon 
} from '@aviation/ui-framework';

function FlightMap() {
  const planeIcon = createAirplaneIcon('#1976d2', 32, 45); // 45° heading
  const circleIcon = createCircleIcon('#2e7d32', 16);

  return (
    <BaseMap center={[37.7749, -122.4194]} zoom={9}>
      <Marker position={[37.7749, -122.4194]} icon={planeIcon} />
      <Marker position={[37.6213, -122.3790]} icon={circleIcon} />
    </BaseMap>
  );
}
```

### Multiple Tile Layers

```tsx
import { BaseMap } from '@aviation/ui-framework';

function TopoMap() {
  return (
    <BaseMap 
      center={[37.7749, -122.4194]} 
      zoom={9}
      tileLayer="openTopoMap"  // or 'satellite'
    />
  );
}

function CustomMap() {
  return (
    <BaseMap 
      center={[37.7749, -122.4194]} 
      zoom={9}
      tileLayer="custom"
      customTileUrl="https://your-tile-server/{z}/{x}/{y}.png"
      customTileAttribution="© Your Attribution"
    />
  );
}
```

## API Reference

### Components

#### `<BaseMap>`

Base map component with aviation-optimized defaults.

**Props:**
- `center: LatLngExpression` - Center position [lat, lon]
- `zoom?: number` - Initial zoom level (default: 9)
- `scrollWheelZoom?: boolean` - Enable scroll zoom (default: true)
- `tileLayer?: 'openStreetMap' | 'openTopoMap' | 'satellite' | 'custom'` - Tile layer type
- `style?: React.CSSProperties` - Container style
- `children?: React.ReactNode` - Child components (markers, etc.)

#### `<WindBarbMarker>`

Wind barb marker following meteorological standards.

**Props:**
- `position: LatLngExpression` - Marker position
- `direction: number` - Wind direction (degrees, meteorological)
- `speedKts: number` - Wind speed in knots
- `category?: FlightCategory` - Flight category for color coding
- `size?: number` - Icon size (default: 40)
- `label?: string` - Popup label

#### `<WeatherOverlay>`

OpenWeatherMap weather overlay layer.

**Props:**
- `type: WeatherOverlayType` - 'clouds' | 'wind' | 'precipitation' | 'temperature'
- `apiKey: string` - OpenWeatherMap API key
- `opacity?: number` - Overlay opacity 0-1 (default: 0.6)
- `enabled?: boolean` - Enable/disable overlay (default: true)

#### `<FitBounds>`

Automatically fits map bounds to points.

**Props:**
- `points: LatLngExpression[]` - Array of coordinates
- `padding?: number` - Padding factor 0-1 (default: 0.25)
- `animate?: boolean` - Animate transition (default: true)
- `maxZoom?: number` - Maximum zoom level

### Hooks

#### `useFitBounds(points, options)`

Hook to fit map bounds programmatically.

```tsx
function MyComponent() {
  useFitBounds(
    [[37.7749, -122.4194], [40.7128, -74.0060]], 
    { padding: 0.1, animate: true }
  );
  return null;
}
```

### Utilities

#### `createWindBarbIcon(direction, speedKts, category?, size?)`

Creates a Leaflet DivIcon with a wind barb.

#### `createCircleIcon(color, size?, stroke?, strokeWidth?)`

Creates a simple circle icon.

#### `createAirplaneIcon(color?, size?, rotation?)`

Creates an airplane icon with optional rotation.

#### `toFlightCategory(value)`

Validates and normalizes flight category strings.

#### `nmToMeters(nm)` / `metersToNm(meters)`

Unit conversion utilities.

### Constants

#### `CATEGORY_COLORS`

Standard flight category color scheme:

```tsx
{
  VFR: { fill: '#2e7d32', stroke: '#ffffff' },
  MVFR: { fill: '#1976d2', stroke: '#ffffff' },
  IFR: { fill: '#d32f2f', stroke: '#ffffff' },
  LIFR: { fill: '#8e24aa', stroke: '#ffffff' },
  UNKNOWN: { fill: '#9e9e9e', stroke: '#ffffff' }
}
```

#### `DEFAULT_TILE_LAYERS`

Pre-configured tile layer URLs:
- `openStreetMap`
- `openTopoMap`
- `satellite`

#### `OPENWEATHER_LAYERS`

OpenWeatherMap layer types.

## TypeScript Support

Full TypeScript support with comprehensive type definitions. The package includes `src/css-modules.d.ts` which declares the `*.css` module type so TypeScript does not error on CSS imports.

The package tsconfig sets `"ignoreDeprecations": "5.0"` (or `"6.0"` depending on the installed TypeScript version) to suppress the `moduleResolution: "node"` deprecation warning.

```tsx
import type { 
  FlightCategory, 
  GeoPoint, 
  MapMarker,
  WindBarbConfig 
} from '@aviation/ui-framework';
```

## CSS

The package includes Leaflet CSS. Make sure it's imported:

```tsx
import 'leaflet/dist/leaflet.css'; // or import from @aviation/ui-framework
```

## Examples

See the [flight-planner app](../../apps/flight-planner) for real-world usage examples.

## License

MIT

## ChatPanel recovery and page lifetime

The public `./chat` entry and existing ChatPanel props are preserved. Local state
uses the canonical proxy and exact supplied user/app/conversation tuple, with
omitted/empty/default conversation aliases. These identities separate supplied
scopes; they do not authenticate a user. In each loaded store, at most 32 scopes
and 8MiB of charged state protect drafts, uncertain sent copies and active settlement reservations.
Visible messages retain at most 20 turns/512KiB. These are accounting limits,
not a hard browser heap guarantee. No browser storage or disk persistence is added;
reload/close loses page state and is disclosed in the panel.

A send keeps its draft until successful atomic local publication. Failure protects
an uncertain copy separately from later edits and requires explicit restore or
discard before another send. Restore cannot overwrite a different draft. Saved
conversations expose selectable copies only for the same proxy/user/app group.
Clear confirmations bind the observed entry version and cannot clear active work.
Capacity and input growth refuse visibly without eviction or silent truncation.

Prop changes/unmount request cancellation only for work owned by that view.
Stop/deadline requests retain pending state through fetch/read/cancel settlement;
late aborted replies cannot enter another scope. No cancellation proves rollback,
remote quiescence or delivery failure, and nothing automatically replays. Browser
requests contain selected scope/message only, with no API keys or local-history
reconstruction. Request/response bounds and strict consumed-field admission match
the [private UI-state contract](../../../specs/chat-panel-recovery.md) (#645).
Recognized server history headers explain temporary context; unknown headers and
empty input context remain explicitly ambiguous. Local visible history never
silently rebuilds server history.

Store/DOM and emitted-entry controls are local evidence. Actual desktop/mobile
rendering, independent review and original native/owner/consumer/provider gates
remain separately qualified; jsdom and static markup do not prove browser behavior.

### Controlled browser qualification

After building the public chat entry, run `pnpm run test:browser`. It reuses the
installed root Playwright and Vitest/Vite tooling, serves only synthetic loopback
fixtures, and retains captures/accessibility/errors/selected input and executable
observations below the repository `_build/chat-panel-browser/` directory. CI runs
it after its existing managed Chromium setup and retains the evidence artifact.
No new product dependency is added. Node, Python3 (security attribute names) and
an available Linux Chromium are required.

Managed Chromium is selected through the pinned SDK by default. An already
available alternative requires explicit `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`;
when this is a launcher wrapper, also set `PLAYWRIGHT_CHROMIUM_BINARY_PATH` to the
actual expected executable. The actual owned root must match that binary. Selected
metadata/content/link drift and abnormal/recovered shutdown fail qualification;
no browser metadata is stripped or ignored. This is controlled Linux retained UI
evidence, not native Mac #625/#636, physical-device or real provider admission.
