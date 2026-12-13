# Aviation airports acceptance contract

Independent behavior oracles load `vectors.json` and run the synthetic vectors
against each required binding. Installed-package checks use the pinned snapshot in
the distribution. Neither test calls an external airport-data provider.

## Requirement: Normalization is deterministic

### Scenario: Invalid records are omitted

- **WHEN** records lack an ICAO identity or contain out-of-range coordinates
- **THEN** every binding reports the same valid record count

### Scenario: Provider numeric fields have invalid types or incomplete values

- **WHEN** a coordinate contains a unit suffix, digit separator, boolean, or array
- **THEN** the record is omitted
- **AND** other records with complete finite decimal coordinate strings are retained
- **AND** malformed optional elevations are absent

## Requirement: Identity and missing values agree

### Scenario: IATA lookup preserves elevation

- **WHEN** the lowercase IATA code `alp` is looked up
- **THEN** `KAAA` is returned with its 100-foot MSL elevation

### Scenario: Missing elevation remains missing

- **WHEN** `KBBB` is looked up
- **THEN** its elevation is represented as absent, not zero

## Requirement: Search and proximity agree

### Scenario: Exact code ranks first

- **WHEN** text search receives `KBBB`
- **THEN** `KBBB` is the first result

### Scenario: An earlier prefix alias competes with a literal code

- **GIVEN** `DDD` precedes `KDDD` in the dataset
- **WHEN** ranked text search receives `kddd`
- **THEN** `KDDD` ranks ahead of `DDD`
- **AND** earlier or later prefix aliases are still eligible results

### Scenario: Nearby airports are sorted in nautical miles

- **WHEN** the origin is `(0, 0)` with a 65-nautical-mile radius
- **THEN** `KAAA` precedes `KBBB` and their distances match the shared tolerances

### Scenario: Query results preserve optional regions

- **WHEN** exact lookup, ranked text search, or proximity search returns a record
- **THEN** every binding preserves its region when the dataset supplies one
- **AND** records without a region omit the field

## Requirement: Common SDK CI runs

### Scenario: Airport authority or a realization changes

- **WHEN** this Component, its vectors, a binding, package metadata, or the SDK workflow
  changes
- **THEN** the TypeScript and Python conformance adapters run independently

## Requirement: Exact identities precede prefix aliases

### Scenario: A stripped alias names a different airport

- **GIVEN** an earlier airport has IATA `AAA` and a later airport has ICAO `KAAA`
- **WHEN** callers alternate `AAA`, `KAAA`, and lowercase queries
- **THEN** exact identities select their own records, independent of lookup order
- **AND** an unambiguous prefix alias still resolves when no exact identity exists

### Scenario: A four-character local identifier has an optional K prefix

- **WHEN** a caller looks up or searches for `k00aa`
- **THEN** the unambiguous local identifier `00AA` is available in both bindings
- **AND** a four-letter ICAO code does not acquire a five-letter alias

### Scenario: Two records share an exact identifier

- **GIVEN** the first record uses `CDE` as its primary code and a later record
  uses `CDE` as an IATA code
- **WHEN** callers look up `CDE` with a cold or warmed cache
- **THEN** the first record is returned in both states
- **AND** the later record remains available by its own primary code

## Requirement: Installed packages resolve the shared airport snapshot

### Scenario: An installed SDK is used from an unrelated directory

- **GIVEN** the Python wheel or Node package has been built from the SDK source and installed
  without a source checkout
- **WHEN** a caller looks up a known airport with no explicit dataset
- **THEN** the installed SDK returns that airport from the bundled dataset
- **AND** the archive contains the exact dataset and its corresponding provenance manifest
- **AND** the Node bundled entry point works through both CommonJS and ESM

### Scenario: A caller supplies an alternate airport dataset

- **WHEN** the caller supplies an explicit dataset path or an existing dataset via
  `AVIATION_AIRPORTS_DATA`
- **THEN** the installed SDK reads the alternate dataset
- **AND** an explicit path takes precedence over the environment override
