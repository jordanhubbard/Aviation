# Aviation weather interface

`aviation.weather` exposes provider-neutral observation and forecast behavior. Bindings
may use idiomatic names while preserving these operations and units.

| Operation | Contract |
| --- | --- |
| Parse METAR | Extract wind, visibility, Fahrenheit temperature, and lowest ceiling |
| Classify conditions | Return VFR/MVFR/IFR/LIFR/UNKNOWN from visibility and ceiling |
| Interpret METAR category | Classify reported sky conditions and return nullable observed visibility and ceiling |
| Recommend and warn | Produce deterministic category guidance and threshold warnings |
| Normalize provider weather | Convert provider payloads to the common airport-weather shape |
| Fetch observations | Normalize stations, bound requests, and expose provider failures |
| Fetch AWC JSON reports | Fixed six-product acquisition through an injected trusted bounded JSON transport; preserve complete raw report records |
| Fetch pressure-level forecast | Fixed Open-Meteo request planning and acquisition; preserve raw data and validate requested units/array alignment |
| Fetch forecasts | Validate requested horizons and normalize current/daily/hourly fields |
| Score departure windows | Deterministically rank forecast windows, best first |

## Units and missing values

- Wind direction: degrees true; variable wind is absent.
- Wind speed and gust: knots.
- Visibility: statute miles.
- Ceiling: feet AGL, lowest BKN/OVC/VV layer.
- Temperature fields suffixed `_f`: degrees Fahrenheit.
- Missing values are absent/null and are not silently replaced with favorable weather.

## Compatibility

Adding an optional provider field is backward compatible. Changing units, category
thresholds, missing-value behavior, normalized field names, warning text, or scoring
order is a breaking interface change.

Observation acquisition accepts raw reports with optional `METAR` or `SPECI`
prefixes, matches the following station token, and preserves the complete raw report.

## METAR category interpretation

TypeScript `interpretMetarCategory(raw)` and Python `interpret_metar_category(raw)`
return `{category, visibility_sm, ceiling_ft}`. Visibility and ceiling fields
are null when a corresponding numeric observation is unavailable. The
classifier reads the observation body before `RMK` and ignores a terminal
`=`. It requires a station and observation time, allows a `METAR` or
`SPECI` prefix, and returns unknown when the report is a `NIL` or exceeds
4096 UTF-16 code units.

A valid numeric BKN, OVC or VV layer supplies the lowest reported ceiling.
Valid FEW/SCT layers alone and explicit CLR, SKC, NSC or NCD report no
category-limiting ceiling. That case classifies from visibility alone and
leaves the numeric ceiling null. CAVOK without conflicting sky or visibility
tokens establishes VFR and leaves both exact measurements null. Missing or
malformed sky data returns UNKNOWN. Missing supported visibility also
returns UNKNOWN unless CAVOK supplies the categorical observation.

The numeric-only classifier keeps its existing contract for null inputs.
The interpreter is pure and does not modify or fetch the report.

## AWC JSON acquisition

TypeScript `fetchAWCJSONReports(product, params, transport)` is asynchronous;
Python `fetch_awc_json_reports(product, params, transport)` is synchronous. Both
return `{url, reports}`. URL is exactly
`https://aviationweather.gov/api/data/` plus one of `metar`, `taf`, `pirep`,
`gairmet`, `airsigmet`, `cwa`. There is no caller-selected origin, path, format,
credential or automatic retry. A shared provider URL constant also supplies the
existing raw-METAR implementation's default origin.

Only these parameters are admitted, before invoking transport:

- METAR/TAF: exactly `ids`, a string of at most 8192 characters containing a
  comma-separated list of one to forty station IDs. Trim ASCII space, tab, CR and
  LF from each ID, validate ASCII syntax, then uppercase; require one to eighty ASCII letters, digits,
  underscores, dots or hyphens, beginning with a letter or digit. Preserve order
  and duplicates. Extended IDs remain available for the existing provider catalog;
  public application routes may retain narrower airport validation.
- PIREP: exactly `id`, `distance`, `age`. Normalize one station ID as above,
  with the same 8192-character input ceiling;
  distance is a finite number in [1, 500] nautical miles, age is an integer in
  [1, 24] hours. Booleans are not numbers.
- GAIRMET/AIRSIGMET/CWA: no parameters.

Transport receives `(url, {...validatedParams, format: 'json'})` exactly once.
It is trusted to enforce the existing twenty-second request timeout, reject HTTP
errors, return parsed JSON, map HTTP 204 to an empty list, and reject responses
larger than 20 MiB after download. This existing post-download check is not a
streaming memory cap; an injected callback does not independently establish those
bounds. The common capability accepts only a list of object records. It preserves
their complete contents and order; empty lists remain empty. It exposes generic
request/response/provider errors without echoing transport exception text, URLs or
credentials. There is no stale fallback or cache in this acquisition function.

The Planner compatibility adapter retains its five-minute bounded cache, source
URL/provider/retrieval timestamp and `available`/`no_reports` envelope. Transport or
schema failure remains HTTP 503/unavailable and never becomes an empty successful
response. Existing route batching and mixed-success behavior remain application
policy.

## Open-Meteo pressure-level forecasts

TypeScript `planPressureLevelForecast(lat, lon, levels, hours)` and Python
`plan_pressure_level_forecast(lat, lon, levels, hours)` return
`{url, params, levels_hpa}`. The URL is exactly
`https://api.open-meteo.com/v1/forecast`; no caller-selected origin is accepted.
`getPressureLevelForecast(lat, lon, levels, hours, transport)` and Python
`get_pressure_level_forecast(lat, lon, levels, hours, transport)` acquire through
the same planner and return `{url, data, levels_hpa}`. Acquisition accepts original
inputs, not a caller-modifiable plan. Planning is pure and supplies normalized
levels for application-owned cache keys.

Coordinates are finite numbers in latitude [-90, 90] and longitude [-180, 180].
Supply one to eight numeric integer level entries drawn from
`[1000, 925, 850, 700, 500, 300, 250, 200]` hPa. Preserve first-occurrence order
when deduplicating. Python integer enums are supported; booleans are rejected in
every numeric input. Hours is an integer value in [1, 72].

For each deduplicated level, request variables in this exact order:
`wind_speed`, `wind_direction`, `temperature`, `geopotential_height`, each suffixed
`_<level>hPa`, joined by commas. Params also include the input latitude/longitude,
`wind_speed_unit=kn`, `temperature_unit=celsius`, `timezone=UTC` and
`forecast_hours=hours`. A common constant supplies the forecast URL to existing
Open-Meteo methods without changing their other query fields or behavior.

Transport has the same trusted twenty-second, HTTP-error, parsed-JSON and
20 MiB post-download obligations described above; these are not independent
streaming bounds. Acquisition invokes it exactly once, with no retry or stale
fallback. Failures use a generic `OpenMeteoError`-compatible typed error, omitting
transport details and exception context. Existing methods retain their own
exception behavior.

Require a provider object with numeric (not boolean) `utc_offset_seconds=0`,
`hourly` and `hourly_units` objects, and a nonempty hourly time array no longer
than the requested hours. Every requested variable must have an array of exactly
that length and the exact corresponding unit `kn`, `°`, `°C` or `m`. Reject
missing arrays, alignment failures and unit drift, rather than converting or
relabeling data. Preserve the full original provider object, time strings, nulls,
unknown fields and units. This does not interpret timestamps or certify source
weather values, interpolate, convert pressure to flight altitude, or create an
observed-weather product.

Planner retains its thirty-minute bounded cache keyed by normalized levels,
source/provider/license/attribution envelope and existing modeled-weather
limitations. Provider failures remain unavailable/503.

## AWC station catalog

TypeScript `interpretAWCStationCatalog(payload)` and Python
`interpret_awc_station_catalog(payload)` are pure and return
`{stations, total_catalog_records, excluded_unlocated_count,
unlocated_taf_station_ids}`. Require a nonempty JSON list of at most 50,000
object rows. Validate every row before returning; any malformed row invalidates
the entire catalog, including rows excluded for sentinel coordinates.

`id` is an unchanged, nonempty ASCII identifier matching
`[A-Za-z0-9][A-Za-z0-9_.-]{0,79}`. `icaoId` may be absent, null or empty;
otherwise it follows the same syntax unchanged. `siteType` is an array of strings;
unknown strings and duplicates are preserved. Coordinates must be finite numeric
values, excluding booleans and numeric strings. Both coordinates together in
`(-100, -99]` mark an unlocated row. Otherwise latitude must be in [-90,90]
and longitude in [-180,180]. Preserve located rows, order, duplicates, nested
unknown fields and nulls exactly. Count every excluded row; collect its nonempty
ICAO identity if `siteType` contains exact `TAF`, preserving order and duplicates.
No normalization, inference, deduplication or partial success is permitted.
This deliberately rejects the prior application's boolean/string coordinate
coercion and malformed identifiers.

`fetchAWCStationCatalog(transport)` (asynchronous) and Python
`fetch_awc_station_catalog(transport)` (synchronous) invoke transport exactly
once with `(AWC_STATION_CATALOG_URL, {})`, interpret its parsed result and add
`url` to the result. The fixed URL is
`https://aviationweather.gov/data/cache/stations.cache.json.gz`; one shared AWC
origin supplies this and the existing data API URL. No credentials, arbitrary
origins, retries, cache or stale fallback are added. A distinct generic
`AWCStationCatalogError` classifies request/provider/response failures without
retaining private transport details or Python exception context.

The injected transport is explicitly trusted to enforce a twenty-second request
timeout, HTTP success, the existing 20 MiB post-download compressed response
bound and a 16 MiB decompressed ceiling. It must require a complete single gzip
stream with valid CRC and reject truncation, trailing bytes and concatenated
streams before JSON parsing. These callback obligations are not independent SDK
bounds or a streaming-download memory cap. Browser-consumed SDK modules import
no Node gzip facilities. Planner's generic transport implements decompression;
its compatibility adapter retains the 24-hour bounded cache, existing source
URL/timestamp/count fields and located-row tuple. Discovery and route selection
stay application policy; failures remain unavailable/503 without stale success.

## Credentialed Python OpenWeather compatibility adapter

`get_current_weather(*, lat, lon, api_key=None, service_id=None)` retains the fixed
OpenWeather current-weather endpoint, imperial fields, twenty-second request,
five-minute cache and no retry. Optional explicit credentials remain available
where enrollment/never-managed authority permits legacy compatibility. An enrolled
caller resolves the canonical `OPENWEATHERMAP_API_KEY` and legacy
`OPENWEATHER_API_KEY` atomically through its compiled namespace before any cache
access. Rotation partitions cached and stale responses by nonpublic credential
identity; revocation, invalid authority or resolution failure denies before cache
and HTTP. Signed isolated runs consult neither normal credentials nor this
provider. Missing/invalid authority uses `OpenWeatherMapError` with a generic
message and no private transport/credential context. Planner supplies its explicit
service identity at the compatibility boundary. Provider normalization and all
uncredentialed adapter behavior remain unchanged.
