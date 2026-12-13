# Flight track analyzer (implementation)

Authority: `components/flight-analyzer/component.md`. Python/FastAPI back end (`flightlab/`),
JavaScript + SVG front end (`static/`), tests with a synthetic-flight truth
generator (`tests/synth.py`).

| Module | Role |
|---|---|
| `kml.py` | tolerant ForeFlight/Garmin/generic KML reader, safe XML |
| `track.py` | de-dup, spike rejection, 1 Hz resample, Savitzky–Golay derivatives, unit inference |
| `events.py` | ground reference, take-off / landing / touch-and-go / go-around detection |
| `wind.py` | circle-fit wind and TAS with confidence grading |
| `pattern.py` | runway-frame pattern legs and final-approach quality |
| `accuracy.py`, `performance.py` | hold accuracy; climb / cruise / descent / turns |
| `aggregate.py` | cross-flight statistics |
| `store.py` | SQLite store; tail number is the leading primary key of every table |
| `poh.py` | AFM/POH-style distance tables, conditions, reference interpolation |
| `llm.py` | optional LLM, digest only, inert unless configured |

Known limits: GPS-altitude touchdown timing is uncertain by seconds; pattern-only wind is
approximate; airport MSL elevation may corroborate touchdown only after a GPS ground
reference has calibrated the altitude offset. Runways are inferred from heading.

Uploading: every file needs a tail number, e.g.
`curl -F files=@flight.kml -F aircraft=N12345 http://localhost:8000/api/flights` (repeat `files`/`aircraft` pairs for several files).


## Optional LLM credential authority

The owning Component's LLM credential and discovery requirements govern this
credential integration. Enrolled Analyzer requests use the packaged
`aviation.credentials.CredentialStoreClient` with fixed `flight-track-analyzer`
identity; keep KMLAB and Anthropic credentials distinct, resolve the selected key
for each operation, and refuse managed revocation/errors before analysis/provider
effects. Preserve explicit off, never-managed compatibility and isolated-run
refusal. Return metadata from the same admitted configuration, without replay.
The common [credential contract](../../../../../../docs/architecture/credential-service.md)
and [SDK/operator procedure](../../../packages/shared-sdk/credentials/README.md)
own private builds and enrollment; do not provision credentials merely for tests.

The existing `analysis` namespace publishes `/api/openapi.json` through gateway
HTTP, `aviation://v1/analysis/openapi` and `v1.analysis.describe`. Current authority
refusals use fixed HTTP503 `{"error":"LLM credential authority unavailable"}`;
explicit off/unconfigured or verified isolated runs retain disabled capability/404.
Numerical analysis remains independent of an LLM. Delivery evidence is tracked on
GitHub issue #672; synthetic qualification does not admit a real provider or native rewrite.


`make -C apps/flight-track-analyzer build` from the retained implementation root
installs the Python environment, builds the shared explanation closure and runs the
application tests. It also stages the browser navigation module used by the chart scales.
Go (the repository go.mod version), Node/pnpm and a Python venv
runtime are required. Credential tests build synthetic per-service identities in a
private temporary directory outside source, exercise a fresh loopback store per
case and mock every provider HTTP request. Fixture identities/state are removed
on completion. They do not enroll, inspect or mutate normal credentials.
The maintained `Test Flight Track Analyzer` CI job runs the same build/test entry.

Installation records a local `.aviation-installed` stamp in the virtualenv; it never
uses the interpreter symlink or protected system binary as a writable timestamp.
