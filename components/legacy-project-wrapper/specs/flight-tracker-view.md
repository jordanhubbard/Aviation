---
name: flight-tracker-view
summary: Shared display projections and literal bounded map labels
kind: api
---
# Flight Tracker view boundary

### Requirement: Share map and tracked-table display conversions

Flight Tracker's HTTP adapter SHALL delegate altitude and velocity conversion to
the public navigation convert.metersToFeet and speedConvert.mpsToKnots APIs.
GET live/tracked records SHALL add display.altitudeFt and display.speedKnots,
preserving raw SI fields, fixture tags and the existing nullish geometric-over-
barometric altitude preference. Tracked display values use the current position.
Missing/nonfinite inputs and nonfinite converted results SHALL become null;
observed zero and negative altitude SHALL remain values. The adapter SHALL NOT
mutate service snapshots or create new history observations while projecting.

The served map tooltip and tracked table SHALL format these projected values,
with an em dash for unknown/missing display fields and no independent unit
conversion or raw-SI fallback. Existing bounds and signed fixture admission remain.
Formatting/rounding is application presentation; the conversion belongs to shared
navigation. This does not establish observation age, provider validity or layout.

#### Scenario: A zero or unknown altitude reaches both views

- **WHEN** the adapter projects a current live/track record with zero or unknown altitude
- **THEN** shared conversion preserves zero, unknown remains null and raw SI data remains unchanged
- **AND** both map tooltip and tracked table format the same display value without converting it again

### Requirement: Render provider tooltip labels as text

Map tooltips SHALL receive an owned DOM node populated through textContent,
never provider-bearing HTML. Callsign/identity fallback, the bullet separator,
shared projected altitude formatting and marker options/interactions SHALL remain.
Repeated updates SHALL reuse the existing tooltip owner and replace its content,
with at most one tooltip per marker and no interpreted markup or handlers.
This is a rendering boundary, not provider authentication or observation freshness.

#### Scenario: A label contains markup-looking text

- **WHEN** a callsign or fallback identity contains HTML-looking characters
- **THEN** the tooltip displays those characters literally, with no provider-created elements or handlers
### Requirement: Contain provider labels at desktop and mobile widths

Map tooltip and tracked-table labels SHALL wrap inside their containers without
truncating or interpreting provider text. At desktop and narrow mobile widths,
long admitted callsigns/country labels SHALL NOT expand the sidebar or document
beyond the viewport. Existing headings, controls, marker tracking/removal and
projected altitude/speed values SHALL remain available.

#### Scenario: A tracked record has the maximum admitted label lengths

- **WHEN** a 64-code-unit callsign and 128-code-unit country are displayed
- **THEN** both labels remain literal, complete and contained at desktop/mobile widths
- **AND** tracking/removal, marker updates and zero/unknown display values still work

### Requirement: Discover cached projections through the tracking boundary

The Flight Tracker application owns public, read-only GET /api/flights and
GET /api/tracked. These handlers read current process-local snapshots without
starting a provider lookup. Their additive display fields SHALL be documented in
the existing tracking service OpenAPI, preserving the registration operation and
its dynamically declared bearer/public mode. The cached reads themselves require
no downstream credential and introduce no per-operation rate limiter. The common
gateway and MCP retain their independent transport authentication and existing
error/size limits. No provider credential SHALL enter a browser or schema.

The owning document SHALL retain /api/registration/openapi.json and discovery at
/api/v1/tracking/api/registration/openapi.json, aviation://v1/tracking/openapi,
v1.tracking.describe and v1.tracking.request. Existing generic adapters remain
compatible. MCP buffers at most 4 MiB and relays neither streams nor WebSockets;
the cached reads are ordinary JSON responses. Existing gateway authorization,
429/Retry-After and upstream error propagation SHALL remain intact.

GET /api/flights retains optional lamin/lomin/lamax/lomax query bounds, applied
only when all four exist using the existing numeric conversion. Partial bounds
are ignored. This change SHALL NOT invent new validation or a provider call.
The response retains flights, total and updatedAt (HTTP projection time, not an
observation timestamp). GET /api/tracked retains tracked and total. Raw snapshot
fields remain present; display always contains altitudeFt and speedKnots, each a
finite number or null. Neither read creates history or mutates cached records.
Both cached reads retain GET-only dispatch and ordinary JSON framing. Unsupported
methods retain the existing HTTP200 HTML application-page fallback, passed through
unchanged by gateway HTTP/MCP; they do not become cached JSON operations. Existing
POST/DELETE tracked-aircraft mutation routes remain separate and unchanged. The
existing gateway payload cap remains.

#### Scenario: A client discovers and reads a synthetic cached projection

- **WHEN** a client reads the catalog, HTTP schema, MCP resource and describe tool
- **THEN** both cached operations and the existing registration operation are present
- **AND** direct HTTP, gateway HTTP and MCP preserve projected values, nulls, raw SI
  fields, status/error behavior and authorization without any provider effect

