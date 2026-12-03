# Flight Track Analyzer

Upload ForeFlight or Garmin KML logs to analyze takeoffs, landings, traffic
patterns, flight performance, and altitude and airspeed accuracy. The Python
API serves the browser UI from the same process. The optional LLM debrief is
available only when configured.

From the Aviation repository root, run `make run-flight-track-analyzer` and open
<http://127.0.0.1:8010>. Direct `make run` in this directory keeps the original
port 8000 default. Run `make test` here for the analyzer tests, or run the
root `make test` to include them with the other application suites.

The analyzer reads Aviation's bundled airport data from
`apps/flight-planner/backend/data/airports_cache.json`. Set
`AVIATION_AIRPORTS_DATA` to select another compatible cache. Airport elevations
are in feet MSL. The nearest valid airport within 5 km is reported on events;
an airport elevation can extend an observed GPS ground reference to a landing
without a stationary block. Altitude alone does not confirm touchdown. When
airport data is missing or inconsistent, track-derived analysis remains in use.
The native host deployment includes the bundled airport cache and sets
`AVIATION_AIRPORTS_DATA` to its installed path. Use the monorepo
[deployment guide](../../deploy/README.md) for the public service workflow.

The [Component specification](../../../../../components/flight-analyzer/component.md)
defines intended behavior. The implementation is retained source while the
Literate AI migration qualifies it as a native Component.

Browser Back/Forward and navigation buttons select the same Flights, Summary,
Performance or flight-detail view. Target pattern altitude belongs to the selected
flight and resets when that flight changes. Duplicate history notifications keep
the current editable view. Run `make test-navigation` for the controlled module/DOM
checks; these are separate from actual-browser and provider acceptance.
JavaScript syntax acceptance requires an available Node carrier. `make test-static` qualifies module stdin parsing with nonexecuting valid/invalid controls before accepting the actual static inputs; missing tools are unavailable and fail that qualification. Select a carrier with `NODE=/absolute/path/to/node`. This is syntax proof only; see the [caller inventory](../../../../../docs/development/node-syntax-qualification.md).
