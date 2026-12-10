# Static application source audit

- **Status:** partial
- **Owning issue:** [Aviation #652](https://github.com/jordanhubbard/Aviation/issues/652), under [#442](https://github.com/jordanhubbard/Aviation/issues/442)
- **Completion evidence:** current source gates are separate from independent review, complete semantic review and lifecycle/runtime delivery

Run `make test-function-audit` from the retained implementation directory. The
packet declares complete selected directory/file roots and separately reports
unadmitted source apps and pending template inventories. It does not discover all runtime dependencies or prove that
an application has no duplicated common aviation logic.

V1-v4 retain their existing parser/byte/membership contracts. V5 adds Clojure
reader forms, using the exact three artifacts in
`application_clojure_reader.lock.json` and a selected existing Java runtime. The
checker never invokes Leiningen, loads the app's namespaces or downloads tools.
Choose a new directory beneath an existing private canonical cache parent, then:

```sh
python3 scripts/prepare_application_clojure_reader.py --directory /absolute/private/new-reader
python3 scripts/prepare_application_template_reader.py --directory /absolute/private/new-template-reader
AVIATION_AUDIT_JAVA=/absolute/jdk/bin/java \
AVIATION_AUDIT_CLOJURE_HOME=/absolute/private/new-reader \
AVIATION_AUDIT_TEMPLATE_HOME=/absolute/private/new-template-reader \
AVIATION_AUDIT_PYTHON=/absolute/python3.15 \
make test-function-audit
```

The preparer refuses existing directories/links and mismatched/oversized/redirected
artifacts. Partial failures remain for inspection; there is no automatic deletion,
replacement or global installation. Dependency jars and build/test evidence are
not source to publish. CI prepares its own disposable directory and selects Java
explicitly. A workflow source change does not establish a hosted CI result.

The isolated worker reads canonical base64 source with reader eval/constructors/
tagged handlers disabled and namespace resolution detached from the target. It
refuses syntax-quote/unquote and alias-dependent constructs, preserving literal
characters in strings/comments/regex/character values. Ordinary, quoted and
metadata function forms are separate counts; ordinals are not source locations.
Anonymous #() is a known reader expansion, while arbitrary macro expansion,
compiler validity and dynamic execution remain unproved. See the
[Clojure reader model](https://clojure.org/reference/reader).

Maximal literal string concatenations containing script tags also pass through
the existing strict HTML census without invoking target functions. This covers
the Missions Swagger literal and its inline/external declarations. Other dynamic
strings, macros and generated source remain outside that proof. CSS and SQL/
GraphQL/YAML contracts retain their explicit unanalyzed classification.

JVM heap/stack, source/protocol/tree/definition/name bounds and a five-second
SIGKILL request limit each parser attempt. These do not establish hard kernel/
network/descendant settlement. Missing tools, bad identity/protocol, signal,
unsupported constructs and count/final-read drift refuse rather than pass.


V6 composes complete authored source unions from one to eight parts per app,
with at most 128 files/part and 1,024 authored files across the packet. V1-v5
retain their previous 128-file/application limits. Flight Planner declares
backend/app, frontend/src, frontend/public and frontend/index.html together.

Separately, V6 reports up to 256 opaque CPython-cache-shaped candidates paired
with an included adjacent Python source. Their bytes and hashes appear only in
current results, never in the authored packet, so clean checkouts need no caches.
Names establish neither bytecode validity nor origin, derivation or executable
coverage. Candidates are never imported, unmarshaled, executed or modified.
Other cache paths refuse. Binary reads apply only to these candidates; authored
source retains UTF-8 validation. Candidate bytes share the unchanged 8 MiB total,
512 KiB file cap, regular single-link checks and final content/membership fences.
The packet remains limited to 1 MiB, directories to 4,096 entries/depth 24 and
sixteen disjoint roots. Raw V6 membership is capped at 1,280 files/application.
See the declared paged audit specification for the full composition contract.

Final rereads are sequential checks, not an atomic filesystem snapshot or
continuous custody after each file's last check. Complete admission of declared
roots is distinct from executable, generated, semantic or runtime completeness.


The packet also declares these complete application roots under #650:

| Application | Declared roots | Authored files |
| --- | --- | ---: |
| Flight Track Analyzer | app/flightlab, app/static, app/run.py | 23 |
| ForeFlight Dashboard | src, frontend/src, frontend/index.html | 27 |
| G1000 Simulator | backend/app, backend/src, backend/__init__.py, backend/main.py, backend/websocket-server.ts, frontend/src, frontend/index.html, frontend/harness.html, src | 120 |
| Meta App | src, public, index.html, server.mjs, gateway.mjs, cockpit-gateway.mjs | 12 |

These are complete declared source roots, not a complete build/deployment/test or
runtime dependency graph. V7 adds FlightSchool's complete app, frontend/src,
app.py, config.py and app_secrets.py union:139 authored files in128/11 parts,
including82 templates,27 opaque image candidates and23 Python files. Database
files, live accounts, services, external script bodies, image content, deployment
commands and provider data are not executed or qualified by this census.

The source inspection also found Flight Track Analyzer's history route and
per-flight altitude-selection gap, tracked separately in #651. A consistent
static packet does not establish correct UI behavior.


The #651 source candidate unifies analyzer routes and per-flight target ownership,
with controlled actual-module navigation tests. Its static file hash/count is
refreshed separately; this does not close #651's real-browser/independent review
or the parent semantic/domain/generated/runtime gates.


V7 (#652) binds CPython3.15.2, Jinja3.1.6 and MarkupSafe3.0.4 and uses the ordered
`aviation/jinja-ast@2` reader. Earlier v1-v6 contracts retain their limits. Exact
private zipped artifacts are prepared once as shown above; missing/bad artifacts
refuse without runtime downloads or global installation. No wheel native modules,
app context, rendering, compilation, filters/helpers or references execute.

Output slots order direct children within one AST Output node only. Never join
branches or fragments into a purported rendered/original stream. TemplateData
is normalized and raw byte columns remain unestablished. Independent literal and
constant fragments pass through the pinned HTML fragment parser; located complete
script/handler syntax can yield function candidates. Offsets use UTF16 code units
in normalized text; function locations are relative to extracted scripts or a
synthetic handler wrapper, not raw template positions. Unclosed, foreign, active,
unsupported-type and syntax-unavailable candidates remain explicit. Overflow
refuses. Every literal/constant fragment retains unclassified context, alongside
unresolved outputs and references; unknown content is never asserted to be zero
code. External scripts are observed without loading. Opaque image identities use
bounded binary reads with no MIME or executable-content proof, sharing existing
file/packet/aggregate/path/link/root/final-read guards. Other source remains UTF8.

The FlightSchool slice has262 ordinary explicit bodies and94 literal script
function candidates,8 handler candidates (zero nested handler functions),7 external
script candidates,491 unparsed candidates and3,114 unclassified literal/constant
fragments. These are source observations, not491 runtime bugs or complete function
coverage. The677-file v7 packet has twelve declared slices and no unadmitted source
apps, while pendingTemplateApplications explicitly retains FlightSchool. Template
candidate counts never inflate ordinary source-function totals. Repository-wide,
semantic/domain/generated/runtime and behavioral acceptance remain unproved.

The five-second SIGKILL request, protocol/tree/depth/node/candidate bounds and
sequential source/artifact rereads are not atomic custody, hard kernel memory
limits or arbitrary descendant settlement. Complete generated/template function
review, common-domain deduplication, independent state/security review, real
consumer/browser/provider/runtime/platform/hosted CI and full retained lifecycle/
current receipt/authorized delivery remain separate gates under #442/#652.
