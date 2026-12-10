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


### Requirement: Retain one implemented application entry path

Flight Tracker SHALL build its server entry from src/index.ts and run the emitted
dist/index.js through its declared package/container launch paths. The server's
existing HTTP-generated browser view SHALL remain the implemented client. The
unused src/index.js React bootstrap, whose ./App target is absent, SHALL be retired;
no broken alternate browser entry, React dependency, compatibility shim or alias
from browser code to the Node server SHALL be introduced to preserve that scaffold.

Before retirement, source/build/caller inspection SHALL distinguish the stale
source path from emitted dist/index.js and preserve the implemented entry point,
launch configuration and UI handlers. The maintained function-audit packet SHALL
retain complete source membership after removal, without changing other source
hashes/counts or claiming external-consumer, browser/runtime or delivery acceptance.

#### Scenario: The declared package and container entry are built

- **WHEN** the retained application is built through its declared TypeScript command
- **THEN** the implemented src/index.ts emits the dist/index.js package/container entry
- **AND** no unresolved React/App bootstrap remains as an alternate source entry
