# Aviation avionics acceptance contract

GDL90 conformance SHALL load [gdl90.json](gdl90.json), using independent framing/FCS and traffic examples from
the published Public ICD, alongside malformed, escaped, concatenated, partial and
oversized input. Both bindings must agree on decoded fields, null sentinels,
unsupported-message reporting and bounded recovery. Protocol fixtures prove byte
interpretation only; actual UDP transport and receiver hardware require separate
integration evidence under #493.

An independent oracle loads `vectors.json` and evaluates protocol, rendering,
AHRS/ADC/GPS device cases, and ADF/DME receiver cases against the common packages.
Acceptance does not open a network connection, browser, simulator process, or physical
avionics device.

## Requirement: Telemetry and commands validate

### Scenario: Full, partial, and invalid payloads are classified

- **WHEN** the declared payloads are evaluated
- **THEN** valid snapshots and deltas pass while incomplete or ill-typed values fail

### Scenario: Commands are closed and typed

- **WHEN** declared valid and invalid command payloads are evaluated
- **THEN** only the supported commands with valid fields pass

## Requirement: Flight-plan exchange is deterministic

### Scenario: A GPX route is imported

- **WHEN** the declared route is imported
- **THEN** waypoint identities, altitude conversion, distance, and initial bearing
  match the vector

### Scenario: A route contains an absent coordinate

- **WHEN** a consecutive waypoint pair lacks a coordinate
- **THEN** the distance adapter skips that pair without joining across the gap,
  and the bearing adapter returns no bearing for an incomplete endpoint
### Scenario: A complete coordinate pair is invalid

- **WHEN** a complete pair contains a non-finite or out-of-range coordinate
- **THEN** common navigation rejects it explicitly rather than publishing invalid
  geometry

## Requirement: Layout and render ordering agree

### Scenario: A standard PFD is laid out and rendered

- **WHEN** the declared viewport and telemetry are rendered once
- **THEN** layout rectangles and enabled layer order match the vector

## Requirement: Drawing primitives perform observable work

### Scenario: Core primitives draw to a recording context

- **WHEN** attitude, compass, arc, marker, tape, and text primitives run
- **THEN** the expected canvas operation families are present and context state is
  balanced

## Requirement: Sensor models agree across languages

### Scenario: AHRS, ADC, and GPS vectors are evaluated

- **WHEN** TypeScript and Python realizations evaluate the declared device inputs
- **THEN** their unit-explicit solutions match the same expected records within the
  declared floating-point tolerance

### Scenario: Invalid sensor input is supplied

- **WHEN** a coordinate is out of range, a numeric input is non-finite, or an
  altimeter setting is non-positive
- **THEN** both realizations reject it instead of manufacturing telemetry

## Requirement: Radio receiver models agree across languages

### Scenario: A tuned station is inside its service volume

- **WHEN** TypeScript and Python ADF/DME realizations evaluate the same receiver and
  station records
- **THEN** station selection, bearing, great-circle distance, slant range,
  station-relative ground speed, and bounded signal strength match the shared vectors

### Scenario: No usable station matches

- **WHEN** the tuned frequency does not match a station or the receiver is outside its
  declared service volume
- **THEN** both realizations return an unavailable solution with empty station identity
  and zero signal instead of fabricated navigation data

### Scenario: Invalid radio geometry is supplied

- **WHEN** receiver coordinates, station coordinates, frequency, elevation, or service
  volume is non-finite or structurally invalid
- **THEN** both realizations reject it

## Requirement: Portable control models agree across languages

### Scenario: Marker and audio-panel state is evaluated

- **WHEN** TypeScript and Python realizations receive the same aircraft position,
  explicit marker-site catalog, source selection, volume, and signal inputs
- **THEN** marker priority, active lamps, and derived audio levels match the shared
  vectors

### Scenario: Transponder state advances

- **WHEN** both realizations normalize a squawk, apply a mode, trigger IDENT, and
  advance elapsed time
- **THEN** mode, code, IDENT state, and remaining duration match the shared vectors

### Scenario: Invalid control input is supplied

- **WHEN** marker radii are unordered, an audio level is outside zero through one, a
  squawk contains a non-octal digit, or elapsed time is invalid
- **THEN** both realizations reject it

## Requirement: Common SDK CI runs

### Scenario: Radio and auxiliary audio controls transition

- **WHEN** TypeScript and Python execute the shared tuning, swapping, COM PTT,
  receive, volume, intercom/music, and simultaneous marker-input vectors
- **THEN** their state records agree, including both frequency-band boundaries
- **AND** invalid bands, channel spacing, non-finite values, boolean controls,
  volume, and NAV transmission fail without modifying the original record

### Scenario: Authority or realization changes

- **WHEN** this Component, vectors, protocol/rendering package, simulator adapter, or
  SDK workflow changes
- **THEN** avionics conformance runs independently of application tests

## Requirement: Receiver extensions preserve altitude meaning

### Scenario: Device metadata and unknown versions are received

- **WHEN** both bindings decode the declared extension vectors at every split
- **THEN** full-width serials, UTF-8 names, datum/policy/reserved bits and unknown
  version/subtype behavior agree with the published layout
- **AND** malformed known lengths fail without a usable report

### Scenario: A host resolves geometry with a receiver profile

- **WHEN** either binding uses an MSL, ellipsoid, absent or uncertain profile
- **THEN** resolved values and provenance agree, the input remains unchanged and
  pressure-altitude reports cannot be passed as geometry
